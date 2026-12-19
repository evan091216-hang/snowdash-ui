// 노스피아 슈퍼썰매 그랑프리 — 메인 로비 + 3D 쇼케이스 + 인게임 진입
import * as THREE from 'three';
import { TrackRuntime } from '../track/track.js';
import { createScene, createVisual } from './scene.js';
import { loadCourseModel, loadLobbyModel } from '../track/courseModel.js';
import { TEAMS, teamById, store, MAX_LV, upgradeCost, shownStats, physicsParams, hasImage, CHALLENGES } from './teams.js';
import { createRace } from './race.js';
import { createCommentary } from './commentary.js';
import { loadExternalPhysics, usingExternal } from './physics.js';
import { defaultQuality } from './gfx.js';

const $ = id => document.getElementById(id);
const fmtN = n => Math.round(n).toLocaleString('ko-KR');
const fmtT = t => { const m = Math.floor(t / 60), s = t % 60; return String(m).padStart(2, '0') + ':' + s.toFixed(2).padStart(5, '0'); };
const D = store.load();

// ---------- 사운드 (WebAudio 합성음, 효과음 파일 없이 동작) ----------
const sound = (() => {
  let ctx, eng, engGain, master;
  const ok = () => D.settings.sound;
  const init = () => { if (ctx) return; try { ctx = new AudioContext(); master = ctx.createGain(); master.connect(ctx.destination); eng = ctx.createOscillator(); eng.type = 'sawtooth'; engGain = ctx.createGain(); engGain.gain.value = 0; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 600; eng.connect(lp); lp.connect(engGain); engGain.connect(master); eng.start(); } catch (e) {} };
  addEventListener('pointerdown', init, { once: true }); addEventListener('keydown', init, { once: true });
  const vol = () => (master && (master.gain.value = ok() ? D.settings.volume : 0));
  function tone(f, d, type = 'sine', g = 0.2) { if (!ctx || !ok()) return; vol(); const o = ctx.createOscillator(), a = ctx.createGain(); o.type = type; o.frequency.value = f; a.gain.setValueAtTime(g, ctx.currentTime); a.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + d); o.connect(a); a.connect(master); o.start(); o.stop(ctx.currentTime + d); }
  return {
    beep: (f, d) => tone(f, d, 'square', 0.12), click: () => tone(720, 0.06, 'triangle', 0.15),
    whoosh: () => tone(220, 0.4, 'sawtooth', 0.1), thud: () => tone(90, 0.3, 'square', 0.25),
    coin: () => { tone(988, 0.08, 'square', 0.1); setTimeout(() => tone(1319, 0.16, 'square', 0.1), 80); },
    engine(k, boost) { if (!ctx) return; vol(); const on = ok() && k > 0.01; engGain.gain.setTargetAtTime(on ? 0.05 + k * 0.05 : 0, ctx.currentTime, 0.1); eng.frequency.setTargetAtTime(70 + k * 160 + (boost ? 60 : 0), ctx.currentTime, 0.08); },
  };
})();

// ---------- 초기화 ----------
const msg = t => $('loadMsg').textContent = t;
const data = await (await fetch('track/trackData.json')).json();
const track = new TrackRuntime(data);
msg('Blender 코스·마을 불러오는 중');
const [course, lobbyModel] = await Promise.all([loadCourseModel(THREE, track), loadLobbyModel(THREE)]);
console.info(course ? '[코스] Blender GLB 사용' : '[코스] 절차적 메시 사용');
msg('노스피아 협곡 만드는 중');
const S = await createScene($('cv'), track, D.settings, { course, lobbyModel });
const commentary = createCommentary($('cast'));
const race = createRace(S, { commentary, sound });
const ext = await loadExternalPhysics();
console.info(ext ? `[물리] ${ext} 의 updateSledPhysics 사용` : '[물리] core_logic_blueprint.js 없음 → 내장 물리 사용');

