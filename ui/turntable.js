// 360° 턴테이블 뷰어
//  - 기본: 턴어라운드 시트의 FRONT / SIDE / BACK (+썰매 TOP) 이미지를 드래그 각도에 따라 전환
//  - opts.model 에 GLB/GLTF 경로를 주면 three.js 로 실제 3D 모델을 360° 회전 (없거나 로드 실패 시 이미지 방식)
// 사용: const tt = Turntable(el, { base:'assets/views/pororo', views:['front','side','back'], model:null, auto:true });
//       tt.set({ ... }) 로 다른 에셋으로 교체, tt.destroy()
(function () {
  const css = `
  .tt{position:relative;width:100%;height:100%;touch-action:pan-y;cursor:grab;outline:none}
  .ttb,.tt-wrap{container-type:size}
  @container (max-width:230px){.tt-deg,.tt-ui [data-a=auto],.tt-hint{display:none}.tt-ui{gap:3px}.tt-ui button{width:26px;height:26px}}
  .tt.drag{cursor:grabbing}
  .tt-stage{position:absolute;inset:0 0 34px;display:flex;align-items:flex-end;justify-content:center;perspective:900px}
  .tt-stage img{max-height:100%;max-width:100%;width:auto;transform-origin:50% 100%;will-change:transform;pointer-events:none;filter:drop-shadow(0 12px 10px rgba(0,0,0,.28))}
  .tt-stage canvas{position:absolute;inset:0;width:100%!important;height:100%!important}
  .tt-shadow{position:absolute;left:20%;right:20%;bottom:28px;height:16px;border-radius:50%;background:radial-gradient(rgba(0,0,0,.28),transparent 70%);pointer-events:none}
  .tt-ui{position:absolute;left:0;right:0;bottom:0;height:30px;display:flex;align-items:center;justify-content:center;gap:6px}
  .tt-ui button{width:30px;height:30px;border-radius:50%;background:rgba(15,39,64,.55);color:#fff;font:700 14px system-ui;display:grid;place-items:center;border:0;cursor:pointer;padding:0}
  .tt-ui button:hover{background:rgba(15,39,64,.8)}
  .tt-ui button.on{background:#ff4b2b}
  .tt-dial{display:flex;gap:4px;align-items:center;background:rgba(15,39,64,.55);border-radius:99px;padding:5px 9px}
  .tt-dial i{width:7px;height:7px;border-radius:50%;background:rgba(255,255,255,.35)}
  .tt-dial i.on{background:#ffc83a;transform:scale(1.3)}
  .tt-deg{color:#fff;font:700 11px system-ui;min-width:30px;text-align:center;font-variant-numeric:tabular-nums}
  .tt-hint{position:absolute;top:6px;left:50%;transform:translateX(-50%);font:700 12px "Noto Sans KR",system-ui;color:#fff;background:rgba(15,39,64,.55);padding:3px 10px;border-radius:99px;pointer-events:none;transition:opacity .4s}
  .tt.used .tt-hint{opacity:0}
  @media(prefers-reduced-motion:reduce){.tt-stage img{transition:none}}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function Turntable(el, opts) {
    let o = { auto: true, speed: 28, hint: true, ...opts };
    let angle = o.start || 0, pitch = 0, vel = 0, dragging = false, lastX = 0, lastY = 0, idleT = 0, raf, imgs = {}, glb = null, alive = true;
    el.innerHTML = `<div class="tt" tabindex="0" role="slider" aria-label="드래그해서 360도 회전" aria-valuemin="0" aria-valuemax="359">
      <div class="tt-shadow"></div><div class="tt-stage"><img alt=""></div>
      ${o.hint ? '<div class="tt-hint">↔ 드래그해서 360° 회전</div>' : ''}
      <div class="tt-ui"><button data-a="l" aria-label="왼쪽으로 회전">◀</button><span class="tt-dial"><i></i><i></i><i></i><i></i><span class="tt-deg">0°</span></span><button data-a="r" aria-label="오른쪽으로 회전">▶</button><button data-a="top" aria-label="위에서 보기" hidden>⤒</button><button data-a="auto" aria-label="자동 회전" class="${o.auto ? 'on' : ''}">⟳</button></div></div>`;
    const root = el.firstElementChild, stage = root.querySelector('.tt-stage'), img = stage.querySelector('img');
    const dots = root.querySelectorAll('.tt-dial i'), deg = root.querySelector('.tt-deg'), topBtn = root.querySelector('[data-a=top]'), autoBtn = root.querySelector('[data-a=auto]');

    function load() {
      imgs = {};
      (o.views || ['front']).forEach(v => { const i = new Image(); i.src = `${o.base}_${v}.webp`; imgs[v] = i; });
      topBtn.hidden = !imgs.top;
      img.src = imgs.front?.src || ''; img.alt = o.alt || '';
      if (glb) { glb.dispose(); glb = null; }
      img.style.display = '';
      if (o.model) loadGLB(o.model);
      draw();
    }

    // 각도 → 표시할 뷰. 오른쪽으로 드래그하면 각도 증가 (정면 → 오른쪽 측면 → 후면 → 왼쪽 측면)
    function draw() {
      const a = ((angle % 360) + 360) % 360;
      root.setAttribute('aria-valuenow', Math.round(a)); deg.textContent = Math.round(a) + '°';
      const sector = Math.round(a / 90) % 4;
      dots.forEach((d, i) => d.classList.toggle('on', i === sector && pitch < 0.5));
      if (glb) { glb.setAngle(a, pitch); return; }
      if (pitch >= 0.5 && imgs.top) { // 위에서 보기 (썰매 TOP 뷰는 앞이 왼쪽 → 각도만큼 회전)
        if (img.src !== imgs.top.src) img.src = imgs.top.src;
        img.style.transformOrigin = '50% 50%';
        img.style.transform = `rotate(${a}deg) scale(.82)`; return;
      }
      img.style.transformOrigin = '50% 100%';
      const d = a - sector * 90; // -45 ~ 45
      let view = ['front', 'side', 'back', 'side'][sector], mirror = sector === 1;
      if (!imgs[view]) { view = imgs.side ? 'side' : 'front'; }
      if (img.src !== imgs[view].src) img.src = imgs[view].src;
      const k = 1 - 0.38 * (Math.abs(d) / 45) ** 2;     // 경계에 가까울수록 좁아졌다가 다음 뷰로 전환
      img.style.transform = `rotateY(${(-d * 0.55).toFixed(2)}deg) scaleX(${(mirror ? -1 : 1) * k})`;
    }

    function tick(now) {
      if (!alive) return;
      const dt = Math.min(0.05, (now - (tick.l || now)) / 1000); tick.l = now;
      if (!dragging) {
        if (Math.abs(vel) > 2) { angle += vel * dt; vel *= Math.pow(0.04, dt); }
        else if (o.auto && !reduce && (idleT += dt) > 2.5) angle += o.speed * dt;
      }
      draw(); raf = requestAnimationFrame(tick);
    }

    root.addEventListener('pointerdown', e => {
      if (e.target.closest('button')) return;
      dragging = true; lastX = e.clientX; lastY = e.clientY; vel = 0; root.classList.add('drag', 'used'); root.setPointerCapture(e.pointerId);
    });
    root.addEventListener('pointermove', e => {
      if (!dragging) return;
      const dx = e.clientX - lastX, dy = e.clientY - lastY; lastX = e.clientX; lastY = e.clientY;
      const w = Math.max(200, root.clientWidth); const da = dx / w * 360;
      angle += da; vel = da * 60; idleT = 0;
      if (imgs.top || glb) pitch = Math.max(0, Math.min(1, pitch - dy / 160));
    });
    const up = () => { dragging = false; root.classList.remove('drag'); if (!glb && pitch > 0 && pitch < 1) pitch = pitch > 0.5 ? 1 : 0; };
    root.addEventListener('pointerup', up); root.addEventListener('pointercancel', up);
    root.addEventListener('keydown', e => {
      if (e.key === 'ArrowLeft') { angle -= 45; idleT = 0; root.classList.add('used'); e.preventDefault(); }
      if (e.key === 'ArrowRight') { angle += 45; idleT = 0; root.classList.add('used'); e.preventDefault(); }
    });
    root.querySelector('.tt-ui').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; idleT = 0; root.classList.add('used');
      if (b.dataset.a === 'l') angle = Math.round(angle / 90) * 90 - 90;
      if (b.dataset.a === 'r') angle = Math.round(angle / 90) * 90 + 90;
      if (b.dataset.a === 'top') { pitch = pitch >= 0.5 ? 0 : 1; b.classList.toggle('on', pitch >= 0.5); }
      if (b.dataset.a === 'auto') { o.auto = !o.auto; b.classList.toggle('on', o.auto); }
      vel = 0;
    });

    // ---------- GLB 3D 모델 ----------
    async function loadGLB(url) {
      try {
        const THREE = await import('three');   // index.html 의 importmap 이 vendor/three.module.min.js 로 연결
        const { GLTFLoader } = await import('../vendor/loaders/GLTFLoader.js');
        const gltf = await new GLTFLoader().loadAsync(url);
        if (!alive || o.model !== url) return;
        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.outputColorSpace = THREE.SRGBColorSpace;
        const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 0.01, 100);
        scene.add(new THREE.HemisphereLight(0xffffff, 0x9fc3dd, 1.4));
        const key = new THREE.DirectionalLight(0xffffff, 2); key.position.set(2, 4, 3); scene.add(key);
        const pivot = new THREE.Group(); scene.add(pivot);
        const model = gltf.scene; pivot.add(model);
        const box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
        model.position.sub(c); model.position.y += size.y / 2;              // 바닥을 y=0 에 맞춤
        const r = Math.max(size.x, size.y, size.z);
        stage.appendChild(renderer.domElement); img.style.display = 'none';
        const resize = () => { const w = stage.clientWidth, h = stage.clientHeight; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
        resize(); const ro = new ResizeObserver(resize); ro.observe(stage);
        glb = {
          setAngle(a, p) {
            pivot.rotation.y = a * Math.PI / 180;
            const el2 = 0.15 + p * 1.25, dist = r * 2.3;
            cam.position.set(0, size.y / 2 + Math.sin(el2) * dist, Math.cos(el2) * dist); cam.lookAt(0, size.y * 0.45, 0);
            renderer.render(scene, cam);
          },
          dispose() { ro.disconnect(); renderer.dispose(); renderer.domElement.remove(); },
        };
        draw();
      } catch (err) {
        console.warn('[Turntable] GLB 로드 실패, 이미지 방식으로 표시합니다:', url, err);
      }
    }

    load(); raf = requestAnimationFrame(tick);
    return {
      set(n) { o = { ...o, ...n }; angle = n.start ?? 0; pitch = 0; topBtn.classList.remove('on'); load(); },
      get angle() { return angle; },
      destroy() { alive = false; cancelAnimationFrame(raf); glb?.dispose(); el.innerHTML = ''; },
    };
  }
  window.Turntable = Turntable;
})();
