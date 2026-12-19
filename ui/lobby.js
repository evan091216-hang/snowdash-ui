// 로비 · 멀티플레이 방 목록 · 대기실 · 로비 모달(프로필/랭킹/미션/상점/친구/우편)
// 서버가 붙기 전에는 아래 SAMPLE 데이터로 동작합니다. 서버 연동 시 GameUI.lobby.* 로 데이터를 넣고 GameUI.on(...) 이벤트를 받으세요.
{
const G = window.GameUI, TEAMS = G.teams, A = G.asset;
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtN = n => n.toLocaleString('ko-KR');
const fmtT = t => { const m = Math.floor(t / 60), s = t % 60; return String(m).padStart(2, '0') + ':' + s.toFixed(2).padStart(5, '0'); };

// ---------- 아이콘 (24×24 라인 아이콘) ----------
const P = {
  flag: 'M5 21V4m0 0h11l-2 4 2 4H5', users: 'M16 20v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8m13 9v-1a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  trophy: 'M8 21h8m-4-4v4M7 4h10v5a5 5 0 0 1-10 0V4M7 6H4a3 3 0 0 0 3 3m10-3h3a3 3 0 0 1-3 3', clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20m0-15v5l3 2',
  garage: 'M3 21V9l9-6 9 6v12M7 21v-7h10v7M7 17h10', cart: 'M3 4h2l2.4 11h11l2-8H6.3M9 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2m9 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2',
  medal: 'M8 3l2 6m6-6-2 6m-2 13a6 6 0 1 0 0-12 6 6 0 0 0 0 12m0-8 1 2 2 .3-1.5 1.4.4 2.1L12 18l-1.9 1 .4-2.1L9 15.3l2-.3z', list: 'M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01',
  friend: 'M15 20v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M8.5 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M19 8v6m3-3h-6', mail: 'M3 5h18v14H3zM3 6l9 7 9-7',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6m7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-2-1.2L14.5 3h-4l-.4 2.6a7.6 7.6 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 2 1.2l.4 2.6h4l.4-2.6a7.6 7.6 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2',
  snow: 'M12 2v20M4.9 7l14.2 10M4.9 17 19.1 7M9 4l3 2 3-2M9 20l3-2 3 2', gem: 'M6 3h12l4 6-10 12L2 9zM2 9h20M12 21 8 9l4-6 4 6z',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4', crown: 'M3 18h18M4 8l4 4 4-7 4 7 4-4-2 10H6z', send: 'M22 2 11 13M22 2l-7 20-4-9-9-4z',
  plus: 'M12 5v14M5 12h14', bolt: 'M13 2 4 14h7l-1 8 9-12h-7z', paint: 'M19 11V5H5v6h14M12 11v4m-2 0h4v6h-4z', spark: 'M12 3v4m0 10v4M3 12h4m10 0h4M6 6l2.5 2.5m7 7L18 18M6 18l2.5-2.5m7-7L18 6',
  door: 'M14 3H5v18h9M10 12h11m-3-3 3 3-3 3',
};
const I = (n, cls = 'ic') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[n]}"/></svg>`;

// ---------- 저장 데이터(프로필) ----------
const PROF_DEF = { nick: '눈썰매왕', level: 7, exp: 0.62, coins: 12850, gems: 340, races: 48, wins: 11, podiums: 23, claimed: [] };
let PROF = { ...PROF_DEF };
try { Object.assign(PROF, JSON.parse(localStorage.getItem('sgp_profile') || '{}')); } catch (e) {}
const saveProf = () => { try { localStorage.setItem('sgp_profile', JSON.stringify(PROF)); } catch (e) {} renderBar(); };