// ---------- 로비 쇼케이스 ----------
// Blender 눈 마을(로비 씬)의 전시 무대(원점, 윗면 높이 0.35 m) 위에 선택 팀 썰매 + 크루 배치
const STAGE_Y = 0.35;
const showPos = new THREE.Vector3(0, STAGE_Y, 0);
const F = new THREE.Vector3(1, 0, 0.28).normalize(), Rt = new THREE.Vector3(-F.z, 0, F.x);
let show = [];
async function buildShowcase() {
  show.forEach(v => S.lobby.remove(v.group)); show = [];
  const t = teamById(D.team);
  const sled = await createVisual(S, t.sled.img, { height: 1.9, model: t.sled.model, label: t.sled.name, color: t.color, kind: 'sled', riders: 0 });
  sled.setHeading(F, Rt); sled.group.position.copy(showPos); sled.base = showPos.clone(); sled.bob = true;
  S.lobby.add(sled.group); show.push(sled);
  for (let i = 0; i < t.crew.length; i++) {
    const c = t.crew[i];
    // 크루: models/<img>.glb 가 있으면 3D 모델, 없으면 임시 3D 모형 (2D 이미지 판은 쓰지 않음)
    const v = await createVisual(S, c.img, { height: 1.25, kind: 'char', model: c.model, color: t.color });
    v.setHeading(new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0));
    v.group.position.set(i === 0 ? -2.7 : 2.7, STAGE_Y, 1.0); S.lobby.add(v.group); show.push(v);
  }
}
function lobbyCam(dur = 0) {
  const p = new THREE.Vector3(-3.6, 2.7, 9.6), look = new THREE.Vector3(0.6, 1.4, 0);
  if (!dur) { S.cam.position.copy(p); S.controls.target.copy(look); S.cam.lookAt(look); return Promise.resolve(); }
  return S.flyTo(p, look, dur);
}
// 화면을 하얗게 덮었다가 걷어내며 로비 ↔ 코스 전환
const fade = on => new Promise(r => { $('fade').classList.toggle('on', on); setTimeout(r, on ? 420 : 50); });
function lobbyFog() { S.resetAtmosphere(); S.cam.fov = 50; S.cam.updateProjectionMatrix(); }

// ---------- 상단·하단 HUD ----------
function renderHud() {
  const t = teamById(D.team), lv = D.sledLv[t.id], st = shownStats(t, lv);
  document.documentElement.style.setProperty('--team', t.color);
  $('pLv').textContent = 'LV. ' + D.level; $('pNick').textContent = D.nick; $('pXp').style.width = (D.exp * 100) + '%';
  $('gold').textContent = fmtN(D.gold); $('gems').textContent = fmtN(D.gems);
  $('selName').textContent = t.name; $('selLv').textContent = 'Lv.' + lv;
  [st.speed, st.accel, st.handling].forEach((v, i) => $('sb' + i).style.width = (v * 100) + '%');
  $('modes').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.mode === D.mode));
  $('bSound').classList.toggle('off', !D.settings.sound); $('sndWave').style.display = D.settings.sound ? '' : 'none';
  hasImage(t.crew[0].img).then(ok => $('avaImg').src = ok ? `assets/views/${t.crew[0].img}_front.webp` : 'assets/views/pororo_front.webp');
}
$('modes').onclick = e => { const b = e.target.closest('button'); if (!b) return; D.mode = b.dataset.mode; store.save(); renderHud(); sound.click(); };
$('bSound').onclick = () => { D.settings.sound = !D.settings.sound; store.save(); renderHud(); };
$('bProf').onclick = () => open('profile');

