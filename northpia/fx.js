// 주행 효과: 눈 위 썰매 자국, 날리는 눈가루, 코너 눈 스프레이, 부스터 패드 발광
//   const fx = createFx(S);  매 프레임 fx.racer(r, dt) (썰매마다) → fx.update(dt, time)
// 렌더링 전용: 물리·판정에는 관여하지 않습니다.
import * as THREE from 'three';

const v3 = a => new THREE.Vector3(a[0], a[1], a[2]);

function softDot() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c = cv.getContext('2d');
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function createFx(S) {
  const q = S.quality, track = S.track, L = track.length;
  const group = new THREE.Group(); group.name = 'FX'; S.scene.add(group);

  // ---------- 1) 썰매 자국: 러너 두 줄이 지나간 자리를 링 버퍼 리본으로 ----------
  const TN = q.trails, tPos = new Float32Array(TN * 4 * 3), tCol = new Float32Array(TN * 4 * 4), tIdx = [];
  for (let i = 0; i < TN; i++) { const b = i * 4; tIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
  const tGeo = new THREE.BufferGeometry();
  tGeo.setAttribute('position', new THREE.BufferAttribute(tPos, 3).setUsage(THREE.DynamicDrawUsage));
  tGeo.setAttribute('color', new THREE.BufferAttribute(tCol, 4).setUsage(THREE.DynamicDrawUsage));
  tGeo.setIndex(tIdx);
  // 다져진 눈보다 살짝 어둡고 푸르게(눌린 눈의 그늘) — 곱하기에 가까운 반투명
  const tMat = new THREE.MeshBasicMaterial({ color: '#5d7390', vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, fog: true });
  const trails = new THREE.Mesh(tGeo, tMat); trails.frustumCulled = false; trails.userData.noAO = true; trails.renderOrder = 2; trails.name = 'FX_Trails'; group.add(trails);
  let tHead = 0; const TRAIL_LIFE = 14;
  const tAge = new Float32Array(TN).fill(1e9);
  const lastSeg = new Map();   // racer → 이전 러너 위치

  function addTrail(r, s) {
    const prev = lastSeg.get(r), f = track.frameAt(s.t), right = v3(f.right), up = v3(f.up);
    const runners = [-0.55, 0.55].map(o => v3(track.toWorld(s.t, s.lat + o, 0.04)));
    if (!prev || s.h > 0.15 || s.falling > 0) { lastSeg.set(r, runners); return; }
    if (prev[0].distanceToSquared(runners[0]) < 0.36) return;           // 0.6 m 마다 한 칸
    if (prev[0].distanceToSquared(runners[0]) > 25) { lastSeg.set(r, runners); return; }
    const ice = track.surfaceAt(s.t, s.lat).key === 'ice';
    for (let k = 0; k < 2; k++) {
      const i = tHead; tHead = (tHead + 1) % TN; tAge[i] = 0;
      const w = 0.09, a = prev[k], b = runners[k], o = i * 12;
      const P = [a.clone().addScaledVector(right, -w), a.clone().addScaledVector(right, w), b.clone().addScaledVector(right, -w), b.clone().addScaledVector(right, w)];
      P.forEach((p, j) => { p.addScaledVector(up, 0.01); tPos.set([p.x, p.y, p.z], o + j * 3); });
      const al = ice ? 0.18 : 0.42;
      for (let j = 0; j < 4; j++) tCol.set([1, 1, 1, al], i * 16 + j * 4);
    }
    lastSeg.set(r, runners);
    tGeo.attributes.position.needsUpdate = true; tGeo.attributes.color.needsUpdate = true;
  }

  // ---------- 2) 눈가루 / 코너 스프레이 / 얼음 조각 ----------
  const PN = q.spray, pPos = new Float32Array(PN * 3), pVel = new Float32Array(PN * 3), pLife = new Float32Array(PN), pMax = new Float32Array(PN), pSize = new Float32Array(PN), pAlpha = new Float32Array(PN);
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3).setUsage(THREE.DynamicDrawUsage));
  pGeo.setAttribute('aSize', new THREE.BufferAttribute(pSize, 1).setUsage(THREE.DynamicDrawUsage));
  pGeo.setAttribute('aAlpha', new THREE.BufferAttribute(pAlpha, 1).setUsage(THREE.DynamicDrawUsage));
  const pMat = new THREE.ShaderMaterial({
    uniforms: { map: { value: softDot() }, uScale: { value: 600 }, fogColor: { value: S.scene.fog.color }, fogDensity: { value: 0 } },
    vertexShader: /* glsl */`attribute float aSize; attribute float aAlpha; varying float vA; varying float vD; uniform float uScale;
      void main() { vec4 mv = modelViewMatrix * vec4( position, 1.0 ); gl_Position = projectionMatrix * mv; gl_PointSize = aSize * uScale / max( 0.5, -mv.z ); vA = aAlpha; vD = -mv.z; }`,
    fragmentShader: /* glsl */`uniform sampler2D map; uniform vec3 fogColor; uniform float fogDensity; varying float vA; varying float vD;
      void main() { vec4 t = texture2D( map, gl_PointCoord ); float f = 1.0 - exp( - fogDensity * fogDensity * vD * vD );
        gl_FragColor = vec4( mix( vec3( 0.93, 0.96, 1.0 ), fogColor, f ), t.a * vA );
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false,
  });
  const spray = new THREE.Points(pGeo, pMat); spray.frustumCulled = false; spray.userData.noAO = true; spray.renderOrder = 3; spray.name = 'FX_Spray'; group.add(spray);
  let pHead = 0;
  function emit(p, vel, life, size, alpha = 0.8) {
    const i = pHead; pHead = (pHead + 1) % PN;
    pPos.set([p.x, p.y, p.z], i * 3); pVel.set([vel.x, vel.y, vel.z], i * 3); pLife[i] = 0; pMax[i] = life; pSize[i] = size; pAlpha[i] = alpha;
  }
  const _p = new THREE.Vector3(), _v = new THREE.Vector3(), acc = new Map();
  function sprayFor(r, s, dt) {
    if (s.h > 0.3 || s.falling > 0 || Math.abs(s.v) < 4) return;
    const f = track.frameAt(s.t), tan = v3(f.tan), right = v3(f.right), up = v3(f.up);
    const sp = Math.abs(s.v), steer = Math.abs(s.vl || 0), ice = track.surfaceAt(s.t, s.lat).key === 'ice';
    // 초당 입자 수: 속도 + 코너(횡속도) 에 비례, 저품질은 줄임
    const rate = (sp * 1.4 + steer * 18) * (PN / 1200) * (r.ai ? 0.45 : 1);
    let n = (acc.get(r) || 0) + rate * dt; const cnt = Math.floor(n); acc.set(r, n - cnt);
    const base = v3(track.toWorld(s.t, s.lat, 0.15));
    for (let i = 0; i < cnt; i++) {
      const side = Math.random() < 0.5 ? -1 : 1;
      _p.copy(base).addScaledVector(right, side * 0.6 + (Math.random() - 0.5) * 0.3).addScaledVector(tan, -0.9);
      _v.copy(tan).multiplyScalar(sp * (0.15 + Math.random() * 0.15))
        .addScaledVector(up, 1.2 + Math.random() * 2.2 + steer * 0.25)
        .addScaledVector(right, side * (0.6 + Math.random() * 1.2) + Math.sign(s.vl || 0) * -steer * 0.5);   // 코너 바깥으로 튐
      emit(_p, _v, 0.6 + Math.random() * 0.8, (ice ? 0.1 : 0.28) + Math.random() * 0.25 + steer * 0.02, ice ? 0.9 : 0.75);
    }
  }

  // ---------- 3) 부스터 패드·화살표 발광 맥동 ----------
  const pulse = [];
  S.scene.traverse(o => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (/BoostPad|Chevron/.test(m.name) && !pulse.includes(m)) { m.userData.ei0 = m.emissiveIntensity; pulse.push(m); } }); });

  function racer(r, dt) { addTrail(r, r.sled); sprayFor(r, r.sled, dt); }
  function update(dt, time) {
    // 자국 서서히 사라짐
    for (let i = 0; i < TN; i++) {
      if (tAge[i] > TRAIL_LIFE) continue;
      tAge[i] += dt; const a0 = tCol[i * 16 + 3], k = tAge[i] > TRAIL_LIFE ? 0 : Math.min(1, (TRAIL_LIFE - tAge[i]) / 4);
      if (a0 > 0) { const al = Math.min(a0, 0.42 * k); for (let j = 0; j < 4; j++) tCol[i * 16 + j * 4 + 3] = al; }
    }
    tGeo.attributes.color.needsUpdate = true;
    // 입자
    for (let i = 0; i < PN; i++) {
      if (pLife[i] >= pMax[i]) { pAlpha[i] = 0; continue; }
      pLife[i] += dt; const k = pLife[i] / pMax[i];
      pVel[i * 3 + 1] -= 5.5 * dt;                       // 가벼운 눈가루: 약한 중력 + 공기 저항
      for (let c = 0; c < 3; c++) { pVel[i * 3 + c] *= 1 - 1.8 * dt; pPos[i * 3 + c] += pVel[i * 3 + c] * dt; }
      pSize[i] *= 1 + dt * 1.4;
      pAlpha[i] = Math.max(0, pAlpha[i] * (1 - dt * 1.2)) * (k > 0.7 ? (1 - k) / 0.3 : 1);
    }
    pGeo.attributes.position.needsUpdate = true; pGeo.attributes.aSize.needsUpdate = true; pGeo.attributes.aAlpha.needsUpdate = true;
    pMat.uniforms.fogDensity.value = S.scene.fog.density; pMat.uniforms.uScale.value = S.renderer.domElement.height * 0.5;
    for (const m of pulse) m.emissiveIntensity = m.userData.ei0 * (0.75 + 0.45 * (0.5 + 0.5 * Math.sin(time * 6)));
  }
  function clear() { tAge.fill(1e9); for (let i = 0; i < TN * 16; i += 4) tCol[i + 3] = 0; tGeo.attributes.color.needsUpdate = true; pLife.fill(1e9); lastSeg.clear(); }
  return { racer, update, clear, group };
}
