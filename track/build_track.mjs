// 노스피아 트랙 데이터 생성기 (TRACK_SPEC.md 기반)
// 실행: node track/build_track.mjs  →  track/trackData.json, track/trackData.js 생성
// 모든 단위는 미터(m), Y축이 위쪽. 트랙 진행률 t는 호 길이 기준(0~1).
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = dirname(fileURLToPath(import.meta.url));
const TARGET_LEN = 9000;          // 400km × 1/44 ≈ 9.1km
const CP_SPACING = 30;            // 제어점 간격
const SEED = 20261219;

// ---------- 유틸 ----------
let rs = SEED;
const rnd = () => ((rs = (rs * 1664525 + 1013904223) >>> 0) / 4294967296);
const rr = (a, b) => a + (b - a) * rnd();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const win = u => Math.sin(Math.PI * clamp(u, 0, 1)) ** 2;   // 구간 경계에서 0이 되는 창 함수
const r2 = v => Math.round(v * 100) / 100;
const r4 = v => Math.round(v * 10000) / 10000;

// ---------- 섹터 정의 (스펙 4-2의 t 구간) ----------
const SECTORS = [
  { id: 1, key: 'steep_drop', name: '스타디움 출발 & 급경사', en: 'The Steep Drop', t0: 0.00, t1: 0.15,
    surface: 'snow', walls: 'both', designSpeed: 60,
    fog: { color: '#dceefa', near: 250, far: 2200 }, bgm: 'bgm_start_rush',
    camera: { fovAdd: 12, speedLines: true, shake: 0.1 },
    env: ['snowWalls', 'speedLines'],
    rules: { rampMinSpeed: 30, landingMaxAngleDeg: 25, offCourse: 'eliminate_early' } },
  { id: 2, key: 'fir_forest', name: '전나무 숲 슬라럼', en: 'Fir Forest Slalom', t0: 0.15, t1: 0.30,
    surface: 'snow', walls: 'none', designSpeed: 26,
    fog: { color: '#e6f2ea', near: 180, far: 1400 }, bgm: 'bgm_forest',
    camera: { fovAdd: 0, speedLines: false, shake: 0 },
    env: ['firTrees', 'godRays', 'branchSnowFall'],
    rules: { treeHit: { speedTo: 0, stunSec: 1.5 } } },
  { id: 3, key: 'ice_cavern', name: '고대 얼음동굴', en: 'Ancient Ice Cavern', t0: 0.30, t1: 0.48,
    surface: 'ice', walls: 'both', designSpeed: 30,
    fog: { color: '#6fb6e0', near: 60, far: 600 }, bgm: 'bgm_cave', audioFilter: 'echo_cave',
    camera: { fovAdd: -4, speedLines: false, shake: 0 },
    env: ['iceWallFresnel', 'crystalLights', 'caveCeiling'],
    rules: { icicleWarnSec: 1.0, icicleTriggerDist: 35, icicleHit: { speedMul: 0.3, stunSec: 1.0 } } },
  { id: 4, key: 'alpine_ridge', name: '설산 능선', en: 'Alpine Mountain Ridge', t0: 0.48, t1: 0.65,
    surface: 'snow', walls: 'partial', designSpeed: 32,
    fog: { color: '#e9eef3', near: 120, far: 900 }, bgm: 'bgm_mountain',
    camera: { fovAdd: 4, speedLines: false, shake: 0.05 },
    env: ['blizzardLight', 'skyboxPeaks', 'cliffs'],
    rules: { fallPenaltySec: 3.0, respawn: 'last_checkpoint', avalanche: { periodSec: 6, ballRadius: 2.5, ballSpeed: 18 } } },
  { id: 5, key: 'mist_valley', name: '안개 골짜기', en: 'The Mist Valley', t0: 0.65, t1: 0.80,
    surface: 'snow', walls: 'none', designSpeed: 30,
    fog: { color: '#c9cfd4', near: 2, far: 20 }, bgm: 'bgm_mist',
    camera: { fovAdd: -6, speedLines: false, shake: 0 },
    env: ['volumetricFog'],
    rules: { visibility: 18, minimapNoise: 0.6, navArrowLookahead: 60 } },
  { id: 6, key: 'crevasse', name: '크레바스 협곡', en: 'Crevasse Abyss', t0: 0.80, t1: 0.93,
    surface: 'snow', walls: 'none', designSpeed: 38,
    fog: { color: '#8fc4e6', near: 150, far: 1200 }, bgm: 'bgm_crevasse',
    camera: { fovAdd: 6, speedLines: true, shake: 0.35 },
    env: ['abyss', 'glacierCrossSection', 'earthquakeShake'],
    rules: { gapRequires: ['boostJump', 'grapple'], bridgeCollapseSec: 3.0, fallPenaltySec: 3.0 } },
  { id: 7, key: 'final_sprint', name: '스타디움 피니시', en: 'Stadium Final Sprint', t0: 0.93, t1: 1.00,
    surface: 'snow', walls: 'both', designSpeed: 45,
    fog: { color: '#dceefa', near: 300, far: 2500 }, bgm: 'bgm_final',
    camera: { fovAdd: 8, speedLines: true, shake: 0.05 },
    env: ['crowdRoar', 'finishArch', 'fireworks'],
    rules: { sideHit: { durabilityLoss: 8, runnerBreakAt: 0 } } },
];
const sectorAt = f => SECTORS.find(s => f >= s.t0 && f < s.t1) || SECTORS[6];