// ---------- 모달 ----------
let cur = null;
document.addEventListener('click', e => { const b = e.target.closest('[data-open]'); if (b) { sound.click(); open(b.dataset.open); } });
$('mClose').onclick = close;
$('ovModal').addEventListener('click', e => { if (e.target.id === 'ovModal') close(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && cur) close(); });
function close() { $('ovModal').classList.remove('on'); cur = null; }
function open(kind, arg) {
  cur = kind; const body = $('mBody');
  const T = { team: '팀 & 썰매 선택', course: '코스 도감', rank: '랭킹 & 도전과제', settings: '조작법 & 설정', profile: '프로필' };
  $('mTitle').textContent = T[kind];
  ({ team: teamModal, course: courseModal, rank: rankModal, settings: settingsModal, profile: profileModal })[kind](body, arg);
  $('ovModal').classList.add('on');
}

// 1) 팀 & 썰매
async function teamModal(body, pick = D.team) {
  const t = teamById(pick), lv = D.sledLv[t.id], st = shownStats(t, lv), P = physicsParams(t, lv);
  const cards = await Promise.all(TEAMS.map(async tm => {
    const imgs = await Promise.all(tm.crew.map(c => hasImage(c.img)));
    const crew = imgs.some(Boolean) ? tm.crew.map((c, i) => imgs[i] ? `<img src="assets/views/${c.img}_front.webp" alt="${c.name}">` : '').join('') : `<span class="ph">이미지 등록 대기<br>assets/views/${tm.crew[0].img}_front.webp</span>`;
    return `<button class="tc ${tm.id === pick ? 'on' : ''}" style="--c:${tm.color}" data-team="${tm.id}"><span class="lvb">Lv.${D.sledLv[tm.id]}</span><div class="crew">${crew}</div><b>${tm.name}</b><small>${tm.spec}</small></button>`;
  }));
  const sledOk = await hasImage(t.sled.img, 'side');
  const cost = upgradeCost(lv);
  body.innerHTML = `<div class="teams">${cards.join('')}</div>
   <div class="tdet" style="--team:${t.color}">
     <div><h3>${t.name}</h3><div class="who">${t.crew.map(c => `<span>${c.role} · ${c.name}</span>`).join('')}</div>
       <div class="perk">팀 특성 — ${t.perk}</div>
       <div class="bars" style="margin-top:12px">${[['속도', st.speed, (P.topSpeed * 3.6).toFixed(0) + ''], ['가속', st.accel, P.accel.toFixed(1)], ['핸들링', st.handling, P.handling.toFixed(2)]].map(([n, v, o]) => `<div class="bar"><span>${n}</span><i><b style="width:${v * 100}%"></b></i><output>${o}</output></div>`).join('')}</div>
       <p class="note">속도는 최고속도(km/h), 가속은 m/s², 핸들링은 조향 계수입니다.</p></div>
     <div><div class="sledimg">${sledOk ? `<img src="assets/views/${t.sled.img}_side.webp" alt="${t.sled.name}">` : `<span class="ph">썰매 이미지 등록 대기<br>assets/views/${t.sled.img}_side.webp<br>또는 GLB 모델</span>`}</div>
       <b>${t.sled.name}</b>
       <div class="lvrow"><span class="lvdots">${Array.from({ length: MAX_LV }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</span><b>Lv.${lv}</b></div>
       <div class="lvrow"><button class="gbtn" id="bUp" ${lv >= MAX_LV || D.gold < cost ? 'disabled' : ''}>${lv >= MAX_LV ? '최대 레벨' : `강화 · ${fmtN(cost)} 골드`}</button>
         <button class="bbtn" id="bPick" ${t.id === D.team ? 'disabled style="opacity:.5"' : ''}>${t.id === D.team ? '선택됨' : '이 팀으로 출전'}</button></div>
       <p class="note">강화 1레벨마다 속도·가속·핸들링 +2.5% (인게임 물리에 그대로 반영)</p></div>
   </div>`;
  body.querySelectorAll('[data-team]').forEach(b => b.onclick = () => { sound.click(); teamModal(body, b.dataset.team); });
  $('bUp').onclick = () => { if (D.gold < cost || lv >= MAX_LV) return; D.gold -= cost; D.sledLv[t.id]++; store.save(); sound.coin(); renderHud(); teamModal(body, t.id); };
  $('bPick').onclick = async () => { D.team = t.id; store.save(); renderHud(); sound.click(); close(); await buildShowcase(); };
}
// 2) 코스 도감
const SECINFO = {
  1: { diff: 3, desc: '스타디움 출구에서 꺾여 내려가는 30~40° 초고속 내리막. 점프대 2개의 착지가 관건.', hz: ['급경사', '대형 점프대', '코스 이탈'] },
  2: { diff: 3, desc: '좁은 연속 S자 코스. 트랙 위 전나무에 부딪히면 속도 0 + 1.5초 스턴.', hz: ['슬라럼', '전나무 충돌', '드리프트 필수'] },
  3: { diff: 4, desc: '노면 전체가 빙판(마찰 0.12). 고드름이 1초 예고 후 낙하. 상층 지름길 분기.', hz: ['빙판', '고드름 낙하', '빙벽 기둥', '지름길'] },
  4: { diff: 4, desc: '가장 높은 능선의 업다운. 가드레일이 없는 구간과 눈사태 레인.', hz: ['오르막', '낭떠러지', '눈사태'] },
  5: { diff: 4, desc: '시야 15~20m의 짙은 안개. 숨은 급커브 3곳은 화살표 표지판을 따라가세요.', hz: ['안개', '숨은 급커브', '바위'] },
  6: { diff: 5, desc: '바닥이 끊어진 단절 구간 3곳과 3초 뒤 무너지는 얼음 다리. 최고 난이도.', hz: ['크레바스', '단절 구간 점프', '붕괴 다리'] },
  7: { diff: 2, desc: '스타디움으로 돌아오는 마지막 직선. 연속 부스터 패드로 역전 가능.', hz: ['부스터 패드 연속', '몸싸움'] },
};
const SC = ['#ff4b2b', '#3e9a3a', '#2a8fd6', '#8c7bd6', '#8a96a3', '#1d6fa5', '#d69a00'];
function courseModal(body) {
  body.innerHTML = `<p class="note" style="margin:0 0 10px">총 ${(track.length / 1000).toFixed(1)} km · 7개 구간 · trackData.json 기준</p><div class="secs">${track.sectors.map(s => {
    const i = SECINFO[s.id], len = ((s.t1 - s.t0) * track.length / 1000).toFixed(2);
    return `<div class="sec" style="--c:${SC[s.id - 1]}"><span class="no">S${s.id}</span><div><h3>${s.name}<span class="diff">${[1, 2, 3, 4, 5].map(k => `<i class="${k <= i.diff ? 'on' : ''}"></i>`).join('')}</span></h3>
      <p>${i.desc}</p><div class="tags"><span>${len} km</span><span>${s.surface === 'ice' ? '빙판' : '설원'} · 마찰 ${data.surfaces[s.surface].friction}</span>${i.hz.map(h => `<span class="hz">${h}</span>`).join('')}${D.practiced.includes(s.id) ? '<span class="done">연습 완료</span>' : ''}</div></div>
      <button class="gbtn" data-practice="${s.id}">연습 주행</button></div>`;
  }).join('')}</div>`;
  body.querySelectorAll('[data-practice]').forEach(b => b.onclick = () => { close(); play('practice', +b.dataset.practice); });
}
// 3) 랭킹 & 도전과제
function rankModal(body, tab = 'rank') {
  const rows = mode => TEAMS.map(t => ({ t, time: D.best[mode + ':' + t.id] })).sort((a, b) => (a.time ?? 1e9) - (b.time ?? 1e9));
  const rk = mode => `<table class="rk"><tr><th>순위</th><th>팀</th><th>썰매 Lv</th><th>최고 기록</th></tr>${rows(mode).map((r, i) => `<tr class="${r.time ? '' : 'none'}"><td class="n">${r.time ? i + 1 : '-'}</td><td>${r.t.name}</td><td>Lv.${D.sledLv[r.t.id]}</td><td>${r.time ? fmtT(r.time) : '기록 없음'}</td></tr>`).join('')}</table>`;
  const chs = CHALLENGES.map(c => { const [cur, max] = c.prog(D), done = cur >= max, got = D.claimed.includes(c.id);
    return `<div class="ch"><div><b>${c.name}</b> <small>${c.desc}</small></div><button class="gbtn" data-claim="${c.id}" ${!done || got ? 'disabled' : ''}>${got ? '수령 완료' : `${fmtN(c.reward)} 골드`}</button><div class="pb"><i style="width:${Math.min(100, cur / max * 100)}%"></i></div></div>`; }).join('');
  body.innerHTML = `<div class="tabs" id="rkTabs"><button data-t="rank" class="${tab === 'rank' ? 'on' : ''}">팀별 최고 기록</button><button data-t="ch" class="${tab === 'ch' ? 'on' : ''}">도전과제</button></div>` +
    (tab === 'rank' ? `<h3 style="font-size:18px;margin:4px 0 8px">그랑프리</h3>${rk('gp')}<h3 style="font-size:18px;margin:16px 0 8px">타임어택</h3>${rk('time')}<p class="note">이 기기(localStorage)에 저장된 기록입니다.</p>` : chs);
  $('rkTabs').onclick = e => { const b = e.target.closest('button'); if (b) rankModal(body, b.dataset.t); };
  body.querySelectorAll('[data-claim]').forEach(b => b.onclick = () => { const c = CHALLENGES.find(x => x.id === b.dataset.claim); D.gold += c.reward; D.claimed.push(c.id); store.save(); sound.coin(); renderHud(); rankModal(body, 'ch'); });
}
// 4) 조작법 & 설정
function settingsModal(body) {
  const s = D.settings;
  body.innerHTML = `<div class="keys"><kbd>W / ↑</kbd><span>가속</span><kbd>S / ↓</kbd><span>브레이크 · 후진</span><kbd>A D / ← →</kbd><span>조향</span>
    <kbd>Space</kbd><span>점프 (조향 중 누르고 있으면 드리프트 → 부스터 게이지 충전)</span><kbd>Shift</kbd><span>막대사탕 부스터</span><kbd>R</kbd><span>마지막 체크포인트로 리스폰</span><kbd>Esc</kbd><span>일시정지</span></div>
    <div class="set">
      <label>사운드 <input type="checkbox" id="sSnd" ${s.sound ? 'checked' : ''}></label>
      <label>볼륨 <input type="range" id="sVol" min="0" max="1" step="0.05" value="${s.volume}"></label>
      <label>그래픽 품질 <select id="sQ"><option value="low">낮음</option><option value="mid">중간</option><option value="high">높음</option></select></label>
      <label>눈 파티클 <input type="checkbox" id="sSnow" ${s.snow ? 'checked' : ''}></label>
      <label>카메라 흔들림 <input type="checkbox" id="sShake" ${s.shake ? 'checked' : ''}></label>
    </div>
    <p class="note">물리 엔진: ${usingExternal() ? 'core_logic_blueprint.js 의 updateSledPhysics' : '내장 물리 (core_logic_blueprint.js 를 넣으면 자동 전환)'}</p>`;
  $('sQ').value = s.quality || defaultQuality();
  const save = () => { store.save(); S.resize(); renderHud(); };
  $('sSnd').onchange = e => { s.sound = e.target.checked; save(); };
  $('sVol').oninput = e => { s.volume = +e.target.value; save(); };
  // 그림자 방식(CSM/단일)·후처리 구성이 바뀌므로 저장 후 다시 불러옴
  $('sQ').onchange = e => { s.quality = e.target.value; store.save(); location.reload(); };
  $('sSnow').onchange = e => { s.snow = e.target.checked; save(); };
  $('sShake').onchange = e => { s.shake = e.target.checked; save(); };
}
function profileModal(body) {
  body.innerHTML = `<div class="set" style="margin-top:0"><label>닉네임 <input id="pnIn" maxlength="14" value="${D.nick.replace(/"/g, '&quot;')}" style="font:inherit;font-size:16px;padding:8px 12px;border-radius:10px;border:2px solid #d6e4ef;min-height:44px"></label>
    <div class="r"><span>레이스 / 우승</span><b>${D.stats.races} / ${D.stats.wins}</b></div><div class="r"><span>점프 / 부스터 패드 / 충돌</span><b>${D.stats.jumps} / ${D.stats.boostPads} / ${D.stats.crashes}</b></div></div>
    <div class="foot" style="padding:14px 0 0;justify-content:flex-end"><button class="gbtn" id="pnSave">저장</button></div>`;
  $('pnSave').onclick = () => { const v = $('pnIn').value.trim(); if (v) { D.nick = v; store.save(); renderHud(); } close(); };
}

