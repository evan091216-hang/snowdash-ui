// 썰매 + 캐릭터 3D 표시
//   - 우선순위: ① models/<id>.glb (캐릭터), models/sled_<id>.glb (썰매) 3D 모델
//               ② 원래 턴어라운드 이미지(assets/views/<id>_front.webp 등) — 뽀로로·크롱·각 팀 썰매 원래 디자인 그대로
//               ③ 둘 다 없을 때만 임시 3D 모형
//   - GLB 에 애니메이션이 있으면 AnimationMixer 로 상태별 재생, 전환은 crossFade
//       idle(대기) · ride(앉아서 버티기) · boost(부스터 환호) · crash(충돌 휘청) · win(우승) · lose(아쉬움)
//     클립 이름은 아래 CLIP_NAMES 정규식으로 찾음 (예: "Idle", "Ride_Sit", "Cheer", "Hit", "Victory", "Sad")
//   - 조향 입력에 맞춰 척추·머리 뼈를 코드로 기울이고, 속도가 빠를수록 몸을 앞으로 숙임
//     (뼈 이름: spine/chest 계열, neck/head 계열 — Mixamo·Blender Rigify·일반 이름 모두 찾음)
//   - 진짜 그림자(castShadow) + 바닥에 붙는 접지 그림자(부드러운 원)
import * as THREE from 'three';
import { hasImage } from './teams.js';

export const STATES = ['idle', 'ride', 'boost', 'crash', 'win', 'lose'];
const CLIP_NAMES = {
  idle: /idle|wait|stand|breath/i, ride: /ride|drive|sit|sled|steer/i, boost: /cheer|boost|happy|yay|excite/i,
  crash: /hit|crash|stagger|wobble|stun|dizzy/i, win: /win|victory|celebrat|dance/i, lose: /lose|sad|defeat|disappoint/i,
};
const SPINE_RE = /spine|chest|torso|upperbody/i, HEAD_RE = /head|neck/i;

const exists = {};
export function modelExists(url) {
  if (!url) return Promise.resolve(false);
  return exists[url] ||= fetch(url, { method: 'HEAD' }).then(r => r.ok && !/text\/html/.test(r.headers.get('content-type') || '')).catch(() => false);
}

let _loader;
async function loadGLB(url) {
  if (!_loader) {
    const { GLTFLoader } = await import('../vendor/loaders/GLTFLoader.js');
    const { MeshoptDecoder } = await import('../vendor/libs/meshopt_decoder.module.js');
    _loader = new GLTFLoader(); _loader.setMeshoptDecoder(MeshoptDecoder);
  }
  return _loader.loadAsync(url);
}

// 크기 맞추기: 높이(또는 길이) 기준으로 스케일, 바닥을 y=0 에
function fit(obj, { height, length }) {
  const box = new THREE.Box3().setFromObject(obj), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  const k = length ? length / Math.max(size.x, size.z) : height / size.y;
  obj.scale.multiplyScalar(k); obj.position.set(-c.x * k, -box.min.y * k, -c.z * k);
}