// ---------- 1. 기본 폐곡선 (위에서 본 모양) ----------
function baseCurve(scale) {
  const N = 4000, pts = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    pts.push([
      scale * (1450 * Math.cos(a) + 300 * Math.cos(2 * a) + 60 * Math.cos(4 * a)),
      scale * (950 * Math.sin(a) - 200 * Math.sin(2 * a) + 120 * Math.sin(3 * a)),
    ]);
  }
  return pts;
}
function arcResample(pts, step) {          // 닫힌 2D 폴리라인을 일정 간격으로 재샘플
  const n = pts.length, cum = [0];
  for (let i = 1; i <= n; i++) { const a = pts[i - 1], b = pts[i % n]; cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const L = cum[n], m = Math.round(L / step), out = []; let j = 0;
  for (let k = 0; k < m; k++) {
    const s = (k / m) * L; while (cum[j + 1] < s) j++;
    const a = pts[j], b = pts[(j + 1) % n], u = (s - cum[j]) / (cum[j + 1] - cum[j]);
    out.push([lerp(a[0], b[0], u), lerp(a[1], b[1], u)]);
  }
  return { pts: out, L };
}

// ---------- 2. 섹터별 횡방향 오프셋 (슬라럼, 숨은 급커브 등) ----------
function lateralOffset(f) {
  const s = sectorAt(f), u = (f - s.t0) / (s.t1 - s.t0);
  switch (s.key) {
    case 'steep_drop':  // 스타디움을 빠져나와 직각에 가깝게 꺾이는 출구
      return 55 * win((u - 0.05) / 0.25) * (u < 0.3 ? 1 : 0);
    case 'fir_forest':  // 연속 S자: 파장 ~170m, 진폭 22m → 코너 반경 ~35m
      return 22 * Math.sin(2 * Math.PI * 8 * u) * win(u);
    case 'ice_cavern':  // 본선은 우회(안전길), 지름길은 직선(아래 branches)
      return (u > 0.33 && u < 0.67 ? 38 * win((u - 0.33) / 0.34) : 0) + 8 * Math.sin(2 * Math.PI * 3 * u) * win(u);
    case 'alpine_ridge':
      return 15 * Math.sin(2 * Math.PI * 4 * u) * win(u);
    case 'mist_valley': {  // 안개 속 숨은 급커브 3곳
      const g = (c, w, a) => a * Math.exp(-(((u - c) / w) ** 2));
      return g(0.22, 0.035, 38) + g(0.52, 0.03, -42) + g(0.8, 0.035, 34);
    }
    case 'crevasse':
      return 10 * Math.sin(2 * Math.PI * 2 * u) * win(u);
    default: return 0;
  }
}

// ---------- 3. 고도 프로파일 (f, y) ----------
const ELEV = [
  [0.000, 120], [0.025, 120], [0.035, 116],            // 스타디움 고원
  [0.075, -120],                                        // 급경사 30~40°
  [0.100, -150], [0.150, -170],
  [0.300, -220],                                        // 전나무 숲: 완만한 하강
  [0.480, -250],                                        // 얼음동굴
  [0.520, -150], [0.550, -170], [0.590, -40], [0.610, -70], [0.635, 40], [0.650, 20], // 업다운 능선
  [0.700, -30], [0.800, -50],                           // 안개 분지
  [0.930, 60],                                          // 크레바스
  [0.980, 120], [1.000, 120],                           // 스타디움 재진입
];
function elevAt(f) {
  for (let i = 1; i < ELEV.length; i++) if (f <= ELEV[i][0]) {
    const [f0, y0] = ELEV[i - 1], [f1, y1] = ELEV[i]; return lerp(y0, y1, (f - f0) / (f1 - f0));
  }
  return ELEV[ELEV.length - 1][1];
}
function widthAt(f) {
  const s = sectorAt(f);
  if (f > 0.975 || f < 0.02) return 30;           // 스타디움
  for (const b of BRIDGES) if (f >= b.t0 && f <= b.t1) return b.width;
  return { steep_drop: 24, fir_forest: 18, ice_cavern: 20, alpine_ridge: 16, mist_valley: 22, crevasse: 18, final_sprint: 26 }[s.key];
}

// ---------- 기믹 배치 상수 ----------
const GAPS = [{ t0: 0.8350, t1: 0.8375 }, { t0: 0.8660, t1: 0.8685 }, { t0: 0.9010, t1: 0.9038 }];
const BRIDGES = [{ t0: 0.8440, t1: 0.8560, width: 7 }, { t0: 0.8760, t1: 0.8900, width: 7 }];

// ---------- 빌드 ----------
function build(scale) {
  const { pts: base } = arcResample(baseCurve(scale), 2);
  const n = base.length;
  const out = base.map((p, i) => {
    const f = i / n, a = base[(i - 1 + n) % n], b = base[(i + 1) % n];
    const tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz);
    const rx = -tz / l, rz = tx / l;                  // 오른쪽 = forward × up
    const o = lateralOffset(f);
    return [p[0] + rx * o, p[1] + rz * o];
  });
  return arcResample(out, 2);
}
let scale = 1, res;
for (let k = 0; k < 4; k++) { res = build(scale); scale *= TARGET_LEN / res.L; }
const P2 = res.pts, M = P2.length, LEN = res.L;

