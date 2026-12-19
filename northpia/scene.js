// 3D 씬 두 개: 로비(Blender 로 만든 눈 마을, models/lobby_village.glb) / 인게임(Blender 코스 models/course_northpia.glb,
// 없으면 trackMesh.js 절차적 메시) + 썰매 표시(3D 모델 / 임시 3D 모형)
// 조명: 낮은 겨울 태양(+CSM 그림자) + 하늘 PMREM 환경광 + 약한 반구광, 밝기는 노출(toneMappingExposure)로
import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { CSM } from '../vendor/csm/CSM.js';
import { buildTrackScene } from '../track/trackMesh.js';
import { hasImage } from './teams.js';
import { loadTextures, textureHook } from './textures.js';
import { createPost } from './post.js';
import { createFx } from './fx.js';
import { Q, U, createAtmosphere, gradeMaterial, sunDir, sectorFog, SUN_COLOR, SKY_FILL, GROUND_FILL } from './gfx.js';

const v3 = a => new THREE.Vector3(a[0], a[1], a[2]);
const EXPOSURE = 0.85;

export async function createScene(canvas, track, settings, { course = null, lobbyModel = null } = {}) {
  const q = Q(settings.quality);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !q.smaa && !q.fxaa, powerPreference: 'high-performance', stencil: false });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = EXPOSURE;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const [atm, tex] = await Promise.all([createAtmosphere(renderer), loadTextures(renderer, q.tex)]);
  const texFor = m => textureHook(m, tex, { macro: q.tex > 256 });
  const SUN = sunDir();
  U.uSunDir.value.copy(SUN);

  const scene = new THREE.Scene();
  scene.environment = atm.envTex;
  const HAZE = new THREE.Color('#a9c3df');
  scene.fog = new THREE.FogExp2(HAZE.clone(), 0.0011);
  const cam = new THREE.PerspectiveCamera(50, 1, 0.3, 20000);

  // ---------- 하늘 (물리 기반 산란, 태양 방향과 일치) ----------
  const sky = atm.makeSky(15000); sky.name = 'Env_Sky'; scene.add(sky); scene.userData.sky = sky;

  // ---------- 조명 ----------
  // 반구광은 0.4 로 낮춤(그늘이 살아나도록), 밝기는 태양 + 노출로 확보
  const hemi = new THREE.HemisphereLight(SKY_FILL, GROUND_FILL, 0.4); scene.add(hemi);
  const SUN_I = 7.5;
  let csm = null, sun = null;
  if (q.shadow === 'csm') {
    csm = new CSM({ camera: cam, parent: scene, cascades: q.cascades, maxFar: q.maxFar, mode: 'practical', shadowMapSize: q.shadowSize,
      lightDirection: SUN.clone().negate(), lightIntensity: SUN_I, lightNear: 1, lightFar: 3000, lightMargin: 260, shadowBias: -0.0002 });
    csm.fade = true;
    csm.lights.forEach(l => { l.color.copy(SUN_COLOR); l.shadow.normalBias = 0.06; });
  } else {
    sun = new THREE.DirectionalLight(SUN_COLOR, SUN_I); sun.castShadow = true;
    const r = q.shadowRange; Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 1600 });
    sun.shadow.mapSize.set(q.shadowSize, q.shadowSize); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.08;
    scene.add(sun, sun.target);
  }

  // ---------- 트랙 ----------
  const T = course || buildTrackScene(THREE, track);
  scene.add(T.group);
  const blender = T.source === 'blender';
  const NO_SHADOW = /Course_GroundFar|Course_FarMountains|Env_/;
  const RECEIVE_ONLY = /Course_Road|Course_EdgeLines|SM_Track_Road|SM_Track_EdgeLine|Course_icePatch|Course_BoostPad|Stadium_FinishLine|Stadium_Grid/;
  const prep = (root, csmRef) => root.traverse(o => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach(m => gradeMaterial(m, { csm: csmRef, texFor }));
    if (NO_SHADOW.test(o.name)) { o.castShadow = false; o.receiveShadow = false; return; }
    o.receiveShadow = true;
    const foliage = mats.some(m => m.userData.kind === 'foliage');
    o.castShadow = !RECEIVE_ONLY.test(o.name) && (!/Course_Terrain|SM_Track_Bank/.test(o.name) || q.castTerrain) && (!foliage || !o.isInstancedMesh || q.treeShadow);
  });
  prep(T.group, csm);

  // ---------- 절차적 배경 (Blender 코스가 없을 때만) ----------
  const [cx, cz] = track.data.minimap.center, base = track.meta.stats.elevMin - 90;
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  if (!blender) {
    const rockMat = new THREE.MeshStandardMaterial({ name: 'MountainRock', color: '#8aa4bf', roughness: 0.9 });
    const capMat = new THREE.MeshStandardMaterial({ name: 'Snow', color: '#ffffff', roughness: 0.6 });
    const env = new THREE.Group(); env.name = 'Env_Mountains'; scene.add(env);
    for (let i = 0; i < 70; i++) {
      const a = (i / 70) * Math.PI * 2 + rnd() * 0.1, R = 3600 + rnd() * 2600, h = 900 + rnd() * 1700, r = 500 + rnd() * 700;
      const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 5 + Math.floor(rnd() * 3), 1), rockMat);
      m.position.set(cx + Math.cos(a) * R, base + h / 2 - 40, cz + Math.sin(a) * R); m.rotation.y = rnd() * 6;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.42, h * 0.42, m.geometry.parameters.radialSegments, 1), capMat);
      cap.position.y = h * 0.29 + 2; m.add(cap); env.add(m);
    }
    prep(env, csm);
  }

  // ---------- 로비 씬 (눈 마을) ----------
  const lobby = new THREE.Scene(); lobby.name = 'Lobby';
  lobby.environment = atm.envTex;
  lobby.fog = new THREE.Fog(new THREE.Color('#b4cbe4'), 140, 1100);
  const lsky = atm.makeSky(1900); lobby.add(lsky);
  lobby.add(new THREE.HemisphereLight(SKY_FILL, GROUND_FILL, 0.35));
  const lsun = new THREE.DirectionalLight(SUN_COLOR, 6.5);
  // 로비 태양: 무대 왼쪽 뒤에서 낮게 → 썰매·오두막 그림자가 길게 카메라 쪽으로
  lsun.position.set(-58, 26, -34); lsun.castShadow = true;
  Object.assign(lsun.shadow.camera, { left: -40, right: 40, top: 30, bottom: -30, near: 1, far: 200 });
  lsun.shadow.mapSize.set(Math.min(4096, q.shadowSize * 2), Math.min(4096, q.shadowSize * 2)); lsun.shadow.bias = -0.0003; lsun.shadow.normalBias = 0.03;
  lsun.shadow.radius = 3;
  lsun.target.position.set(2, 0, -6);
  lobby.add(lsun, lsun.target);
  if (lobbyModel) {
    lobbyModel.traverse(o => {
      if (!o.isMesh) return;
      (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => gradeMaterial(m, { texFor }));
      if (/Clouds|Mountains/.test(o.name)) { o.castShadow = false; o.receiveShadow = false; } else { o.castShadow = true; o.receiveShadow = true; }
    });
    lobby.add(lobbyModel);
  } else {
    const g = new THREE.Mesh(new THREE.CircleGeometry(400, 48).rotateX(-Math.PI / 2), gradeMaterial(new THREE.MeshStandardMaterial({ name: 'Snow' }), { texFor }));
    g.receiveShadow = true; lobby.add(g);
  }
  // 굴뚝 연기: Blender 가 남긴 Chimney_Smoke 위치에서 부드러운 연기 입자가 피어오름
  const smoke = [];
  const smokeAt = lobbyModel?.getObjectByName('Chimney_Smoke');
  if (smokeAt) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c2 = cv.getContext('2d');
    const gr = c2.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    c2.fillStyle = gr; c2.fillRect(0, 0, 64, 64);
    const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace;
    const base = smokeAt.getWorldPosition(new THREE.Vector3());
    for (let i = 0; i < 26; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, color: '#dfe4ea', transparent: true, depthWrite: false, opacity: 0 }));
      sp.userData = { age: i / 26 * 7, life: 7, seed: Math.random() * 10 }; sp.renderOrder = 5; lobby.add(sp); smoke.push(sp);
    }
    smoke.base = base;
  }
  function updateSmoke(dt) {
    for (const sp of smoke) {
      const u = sp.userData; u.age += dt; if (u.age > u.life) { u.age -= u.life; u.seed = Math.random() * 10; }
      const k = u.age / u.life;
      sp.position.set(smoke.base.x + k * 5.5 + Math.sin(u.seed + u.age * 0.8) * 0.4 * k, smoke.base.y + k * 9, smoke.base.z + Math.cos(u.seed) * 0.6 * k);
      const sz = 0.7 + k * 4.2; sp.scale.set(sz, sz, 1);
      sp.material.opacity = Math.min(1, k * 6) * (1 - k) * 0.55;
    }
  }
  let active = 'lobby';
  const setView = v => { active = v; };

  // ---------- 눈가루 파티클 ----------
  const SN = q.snow, snowPos = new Float32Array(SN * 3), BOX = 140;
  for (let i = 0; i < SN * 3; i++) snowPos[i] = (Math.random() - 0.5) * BOX;
  const snowG = new THREE.BufferGeometry(); snowG.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const snow = new THREE.Points(snowG, new THREE.PointsMaterial({ color: '#ffffff', size: 0.3, transparent: true, opacity: 0.8, depthWrite: false }));
  snow.frustumCulled = false; scene.add(snow);

  // ---------- 카메라 컨트롤 ----------
  const controls = new OrbitControls(cam, canvas);
  Object.assign(controls, { enablePan: false, enableDamping: true, dampingFactor: 0.08, minDistance: 6, maxDistance: 16, maxPolarAngle: 1.42, minPolarAngle: 0.35, autoRotate: true, autoRotateSpeed: 0.6 });
  controls.addEventListener('start', () => { controls.autoRotate = false; clearTimeout(controls._t); });
  controls.addEventListener('end', () => { controls._t = setTimeout(() => controls.autoRotate = true, 4000); });

  const hooks = { resize: [], render: null };
  // 후처리(중·고): AO·Bloom·모션 블러·비네팅·SMAA. 저품질은 MSAA 로 직접 렌더
  const post = await createPost(renderer, q);
  if (post) { hooks.render = (sc, c, dt) => post.render(sc, c, dt); hooks.resize.push((w, h, pr) => post.setSize(w, h, pr)); }
  const fx = createFx({ scene, renderer, track, quality: q });
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setPixelRatio(Math.min(q.maxDpr, devicePixelRatio || 1));
    renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
    if (csm) csm.updateFrustums();
    hooks.resize.forEach(f => f(w, h, renderer.getPixelRatio()));
  }
  new ResizeObserver(resize).observe(canvas); resize();

  // ---------- 카메라 전환 ----------
  let tween = null;
  function flyTo(pos, look, dur = 1.6) {
    return new Promise(res => {
      const p0 = cam.position.clone(), l0 = controls.target.clone();
      tween = { p0, l0, p1: pos.clone(), l1: look.clone(), t: 0, dur, res };
    });
  }

  // ---------- 섹터 대기(안개) ----------
  // 섹터별 안개 거리(trackData)는 그대로, 색은 하늘빛으로 당기고 가까운 거리는 또렷하게
  const _env = new THREE.Color();
  const fogTarget = { color: HAZE.clone(), density: 0.0011, clear: 0, aerial: 1 / 2600 };
  function applySector(sec, { dt = 1, instant = false, fogMul = 1 } = {}) {
    const f = sectorFog(sec), far = sec.fog.far * fogMul;
    fogTarget.color.copy(f.color); fogTarget.density = 2.6 / Math.max(25, far); fogTarget.clear = f.clear; fogTarget.aerial = f.aerial;
    const k = instant ? 1 : Math.min(1, dt * 1.5);
    scene.fog.density += (fogTarget.density - scene.fog.density) * k;
    scene.fog.color.lerp(fogTarget.color, instant ? 1 : Math.min(1, dt));
    U.uFogClear.value += (fogTarget.clear - U.uFogClear.value) * k;
    U.uAerial.value += (fogTarget.aerial - U.uAerial.value) * k;
    _env.setRGB(...f.env); U.uEnvTint.value.lerp(_env, k); _env.setRGB(...(f.spec || f.env)); U.uEnvSpec.value.lerp(_env, k);
    const sk = sky.material.uniforms; sk.uHaze.value.copy(scene.fog.color);
    sk.uHazeAmt.value += (f.sky[0] - sk.uHazeAmt.value) * k; sk.uHazeTop.value += (f.sky[1] - sk.uHazeTop.value) * k;
  }
  function resetAtmosphere() { scene.fog.color.copy(HAZE); scene.fog.density = 0.0011; U.uFogClear.value = 0; U.uAerial.value = 1 / 2600; U.uEnvTint.value.setRGB(1, 1, 1); U.uEnvSpec.value.setRGB(1, 1, 1); const sk = sky.material.uniforms; sk.uHaze.value.set('#b9d0e8'); sk.uHazeAmt.value = 0.55; sk.uHazeTop.value = 0.22; }

  // 단일 그림자(저품질): 카메라 주변만, 텍셀 단위로 맞춰 흔들림 방지
  const _snap = new THREE.Vector3(), _m = new THREE.Matrix4(), _mi = new THREE.Matrix4();
  function followSun(target) {
    const r = q.shadowRange, texel = (2 * r) / q.shadowSize;
    _m.lookAt(new THREE.Vector3(), SUN.clone().negate(), new THREE.Vector3(0, 1, 0)); _mi.copy(_m).invert();
    _snap.copy(target).applyMatrix4(_mi); _snap.x = Math.round(_snap.x / texel) * texel; _snap.y = Math.round(_snap.y / texel) * texel; _snap.applyMatrix4(_m);
    sun.target.position.copy(_snap); sun.position.copy(_snap).addScaledVector(SUN, 700);
  }

  let shake = 0, lastFov = cam.fov;
  function frame(dt, time) {
    U.uTime.value = time;
    if (tween) {
      tween.t += dt / tween.dur; const k = Math.min(1, tween.t), e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
      cam.position.lerpVectors(tween.p0, tween.p1, e); controls.target.lerpVectors(tween.l0, tween.l1, e); cam.lookAt(controls.target);
      if (k >= 1) { const r = tween.res; tween = null; r(); }
    } else if (controls.enabled) controls.update();
    if (shake > 0 && settings.shake) { cam.position.x += (Math.random() - 0.5) * shake; cam.position.y += (Math.random() - 0.5) * shake; }
    cam.updateMatrixWorld();
    if (active !== 'lobby') {
      if (csm) { if (Math.abs(cam.fov - lastFov) > 0.5) { csm.updateFrustums(); lastFov = cam.fov; } csm.update(); }
      else followSun(controls.target);
    }
    sky.position.copy(cam.position); lsky.position.copy(cam.position);
    // 눈
    snow.visible = settings.snow;
    if (snow.visible) {
      const a = snowG.attributes.position.array, c = cam.position;
      for (let i = 0; i < SN; i++) {
        a[i * 3 + 1] -= dt * (2 + (i % 5) * 0.6); a[i * 3] += Math.sin(time + i) * dt * 0.6;
        for (let k = 0; k < 3; k++) { const d = a[i * 3 + k] - c.getComponent(k); if (d < -BOX / 2) a[i * 3 + k] += BOX; else if (d > BOX / 2) a[i * 3 + k] -= BOX; }
      }
      snowG.attributes.position.needsUpdate = true;
    }
    T.update(time);
    if (active === 'lobby' && smoke.length) updateSmoke(dt);
    if (active !== 'lobby') fx.update(dt, time);
    const sc = active === 'lobby' ? lobby : scene;
    if (snow.parent !== sc) sc.add(snow);
    if (hooks.render) hooks.render(sc, cam, dt); else renderer.render(sc, cam);
  }

  // 나중에 씬에 넣는 물체(썰매·캐릭터)도 같은 재질 보정 + 그림자
  function adopt(obj) {
    obj.traverse(o => {
      if (!o.isMesh && !o.isSkinnedMesh) return;
      (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => gradeMaterial(m, { csm }));
      o.castShadow = true; o.receiveShadow = true;
    });
    return obj;
  }

  return { THREE, renderer, scene, lobby, cam, controls, track, T, flyTo, frame, resize, HAZE, setView, view: () => active, setShake: v => shake = v, isFlying: () => !!tween,
    applySector, resetAtmosphere, adopt, csm, post, fx, quality: q, hooks, atm, sun, lsun, hemi, EXPOSURE };
}

