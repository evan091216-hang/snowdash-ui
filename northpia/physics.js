// 썰매 물리 브리지
// core_logic_blueprint.js 가 updateSledPhysics(sled, input, dt, env) 를 제공하면(ES 모듈 export 또는 window 전역) 그것을 사용하고,
// 없으면 아래 내장 아케이드 물리(트랙 좌표계 기반)로 동작합니다.
//
// sled(상태, 매 프레임 갱신): { t, lat, v, vl, h, vy, air, boost, boosting, stun, falling, lap, lastCp, drift, airTime, events[] }
// input: { throttle(-1~1), steer(-1~1), jump(bool, 눌린 순간), drift(bool), boost(bool), respawn(bool) }
// env:   { track, params(팀 스탯×레벨×특성), surface, ground, sector, time, hazards }
// 이벤트는 sled.events 에 push 됩니다: 'jump','land','superJump','boostPad','crash','fall','respawn','pickup','drain','sector','lap','bridge'
let external = null;
export async function loadExternalPhysics() {
  for (const url of ['../core_logic_blueprint.js', '../../core_logic_blueprint.js']) {
    try { const m = await import(url); if (typeof m.updateSledPhysics === 'function') { external = m.updateSledPhysics; return url; } } catch (e) {}
    try {
      await new Promise((res, rej) => { const s = document.createElement('script'); s.src = new URL(url, import.meta.url).href; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
      if (typeof window.updateSledPhysics === 'function') { external = window.updateSledPhysics; return url; }
    } catch (e) {}
  }
  return null;
}
export const usingExternal = () => !!external;

export function newSled(track, t, lat) {
  return { t, lat, v: 0, vl: 0, h: 0, vy: 0, air: false, boost: 0.35, boosting: false, stun: 0, falling: 0, lap: 0, lastCp: t,
    drift: false, airTime: 0, padCd: 0, crashCd: 0, sectorId: track.sectorAt(t).id, events: [], dist: 0 };
}

// 장애물 해저드 준비 (충돌 오브젝트, 고드름 낙하 상태, 눈사태 레인)
export function makeHazards(track) {
  const hit = track.objects.filter(o => o.hit && !o.branch && o.type !== 'avalancheLane').map(o => ({ ...o, r: o.r || 0.8, drop: o.type === 'icicle' ? null : 0 }));
  const lanes = track.objects.filter(o => o.type === 'avalancheLane');
  const pads = new Set(), picks = new Set();
  return { hit, lanes, pads, picks };
}

export function stepSled(sled, input, dt, env) {
  sled.events.length = 0;
  if (external) { external(sled, input, dt, env); return sled; }
  return builtin(sled, input, dt, env);
}

function builtin(s, inp, dt, env) {
  const { track, params: P, hazards, time } = env, L = track.length;
  const f = track.frameAt(s.t), sector = track.sectorAt(s.t);
  if (sector.id !== s.sectorId) { s.sectorId = sector.id; s.events.push({ type: 'sector', sector }); }

  // 추락 중 → 1.5초 후 마지막 체크포인트로 리스폰
  if (s.falling > 0) {
    s.falling -= dt; s.h -= 12 * dt; s.v *= 0.98;
    if (s.falling <= 0) respawn(s, track);
    return s;
  }
  if (inp.respawn) { respawn(s, track); return s; }

  const surf = track.surfaceAt(s.t, s.lat);
  const baseSurf = surf.key === 'boost' ? surf.base : surf;
  let grip = surf.key === 'ice' || baseSurf?.friction < 0.2 ? 0.22 * P.iceGrip : surf.key === 'offroad' ? 0.6 : 1;
  grip = Math.min(1, grip);
  let top = P.topSpeed * (surf.key === 'offroad' ? 0.6 : 1);

  // 부스터 (Shift): 게이지 소모, 지속시간 특성 반영
  s.boosting = inp.boost && s.boost > 0.01 && s.stun <= 0;
  if (s.boosting) { s.boost = Math.max(0, s.boost - dt * 0.32 / P.boostDurMul); top *= 1.3; }
  else s.boost = Math.min(1, s.boost + dt * 0.035);

  // 경사 (내리막 가속, 오르막 감속)
  const slope = Math.asin(Math.max(-1, Math.min(1, -f.tan[1])));
  let a = 9.81 * Math.sin(slope) * 0.55;
  if (s.stun > 0) { s.stun -= dt; a -= s.v * 2; }
  else if (!s.air) {
    if (inp.throttle > 0) a += P.accel * inp.throttle * Math.max(0, 1 - s.v / top) * (surf.key === 'ice' ? 1.15 : 1);
    else if (inp.throttle < 0) a += s.v > 1 ? -22 : -6;
    if (s.boosting) a += 16;
    a -= (s.v > top ? (s.v - top) * 1.5 : 0) + 0.004 * s.v * s.v * (inp.throttle > 0 ? 0 : 1);
  }
  s.v = Math.max(-8, s.v + a * dt);

  // 부스터 패드
  s.padCd -= dt;
  if (surf.key === 'boost' && s.padCd <= 0 && !s.air) { s.v += P.topSpeed * 0.4 * (env.surfaceBoost || 1); s.padCd = 1.2; s.events.push({ type: 'boostPad' }); }

  // 조향 + 드리프트 + 원심력
  const steerSpeed = (5 + Math.abs(s.v) * 0.2) * P.handling;
  s.drift = inp.drift && Math.abs(inp.steer) > 0.3 && s.v > 18 && !s.air;
  const target = inp.steer * steerSpeed * (s.drift ? 1.35 : 1);
  const resp = (s.air ? 0.6 : 6 * grip) * (s.drift ? 1.4 : 1);
  s.vl += (target - s.vl) * Math.min(1, resp * dt);
  if (s.drift) { s.v *= 1 - 0.12 * dt; s.boost = Math.min(1, s.boost + dt * 0.16); }
  const f2 = track.frameAt(s.t + 6 / L), kappa = (f.tan[2] * f2.tan[0] - f.tan[0] * f2.tan[2]) / 6; // +왼쪽 커브
  if (!s.air) s.vl += kappa * s.v * s.v * (1.05 - grip * 0.75) * dt * 0.9;

  // 이동
  const dT = s.v * dt / L; s.t += dT; s.dist += s.v * dt; s.lat += s.vl * dt;
  if (s.t >= 1) { s.t -= 1; s.lap++; s.events.push({ type: 'lap', lap: s.lap }); }
  if (s.t < 0) s.t += 1;

  // 점프대 / 킥커 / 스페이스 점프
  if (!s.air) {
    const ramp = track.features.find(ft => (ft.type === 'ramp' || ft.type === 'kicker') && Math.abs(wrapD(s.t - ft.t)) * L < ft.length / 2 && Math.abs(s.lat - ft.lat) < ft.width / 2);
    if (ramp && s.v > 8) launch(s, Math.min(14, s.v * (ramp.height / ramp.length) * 1.25) * P.jumpMul, P);
    else if (inp.jump && !inp.drift) launch(s, 5.2 * P.jumpMul, P);
  }
  // 공중
  if (s.air) {
    s.airTime += dt; s.vy -= 9.81 * 1.5 * dt; s.h += s.vy * dt;
    if (s.h <= 0) {
      const g = track.groundAt(s.t, s.lat);
      if (g.fall) { startFall(s); }
      else { s.h = 0; s.air = false; s.events.push({ type: 'land', airTime: s.airTime, big: s.airTime > 0.9 }); s.airTime = 0; }
    }
  } else {
    const g = track.groundAt(s.t, s.lat);
    const half = track.frameAt(s.t).width / 2;
    if (g.kind === 'gap' || g.fall) startFall(s);
    else if (g.kind === 'wall') { s.lat = Math.sign(s.lat) * (half - 0.6); if (Math.abs(s.vl) > 4) { s.v *= 0.9; crash(s, 'wall'); } s.vl *= -0.3; }
    else if (g.kind === 'bridge') { if (!s._bridge) { s._bridge = true; s.events.push({ type: 'bridge' }); } } else s._bridge = false;
  }

  // 장애물 충돌
  s.crashCd -= dt;
  if (s.h < 2 && s.crashCd <= 0) {
    for (const o of hazards.hit) {
      const ds = wrapD(o.t - s.t) * L;
      if (o.type === 'icicle' && o.drop === null && ds > 0 && ds < 35) o.drop = time + 1.0;            // 1초 전 예고 후 낙하
      if (Math.abs(ds) > 3) continue;
      if (o.type === 'icicle' && !(o.drop && time >= o.drop && time < o.drop + 3)) continue;
      if (Math.abs(s.lat - o.lat) < o.r + 0.9) { obstacleHit(s, P, o); break; }
    }
    for (const ln of hazards.lanes) {
      const ds = wrapD(ln.t - s.t) * L; if (Math.abs(ds) > 3.5) continue;
      const w = track.frameAt(ln.t).width + 40, cyc = ((time + ln.phase) % ln.periodSec) / ln.periodSec;
      const blat = ln.dir * (cyc * w - w / 2);
      if (cyc < 0.9 && Math.abs(blat - s.lat) < ln.ballRadius + 0.9) { obstacleHit(s, P, { type: 'snowball' }); break; }
    }
  }
  // 에너지 픽업 / 감소 지대
  for (const ft of track.features) {
    if (ft.type !== 'energyPickup' && ft.type !== 'energyDrain') continue;
    const ds = Math.abs(wrapD(ft.t - s.t)) * L, key = ft.t + ':' + s.lap;
    if (ds < 2 && Math.abs(s.lat - ft.lat) < (ft.width ? ft.width / 2 : 1.8) && !hazards.picks.has(key)) {
      hazards.picks.add(key); s.boost = Math.max(0, Math.min(1, s.boost + ft.amount));
      s.events.push({ type: ft.amount > 0 ? 'pickup' : 'drain' });
    }
  }
  // 체크포인트
  const cp = track.features.find(ft => ft.type === 'checkpoint' && Math.abs(wrapD(ft.t - s.t)) * L < 4);
  if (cp && !s.air) s.lastCp = cp.t;
  return s;
}
const wrapD = d => ((d % 1) + 1.5) % 1 - 0.5;
function launch(s, vy, P) { s.air = true; s.vy = vy; s.h = 0.05; s.airTime = 0; s.events.push({ type: P.jumpMul > 1.2 && vy > 8 ? 'superJump' : 'jump' }); }
function startFall(s) { s.air = false; s.falling = 1.5; s.events.push({ type: 'fall' }); }
function respawn(s, track) { s.t = s.lastCp; s.lat = 0; s.v = 15; s.vl = 0; s.h = 0; s.vy = 0; s.air = false; s.falling = 0; s.stun = 0; s.events.push({ type: 'respawn' }); }
function crash(s, what) { if (s.crashCd > 0) return; s.crashCd = 0.8; s.events.push({ type: 'crash', what }); }
function obstacleHit(s, P, o) {
  s.crashCd = 1.6;
  if (P.smashKeep > 0) { s.v *= P.smashKeep; s.stun = 1.5 * P.stunMul; s.events.push({ type: 'crash', what: o.type, smash: true }); }
  else { s.v = 0; s.stun = 1.5 * P.stunMul; s.events.push({ type: 'crash', what: o.type }); }
}