// 고도 + 스무딩(순환)
let Y = P2.map((_, i) => elevAt(i / M));
for (let pass = 0; pass < 3; pass++) {
  const W = 12, Yn = Y.slice();
  for (let i = 0; i < M; i++) { let s = 0; for (let k = -W; k <= W; k++) s += Y[(i + k + M) % M]; Yn[i] = s / (2 * W + 1); }
  Y = Yn;
}

// 곡률 → 뱅킹(roll)
const ds = LEN / M;
const curv = P2.map((_, i) => {
  const a = P2[(i - 3 + M) % M], b = P2[i], c = P2[(i + 3) % M];
  const t1 = [b[0] - a[0], b[1] - a[1]], t2 = [c[0] - b[0], c[1] - b[1]];
  const l1 = Math.hypot(...t1), l2 = Math.hypot(...t2);
  // 왼쪽 회전이 +가 되도록 (x,z) 평면에서 t1×t2 의 y 성분 = t1.z*t2.x - t1.x*t2.z
  const cr = (t1[1] * t2[0] - t1[0] * t2[1]) / (l1 * l2);
  return Math.asin(clamp(cr, -1, 1)) / (3 * ds);
});
const rollAt = i => {
  const f = i / M, s = sectorAt(f);
  if (s.key === 'alpine_ridge' || s.key === 'crevasse') return 0;
  let k = 0; for (let j = -8; j <= 8; j++) k += curv[(i + j + M) % M]; k /= 17;
  return clamp(Math.atan((s.designSpeed ** 2) * k / 9.81) * 0.5 * 180 / Math.PI, -18, 18);
};

// 제어점 출력
const step = Math.round(CP_SPACING / ds);
const controlPoints = [];
for (let i = 0; i < M; i += step) {
  controlPoints.push([r2(P2[i][0]), r2(Y[i]), r2(P2[i][1]), widthAt(i / M), r2(rollAt(i))]);
}