// ---------- 임시 3D 모형: 썰매 ----------
function paint(color, extra = {}) { return new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.12, ...extra }); }
function makeSled(color) {
  const g = new THREE.Group(); g.name = 'Sled_Placeholder';
  const body = paint(color), dark = new THREE.MeshStandardMaterial({ color: '#1c232c', roughness: 0.6 });
  const steel = new THREE.MeshStandardMaterial({ color: '#c9d2da', roughness: 0.22, metalness: 1 });
  const white = paint('#f4f6f8');
  // 선체: 캡슐을 눕혀 납작하게, 앞은 좁게
  const hullG = new THREE.CapsuleGeometry(0.5, 1.7, 8, 20).rotateX(Math.PI / 2);
  const p = hullG.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const front = THREE.MathUtils.clamp((-z - 0.2) / 1.2, 0, 1);       // -Z 가 앞
    x *= 1.05 - front * 0.45; y = y * (0.62 - front * 0.2) + front * 0.08;
    if (y > 0.12 && z > -0.55 && z < 0.75) y = 0.12 + (y - 0.12) * 0.25;  // 조종석 자리는 낮게 파임
    p.setXYZ(i, x, y, z);
  }
  hullG.computeVertexNormals();
  const hull = new THREE.Mesh(hullG, body); hull.position.y = 0.42; g.add(hull);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 1.2), white); stripe.position.set(0, 0.62, -0.95); stripe.rotation.x = 0.22; g.add(stripe);
  const pit = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 24).scale(1, 1, 1.55), dark); pit.position.set(0, 0.56, 0.12); g.add(pit);
  // 러너: 앞이 말려 올라간 금속 날
  for (const s of [-1, 1]) {
    const c = new THREE.CatmullRomCurve3([[1.25, 0.02], [0.4, 0.0], [-0.9, 0.0], [-1.35, 0.1], [-1.5, 0.38], [-1.38, 0.55]].map(([z, y]) => new THREE.Vector3(s * 0.46, y, -z * -1)));
    const run = new THREE.Mesh(new THREE.TubeGeometry(c, 40, 0.035, 8), steel); g.add(run);
    for (const z of [-0.7, 0.7]) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.3, 8), steel); st.position.set(s * 0.44, 0.17, z); g.add(st); }
  }
  // 뒤쪽 부스터 두 개 (발광 링)
  const glow = new THREE.MeshStandardMaterial({ name: 'BoosterGlow', color: '#ffb066', emissive: '#ff6a1a', emissiveIntensity: 2.5 });
  for (const s of [-1, 1]) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.5, 18).rotateX(Math.PI / 2), steel); b.position.set(s * 0.28, 0.62, 1.12); g.add(b);
    const ring = new THREE.Mesh(new THREE.CircleGeometry(0.11, 18), glow); ring.position.set(s * 0.28, 0.62, 1.375); g.add(ring);
  }
  g.userData.glow = glow;
  return g;
}

// ---------- 임시 3D 모형: 앉은 탑승자 (관절: hips → spine → chest → neck → head, 팔) ----------
function makeRider(color, { scale = 1 } = {}) {
  const suit = paint(color, { clearcoat: 0.3, roughness: 0.55 }), skin = new THREE.MeshStandardMaterial({ color: '#e9eef3', roughness: 0.7 });
  const helmet = paint('#f3f5f8'), visor = new THREE.MeshPhysicalMaterial({ color: '#10161d', roughness: 0.05, metalness: 0.6, clearcoat: 1 });
  const glove = new THREE.MeshStandardMaterial({ color: '#232a33', roughness: 0.7 });
  const j = name => { const o = new THREE.Object3D(); o.name = name; return o; };
  const root = j('RiderRoot'), hips = j('hips'), spine = j('spine'), chest = j('chest'), neck = j('neck'), head = j('head');
  root.add(hips); hips.add(spine); spine.add(chest); chest.add(neck); neck.add(head);
  hips.position.y = 0.38;
  const pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12).scale(1.1, 0.7, 1), suit); hips.add(pelvis);
  spine.position.y = 0.05;
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.3, 6, 14), suit); torso.position.y = 0.25; chest.add(torso);
  chest.position.y = 0.05;
  neck.position.y = 0.52;
  const hd = new THREE.Mesh(new THREE.SphereGeometry(0.17, 20, 16), skin); hd.position.y = 0.15; head.add(hd);
  const hm = new THREE.Mesh(new THREE.SphereGeometry(0.2, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.62), helmet); hm.position.y = 0.17; head.add(hm);
  const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.025, 6, 28, Math.PI).rotateY(Math.PI / 2), paint(color)); stripe.position.y = 0.17; head.add(stripe);
  const vz = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.2, 4, 10).rotateZ(Math.PI / 2), visor); vz.position.set(0, 0.16, -0.16); head.add(vz);
  const arms = {};
  for (const s of [-1, 1]) {
    const sh = j(s < 0 ? 'armL' : 'armR'); sh.position.set(s * 0.25, 0.42, 0); chest.add(sh);
    const up = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.26, 4, 10), suit); up.position.y = -0.17; sh.add(up);
    const el = j('elbow'); el.position.y = -0.33; sh.add(el);
    const fo = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.22, 4, 10), suit); fo.position.y = -0.14; el.add(fo);
    const hn = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), glove); hn.position.y = -0.3; el.add(hn);
    arms[s] = { sh, el };
  }
  root.scale.setScalar(scale);
  return { root, hips, spine, chest, neck, head, arms };
}