// ---------- 경기 시작 ----------
let mode = 'lobby';
async function play(m = D.mode, sectorId) {
  if (mode !== 'lobby') return;
  mode = 'race'; sound.click(); document.body.classList.add('flying'); $('dragHint').classList.add('hide');
  S.controls.enabled = false; S.controls.autoRotate = false;
  if (S.view() === 'lobby') {
    await S.flyTo(new THREE.Vector3(-1.5, 4.5, 4.5), new THREE.Vector3(0.4, 1.2, 0), 0.7);
    await fade(true);
    S.setView('race');
    // 코스 쪽: 스타디움 위 하늘에서 출발선으로 내려가며 시작
    const g = track.startGrid()[0];
    S.cam.position.set(...track.toWorld(g.t - 70 / track.length, 0, 24)); S.controls.target.set(...track.toWorld(g.t + 30 / track.length, 0, 2)); S.cam.lookAt(S.controls.target);
    fade(false);
  }
  try { await race.start({ mode: m, teamId: D.team, sectorId }); }
  finally { document.body.classList.remove('flying'); }
}
async function backToLobby() {
  race.stop(); lobbyFog(); mode = 'lobby';
  S.controls.enabled = false;
  await fade(true);
  S.setView('lobby');
  S.cam.position.set(-6, 6, 18); S.controls.target.set(0.6, 1.4, 0); S.cam.lookAt(S.controls.target);
  fade(false);
  await lobbyCam(1.2);
  S.controls.enabled = true; S.controls.autoRotate = true; renderHud();
}
$('bPlay').onclick = () => play();
$('rLobby').onclick = backToLobby; $('pLobby').onclick = backToLobby;
$('rAgain').onclick = async () => { const st = race.state; const m = st.practice ? 'practice' : st.mode, sid = st.practice?.id; race.stop(); mode = 'lobby'; await play(m, sid); };
$('pRestart').onclick = async () => { const st = race.state; const m = st.practice ? 'practice' : st.mode, sid = st.practice?.id; race.stop(); mode = 'lobby'; await play(m, sid); };
$('pResume').onclick = () => race.pause(false);
$('bPause').onclick = () => race.pause(true);
S.controls.addEventListener('start', () => $('dragHint').classList.add('hide'));

// ---------- 루프 ----------
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000), time = now / 1000; last = now;
  if (mode === 'lobby') {
    for (const v of show) { if (v.bob) v.group.position.copy(v.base).add(new THREE.Vector3(0, 0.12 + Math.sin(time * 1.6) * 0.1, 0)); v.update(S.cam); }
  } else race.update(dt, time);
  S.frame(dt, time);
  requestAnimationFrame(loop);
}
await buildShowcase();
lobbyCam(); renderHud();
requestAnimationFrame(loop);
$('bPlay').disabled = false;
$('load').style.opacity = 0; setTimeout(() => $('load').remove(), 650);

// 외부에서 쓰도록 노출
window.Northpia = { S, track, race, store, TEAMS, play, backToLobby, commentary };
