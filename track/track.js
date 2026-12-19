// 노스피아 트랙 런타임 — 물리 엔진/렌더러 공용 (three.js 의존성 없음, 브라우저·Node 모두 동작)
//   import { TrackRuntime } from './track/track.js';
//   const track = new TrackRuntime(trackData);
//   track.frameAt(t)       → { pos, tan, up, right, width, roll, s, t }
//   track.toWorld(t, lat, h)
//   track.project(pos, hintT) → { t, lat, height, s, onRoad, ground }
//   track.sectorAt(t) / track.surfaceAt(t, lat) / track.groundAt(t, lat)
//   track.featuresBetween(t0, t1) / track.objectsBetween(t0, t1)
// 좌표: Y가 위, +lat는 진행 방향 오른쪽, t는 호 길이 기준 0~1(순환).

const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: a => Math.hypot(a[0], a[1], a[2]),
  norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k],
};
export { V as Vec3 };
const wrap = t => ((t % 1) + 1) % 1;
const win = u => Math.sin(Math.PI * Math.max(0, Math.min(1, u))) ** 2;

// centripetal Catmull-Rom (Barry–Goldman)
function cr(p0, p1, p2, p3, u) {
  const d = (a, b) => Math.max(1e-4, Math.sqrt(V.len(V.sub(b, a))));
  const t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
  const t = t1 + (t2 - t1) * u;
  const L = (a, b, ta, tb) => V.lerp(a, b, (t - ta) / (tb - ta));
  const A1 = L(p0, p1, t0, t1), A2 = L(p1, p2, t1, t2), A3 = L(p2, p3, t2, t3);
  const B1 = L(A1, A2, t0, t2), B2 = L(A2, A3, t1, t3);
  return L(B1, B2, t1, t2);
}

export class TrackRuntime {
  constructor(data, { step = 1 } = {}) {
    this.data = data;
    this.meta = data.meta;
    this.sectors = data.sectors;
    this.surfaces = data.surfaces;
    this.features = data.features;
    this.objects = data.objects;
    this.branches = data.branches || [];
    this._build(step);
  }