// 최대 경사 체크
let maxSlope = 0, maxSlopeT = 0;
for (let i = 0; i < M; i++) {
  const d = (Y[(i + 5) % M] - Y[i]) / (5 * ds), a = Math.atan(-d) * 180 / Math.PI;
  if (a > maxSlope) { maxSlope = a; maxSlopeT = i / M; }
}
// 자기 교차 체크 (서로 먼 구간끼리 수평거리 & 고도차)
let minSep = 1e9;
for (let i = 0; i < M; i += 10) for (let j = i + 150; j < M; j += 10) {
  if (M - (j - i) < 150) continue;
  const d = Math.hypot(P2[i][0] - P2[j][0], P2[i][1] - P2[j][1]);
  if (d < minSep && Math.abs(Y[i] - Y[j]) < 25) minSep = d;
}

// ---------- 기믹 & 오브젝트 ----------
const tOf = m => m / LEN;                // 미터 → t
const features = [];
// S1 대형 점프대 2개 (슬로프 중단·하단)
features.push({ type: 'ramp', t: 0.055, lat: 0, width: 16, length: 18, height: 3.2, sector: 1 });
features.push({ type: 'ramp', t: 0.088, lat: 0, width: 18, length: 22, height: 4.0, sector: 1 });
// S3 지름길(복층 상부) vs 안전길(본선)
const S3 = SECTORS[2], br0 = lerp(S3.t0, S3.t1, 0.33), br1 = lerp(S3.t0, S3.t1, 0.67);
const branches = [{
  id: 'cave_shortcut', name: '얼음동굴 지름길(상층)', t0: r4(br0), t1: r4(br1), width: 10, surface: 'ice',
  // 본선 기준 횡오프셋/높이: lat(u) = -lateralOffsetBump(u), y(u) = deckHeight*win(u)
  latAmp: -38, deckHeight: 9, risk: 'high', note: '본선보다 짧지만 폭이 좁고 빙벽 기둥이 많음',
}];
// S6 단절 구간, 얼음 다리, 갈고리 앵커, 킥 점프대
GAPS.forEach((g, i) => {
  features.push({ type: 'gap', t0: g.t0, t1: g.t1, lengthM: r2((g.t1 - g.t0) * LEN), sector: 6 });
  features.push({ type: 'kicker', t: r4(g.t0 - tOf(16)), lat: 0, width: 16, length: 14, height: 2.2, sector: 6 });
  features.push({ type: 'grappleAnchor', t: r4((g.t0 + g.t1) / 2), lat: i % 2 ? 11 : -11, height: 14, sector: 6 });
});
BRIDGES.forEach(b => features.push({ type: 'iceBridge', t0: b.t0, t1: b.t1, width: b.width, collapseSec: 3.0, sector: 6 }));
// 부스터 패드: S4 오르막 직전, S7 연속 배치
[0.548, 0.606].forEach(t => features.push({ type: 'boostPad', t, lat: 0, length: 10, width: 6, impulse: 0.40, sector: 4 }));
for (let k = 0; k < 6; k++) features.push({ type: 'boostPad', t: r4(0.938 + k * 0.006), lat: (k % 3 - 1) * 7, length: 10, width: 6, impulse: 0.40, sector: 7 });
// 빙판 패치 (설산/안개 구간)
[[0.57, 0.575], [0.70, 0.707], [0.755, 0.76]].forEach(([a, b]) => features.push({ type: 'icePatch', t0: a, t1: b, lat: 0, width: 14 }));
// S3 에너지(부스터 연료) 획득/손실 트리거
for (let k = 0; k < 5; k++) features.push({ type: 'energyPickup', t: r4(0.315 + k * 0.03), lat: rr(-6, 6), amount: 0.25, sector: 3 });
features.push({ type: 'energyDrain', t: 0.455, lat: 0, width: 20, amount: -0.3, sector: 3, note: '빙결 안개: 부스터 게이지 감소' });
// 체크포인트 (리스폰용)
for (let k = 1; k < 20; k++) features.push({ type: 'checkpoint', t: r4(k / 20) });
// 섹터 경계 트리거
SECTORS.forEach(s => features.push({ type: 'sectorTrigger', t: s.t0, sector: s.id }));
// S5 내비게이션 화살표 표지판 (급커브 자동 검출)
const S5 = SECTORS[4];
for (let i = Math.floor(S5.t0 * M); i < S5.t1 * M; i++) {
  let k = 0; for (let j = 0; j < 10; j++) k += curv[(i + j) % M]; k /= 10;
  const last = features.filter(f => f.type === 'navSign').pop();
  if (Math.abs(k) > 1 / 70 && (!last || (i / M - last.t) * LEN > 60)) {
    const t = Math.max(S5.t0, i / M - tOf(45));
    features.push({ type: 'navSign', t: r4(t), lat: k > 0 ? 13 : -13, dir: k > 0 ? 'left' : 'right', sector: 5 });
  }
}
features.sort((a, b) => (a.t ?? a.t0) - (b.t ?? b.t0));