// ---------- 샘플 데이터 ----------
const tr = G.tracks;
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
let ROOMS = [
  { id: 1024, title: '노스피아 한 판 달려요', track: 0, laps: 1, max: 8, n: 5, lock: false, state: 'wait', items: true },
  { id: 1031, title: '초보만 오세요~', track: 1, laps: 3, max: 6, n: 2, lock: false, state: 'wait', items: true },
  { id: 1047, title: '고수방 (아이템 없음)', track: 3, laps: 3, max: 8, n: 8, lock: false, state: 'wait', items: false },
  { id: 1052, title: '친구랑 연습', track: 2, laps: 3, max: 4, n: 1, lock: true, state: 'wait', items: true },
  { id: 1066, title: '크레바스 점프 연습', track: 0, laps: 1, max: 8, n: 7, lock: false, state: 'play', items: true },
  { id: 1070, title: '얼음 호수 타임어택', track: 1, laps: 5, max: 8, n: 3, lock: false, state: 'wait', items: false },
  { id: 1088, title: '아무나 들어와요', track: 2, laps: 3, max: 8, n: 4, lock: false, state: 'wait', items: true },
  { id: 1093, title: '팀전 연습방', track: 0, laps: 1, max: 8, n: 6, lock: true, state: 'play', items: true },
];
const NICKS = ['얼음판질주', '눈보라라이더', '펭펭드리프트', '설원의바람', '스키날', '크레바스점퍼', '오로라', '썰매장인', '부스터중독', '눈송이', '빙하탐험가'];
const MISSIONS = {
  daily: [{ id: 'd1', name: '레이스 3회 완주', cur: 2, max: 3, reward: 300, cur2: 'coins' }, { id: 'd2', name: '부스터 패드 20회 밟기', cur: 20, max: 20, reward: 500, cur2: 'coins' }, { id: 'd3', name: '얼음동굴 지름길 통과', cur: 0, max: 1, reward: 20, cur2: 'gems' }],
  weekly: [{ id: 'w1', name: '노스피아 그랑프리 1위 3회', cur: 1, max: 3, reward: 60, cur2: 'gems' }, { id: 'w2', name: '크레바스 점프 50회 성공', cur: 31, max: 50, reward: 1500, cur2: 'coins' }, { id: 'w3', name: '친구와 레이스 5회', cur: 5, max: 5, reward: 1000, cur2: 'coins' }],
};
const SHOP = [
  { id: 's1', name: '오로라 부스터 이펙트', kind: '이펙트', price: 120, cur: 'gems', color: '#7a5cff', icon: 'spark' },
  { id: 's2', name: '골드 썰매 도색', kind: '도색', price: 8000, cur: 'coins', color: '#e0a91c', icon: 'paint' },
  { id: 's3', name: '번개 러너 날', kind: '파츠', price: 4500, cur: 'coins', color: '#2a8fd6', icon: 'bolt' },
  { id: 's4', name: '눈꽃 깃발 세트', kind: '꾸미기', price: 1200, cur: 'coins', color: '#5cc3f2', icon: 'flag' },
  { id: 's5', name: '시즌 패스', kind: '패스', price: 300, cur: 'gems', color: '#ff4b2b', icon: 'crown' },
  { id: 's6', name: '부스터 충전 x5', kind: '소모품', price: 900, cur: 'coins', color: '#f0841a', icon: 'bolt' },
];
const FRIENDS = NICKS.slice(0, 7).map((n, i) => ({ nick: n, team: i % TEAMS.length, level: rnd(3, 40), on: i % 3 !== 2 }));
const MAILS = [{ id: 'm1', title: '시즌 오픈 기념 선물', body: '노스피아 그랑프리 오픈! 크리스탈 50개를 받으세요.', reward: 50, cur: 'gems' }, { id: 'm2', title: '주간 랭킹 보상', body: '지난주 상위 30% 달성 보상입니다.', reward: 2000, cur: 'coins' }, { id: 'm3', title: '점검 보상', body: '점검으로 불편을 드려 죄송합니다.', reward: 1000, cur: 'coins' }];
const RANK = NICKS.slice(0, 10).map((n, i) => ({ nick: n, team: (i * 4) % TEAMS.length, time: 221.4 + i * 3.17 + Math.random() }));