  _build(step) {
    const cps = this.data.controlPoints, n = cps.length;
    const P = i => { const c = cps[(i + n) % n]; return [c[0], c[1], c[2]]; };
    // 1) 세밀하게 샘플링
    const raw = []; const SUB = 24;
    for (let i = 0; i < n; i++) {
      const a = cps[i], b = cps[(i + 1) % n];
      for (let k = 0; k < SUB; k++) {
        const u = k / SUB;
        raw.push({ p: cr(P(i - 1), P(i), P(i + 1), P(i + 2), u), w: a[3] + (b[3] - a[3]) * u, r: a[4] + (b[4] - a[4]) * u });
      }
    }
    const cum = [0];
    for (let i = 1; i <= raw.length; i++) cum.push(cum[i - 1] + V.len(V.sub(raw[i % raw.length].p, raw[i - 1].p)));
    this.length = cum[raw.length];
    // 2) 균일 간격 재샘플
    const m = Math.round(this.length / step); this.N = m; this.ds = this.length / m;
    const pos = new Float64Array(m * 3), wid = new Float32Array(m), rol = new Float32Array(m);
    let j = 0;
    for (let k = 0; k < m; k++) {
      const s = k * this.ds; while (cum[j + 1] < s) j++;
      const A = raw[j], B = raw[(j + 1) % raw.length], u = (s - cum[j]) / (cum[j + 1] - cum[j]);
      const p = V.lerp(A.p, B.p, u); pos.set(p, k * 3);
      wid[k] = A.w + (B.w - A.w) * u; rol[k] = A.r + (B.r - A.r) * u;
    }
    this._pos = pos; this._wid = wid; this._rol = rol;
    // 3) 프레임(접선, 우측, 위)
    const tan = new Float64Array(m * 3), right = new Float64Array(m * 3), up = new Float64Array(m * 3);
    const g = k => { k = (k + m) % m; return [pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]]; };
    for (let k = 0; k < m; k++) {
      const T = V.norm(V.sub(g(k + 2), g(k - 2)));
      const R0 = V.norm(V.cross(T, [0, 1, 0])), U0 = V.cross(R0, T);
      const r = rol[k] * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
      const R = V.add(V.mul(R0, c), V.mul(U0, s)), U = V.sub(V.mul(U0, c), V.mul(R0, s)); // +roll → 오른쪽 가장자리 상승
      tan.set(T, k * 3); right.set(R, k * 3); up.set(U, k * 3);
    }
    this._tan = tan; this._right = right; this._up = up;
    // 갭/다리/빙판 패치 빠른 조회용
    this._gaps = this.features.filter(f => f.type === 'gap');
    this._bridges = this.features.filter(f => f.type === 'iceBridge');
    this._icePatches = this.features.filter(f => f.type === 'icePatch');
    this._boost = this.features.filter(f => f.type === 'boostPad');
    this._rails = this.data.ridgeRails || [];
  }

  // ----- 기본 조회 -----
  _idx(t) { const f = wrap(t) * this.N; const i = Math.floor(f); return [i % this.N, (i + 1) % this.N, f - i]; }
  _get(arr, t) { const [a, b, u] = this._idx(t); return V.lerp([arr[a * 3], arr[a * 3 + 1], arr[a * 3 + 2]], [arr[b * 3], arr[b * 3 + 1], arr[b * 3 + 2]], u); }
  frameAt(t) {
    t = wrap(t); const [a, b, u] = this._idx(t);
    return {
      t, s: t * this.length,
      pos: this._get(this._pos, t), tan: V.norm(this._get(this._tan, t)),
      right: V.norm(this._get(this._right, t)), up: V.norm(this._get(this._up, t)),
      width: this._wid[a] + (this._wid[b] - this._wid[a]) * u,
      roll: this._rol[a] + (this._rol[b] - this._rol[a]) * u,
    };
  }
  toWorld(t, lat = 0, h = 0) { const f = this.frameAt(t); return V.add(V.add(f.pos, V.mul(f.right, lat)), V.mul(f.up, h)); }
  slopeDeg(t) { const T = this.frameAt(t).tan; return Math.asin(-T[1]) * 180 / Math.PI; } // +면 내리막
  metersToT(m) { return m / this.length; }

  // 월드 좌표 → 트랙 좌표. hintT를 주면 주변만 탐색(매 프레임 권장).
  project(p, hintT = null, window = 80) {
    let best = 1e18, bi = 0;
    const N = this.N, P = this._pos;
    const scan = (from, to, stride) => {
      for (let k = from; k <= to; k += stride) {
        const i = ((k % N) + N) % N, dx = p[0] - P[i * 3], dy = p[1] - P[i * 3 + 1], dz = p[2] - P[i * 3 + 2];
        const d = dx * dx + dy * dy * 0.25 + dz * dz;
        if (d < best) { best = d; bi = i; }
      }
    };
    if (hintT == null) scan(0, N - 1, 4); else { const c = Math.round(wrap(hintT) * N), w = Math.round(window / this.ds); scan(c - w, c + w, 1); }
    scan(bi - 6, bi + 6, 1);
    // 접선 방향으로 미세 보정
    const T = [this._tan[bi * 3], this._tan[bi * 3 + 1], this._tan[bi * 3 + 2]];
    const base = [P[bi * 3], P[bi * 3 + 1], P[bi * 3 + 2]];
    const along = V.dot(V.sub(p, base), T);
    const t = wrap((bi + along / this.ds) / N);
    const f = this.frameAt(t), d = V.sub(p, f.pos);
    const lat = V.dot(d, f.right), height = V.dot(d, f.up);
    const ground = this.groundAt(t, lat);
    return { t, s: t * this.length, lat, height, onRoad: ground.kind === 'road', ground, frame: f };
  }

  // ----- 섹터/노면/지면 -----
  sectorAt(t) { t = wrap(t); return this.sectors.find(s => t >= s.t0 && t < s.t1) || this.sectors[this.sectors.length - 1]; }
  sectorProgress(t) { const s = this.sectorAt(t); return (wrap(t) - s.t0) / (s.t1 - s.t0); }
  inRange(t, f) { t = wrap(t); return f.t0 <= f.t1 ? t >= f.t0 && t <= f.t1 : t >= f.t0 || t <= f.t1; }

  surfaceAt(t, lat = 0) {
    const half = this.frameAt(t).width / 2;
    for (const b of this._boost) { const dt = Math.abs(wrap(t - b.t + 0.5) - 0.5) * this.length; if (dt < b.length / 2 && Math.abs(lat - b.lat) < b.width / 2) return { key: 'boost', ...this.surfaces.boost, base: this.surfaces[this.sectorAt(t).surface] }; }
    for (const p of this._icePatches) if (this.inRange(t, p) && Math.abs(lat - p.lat) < p.width / 2) return { key: 'ice', ...this.surfaces.ice };
    if (Math.abs(lat) > half) return { key: 'offroad', friction: 0.5, accelMul: 0.6, steerInertiaMul: 1.0 };
    const key = this.sectorAt(t).surface; return { key, ...this.surfaces[key] };
  }

  // 지면 판정: road | gap(바닥 없음) | bridge | wall | cliff(낙하) | offroad
  groundAt(t, lat = 0) {
    const s = this.sectorAt(t), half = this.frameAt(t).width / 2;
    for (const g of this._gaps) if (this.inRange(t, g)) return { kind: 'gap', fall: true };
    for (const b of this._bridges) if (this.inRange(t, b)) return Math.abs(lat) <= b.width / 2 ? { kind: 'bridge', bridge: b } : { kind: 'cliff', fall: true };
    if (Math.abs(lat) <= half) return { kind: 'road' };
    const side = lat > 0 ? 'right' : 'left';
    if (s.walls === 'both') return { kind: 'wall', side, at: half };
    if (s.walls === 'partial') { // 능선: 가드레일 구간 외에는 낭떠러지
      const rail = this._rails.find(r => this.inRange(t, r) && r.side === side);
      return rail ? { kind: 'wall', side, at: half } : { kind: 'cliff', side, fall: Math.abs(lat) > half + 2 };
    }
    if (s.key === 'crevasse') return { kind: 'cliff', side, fall: Math.abs(lat) > half + 3 };
    return { kind: 'offroad', side };
  }

  // 지름길 브랜치 중심선
  branchFrame(id, t) {
    const b = this.branches.find(x => x.id === id); if (!b || !this.inRange(t, b)) return null;
    const u = (wrap(t) - b.t0) / (b.t1 - b.t0), f = this.frameAt(t);
    const lat = b.latAmp * win(u), h = b.deckHeight * win(Math.min(1, u * 1.4 - 0.2));
    return { ...f, pos: V.add(V.add(f.pos, V.mul(f.right, lat)), [0, h, 0]), lat, h, width: b.width * Math.min(1, 0.4 + win(u) * 2) };
  }

  // ----- 구간 조회 -----
  featuresBetween(t0, t1, type) {
    const hit = f => { const a = f.t ?? f.t0; return t0 <= t1 ? a >= t0 && a <= t1 : a >= t0 || a <= t1; };
    return this.features.filter(f => (!type || f.type === type) && hit(f));
  }
  objectsBetween(t0, t1, type) {
    return this.objects.filter(o => (!type || o.type === type) && (t0 <= t1 ? o.t >= t0 && o.t <= t1 : o.t >= t0 || o.t <= t1));
  }
  objectWorld(o) {
    if (o.branch) { const f = this.branchFrame(o.branch, o.t); if (f) return V.add(f.pos, V.mul(f.right, o.lat || 0)); }
    return this.toWorld(o.t, o.lat || 0);
  }
  // 다음 급커브 방향 (안개 구간 내비 화살표 UI용)
  nextTurn(t, lookaheadM = 60) {
    const a = this.frameAt(t).tan, b = this.frameAt(t + lookaheadM / this.length).tan;
    const y = a[2] * b[0] - a[0] * b[2]; const ang = Math.asin(Math.max(-1, Math.min(1, y))) * 180 / Math.PI;
    return Math.abs(ang) < 12 ? null : { dir: ang > 0 ? 'left' : 'right', angleDeg: Math.abs(ang) };
  }
  startGrid() { return this.data.stadium.grid.map(g => ({ ...g, pos: this.toWorld(g.t, g.lat, 0.5), frame: this.frameAt(g.t) })); }
}
