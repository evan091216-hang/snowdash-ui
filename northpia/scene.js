// 3D 씬 두 개: 로비(Blender 로 만든 눈 마을, models/lobby_village.glb) / 인게임(Blender 코스 models/course_northpia.glb,
// 없으면 trackMesh.js 절차적 메시) + 썰매 표시(이미지 빌보드 / GLB / 자리표시)
import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { buildTrackScene } from '../track/trackMesh.js';
import { hasImage } from './teams.js';

const v3 = a => new THREE.Vector3(a[0], a[1], a[2]);

export function createScene(canvas, track, settings, { course = null, lobbyModel = null } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const HAZE = new THREE.Color('#e4eef8');
  scene.fog = new THREE.FogExp2(HAZE, 0.0011);
  const cam = new THREE.PerspectiveCamera(50, 1, 0.3, 20000);

  // ---------- 하늘 (골든아워 그라디언트 돔) ----------
  {
    const g = new THREE.SphereGeometry(9000, 32, 16), col = [], c = new THREE.Color();
    const top = new THREE.Color('#5d9be0'), mid = new THREE.Color('#a9cdf0'), hor = new THREE.Color('#ffd39a');
    for (let i = 0; i < g.attributes.position.count; i++) {
      const y = g.attributes.position.getY(i) / 9000;
      if (y > 0.25) c.copy(mid).lerp(top, Math.min(1, (y - 0.25) / 0.6)); else c.copy(hor).lerp(mid, Math.max(0, (y + 0.05) / 0.3));
      col.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const sky = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
    sky.name = 'Env_Sky'; scene.add(sky); scene.userData.sky = sky;
  }
  // 조명: 낮게 깔린 황금빛 태양
  scene.add(new THREE.HemisphereLight('#eef6ff', '#c3d6e8', 1.55));
  const sun = new THREE.DirectionalLight('#ffe2b8', 2.3);
  scene.add(sun, sun.target);
  const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(260, 16, 12), new THREE.MeshBasicMaterial({ color: '#fff1c9', fog: false }));
  scene.add(sunDisc);

  // ---------- 트랙 ----------
  const T = course || buildTrackScene(THREE, track);
  scene.add(T.group);
  const blender = T.source === 'blender';   // Blender 코스에는 지형·산·숲이 들어 있으므로 아래 절차적 배경은 생략

  // ---------- 로우폴리 산맥 & 빙하 절벽 ----------
  const [cx, cz] = track.data.minimap.center, base = track.meta.stats.elevMin - 90;
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const rockMat = new THREE.MeshStandardMaterial({ color: '#8aa4bf', flatShading: true, roughness: 0.9 });
  const capMat = new THREE.MeshStandardMaterial({ color: '#ffffff', flatShading: true, roughness: 0.6 });
  const iceMat = new THREE.MeshStandardMaterial({ color: '#7cc8f0', flatShading: true, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.82, emissive: '#0b4a7a', emissiveIntensity: 0.25 });
  const env = new THREE.Group(); env.name = 'Env_Mountains'; scene.add(env);
  for (let i = 0; i < (blender ? 0 : 70); i++) {
    const a = (i / 70) * Math.PI * 2 + rnd() * 0.1, R = 3600 + rnd() * 2600, h = 900 + rnd() * 1700, r = 500 + rnd() * 700;
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 5 + Math.floor(rnd() * 3), 1), rockMat);
    m.position.set(cx + Math.cos(a) * R, base + h / 2 - 40, cz + Math.sin(a) * R); m.rotation.y = rnd() * 6;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.42, h * 0.42, m.geometry.parameters.radialSegments, 1), capMat);
    cap.position.y = h * 0.29 + 2; m.add(cap); env.add(m);
  }
  // 출발 지점 주변 빙하 절벽 (스타디움 바깥쪽)
  const cliffs = new THREE.Group(); cliffs.name = 'Env_IceCliffs'; scene.add(cliffs);
  if (!blender) for (let t = 0.90; t < 1.16; t += 0.0035) for (const side of [-1, 1]) {
    if (rnd() < 0.3) continue;
    const tt = t % 1, f = track.frameAt(tt), lat = side * (f.width / 2 + 38 + rnd() * 60);
    const p = v3(track.toWorld(tt, lat, 0)), s = 18 + rnd() * 26, h = 40 + rnd() * 110;
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 0), iceMat);
    m.scale.set(s, h, s * (0.6 + rnd())); m.position.set(p.x, p.y + h * 0.35, p.z); m.rotation.set(rnd() * 0.3, rnd() * 6, rnd() * 0.3);
    cliffs.add(m);
  }
  // 로우폴리 전나무 (출발 지점 장식)
  const treeG = new THREE.ConeGeometry(1, 1, 6).translate(0, 0.5, 0), treeM = new THREE.MeshStandardMaterial({ color: '#2f6b4f', flatShading: true });
  const trees = new THREE.InstancedMesh(treeG, treeM, 260), m4 = new THREE.Matrix4();
  let ti = 0;
  if (!blender) for (let t = 0.93; t < 1.08 && ti < 260; t += 0.0012) for (const side of [-1, 1]) {
    if (ti >= 260 || rnd() < 0.4) continue;
    const tt = t % 1, f = track.frameAt(tt), p = v3(track.toWorld(tt, side * (f.width / 2 + 28 + rnd() * 30), 0)), h = 8 + rnd() * 10;
    m4.compose(p, new THREE.Quaternion(), new THREE.Vector3(h * 0.35, h, h * 0.35)); trees.setMatrixAt(ti++, m4);
  }
  trees.count = ti; scene.add(trees);

  // ---------- 로비 씬 (눈 마을) ----------
  const lobby = new THREE.Scene(); lobby.name = 'Lobby';
  lobby.fog = new THREE.Fog('#dbeaf7', 160, 900);
  {
    const g = new THREE.SphereGeometry(2000, 32, 16), col = [], c = new THREE.Color();
    const top = new THREE.Color('#3f8fe6'), hor = new THREE.Color('#cfe6fb');
    for (let i = 0; i < g.attributes.position.count; i++) { const y = g.attributes.position.getY(i) / 2000; c.copy(hor).lerp(top, Math.min(1, Math.max(0, y) / 0.5)); col.push(c.r, c.g, c.b); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    lobby.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })));
  }
  lobby.add(new THREE.HemisphereLight('#e4f1ff', '#b9cde0', 1.1));
  const lsun = new THREE.DirectionalLight('#fff2dc', 2.6);
  lsun.position.set(-38, 60, 30); lsun.castShadow = true;
  Object.assign(lsun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 220 });
  lsun.shadow.mapSize.set(2048, 2048); lsun.shadow.bias = -0.0004; lsun.shadow.normalBias = 0.03;
  lsun.target.position.set(2, 0, -8);
  lobby.add(lsun, lsun.target);
  if (lobbyModel) {
    lobbyModel.traverse(o => { if (o.isMesh && /Clouds|Mountains/.test(o.name)) { o.castShadow = false; o.receiveShadow = false; } });
    lobby.add(lobbyModel);
  } else {   // 배경 파일이 없을 때: 눈밭만
    const g = new THREE.Mesh(new THREE.CircleGeometry(400, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#f3f8fd' }));
    g.receiveShadow = true; lobby.add(g);
  }
  let active = 'lobby';
  const setView = v => { active = v; };

  // ---------- 눈가루 파티클 ----------
  const SN = 4000, snowPos = new Float32Array(SN * 3), BOX = 140;
  for (let i = 0; i < SN * 3; i++) snowPos[i] = (Math.random() - 0.5) * BOX;
  const snowG = new THREE.BufferGeometry(); snowG.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const snow = new THREE.Points(snowG, new THREE.PointsMaterial({ color: '#ffffff', size: 0.35, transparent: true, opacity: 0.85, depthWrite: false }));
  snow.frustumCulled = false; scene.add(snow);

  // ---------- 카메라 컨트롤 ----------
  const controls = new OrbitControls(cam, canvas);
  Object.assign(controls, { enablePan: false, enableDamping: true, dampingFactor: 0.08, minDistance: 6, maxDistance: 16, maxPolarAngle: 1.42, minPolarAngle: 0.35, autoRotate: true, autoRotateSpeed: 0.6 });
  controls.addEventListener('start', () => { controls.autoRotate = false; clearTimeout(controls._t); });
  controls.addEventListener('end', () => { controls._t = setTimeout(() => controls.autoRotate = true, 4000); });

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setPixelRatio({ low: 1, mid: Math.min(1.5, devicePixelRatio), high: Math.min(2, devicePixelRatio) }[settings.quality] || 1);
    renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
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

  let shake = 0;
  function frame(dt, time) {
    if (tween) {
      tween.t += dt / tween.dur; const k = Math.min(1, tween.t), e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
      cam.position.lerpVectors(tween.p0, tween.p1, e); controls.target.lerpVectors(tween.l0, tween.l1, e); cam.lookAt(controls.target);
      if (k >= 1) { const r = tween.res; tween = null; r(); }
    } else if (controls.enabled) controls.update();
    if (shake > 0 && settings.shake) { cam.position.x += (Math.random() - 0.5) * shake; cam.position.y += (Math.random() - 0.5) * shake; }
    // 태양과 그림자 방향은 카메라를 따라감
    if (active !== 'lobby') { sun.position.copy(controls.target).add(new THREE.Vector3(-600, 280, -500)); sun.target.position.copy(controls.target); }
    sunDisc.position.copy(cam.position).add(new THREE.Vector3(-5200, 1500, -4300));
    scene.userData.sky.position.copy(cam.position);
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
    const sc = active === 'lobby' ? lobby : scene;
    if (snow.parent !== sc) sc.add(snow);
    renderer.render(sc, cam);
  }

  return { THREE, renderer, scene, lobby, cam, controls, track, T, flyTo, frame, resize, HAZE, setView, view: () => active, setShake: v => shake = v, isFlying: () => !!tween };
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