// ---------- 화면 HTML 주입 ----------
document.body.insertAdjacentHTML('beforeend', `
<section id="lobby" class="screen snowbg">
  <div class="flakes"></div>
  <div class="lbar" id="lBar"></div>
  <div class="lmain">
    <div class="modes">
      <button class="mode big" style="--c:#ff4b2b" data-mode="quick"><em>추천</em><b>빠른 레이스</b><span>팀과 트랙을 골라 바로 출발</span>${I('flag')}</button>
      <button class="mode" style="--c:#2a8fd6" data-mode="multi"><b>멀티플레이</b><span>방을 만들거나 참가하기</span>${I('users')}</button>
      <button class="mode" style="--c:#d69a00" data-mode="cup"><b>그랑프리 컵</b><span>트랙 3개 연속 · 종합 순위</span>${I('trophy')}</button>
      <button class="mode" style="--c:#7a5cff" data-mode="time"><b>타임어택</b><span>혼자 달려 베스트 기록 도전</span>${I('clock')}</button>
    </div>
    <div class="lstage">
      <div class="podium"></div>
      <div class="lchar" id="lChar"></div>
      <div class="lsled" id="lSled"></div>
      <div class="lteam"><div><b id="lTeamName"></b> <small id="lSledName"></small></div><button class="btn" id="lChange">팀 변경</button></div>
    </div>
    <div class="side">
      <button class="event" id="lEvent"><b>노스피아 그랑프리 오픈</b><span>7개 구간을 달리는 시즌 트랙. 첫 완주 시 크리스탈 30개</span><svg class="trk" viewBox="0 0 200 150"></svg></button>
      <div class="card2"><h3>오늘의 미션 <small id="lMissionLeft"></small></h3><div id="lMissions"></div></div>
      <div class="samp">로비의 방·랭킹·상점 정보는 샘플 데이터입니다</div>
    </div>
  </div>
  <div class="dock">
    <button data-open="garage">${I('garage')}차고</button>
    <button data-open="shop">${I('cart')}상점</button>
    <button data-open="rank">${I('medal')}랭킹</button>
    <button data-open="missions">${I('list')}미션<span class="badge" id="bdMission" hidden></span></button>
    <button data-open="friends">${I('friend')}친구<span class="badge" id="bdFriend"></span></button>
    <button data-open="title">${I('door')}타이틀</button>
  </div>
</section>

<section id="rooms" class="screen">
  <div class="top"><button class="back" data-go="lobby" aria-label="뒤로">←</button><h2>멀티플레이</h2></div>
  <div class="rtools">
    <span class="seg" id="rFilter"><button data-f="all" class="on">전체</button><button data-f="wait">대기중</button><button data-f="open">입장 가능</button></span>
    <input id="rSearch" placeholder="방 제목 또는 번호 검색" aria-label="방 검색">
    <button class="btn alt sm" id="rRefresh">새로고침</button>
    <button class="btn alt sm" id="rQuick">빠른 입장</button>
    <button class="btn sm" id="rCreate">방 만들기</button>
  </div>
  <div class="rlist" id="rList"></div>
</section>

<section id="room" class="screen">
  <div class="top"><button class="back" id="roomLeave" aria-label="방 나가기">←</button><h2 id="roomTitle">대기실</h2></div>
  <div class="rwrap">
    <div class="slots" id="roomSlots"></div>
    <div class="rside">
      <div class="card2 rinfo"><h3 id="roomTrack"></h3><svg viewBox="0 0 200 150" id="roomMini"></svg><dl id="roomDl"></dl></div>
      <div class="card2 chat"><h3>채팅</h3><div class="chatlog" id="chatLog" aria-live="polite"></div>
        <form class="chatin" id="chatForm"><input id="chatIn" maxlength="80" placeholder="메시지 입력" aria-label="채팅 메시지" autocomplete="off"><button aria-label="보내기">${I('send')}</button></form></div>
      <div class="rbtns"><button class="btn alt" id="roomTeam">팀 변경</button><button class="btn" id="roomReady">준비</button></div>
    </div>
  </div>
</section>

<div class="ov" id="ovL"><div class="lmodal"><header><h2 id="lmTitle"></h2><button id="lmClose" aria-label="닫기">✕</button></header><div class="body" id="lmBody"></div><div class="foot" id="lmFoot"></div></div></div>
`);
document.querySelectorAll('#rooms [data-go]').forEach(b => b.onclick = () => G.show(b.dataset.go));

// ---------- 상단바 ----------
function renderBar() {
  const t = TEAMS[G.state.team];
  $('lBar').innerHTML = `
    <button class="prof" id="lProf"><span class="ava"><img src="${A(t.racers[0][1])}" alt=""></span><span><b>${esc(PROF.nick)}</b><span class="lv">Lv.${PROF.level}<span class="xp"><i style="width:${PROF.exp * 100}%"></i></span></span></span></button>
    <span class="sp"></span>
    <span class="cur" title="눈송이 코인">${I('snow')}${fmtN(PROF.coins)}<button data-open="shop" aria-label="코인 충전">+</button></span>
    <span class="cur" title="얼음 크리스탈">${I('gem')}${fmtN(PROF.gems)}<button data-open="shop" aria-label="크리스탈 충전">+</button></span>
    <button class="ibtn" data-open="mail" aria-label="우편함">${I('mail')}<span class="badge" id="bdMail" ${MAILS.length ? '' : 'hidden'}>${MAILS.length}</span></button>
    <button class="ibtn" id="lSet" aria-label="설정">${I('gear')}</button>`;
  $('lProf').onclick = () => open('profile');
  $('lSet').onclick = () => document.getElementById('bSettings').click();
}