// ---------- 썰매/크루 표시 ----------
// 사진(턴어라운드 이미지)을 카메라 각도에 맞춰 FRONT/SIDE/BACK/TOP 으로 바꿔 보여주는 빌보드.
// model(GLB)이 있으면 3D 모델, 이미지도 없으면 이름표가 달린 자리표시 상자.
const texCache = {};
const loadTex = url => texCache[url] ||= new Promise(r => new THREE.TextureLoader().load(url, t => { t.colorSpace = THREE.SRGBColorSpace; r(t); }, undefined, () => r(null)));

export async function createVisual(S, name, { height = 1.7, model = null, label = '', color = '#8aa4bf' } = {}) {
  const group = new THREE.Group(); group.name = 'Visual_' + name;
  const forward = new THREE.Vector3(0, 0, -1), right = new THREE.Vector3(1, 0, 0);
  let kind = 'placeholder', views = {}, plane, glb;

  if (model) {
    try {
      const { GLTFLoader } = await import('../vendor/loaders/GLTFLoader.js');
      const g = await new GLTFLoader().loadAsync(model); glb = g.scene;
      const box = new THREE.Box3().setFromObject(glb), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
      const k = height / size.y; glb.scale.setScalar(k); glb.position.set(-c.x * k, -box.min.y * k, -c.z * k);
      const holder = new THREE.Group(); holder.add(glb); group.add(holder); kind = 'glb'; glb = holder;
    } catch (e) { console.warn('GLB 로드 실패, 이미지로 대체:', model, e); }
  }
  if (kind === 'placeholder' && await hasImage(name, 'front')) {
    for (const v of ['front', 'side', 'back', 'top']) { const t = await loadTex(`assets/views/${name}_${v}.webp`); if (t) views[v] = t; }
    if (!views.side) views.side = views.front;
    if (!views.back) views.back = views.side;
    plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ map: views.front, transparent: true, alphaTest: 0.08, side: THREE.DoubleSide }));
    group.add(plane); kind = 'image';
    const sh = new THREE.Mesh(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.18, depthWrite: false }));
    sh.position.y = 0.03; group.add(sh); group.userData.shadow = sh;
  }
  if (kind === 'placeholder') {   // 에셋이 아직 없는 팀: 단순 상자 + 이름표
    const mat = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.6 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.6, height * 0.45, 3), mat); body.position.y = height * 0.4; group.add(body);
    for (const s of [-1, 1]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 3.4), new THREE.MeshStandardMaterial({ color: '#cfd8e0' })); r.position.set(s * 0.6, 0.06, 0); group.add(r); }
    if (label) {
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128; const c2 = cv.getContext('2d');
      c2.fillStyle = 'rgba(15,39,64,.85)'; c2.roundRect(0, 0, 512, 128, 28); c2.fill(); c2.fillStyle = '#fff'; c2.font = 'bold 44px sans-serif'; c2.textAlign = 'center'; c2.fillText(label, 256, 62); c2.font = '28px sans-serif'; c2.fillText('에셋 등록 대기', 256, 104);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false })); sp.scale.set(3.2, 0.8, 1); sp.position.y = height + 0.9; group.add(sp);
    }
  }

  // 매 프레임: 카메라 각도에 따라 이미지 뷰 선택
  const tmp = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  function update(cam) {
    if (kind !== 'image') { if (glb) glb.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, forward.clone().negate())); return; }
    const pos = group.getWorldPosition(new THREE.Vector3());
    tmp.copy(cam.position).sub(pos); const elev = Math.atan2(tmp.y, Math.hypot(tmp.x, tmp.z));
    tmp.y = 0; tmp.normalize();
    const a = Math.atan2(tmp.dot(right), tmp.dot(forward)) * 180 / Math.PI; // 0 = 카메라가 앞쪽
    let v, mirror = false;
    if (elev > 1.05 && views.top) v = 'top';
    else if (Math.abs(a) < 45) v = 'front'; else if (Math.abs(a) > 135) v = 'back'; else { v = 'side'; mirror = a > 0; }
    const tex = views[v]; if (plane.material.map !== tex) { plane.material.map = tex; plane.material.needsUpdate = true; }
    const asp = tex.image.width / tex.image.height;
    if (v === 'top') {   // 바닥에 눕힌 평면: 이미지의 왼쪽 = 썰매 앞
      const len = height * 2.1;
      plane.position.set(0, 0.05, 0); plane.scale.set(len, len / asp, 1);
      plane.geometry.boundingSphere = null;
      plane.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(forward.clone().negate(), right.clone(), up));
      plane.position.addScaledVector(right, -len / asp / 2);
    } else {
      plane.position.set(0, 0, 0); plane.scale.set(height * asp * (mirror ? -1 : 1), height, 1);
      plane.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(tmp, new THREE.Vector3(), up).multiply(new THREE.Matrix4().makeRotationY(Math.PI)));
    }
    if (group.userData.shadow) group.userData.shadow.scale.set(height * 0.9, 1, height * 1.3);
  }
  // 진행 방향(월드) 설정
  function setHeading(f, r) { forward.copy(f).normalize(); right.copy(r).normalize(); }
  return { group, update, setHeading, kind };
}