// 상태별 자세(관절 회전, 라디안) — 임시 모형의 "애니메이션 클립" 역할. 전환은 부드럽게 섞음
const POSE = {
  // 축 약속: spine.x 음수 = 앞으로 숙임, head.x 양수 = 고개 들기(앞 숙임 상쇄), sh.x 양수 = 팔을 앞으로, ±π = 위로
  idle:  { spine: [0.04, 0, 0], head: [0, 0, 0], sh: [0.3, 0, 0.22], el: [0.5, 0, 0] },
  ride:  { spine: [-0.38, 0, 0], head: [0.32, 0, 0], sh: [1.0, 0, 0.18], el: [0.55, 0, 0] },
  boost: { spine: [0.12, 0, 0], head: [0.25, 0, 0], sh: [2.9, 0, 0.35], el: [0.2, 0, 0] },
  crash: { spine: [0.15, 0, 0.3], head: [0.1, 0, -0.4], sh: [1.6, 0, 1.1], el: [0.6, 0, 0] },
  win:   { spine: [0.18, 0, 0], head: [0.3, 0, 0], sh: [2.8, 0, 0.5], el: [0.35, 0, 0] },
  lose:  { spine: [-0.5, 0, 0], head: [-0.35, 0, 0], sh: [0.15, 0, 0.08], el: [0.3, 0, 0] },
};

function contactShadow(w, l) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c = cv.getContext('2d');
  const g = c.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(0.6, 'rgba(0,0,0,.22)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
  m.name = 'ContactShadow'; m.position.y = 0.015; m.renderOrder = 1; m.userData.noAO = true; m.castShadow = false; m.receiveShadow = false;
  return m;
}