// ---------- 로비 무대(선택 팀 360°) ----------
let stageTT = [];
function renderStage() {
  const t = TEAMS[G.state.team];
  document.documentElement.style.setProperty('--team', t.color);
  stageTT.forEach(x => x.destroy());
  $('lChar').innerHTML = t.racers.map(() => '<div class="ttb"></div>').join('');
  $('lSled').innerHTML = '<div class="ttb" style="height:100%"></div>';
  stageTT = [...[...$('lChar').children].map((el, k) => Turntable(el, G.turntableOptions(t.racers[k][1], t.racers[k][0], { hint: k === 0, speed: 20 }))),
    Turntable($('lSled').firstChild, G.turntableOptions(t.sled, t.sledName, { hint: false, speed: 16, start: 90 }))];
  $('lTeamName').textContent = t.name; $('lSledName').textContent = t.sledName;
  renderBar();
}
function renderMissions() {
  const all = [...MISSIONS.daily];
  $('lMissions').innerHTML = all.map(missionRow).join('');
  const left = all.filter(m => m.cur < m.max).length;
  $('lMissionLeft').textContent = left ? `${left}개 남음` : '모두 완료';
  const can = [...MISSIONS.daily, ...MISSIONS.weekly].filter(m => m.cur >= m.max && !PROF.claimed.includes(m.id)).length;
  $('bdMission').hidden = !can; $('bdMission').textContent = can;
  $('bdFriend').textContent = FRIENDS.filter(f => f.on).length;
}
const curIcon = c => c === 'gems' ? I('gem') : I('snow');
const missionRow = m => {
  const done = m.cur >= m.max, got = PROF.claimed.includes(m.id);
  return `<div class="ms ${done ? 'done' : ''}"><b>${esc(m.name)}</b>${done ? `<button class="claim" data-claim="${m.id}" ${got ? 'disabled' : ''}>${got ? '받음' : '보상 받기'}</button>` : `<span>${m.cur}/${m.max}</span>`}<div class="pb"><i style="width:${Math.min(100, m.cur / m.max * 100)}%"></i></div></div>`;
};
document.addEventListener('click', e => {
  const c = e.target.closest('[data-claim]'); if (!c) return;
  const m = [...MISSIONS.daily, ...MISSIONS.weekly].find(x => x.id === c.dataset.claim);
  if (!m || PROF.claimed.includes(m.id)) return;
  PROF.claimed.push(m.id); PROF[m.cur2] += m.reward; saveProf(); renderMissions();
  if ($('ovL').classList.contains('on') && curModal === 'missions') open('missions');
  G.emit('lobby:claim', m);
});
{ const t = tr[0]; $('lEvent').querySelector('svg').innerHTML = `<path d="${t.path}" fill="none" stroke="#fff" stroke-width="5" stroke-linejoin="round" opacity=".9"/>`; }
$('lEvent').onclick = () => { G.selectTrack(0); G.setMode('quick'); G.show('select'); };

// 모드 버튼
document.querySelectorAll('#lobby [data-mode]').forEach(b => b.onclick = () => {
  const m = b.dataset.mode; G.setMode(m); G.emit('lobby:mode', m);
  if (m === 'multi') { renderRooms(); G.show('rooms'); return; }
  if (m === 'cup') { G.setLaps(1); }
  if (m === 'time') { G.setLaps(3); }
  G.show('select');
});
$('lChange').onclick = () => G.show('select');
document.addEventListener('click', e => {
  const b = e.target.closest('[data-open]'); if (!b) return;
  const k = b.dataset.open;
  if (k === 'garage') return G.show('select');
  if (k === 'title') return G.show('title');
  open(k);
});