const objects = [];
const W = f => widthAt(f) / 2;
// S2 전나무: 트랙 위 장애물(충돌) + 바깥 장식
for (let t = 0.155; t < 0.295; t += tOf(rr(28, 50))) objects.push({ type: 'firTree', t: r4(t), lat: r2(rr(-0.6, 0.6) * W(t)), h: r2(rr(7, 11)), r: 0.9, hit: true });
for (let t = 0.15; t < 0.30; t += tOf(4)) for (const side of [-1, 1]) if (rnd() < 0.8) objects.push({ type: 'firTree', t: r4(t), lat: r2(side * (W(t) + rr(3, 40))), h: r2(rr(9, 20)), r: 1.2, hit: false });
// S3 빙벽 기둥(충돌), 고드름 낙하 지점, 수정 조명
for (let t = 0.31; t < 0.475; t += tOf(rr(45, 80))) objects.push({ type: 'icePillar', t: r4(t), lat: r2(rr(-0.55, 0.55) * W(t)), r: 1.6, h: 14, hit: true });
for (let t = br0 + 0.005; t < br1; t += tOf(rr(25, 35))) objects.push({ type: 'icePillar', t: r4(t), lat: 0, branch: 'cave_shortcut', r: 1.2, h: 10, hit: true });
for (let t = 0.32; t < 0.47; t += tOf(rr(40, 70))) objects.push({ type: 'icicle', t: r4(t), lat: r2(rr(-0.7, 0.7) * W(t)), dropHeight: 12, warnSec: 1.0, hit: true });
for (let t = 0.30; t < 0.48; t += tOf(12)) for (const side of [-1, 1]) if (rnd() < 0.5) objects.push({ type: 'crystal', t: r4(t), lat: r2(side * (W(t) + rr(0.5, 3))), h: r2(rr(1.5, 4)), color: rnd() < 0.5 ? '#7fe3ff' : '#b49bff', hit: false });
// S4 눈사태/눈덩이 레인, 능선 가드레일 유무
for (const t of [0.505, 0.535, 0.575, 0.62]) objects.push({ type: 'avalancheLane', t, dir: rnd() < 0.5 ? -1 : 1, periodSec: 6, phase: r2(rr(0, 6)), ballRadius: 2.5, speed: 18, hit: true });
for (let t = 0.48; t < 0.65; t += tOf(rr(30, 60))) objects.push({ type: 'rock', t: r4(t), lat: r2((rnd() < 0.5 ? -1 : 1) * (W(t) + rr(1, 6))), r: r2(rr(1.5, 3.5)), hit: true });
const ridgeRails = [{ t0: 0.48, t1: 0.53, side: 'left' }, { t0: 0.56, t1: 0.60, side: 'right' }]; // 나머지는 무가드 낭떠러지
// S5 숨은 바위
for (let t = 0.66; t < 0.795; t += tOf(rr(35, 70))) objects.push({ type: 'rock', t: r4(t), lat: r2(rr(-0.5, 0.5) * W(t)), r: r2(rr(1.2, 2.2)), hit: true, hidden: true });
// S7 / 스타디움: 관중석, 깃발, 피트, 중계석
const stadium = {
  t0: 0.965, t1: 0.035, finishT: 0, archT: 0,
  signalLights: ['red', 'yellow', 'blue'],
  grid: [], stands: { offset: 6, tiers: 8, tierH: 1.6, tierD: 2.2 },
  pits: [], booth: { t: 0.012, lat: 34, w: 10, d: 6, h: 7, note: '중계석 부스(캐릭터 모델은 별도 에셋)' },
  slowMoRadius: 25, fireworks: true,
};
for (let k = 0; k < 12; k++) {
  const row = Math.floor(k / 3), col = k % 3;
  stadium.grid.push({ slot: k + 1, t: r4(1 - tOf(8 + row * 9 + (col === 1 ? 3 : 0))), lat: (col - 1) * 8 });
}
const teams = ['Penguin', 'WhiteTiger', 'BrownBear', 'Rhino', 'Crocodile', 'PinkCat', 'Military', 'OrangeRabbit', 'GiraffeMonkey'];
teams.forEach((id, k) => stadium.pits.push({ team: id, t: r4(0.975 + k * 0.0022), lat: -32 }));
for (let t = 0.965; t < 1.035; t += tOf(14)) for (const side of [-1, 1]) objects.push({ type: 'flag', t: r4(t % 1), lat: side * 16, h: 8, hit: false });
// S1 눈벽 표식용 깃대
for (let t = 0.03; t < 0.15; t += tOf(40)) for (const side of [-1, 1]) objects.push({ type: 'gatePole', t: r4(t), lat: side * (W(t) + 1), h: 3, hit: false });