// 이전 API 와 같은 이름: createVisual(S, name, opts) → { group, update(cam), setHeading(f, r), setState, setInput, kind }
//   opts.kind: 'sled'(썰매 + 탑승자) | 'char'(서 있는 캐릭터 하나)
//   opts.model / opts.riderModel: GLB 경로 (없으면 models/<name>.glb 를 자동으로 찾아봄)
export async function createVisual(S, name, { height = 1.7, model, riderModel, label = '', color = '#8aa4bf', kind, riders = 1, riderColor, yaw = Math.PI } = {}) {
  kind ||= name.startsWith('sled_') ? 'sled' : 'char';
  const mainUrl = model ?? `models/${name}.glb`;
  // 우선순위: ① GLB 3D 모델 ② 원래 이미지(뽀로로·크롱 등 원래 디자인) ③ 둘 다 없으면 임시 3D 모형
  if (!(await modelExists(mainUrl)) && await hasImage(name, 'front')) return originalVisual(S, name, { height, label, color });
  const group = new THREE.Group(); group.name = 'Visual_' + name;
  const body = new THREE.Group(); group.add(body);        // 기울임(뱅킹)은 body 에
  const forward = new THREE.Vector3(0, 0, -1), right = new THREE.Vector3(1, 0, 0), up = new THREE.Vector3(0, 1, 0);
  const anim = { mixer: null, actions: {}, cur: null, spine: [], head: [], riders: [], state: 'idle', steer: 0, speed: 0, w: {} };
  let source = 'placeholder';

  async function attachGLB(url, { height: h, length: len }, parent) {
    const g = await loadGLB(url); const obj = g.scene;
    fit(obj, { height: h, length: len }); const holder = new THREE.Group(); holder.rotation.y = yaw; holder.add(obj); parent.add(holder);
    obj.traverse(o => {
      if (!o.isBone && !o.isObject3D || o.isMesh) return;
      const list = SPINE_RE.test(o.name) ? anim.spine : HEAD_RE.test(o.name) ? anim.head : null;
      if (list) { o.userData.rest = o.quaternion.clone(); list.push(o); }
    });
    if (g.animations?.length) {
      anim.mixer ||= new THREE.AnimationMixer(obj);
      for (const st of STATES) { const clip = g.animations.find(a => CLIP_NAMES[st].test(a.name)); if (clip) anim.actions[st] = anim.mixer.clipAction(clip, obj); }
    }
    return holder;
  }

  if (kind === 'sled') {
    const len = height * 2.05;
    if (await modelExists(mainUrl)) { try { await attachGLB(mainUrl, { length: len }, body); source = 'glb'; } catch (e) { console.warn('썰매 GLB 로드 실패, 임시 모형 사용:', mainUrl, e); } }
    if (source !== 'glb') { const s = makeSled(color); s.scale.set(len / 3.0 * 1.3, len / 3.0 * 1.1, len / 3.0); body.add(s); group.userData.glow = s.userData.glow; }
    // 탑승자: 팀 캐릭터 GLB(riderModel) 가 있으면 앉힘, 없으면 임시 탑승자
    const seats = riders > 1 ? [-0.2, 0.42] : riders === 1 ? [0.12] : [];
    for (let i = 0; i < seats.length; i++) {
      const rUrl = Array.isArray(riderModel) ? riderModel[i] : riderModel;
      const seat = new THREE.Group(); seat.position.set(0, 0.2 * len / 3, seats[i] * len / 3 * 1.0); body.add(seat);
      if (rUrl && await modelExists(rUrl)) { try { await attachGLB(rUrl, { height: height * 0.62 }, seat); continue; } catch (e) { console.warn('캐릭터 GLB 실패:', rUrl, e); } }
      const r = makeRider(riderColor || color, { scale: len / 3.0 * (i ? 0.92 : 1) }); seat.add(r.root); anim.riders.push(r);
    }
  } else {
    if (await modelExists(mainUrl)) { try { await attachGLB(mainUrl, { height }, body); source = 'glb'; } catch (e) { console.warn('캐릭터 GLB 로드 실패, 임시 모형 사용:', mainUrl, e); } }
    if (source !== 'glb') {   // 서 있는 임시 캐릭터 = 앉은 모형에 다리 추가
      const r = makeRider(color, { scale: height / 1.25 }); body.add(r.root); anim.riders.push(r);
      const legMat = paint(color, { clearcoat: 0.3, roughness: 0.55 });
      for (const s of [-1, 1]) { const lg = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.32, 4, 10), legMat); lg.position.set(s * 0.11, 0.2, 0); r.root.add(lg); }
      r.hips.position.y = 0.55;
    }
  }
  body.add(contactShadow(kind === 'sled' ? height * 1.0 : height * 0.55, kind === 'sled' ? height * 2.1 : height * 0.55));
  S.adopt?.(group);
  group.traverse(o => { if (o.name === 'ContactShadow') o.castShadow = false; });
  if (label && source === 'placeholder' && kind === 'sled') group.userData.label = label;

  function setState(st) {
    if (!STATES.includes(st) || st === anim.state && anim.cur) return;
    anim.state = st;
    const next = anim.actions[st] || anim.actions.ride || anim.actions.idle;
    if (next && next !== anim.cur) { next.reset().play(); if (anim.cur) anim.cur.crossFadeTo(next, 0.25, false); anim.cur = next; }
  }
  function setInput(steer = 0, speed = 0) { anim.steer = steer; anim.speed = speed; }
  setState('idle');

  let last = performance.now(); const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4(), _b = new THREE.Vector3();
  const ease = (a, b, k) => a + (b - a) * k;
  function update() {
    const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
    for (const b of anim.spine.concat(anim.head)) b.quaternion.copy(b.userData.rest);   // 애니메이션 없는 뼈도 매 프레임 기준 자세에서 시작
    if (anim.mixer) anim.mixer.update(dt);
    const t = now / 1000, k = 1 - Math.pow(0.002, dt);
    anim.w.steer = ease(anim.w.steer || 0, anim.steer, k); anim.w.speed = ease(anim.w.speed || 0, anim.speed, k);
    const st = anim.w.steer, sp = anim.w.speed;
    // 뱅킹: 썰매 전체가 코너 안쪽으로 살짝
    body.rotation.z = ease(body.rotation.z, kind === 'sled' ? -st * 0.07 : 0, k);
    if (anim.state === 'crash') body.rotation.z += Math.sin(t * 18) * 0.04;
    // GLB 뼈: 조향 → 옆으로 기울임, 속도 → 앞으로 숙임 (애니메이션 위에 더함)
    for (const b of anim.spine) { _e.set(-sp * 0.35 / anim.spine.length, 0, -st * 0.28 / anim.spine.length); b.quaternion.multiply(_q.setFromEuler(_e)); }
    for (const b of anim.head) { _e.set(sp * 0.15, -st * 0.25, st * 0.12); b.quaternion.multiply(_q.setFromEuler(_e)); }
    // 임시 모형: 상태별 자세를 부드럽게 섞기(crossFade) + 같은 기울임
    const P = POSE[anim.state] || POSE.idle;
    for (const r of anim.riders) {
      const lerpE = (o, tgt, add = [0, 0, 0]) => { o.rotation.x = ease(o.rotation.x, tgt[0] + add[0], k * 0.6); o.rotation.y = ease(o.rotation.y, tgt[1] + add[1], k * 0.6); o.rotation.z = ease(o.rotation.z, tgt[2] + add[2], k * 0.6); };
      const breath = Math.sin(t * 2.2) * 0.03, cheer = (anim.state === 'boost' || anim.state === 'win') ? Math.sin(t * 9) * 0.25 : 0;
      lerpE(r.spine, P.spine, [breath - sp * 0.3, 0, -st * 0.3]);
      lerpE(r.head, P.head, [sp * 0.2, -st * 0.3, st * 0.15]);
      for (const s of [-1, 1]) {
        const sh = r.arms[s].sh, kk = k * 0.6;
        sh.rotation.x = ease(sh.rotation.x, P.sh[0] + cheer * s, kk); sh.rotation.z = ease(sh.rotation.z, s * P.sh[2], kk);
        lerpE(r.arms[s].el, P.el);
      }
      if (anim.state === 'win') r.hips.position.y = (kind === 'sled' ? 0.38 : 0.55) + Math.abs(Math.sin(t * 6)) * 0.08;
    }
    if (group.userData.glow) group.userData.glow.emissiveIntensity = anim.state === 'boost' ? 6 + Math.sin(t * 30) * 1.5 : 2.2;
    group.quaternion.setFromRotationMatrix(_m.makeBasis(right, up, _b.copy(forward).negate()));
  }
  function setHeading(f, r) { forward.copy(f).normalize(); right.copy(r).normalize(); up.crossVectors(right, forward).normalize(); }
  return { group, update, setHeading, setState, setInput, kind: source, isSled: kind === 'sled' };
}

// ---------- 원래 표시 방식: 턴어라운드 이미지(앞/옆/뒤/위)를 카메라 각도에 맞춰 바꿔 보여주는 판 ----------
// GLB 가 없고 assets/views/<name>_front.webp 이미지가 있으면 이 방식(원래 디자인 그대로)을 씀
const texCache = {};
const loadTex = url => texCache[url] ||= new Promise(r => new THREE.TextureLoader().load(url, t => { t.colorSpace = THREE.SRGBColorSpace; r(t); }, undefined, () => r(null)));

async function originalVisual(S, name, { height = 1.7, model = null, label = '', color = '#8aa4bf' } = {}) {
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
    // 바닥 그림자: 예전의 딱딱한 검은 원 대신 가장자리가 부드러운 접지 그림자 (크기는 그대로)
    const sh = contactShadow(2, 2); sh.position.y = 0.03; group.add(sh); group.userData.shadow = sh;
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
  return { group, update, setHeading, kind, setState() {}, setInput() {} };   // 이미지 표시는 상태 애니메이션 없음
}