// ---------- 로비 모달 ----------
let curModal = null;
function open(kind) {
  curModal = kind; const body = $('lmBody'), foot = $('lmFoot'); foot.innerHTML = '';
  const titles = { profile: '프로필', rank: '랭킹', missions: '미션', shop: '상점', friends: '친구', mail: '우편함', create: '방 만들기' };
  $('lmTitle').textContent = titles[kind];
  if (kind === 'profile') {
    const t = TEAMS[G.state.team];
    body.innerHTML = `<div class="pstats"><div><b>${PROF.races}</b><span>레이스</span></div><div><b>${PROF.wins}</b><span>우승</span></div><div><b>${PROF.podiums}</b><span>시상대</span></div></div>
      <label class="field">닉네임<input id="pNick" maxlength="12" value="${esc(PROF.nick)}"></label>
      <div class="field">대표 팀<span style="font-weight:900">${esc(t.name)} · ${esc(t.sledName)}</span></div>`;
    foot.innerHTML = '<button class="btn" id="pSave">저장</button>';
    $('pSave').onclick = () => { const v = $('pNick').value.trim(); if (v) { PROF.nick = v; saveProf(); G.emit('lobby:profile', { ...PROF }); } close(); };
  }
  if (kind === 'rank') {
    const me = { nick: PROF.nick, team: G.state.team, time: 236.8, me: true };
    const list = [...RANK, me].sort((a, b) => a.time - b.time);
    body.innerHTML = `<div class="tabs seg" style="margin-bottom:12px"><button class="on">노스피아 그랑프리</button><button disabled>친구</button></div>` +
      list.map((r, i) => `<div class="rank ${r.me ? 'me' : ''}"><span class="n">${i + 1}</span><img src="${A(TEAMS[r.team].racers[0][1])}" alt=""><div><b>${esc(r.nick)}</b><small>${esc(TEAMS[r.team].name)}</small></div><span class="t">${fmtT(r.time)}</span></div>`).join('');
  }
  if (kind === 'missions') {
    body.innerHTML = `<h3 style="font-size:20px;margin-bottom:6px">일일 미션</h3>${MISSIONS.daily.map(missionRow).join('')}<h3 style="font-size:20px;margin:16px 0 6px">주간 미션</h3>${MISSIONS.weekly.map(missionRow).join('')}`;
  }
  if (kind === 'shop') {
    body.innerHTML = `<div class="shop">${SHOP.map(s => `<div class="item2"><div class="sw" style="background:${s.color}">${I(s.icon)}</div><b>${esc(s.name)}</b><small>${esc(s.kind)}</small><button data-buy="${s.id}" ${PROF[s.cur] < s.price ? 'disabled' : ''}>${curIcon(s.cur)}${fmtN(s.price)}</button></div>`).join('')}</div>`;
    body.onclick = e => { const b = e.target.closest('[data-buy]'); if (!b) return; const s = SHOP.find(x => x.id === b.dataset.buy); if (PROF[s.cur] < s.price) return; PROF[s.cur] -= s.price; saveProf(); G.emit('lobby:buy', s); b.textContent = '구매 완료'; b.disabled = true; };
  } else body.onclick = null;
  if (kind === 'friends') {
    body.innerHTML = FRIENDS.map((f, i) => `<div class="fr"><span class="ava" style="background:${TEAMS[f.team].color}"><img src="${A(TEAMS[f.team].racers[0][1])}" alt=""></span><div><b>${esc(f.nick)}</b><small><i class="${f.on ? 'on' : ''}"></i>${f.on ? '온라인' : '오프라인'} · Lv.${f.level}</small></div><button data-inv="${i}" ${f.on ? '' : 'disabled'}>초대</button></div>`).join('');
    body.onclick = e => { const b = e.target.closest('[data-inv]'); if (!b) return; b.textContent = '초대함'; b.disabled = true; G.emit('lobby:invite', FRIENDS[+b.dataset.inv]); };
  }
  if (kind === 'mail') {
    body.innerHTML = MAILS.length ? MAILS.map(m => `<div class="mail"><b>${esc(m.title)}</b><small>${esc(m.body)}</small><button class="claim" data-mail="${m.id}">${curIcon(m.cur).replace('class="ic"', 'class="ic" style="width:14px;height:14px;vertical-align:-2px"')} ${fmtN(m.reward)} 받기</button></div>`).join('') : '<p style="text-align:center;opacity:.6">받은 우편이 없습니다</p>';
    body.onclick = e => { const b = e.target.closest('[data-mail]'); if (!b) return; const i = MAILS.findIndex(x => x.id === b.dataset.mail); const m = MAILS.splice(i, 1)[0]; PROF[m.cur] += m.reward; saveProf(); G.emit('lobby:mail', m); open('mail'); };
  }
  if (kind === 'create') {
    body.innerHTML = `<label class="field">방 제목<input id="cTitle" maxlength="24" value="${esc(PROF.nick)}님의 방"></label>
      <label class="field">트랙<select id="cTrack">${tr.map((t, i) => `<option value="${i}">${esc(t.name)}</option>`).join('')}</select></label>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><label class="field">랩 수<select id="cLaps"><option>1</option><option selected>3</option><option>5</option></select></label>
      <label class="field">최대 인원<select id="cMax"><option>2</option><option>4</option><option>6</option><option selected>8</option></select></label></div>
      <div class="tog"><label for="cItems">아이템 사용</label><input type="checkbox" id="cItems" checked></div>
      <div class="tog"><label for="cLock">비공개 방</label><input type="checkbox" id="cLock"></div>`;
    foot.innerHTML = '<button class="btn alt" id="cCancel">취소</button><button class="btn" id="cOk">만들기</button>';
    $('cCancel').onclick = close;
    $('cOk').onclick = () => {
      const r = { id: 2000 + rnd(0, 999), title: $('cTitle').value.trim() || '새 방', track: +$('cTrack').value, laps: +$('cLaps').value, max: +$('cMax').value, n: 1, lock: $('cLock').checked, state: 'wait', items: $('cItems').checked, host: true };
      ROOMS.unshift(r); G.emit('room:create', r); close(); enterRoom(r, true);
    };
  }
  $('ovL').classList.add('on');
}
function close() { $('ovL').classList.remove('on'); curModal = null; }
$('lmClose').onclick = close;
$('ovL').addEventListener('click', e => { if (e.target.id === 'ovL') close(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && $('ovL').classList.contains('on')) close(); });

