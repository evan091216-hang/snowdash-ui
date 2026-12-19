// 인게임 레이스: 그랑프리(4대) / 타임어택(혼자 1랩) / 연습 주행(한 구간)
import * as THREE from 'three';
import { TEAMS, RIVALS, teamById, physicsParams, store } from './teams.js';
import { createVisual } from './scene.js';
import { newSled, stepSled, makeHazards } from './physics.js';

const $ = id => document.getElementById(id);
const fmt = t => { t = Math.max(0, t); const m = Math.floor(t / 60), s = t % 60; return String(m).padStart(2, '0') + ':' + s.toFixed(2).padStart(5, '0'); };
const keys = {};
addEventListener('keydown', e => { keys[e.code] = true; if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code) && document.body.classList.contains('racing')) e.preventDefault(); });
addEventListener('keyup', e => { keys[e.code] = false; });

export function createRace(S, { commentary, sound, onExit }) {
  const track = S.track, L = track.length;
  let R = null; // 현재 레이스 상태

  async function start({ mode, teamId, sectorId }) {
    const d = store.data, team = teamById(teamId), lv = d.sledLv[team.id];
    const practice = mode === 'practice' ? track.sectors.find(s => s.id === sectorId) : null;
    const grid = track.startGrid();
    const startT = practice ? practice.t0 + 0.0015 : grid[0].t;
    const racers = [];
    const mk = async (tm, slot, ai) => {
      const t0 = practice ? startT : grid[slot].t, lat = practice ? 0 : grid[slot].lat;
      const vis = await createVisual(S, tm.sled.img, { height: 1.7, model: tm.sled.model, label: tm.sled.name, color: tm.color, kind: 'sled',
        riders: tm.crew?.length || 1, riderModel: tm.crew?.map(c => c.model || `models/${c.img}.glb`) });
      S.scene.add(S.adopt(vis.group));
      const r = { team: tm, ai, sled: newSled(track, t0, lat), vis, P: physicsParams(tm, ai ? 4 : lv), progress: 0, finish: null, best: null };
      r.sled.lap = !practice && t0 > 0.5 ? -1 : 0;   // 결승선 뒤 그리드에서 출발 → 선을 처음 넘을 때 0랩
      racers.push(r); return r;
    };
    const me = await mk(team, 0, false);
    if (mode === 'gp') { let k = 1; for (const tm of [...TEAMS, ...RIVALS]) if (tm.id !== team.id) { const r = await mk(tm, k++, true); r.aiTop = r.P.topSpeed * (0.86 + Math.random() * 0.08); r.aiPhase = Math.random() * 6; } }
    R = { mode, team, me, racers, practice, time: -1, started: false, hazards: makeHazards(track), lastRank: racers.length, done: false, startT, laps: 1, events: { jumps: 0, pads: 0, crashes: 0 } };
    document.body.classList.add('racing');
    $('hud').hidden = false; $('hudLap').textContent = practice ? `연습 · S${practice.id}` : mode === 'time' ? '타임어택' : '그랑프리';
    $('hudOf').textContent = '/' + racers.length;
    buildMinimap();
    // 카메라를 출발선 뒤로
    const cam = chasePose(me, 1);
    S.controls.enabled = false; S.controls.autoRotate = false;
    await S.flyTo(cam.pos, cam.look, 1.8);
    commentary.say('ready', null, { force: true });
    await countdown();
    R.started = true; R.time = 0;
    commentary.say('go', null, { force: true });
  }

  function chasePose(r, k = 1) {
    const s = r.sled, f = track.frameAt(s.t), back = track.toWorld(s.t - 9 / L, s.lat, 3.6 + s.h * 0.6);
    const look = track.toWorld(s.t + 14 / L, s.lat * 0.9, 1.4 + s.h * 0.5);
    return { pos: new THREE.Vector3(...back), look: new THREE.Vector3(...look), f };
  }

  function countdown() {
    return new Promise(res => {
      const seq = [['3', 'red'], ['2', 'yellow'], ['1', 'yellow'], ['GO!', 'blue']]; let i = 0;
      const step = () => {
        const [n, light] = seq[i]; S.T.setStartLight(light);
        const c = $('count'); c.textContent = n; c.classList.remove('go'); void c.offsetWidth; c.classList.add('go');
        sound.beep(n === 'GO!' ? 880 : 440, 0.15);
        if (++i < seq.length) setTimeout(step, 850); else setTimeout(() => { S.T.setStartLight(''); res(); }, 300);
      };
      step();
    });
  }

  function input() {
    const r = !!(keys.KeyR);
    const inp = {
      throttle: (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0),
      steer: (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0),
      jump: !!keys.Space && !input.space, drift: !!keys.Space, boost: !!(keys.ShiftLeft || keys.ShiftRight),
      respawn: r && !input.r,
    };
    input.space = !!keys.Space; input.r = r;
    // 터치 버튼
    for (const [k, v] of Object.entries(touch)) if (v) { if (k === 'up') inp.throttle = 1; if (k === 'left') inp.steer = -1; if (k === 'right') inp.steer = 1; if (k === 'boost') inp.boost = true; if (k === 'jump') { inp.jump = !touch._j; inp.drift = true; } }
    touch._j = touch.jump;
    return inp;
  }
  const touch = {};
  document.querySelectorAll('[data-touch]').forEach(b => {
    const k = b.dataset.touch, on = e => { e.preventDefault(); touch[k] = true; }, off = () => touch[k] = false;
    b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off);
  });

  function update(dt, time) {
    if (!R) return false;
    const { me, racers } = R;
    if (R.started && !R.done) {
      R.time += dt;
      const env = { track, hazards: R.hazards, time: R.time };
      // 플레이어
      env.params = me.P; env.sector = track.sectorAt(me.sled.t);
      stepSled(me.sled, R.paused ? {} : input(), R.paused ? 0 : dt, env);
      for (const e of me.sled.events) onEvent(e);
      // AI
      for (const r of racers) if (r.ai && r.finish == null) aiStep(r, dt);
      // 진행도·순위
      for (const r of racers) r.progress = r.finish != null ? 99 + (10 - r.finishRank) : r.sled.lap + wrapProg(r.sled.t);
      const ranked = [...racers].sort((a, b) => b.progress - a.progress);
      const myRank = ranked.indexOf(me) + 1;
      if (myRank < R.lastRank && R.time > 3) commentary.say(myRank === 1 ? 'lead' : 'overtake');
      R.lastRank = myRank;
      // 종료 조건
      if (R.practice) { if (wrapProg(me.sled.t) >= R.practice.t1 - R.startT + (R.practice.t1 === 1 ? -0.0005 : 0) || (R.practice.id === 7 && me.sled.lap >= 1)) finish(); }
      else if (me.sled.lap >= R.laps) finish();
      hud(myRank);
    }
    // 시각화 (+ 썰매 자국·눈가루)
    for (const r of racers) { placeVisual(r, time); if (R.started && !R.paused && S.fx) S.fx.racer(r, dt); }
    if (S.post) S.post.setSpeed(R.started ? Math.abs(me.sled.v) / (me.P.topSpeed * 1.15) : 0);
    // 카메라
    if (R.started && !S.isFlying()) {
      const p = chasePose(me);
      S.cam.position.lerp(p.pos, 1 - Math.pow(0.0008, dt)); S.controls.target.lerp(p.look, 1 - Math.pow(0.0005, dt)); S.cam.lookAt(S.controls.target);
      const sec = track.sectorAt(me.sled.t);
      const fov = 62 + sec.camera.fovAdd + (me.sled.boosting ? 8 : 0) + me.sled.v * 0.06;
      S.cam.fov += (fov - S.cam.fov) * Math.min(1, dt * 3); S.cam.updateProjectionMatrix();
      S.setShake((sec.camera.shake || 0) + (me.sled.boosting ? 0.06 : 0));
      // 섹터 안개 (fogMul 특성이 있으면 시야 보정)
      S.applySector(sec, { dt, fogMul: sec.key === 'mist_valley' ? me.P.fogMul : 1 });
      sound.engine(me.sled.v / me.P.topSpeed, me.sled.boosting);
    }
    return true;
  }

  function aiStep(r, dt) {
    const s = r.sled, sec = track.sectorAt(s.t);
    const target = Math.min(r.aiTop, sec.designSpeed * 1.25 + 10) * (0.95 + 0.05 * Math.sin(R.time * 0.4 + r.aiPhase));
    s.v += (target - s.v) * Math.min(1, dt * 0.6);
    s.t += s.v * dt / L; if (s.t >= 1) { s.t -= 1; s.lap++; }
    const w = track.frameAt(s.t).width;
    s.lat += ((Math.sin(R.time * 0.3 + r.aiPhase) * w * 0.25) - s.lat) * Math.min(1, dt);
    const g = track.groundAt(s.t, 0); s.h = g.kind === 'gap' ? 3 : Math.max(0, s.h - dt * 6);
    if (R.practice ? false : s.lap >= R.laps && r.finish == null) { r.finish = R.time; r.finishRank = R.racers.filter(x => x.finish != null).length + 1; }
  }

  const wrapProg = t => R.practice ? ((t - R.startT + 1) % 1) : t;

  function placeVisual(r, time) {
    const s = r.sled, f = track.frameAt(s.t);
    const bob = !R.started ? Math.sin(time * 2 + (r.ai ? 1 : 0)) * 0.05 : 0;
    const p = track.toWorld(s.t, s.lat, Math.max(0, s.h) + 0.02 + bob + (s.falling > 0 ? s.h : 0));
    r.vis.group.position.set(...p);
    r.vis.setHeading(new THREE.Vector3(...f.tan), new THREE.Vector3(...f.right));
    // 표시 전용 상태(게임 규칙과 무관): 대기 → 주행 → 부스터 환호 / 충돌 휘청 → 결승 후 우승·아쉬움
    if (r.vis.setState) {
      const done = r.finish != null || (R.done && r === R.me);
      const st = done ? (r.finishRank === 1 || (r === R.me && R.myFinalRank === 1) ? 'win' : 'lose')
        : !R.started ? 'idle' : s.stun > 0 ? 'crash' : s.boosting ? 'boost' : 'ride';
      r.vis.setState(st);
      r.vis.setInput(THREE.MathUtils.clamp(s.vl / 9, -1, 1), THREE.MathUtils.clamp(Math.abs(s.v) / (r.P.topSpeed || 60), 0, 1));
    }
    r.vis.update(S.cam);
    r.vis.group.visible = s.falling <= 0 || s.falling > 0.4;
  }

  function onEvent(e) {
    const st = store.data.stats;
    switch (e.type) {
      case 'sector': commentary.say('sector', e.sector.id, { force: true }); banner(e.sector); break;
      case 'jump': R.events.jumps++; st.jumps++; sound.beep(660, 0.08); break;
      case 'superJump': R.events.jumps++; st.jumps++; commentary.say('superJump'); sound.beep(990, 0.12); break;
      case 'land': if (e.big) commentary.say('bigLand'); else if (e.airTime > 0.5) commentary.say('jump', null, { cooldown: 6 }); break;
      case 'boostPad': R.events.pads++; st.boostPads++; commentary.say('boostPad', null, { cooldown: 8 }); sound.whoosh(); break;
      case 'crash': R.events.crashes++; st.crashes++; commentary.say(e.smash ? 'smash' : 'crash'); sound.thud(); if (e.what !== 'wall') warn(e.smash ? '돌파!' : '충돌!'); break;
      case 'fall': commentary.say('fall', null, { force: true }); warn('추락!'); break;
      case 'pickup': commentary.say('pickup', null, { cooldown: 10 }); break;
      case 'drain': commentary.say('drain'); break;
      case 'bridge': commentary.say('bridge', null, { cooldown: 10 }); break;
    }
  }

  // ---------- HUD ----------
  let mm = null;
  function buildMinimap() {
    const m = track.data.minimap, col = ['#ff4b2b', '#3e9a3a', '#2a8fd6', '#8c7bd6', '#8a96a3', '#1d6fa5', '#ffc83a'];
    $('mini').innerHTML = `<path d="${m.path}" fill="none" stroke="#0f2740" stroke-width="10" stroke-linejoin="round" opacity=".85"/>${m.sectors.map((d, i) => `<path d="${d}" fill="none" stroke="${col[i]}" stroke-width="3.5"/>`).join('')}` +
      R.racers.map((r, i) => `<circle id="md${i}" r="${r.ai ? 3.5 : 5.5}" fill="${r.team.color}" stroke="#fff" stroke-width="${r.ai ? 1.2 : 2}"/>`).join('');
    mm = m;
  }
  function hud(rank) {
    const s = R.me.sled, P = R.me.P;
    $('hudPos').textContent = rank;
    $('hudTime').textContent = fmt(R.time);
    $('hudSpd').textContent = Math.round(Math.abs(s.v) * 3.6);
    $('hudArc').setAttribute('stroke-dasharray', `${Math.min(100, Math.abs(s.v) / (P.topSpeed * 1.3) * 100)} 100`);
    $('hudArc').setAttribute('stroke', s.boosting ? '#ff4b2b' : '#ffc83a');
    $('hudBoost').style.width = (s.boost * 100) + '%';
    $('hudBoostPct').textContent = Math.round(s.boost * 100) + '%';
    $('hudSector').textContent = 'S' + s.sectorId;
    const surf = track.surfaceAt(s.t, s.lat).key;
    $('hudSurf').textContent = { snow: '설원', ice: '빙판', boost: '부스터', offroad: '코스 밖' }[surf];
    R.racers.forEach((r, i) => { const p = track.toWorld(r.sled.t, r.sled.lat), el = $('md' + i); if (el) { el.setAttribute('cx', 100 + (p[0] - mm.center[0]) * mm.scale); el.setAttribute('cy', 75 + (p[2] - mm.center[1]) * mm.scale); } });
    // 안개 구간 방향 화살표 / 점프 경고
    const sec = track.sectorAt(s.t), nt = sec.key === 'mist_valley' ? track.nextTurn(s.t, 55) : null;
    const gapAhead = track.featuresBetween(s.t, s.t + 45 / L, 'gap').length > 0;
    $('nav').textContent = gapAhead ? '점프 준비!' : nt ? (nt.dir === 'left' ? '◀◀ 좌회전' : '우회전 ▶▶') : '';
    $('nav').hidden = !(gapAhead || nt);
    $('stun').hidden = !(s.stun > 0);
  }
  function banner(sec) {
    const b = $('secBanner'); b.querySelector('small').textContent = `SECTOR ${sec.id}`; b.querySelector('b').textContent = sec.name;
    b.style.setProperty('--sc', ['#ff4b2b', '#3e9a3a', '#2a8fd6', '#8c7bd6', '#8a96a3', '#1d6fa5', '#ffc83a'][sec.id - 1]);
    b.classList.add('on'); clearTimeout(banner.t); banner.t = setTimeout(() => b.classList.remove('on'), 2400);
  }
  function warn(t) { const w = $('warn'); w.textContent = t; w.classList.remove('on'); void w.offsetWidth; w.classList.add('on'); }

  // ---------- 종료 ----------
  function finish() {
    if (R.done) return; R.done = true;
    const d = store.data, me = R.me; me.finish = R.time;
    const all = [...R.racers].map(r => ({ r, time: r === me ? R.time : r.finish ?? R.time + (1 - wrapProg(r.sled.t) + (R.laps - 1 - r.sled.lap)) * L / Math.max(20, r.sled.v) }));
    all.sort((a, b) => a.time - b.time);
    const rank = all.findIndex(x => x.r === me) + 1;
    R.myFinalRank = rank;
    let reward = 0, newBest = false;
    if (R.practice) {
      if (!d.practiced.includes(R.practice.id)) d.practiced.push(R.practice.id);
      reward = 200;
    } else {
      d.stats.races++; if (R.mode === 'gp' && rank === 1) d.stats.wins++;
      const key = R.mode + ':' + R.team.id;
      if (!d.best[key] || R.time < d.best[key]) { d.best[key] = R.time; newBest = true; }
      reward = R.mode === 'gp' ? [1500, 900, 600, 300][rank - 1] : 800;
      d.exp += 0.25; if (d.exp >= 1) { d.exp -= 1; d.level++; }
    }
    d.gold += reward; store.save();
    commentary.say(rank === 1 && R.mode === 'gp' ? 'win' : 'finish', null, { force: true });
    sound.engine(0, false);
    setTimeout(() => showResult({ rank, all, reward, newBest }), 1400);
  }
  function showResult({ rank, all, reward, newBest }) {
    const title = R.practice ? `S${R.practice.id} ${R.practice.name} 연습 완료` : R.mode === 'gp' ? (rank === 1 ? '우승!' : `${rank}위 완주`) : '타임어택 완주';
    $('resTitle').textContent = title;
    $('resBody').innerHTML = (R.practice || R.mode === 'time' ? `<p class="big">${fmt(R.time)}</p>` : '') +
      (R.mode === 'gp' && !R.practice ? `<table class="res">${all.map((x, i) => `<tr class="${x.r === R.me ? 'me' : ''}"><td>${i + 1}</td><td>${x.r.team.name}</td><td>${fmt(x.time)}</td></tr>`).join('')}</table>` : '') +
      `<p class="rw">골드 +${reward.toLocaleString('ko-KR')}${newBest ? ' · <b>최고 기록 갱신!</b>' : ''}</p>
       <p class="sm">점프 ${R.events.jumps} · 부스터 패드 ${R.events.pads} · 충돌 ${R.events.crashes}</p>`;
    $('ovResult').classList.add('on');
  }
  function stop() {
    if (!R) return;
    for (const r of R.racers) { S.scene.remove(r.vis.group); }
    R = null; S.fx?.clear(); S.post?.setSpeed(0); document.body.classList.remove('racing'); $('hud').hidden = true; $('ovResult').classList.remove('on'); $('ovPause').classList.remove('on');
    commentary.clear(); sound.engine(0, false); S.setShake(0);
  }
  function pause(on) { if (!R || !R.started || R.done) return; R.paused = on; $('ovPause').classList.toggle('on', on); }
  addEventListener('keydown', e => { if (e.code === 'Escape' && R && R.started && !R.done) pause(!R.paused); });

  return { start, update, stop, pause, get active() { return !!R; }, get state() { return R; } };
}
