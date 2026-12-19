// 팀·썰매 데이터 + 플레이어 저장 데이터(localStorage)
// 이미지: assets/views/<name>_{front,side,back,top}.webp  /  3D 모델: model 에 GLB 경로(있으면 이미지 대신 사용)
export const TEAMS = [
  { id: 'pororo', name: '뽀로로 & 크롱 팀', color: '#e8392b', spec: '밸런스 · 슈퍼점프',
    crew: [{ name: '뽀로로', role: '드라이버', img: 'pororo' }, { name: '크롱', role: '내비게이터', img: 'crong' }],
    sled: { img: 'sled_pororo', name: '레드 슈퍼 썰매', model: null },
    stats: { speed: 0.72, accel: 0.72, handling: 0.74 },
    mods: { jumpMul: 1.35 }, perk: '점프대·점프 높이 +35% (슈퍼점프)' },
  { id: 'tiger', name: '백호 팀', color: '#2a8fd6', spec: '최고속도 · 장애물 돌파',
    crew: [{ name: '백호', role: '드라이버', img: 'tiger' }],
    sled: { img: 'sled_tiger', name: '블루 로켓 썰매', model: null },
    stats: { speed: 0.92, accel: 0.6, handling: 0.62 },
    mods: { topMul: 1.08, stunMul: 0.5, smashKeep: 0.4 }, perk: '최고속도 +8%, 장애물 충돌 시 스턴 절반 · 속도 40% 유지' },
];
// 그랑프리 라이벌 AI (선택 불가, 시트에 있는 썰매 이미지 사용)
export const RIVALS = [
  { id: 'bear', name: '불곰 팀', color: '#7a5238', sled: { img: 'sled_bear', name: '다크 아머 썰매', model: null }, stats: { speed: 0.8, accel: 0.55, handling: 0.5 }, mods: {} },
  { id: 'rhino', name: '코뿔소 팀', color: '#46709e', sled: { img: 'sled_rhino', name: '스피커 아머 썰매', model: null }, stats: { speed: 0.7, accel: 0.62, handling: 0.58 }, mods: {} },
  { id: 'croc', name: '악어 팀', color: '#3e9a3a', sled: { img: 'sled_croc', name: '크로커 썰매', model: null }, stats: { speed: 0.76, accel: 0.7, handling: 0.6 }, mods: {} },
  { id: 'cat', name: '핑크 고양이 팀', color: '#e9649e', sled: { img: 'sled_cat', name: '핑크 호버 썰매', model: null }, stats: { speed: 0.66, accel: 0.8, handling: 0.75 }, mods: {} },
  { id: 'military', name: '밀리터리 팀', color: '#64743a', sled: { img: 'sled_military', name: '카모 트랙 썰매', model: null }, stats: { speed: 0.68, accel: 0.55, handling: 0.6 }, mods: {} },
];
export const teamById = id => TEAMS.find(t => t.id === id) || TEAMS[0];

// 썰매 레벨(1~10): 레벨당 속도·가속·핸들링 +2.5%
export const MAX_LV = 10;
export const lvMul = lv => 1 + 0.025 * (lv - 1);
export const upgradeCost = lv => Math.round(800 * Math.pow(lv, 1.4) / 100) * 100;

// 실제 물리에 들어가는 수치 (팀 스탯 × 레벨 × 팀 특성)
export function physicsParams(team, lv) {
  const m = lvMul(lv), md = team.mods;
  return {
    topSpeed: (46 + 18 * team.stats.speed) * m * (md.topMul || 1),   // m/s
    accel: (9 + 10 * team.stats.accel) * m * (md.accMul || 1),         // m/s²
    handling: (0.7 + 0.6 * team.stats.handling) * m,
    jumpMul: md.jumpMul || 1, stunMul: md.stunMul || 1, smashKeep: md.smashKeep || 0,
    boostDurMul: md.boostDurMul || 1, iceGrip: md.iceGrip || 1, fogMul: md.fogMul || 1,
  };
}
// 표시용 스탯(0~1)
export const shownStats = (team, lv) => ({
  speed: Math.min(1, team.stats.speed * lvMul(lv) * (team.mods.topMul || 1)),
  accel: Math.min(1, team.stats.accel * lvMul(lv) * (team.mods.accMul || 1)),
  handling: Math.min(1, team.stats.handling * lvMul(lv)),
});

// 이미지 존재 여부 캐시
const exists = {};
export function hasImage(name, view = 'front') {
  const k = name + '_' + view;
  if (!(k in exists)) exists[k] = new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = `assets/views/${k}.webp`; });
  return exists[k];
}

// ---------- 저장 데이터 ----------
const KEY = 'northpia_profile_v1';
const DEF = {
  nick: '뽀로로_라이더', level: 12, exp: 0.55, gold: 24500, gems: 450,
  team: 'pororo', mode: 'gp', sledLv: { pororo: 1, tiger: 1 },
  best: {}, practiced: [], claimed: [],
  stats: { races: 0, wins: 0, jumps: 0, boostPads: 0, crashes: 0 },
  settings: { sound: true, volume: 0.6, quality: null, snow: true, shake: true },   // quality null → 기기에 맞춰 자동(모바일 low, PC mid)
};
export const store = {
  data: structuredClone(DEF),
  load() { try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d) this.data = { ...structuredClone(DEF), ...d, settings: { ...DEF.settings, ...d.settings }, stats: { ...DEF.stats, ...d.stats }, sledLv: { ...DEF.sledLv, ...d.sledLv } }; } catch (e) {} return this.data; },
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (e) {} },
};

// 도전과제
export const CHALLENGES = [
  { id: 'c_first', name: '첫 완주', desc: '아무 모드나 1회 완주', reward: 1000, prog: d => [Math.min(1, d.stats.races), 1] },
  { id: 'c_win3', name: '그랑프리 3승', desc: '그랑프리 1위 3회', reward: 3000, prog: d => [Math.min(3, d.stats.wins), 3] },
  { id: 'c_jump50', name: '하늘을 나는 썰매', desc: '점프 50회 성공', reward: 1500, prog: d => [Math.min(50, d.stats.jumps), 50] },
  { id: 'c_pad30', name: '부스터 러버', desc: '부스터 패드 30회 밟기', reward: 1000, prog: d => [Math.min(30, d.stats.boostPads), 30] },
  { id: 'c_sub4', name: '4분의 벽', desc: '어느 팀이든 4:00 이내 완주', reward: 2500, prog: d => [Object.values(d.best).some(t => t < 240) ? 1 : 0, 1] },
  { id: 'c_practice', name: '코스 정복', desc: '7개 구간 연습 주행 모두 완료', reward: 2000, prog: d => [d.practiced.length, 7] },
];