objects.sort((a, b) => a.t - b.t);

// ---------- 미니맵 경로 (200×150 viewBox) ----------
const xs = P2.map(p => p[0]), zs = P2.map(p => p[1]);
const minX = Math.min(...xs), maxX = Math.max(...xs), minZ = Math.min(...zs), maxZ = Math.max(...zs);
const sc = Math.min(180 / (maxX - minX), 130 / (maxZ - minZ));
const mx = x => r2(100 + (x - (minX + maxX) / 2) * sc), mz = z => r2(75 + (z - (minZ + maxZ) / 2) * sc);
const mm = [];
for (let i = 0; i < M; i += 8) mm.push(`${mx(P2[i][0])} ${mz(P2[i][1])}`);
const minimap = {
  viewBox: '0 0 200 150', scale: r4(sc), center: [r2((minX + maxX) / 2), r2((minZ + maxZ) / 2)],
  path: 'M' + mm.join(' L') + 'Z',
  sectors: SECTORS.map(s => {
    const a = Math.floor(s.t0 * M), b = Math.floor(s.t1 * M), seg = [];
    for (let i = a; i <= b; i += 8) { const p = P2[Math.min(i, M - 1)]; seg.push(`${mx(p[0])} ${mz(p[1])}`); }
    return 'M' + seg.join(' L');
  }),
};

const data = {
  meta: {
    name: '노스피아 슈퍼썰매 그랑프리', id: 'Northpia', version: 1, seed: SEED,
    units: 'm', up: '+y', forward: 'increasing t', lateral: '+lat = right of travel',
    realLengthKm: 400, scale: `1:${Math.round(400000 / LEN)}`, lengthM: r2(LEN),
    lapTargetSec: [180, 300], spline: 'centripetal Catmull-Rom (closed)',
    controlPointFormat: ['x', 'y', 'z', 'width', 'rollDeg'],
    stats: { maxDownSlopeDeg: r2(maxSlope), maxDownSlopeT: r4(maxSlopeT), minSeparationM: r2(minSep), elevMin: r2(Math.min(...Y)), elevMax: r2(Math.max(...Y)) },
  },
  surfaces: {
    snow: { friction: 0.35, accelMul: 1.0, steerInertiaMul: 1.0, driftParticles: 'snow_spray' },
    ice: { friction: 0.12, accelMul: 1.15, steerInertiaMul: 2.6, driftParticles: 'ice_shards' },
    boost: { accelImpulse: 0.40, durationSec: 1.2 },
  },
  sectors: SECTORS,
  controlPoints, features, objects, branches, ridgeRails, stadium, minimap,
};
writeFileSync(join(OUT, 'trackData.json'), JSON.stringify(data));
writeFileSync(join(OUT, 'trackData.js'), '// 자동 생성 파일 — build_track.mjs 실행으로 갱신\nwindow.TRACK_DATA=' + JSON.stringify(data) + ';\n');
console.log(`length ${LEN.toFixed(0)}m, ${controlPoints.length} control points, ${features.length} features, ${objects.length} objects`);
console.log(`max down slope ${maxSlope.toFixed(1)}° at t=${maxSlopeT.toFixed(3)}, min separation ${minSep.toFixed(0)}m, elev ${Math.min(...Y).toFixed(0)}..${Math.max(...Y).toFixed(0)}`);