// ---------- 방 목록 ----------
let filter = 'all';
function miniPath(i, sw = 9) { const t = tr[i]; return `<path d="${t.path}" fill="none" stroke="#0f2740" stroke-width="${sw}" stroke-linejoin="round"/>`; }
function renderRooms() {
  const q = $('rSearch').value.trim();
  const list = ROOMS.filter(r => (filter === 'all' || (filter === 'wait' && r.state === 'wait') || (filter === 'open' && r.state === 'wait' && r.n < r.max && !r.lock)) && (!q || r.title.includes(q) || String(r.id).includes(q)));
  $('rList').innerHTML = list.map(r => {
    const full = r.n >= r.max, cls = r.state === 'play' ? 'playing' : full ? 'full' : '';
    return `<button class="room ${cls}" data-room="${r.id}"><svg viewBox="0 0 200 150">${miniPath(r.track)}</svg><div><span class="no">No.${r.id}</span><b>${r.lock ? I('lock') : ''}${esc(r.title)}</b>
      <div class="rm"><span class="st">${r.state === 'play' ? '진행중' : full ? '만원' : '대기중'}</span><span>${esc(tr[r.track].name)}</span><span>${r.laps}랩</span><span>${r.n}/${r.max}명</span>${r.items ? '' : '<span>아이템 없음</span>'}</div></div></button>`;
  }).join('') || '<p style="grid-column:1/-1;text-align:center;opacity:.6">조건에 맞는 방이 없습니다</p>';
}
$('rFilter').onclick = e => { const b = e.target.closest('button'); if (!b) return; filter = b.dataset.f; $('rFilter').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); renderRooms(); };
$('rSearch').oninput = renderRooms;
$('rRefresh').onclick = () => { ROOMS.forEach(r => { if (!r.host) { r.n = Math.max(1, Math.min(r.max, r.n + rnd(-1, 1))); if (Math.random() < 0.2) r.state = r.state === 'play' ? 'wait' : 'play'; } }); G.emit('room:refresh'); renderRooms(); };
$('rQuick').onclick = () => { const r = ROOMS.find(x => x.state === 'wait' && x.n < x.max && !x.lock); if (r) enterRoom(r, false); };
$('rCreate').onclick = () => open('create');
$('rList').onclick = e => {
  const b = e.target.closest('[data-room]'); if (!b) return; const r = ROOMS.find(x => x.id === +b.dataset.room);
  if (r.state === 'play' || r.n >= r.max) { b.animate([{ transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' }, { transform: 'none' }], 200); return; }
  enterRoom(r, false);
};

// ---------- 대기실 ----------
let room = null, players = [], botTimers = [], meReady = false, slotTT = null;
function enterRoom(r, host) {
  room = { ...r, host }; meReady = false;
  const me = { me: true, nick: PROF.nick, team: G.state.team, level: PROF.level, ready: false, host };
  players = [me];
  // 이미 들어와 있는 다른 플레이어(샘플)
  const others = (host ? 0 : r.n) ; const used = new Set([me.nick]);
  for (let i = 0; i < others && players.length < r.max; i++) players.push(bot(used, i === 0 && !host));
  $('roomTitle').textContent = `No.${r.id} ${r.title}`;
  $('chatLog').innerHTML = ''; sys(`${PROF.nick}님이 입장했습니다.`);
  G.emit(host ? 'room:host' : 'room:join', room);
  G.state && (G.setMode('multi'));
  renderRoom(); G.show('room');
  // 데모: 다른 플레이어가 들어오고 준비함
  clearBots();
  if (!window.__engineRooms) {
    botTimers.push(setInterval(() => {
      if (players.length < room.max && Math.random() < 0.35) { const b = bot(new Set(players.map(p => p.nick))); players.push(b); sys(`${b.nick}님이 입장했습니다.`); renderRoom(); }
      const nr = players.filter(p => !p.me && !p.ready); if (nr.length && Math.random() < 0.5) { nr[0].ready = true; renderRoom(); }
      if (Math.random() < 0.18 && players.length > 1) { const p = players[1 + rnd(0, players.length - 2)]; chat(p.nick, ['안녕하세요!', '준비 완료~', '크레바스 조심하세요 ㅋㅋ', '한 판 더 해요', '부스터 아껴야지', '좋은 레이스!'][rnd(0, 5)]); }
    }, 1500));
  }
}
function bot(used, host = false) {
  let n; do n = NICKS[rnd(0, NICKS.length - 1)]; while (used.has(n)); used.add(n);
  return { nick: n, team: rnd(0, TEAMS.length - 1), level: rnd(2, 45), ready: Math.random() < 0.4, host };
}
function clearBots() { botTimers.forEach(clearInterval); botTimers = []; }
function renderRoom() {
  const t = tr[room.track], me = players[0];
  slotTT?.destroy(); slotTT = null;
  const slots = [];
  for (let i = 0; i < 8; i++) {
    const p = players[i];
    if (i >= room.max) slots.push('<div class="slot closed">닫힌 자리</div>');
    else if (!p) slots.push('<div class="slot empty">빈 자리</div>');
    else {
      const team = TEAMS[p.team];
      slots.push(`<div class="slot ${p.me ? 'me' : ''}" style="--team:${team.color}">${p.host ? `<span class="host" title="방장">${I('crown')}</span>` : ''}${me.host && !p.me ? `<button class="kick" data-kick="${i}" aria-label="${esc(p.nick)} 내보내기">✕</button>` : ''}
        <div class="pic">${p.me ? '<div class="ttb" id="meTT"></div>' : `<img src="${A(team.racers[0][1])}" alt="">`}</div>
        <b>${esc(p.nick)}</b><small>Lv.${p.level} · ${esc(team.name)}</small>
        <span class="rd ${p.ready || p.host ? 'on' : ''}">${p.host ? '방장' : p.ready ? '준비 완료' : '대기'}</span></div>`);
    }
  }
  $('roomSlots').innerHTML = slots.join('');
  const myTeam = TEAMS[me.team];
  const el = document.getElementById('meTT');
  if (el) slotTT = Turntable(el, G.turntableOptions(myTeam.racers[0][1], myTeam.racers[0][0], { hint: false, speed: 30 }));
  $('roomTrack').textContent = t.name;
  $('roomMini').innerHTML = miniPath(room.track, 11);
  $('roomDl').innerHTML = `<dt>랩</dt><dd>${room.laps}랩</dd><dt>인원</dt><dd>${players.length}/${room.max}</dd><dt>아이템</dt><dd>${room.items ? '사용' : '없음'}</dd><dt>공개</dt><dd>${room.lock ? '비공개' : '공개'}</dd>`;
  const others = players.filter(p => !p.me), allReady = others.length > 0 && others.every(p => p.ready || p.host);
  const btn = $('roomReady');
  if (me.host) { btn.textContent = allReady ? '게임 시작' : `시작 (${others.filter(p => p.ready).length}/${others.length} 준비)`; btn.disabled = !allReady; }
  else { btn.textContent = meReady ? '준비 취소' : '준비'; btn.disabled = false; btn.classList.toggle('alt', meReady); }
}
$('roomSlots').onclick = e => { const b = e.target.closest('[data-kick]'); if (!b) return; const p = players.splice(+b.dataset.kick, 1)[0]; sys(`${p.nick}님을 내보냈습니다.`); G.emit('room:kick', p); renderRoom(); };
$('roomReady').onclick = () => {
  const me = players[0];
  if (me.host) { startRoom(); return; }
  meReady = !meReady; me.ready = meReady; G.emit('room:ready', meReady); renderRoom();
  // 데모: 내가 준비하면 방장이 곧 시작
  if (meReady && !window.__engineRooms) setTimeout(() => { if (meReady && G.state.screen === 'room' && players.filter(p => !p.me && !p.host).every(p => p.ready)) { sys('방장이 게임을 시작합니다.'); setTimeout(startRoom, 900); } }, 2500);
};
function startRoom() {
  clearBots(); slotTT?.destroy(); slotTT = null;
  G.selectTrack(room.track); G.setLaps(room.laps); G.setMode('multi');
  G.emit('room:start', { room, players });
  G.startRace();
}
$('roomTeam').onclick = () => { G.show('select'); returnToRoom = true; };
let returnToRoom = false;
$('roomLeave').onclick = () => { clearBots(); slotTT?.destroy(); slotTT = null; G.emit('room:leave', room); room = null; renderRooms(); G.show('rooms'); };
function sys(text) { const p = document.createElement('p'); p.className = 'sys'; p.textContent = text; $('chatLog').appendChild(p); $('chatLog').scrollTop = 1e9; }
function chat(nick, text) { const p = document.createElement('p'); p.innerHTML = `<b>${esc(nick)}</b>`; p.append(document.createTextNode(text)); $('chatLog').appendChild(p); $('chatLog').scrollTop = 1e9; }
$('chatForm').onsubmit = e => { e.preventDefault(); const v = $('chatIn').value.trim(); if (!v) return; chat(PROF.nick, v); $('chatIn').value = ''; G.emit('chat:send', { room: room?.id, text: v }); };

// ---------- 화면 전환 연동 ----------
G.on('screen', id => {
  if (id === 'lobby') { renderStage(); renderMissions(); }
  else if (stageTT.length && id !== 'lobby') { stageTT.forEach(x => x.destroy()); stageTT = []; }
});
G.on('team', t => {
  if (room && players[0]) { players[0].team = TEAMS.indexOf(t); }
});
// 팀 선택에서 "트랙 선택" 대신 대기실로 돌아가기
const toTrack = document.getElementById('bToTrack');
toTrack.addEventListener('click', e => { if (returnToRoom && room) { e.stopImmediatePropagation(); returnToRoom = false; renderRoom(); G.show('room'); } }, true);
G.on('results', rows => {
  const me = rows.find(r => r.id === TEAMS[G.state.team].id); if (!me) return;
  PROF.races++; if (me.rank === 1) PROF.wins++; if (me.rank <= 3) PROF.podiums++;
  PROF.coins += [500, 300, 200][me.rank - 1] || 100; PROF.exp += 0.18; if (PROF.exp >= 1) { PROF.exp -= 1; PROF.level++; }
  MISSIONS.daily[0].cur = Math.min(MISSIONS.daily[0].max, MISSIONS.daily[0].cur + 1);
  saveProf();
});

// ---------- 서버 연동 API ----------
G.lobby = {
  setProfile(p) { Object.assign(PROF, p); saveProf(); },
  setRooms(list) { ROOMS = list; if (G.state.screen === 'rooms') renderRooms(); },
  setRoomPlayers(list) { if (!room) return; players = list; renderRoom(); },
  addChat(nick, text) { nick ? chat(nick, text) : sys(text); },
  setMissions(m) { Object.assign(MISSIONS, m); renderMissions(); },
  enterRoom, open,
  // 서버가 방을 관리하면 true 로 두어 데모 봇을 끕니다
  set serverMode(v) { window.__engineRooms = !!v; },
};
}
