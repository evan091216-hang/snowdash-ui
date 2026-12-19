// 트랙 데이터(trackData.json)를 블렌더가 읽기 쉬운 형태로 펼쳐 저장합니다.
//   node blender/export_course_input.mjs   →  blender/data/course_input.json
// 블렌더 스크립트(build_course.py)는 이 파일만 읽어 코스 전체를 만듭니다.
// 좌표는 three.js 기준(Y 위). 블렌더에서는 (x, -z, y)로 바꿔 쓰고, glTF로 내보내면 다시 three.js 좌표가 됩니다.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TrackRuntime } from '../track/track.js';

const here = dirname(fileURLToPath(import.meta.url));
const data = JSON.parse(readFileSync(join(here, '../track/trackData.json'), 'utf8'));
const track = new TrackRuntime(data);
const r3 = a => a.map(v => Math.round(v * 1000) / 1000);
const L = track.length, STEP = 2, N = Math.round(L / STEP);
const KIND = { road: 0, offroad: 1, wall: 2, cliff: 3, gap: 4, bridge: 5 };
const SURF = { snow: 0, ice: 1, boost: 2, offroad: 3 };
const frame = (f) => ({ p: r3(f.pos), r: r3(f.right), u: r3(f.up), tn: r3(f.tan), w: Math.round(f.width * 100) / 100 });

const samples = [];
for (let k = 0; k < N; k++) {
  const t = k / N, f = track.frameAt(t), half = f.width / 2;
  const gl = track.groundAt(t, -(half + 1)).kind, gr = track.groundAt(t, half + 1).kind, gc = track.groundAt(t, 0).kind;
  samples.push([...r3(f.pos), ...r3(f.right), ...r3(f.up), Math.round(f.width * 100) / 100,
    track.sectorAt(t).id, SURF[track.surfaceAt(t, 0).key] ?? 0, KIND[gl], KIND[gr], KIND[gc]]);
}
const branches = track.branches.map(b => {
  const pts = [];
  for (let t = b.t0; t <= b.t1 + 1e-9; t += STEP / L) { const f = track.branchFrame(b.id, Math.min(t, b.t1 - 1e-6)); if (f) pts.push([...r3(f.pos), ...r3(f.right), ...r3(f.up), Math.round(f.width * 100) / 100]); }
  return { id: b.id, t0: b.t0, t1: b.t1, deckHeight: b.deckHeight, samples: pts };
});
const features = track.features.map(f => {
  const o = { ...f };
  if (f.t != null) o.frame = frame(track.frameAt(f.t));
  if (f.t0 != null) { o.path = []; for (let t = f.t0; t <= f.t1; t += STEP / L) o.path.push(frame(track.frameAt(t))); }
  return o;
});
const objects = track.objects.map(o => {
  const f = o.branch ? track.branchFrame(o.branch, o.t) : track.frameAt(o.t);
  return { ...o, world: r3(track.objectWorld(o)), frame: f ? frame(f) : null };
});
const st = data.stadium;
const stadium = {
  ...st,
  grid: st.grid.map(g => ({ ...g, frame: frame(track.frameAt(g.t)) })),
  pits: st.pits.map(p => ({ ...p, frame: frame(track.frameAt(p.t)) })),
  booth: { ...st.booth, frame: frame(track.frameAt(st.booth.t)) },
  arch: frame(track.frameAt(st.archT)),
  // 관중석: 스타디움 구간을 4m 간격으로
  path: (() => { const a = []; for (let t = st.t0 - 1; t <= st.t1 + 1e-9; t += 4 / L) a.push(frame(track.frameAt((t + 1) % 1))); return a; })(),
};
const out = {
  meta: { ...data.meta, length: L, step: STEP, sampleFormat: ['x', 'y', 'z', 'rx', 'ry', 'rz', 'ux', 'uy', 'uz', 'width', 'sector', 'surface', 'groundLeft', 'groundRight', 'groundCenter'], kind: KIND, surface: SURF },
  sectors: data.sectors.map(({ id, key, name, t0, t1, surface, walls }) => ({ id, key, name, t0, t1, surface, walls })),
  minimap: { center: data.minimap.center },
  samples, branches, features, objects, stadium, ridgeRails: data.ridgeRails,
};
writeFileSync(join(here, 'data/course_input.json'), JSON.stringify(out));
console.log('samples', samples.length, 'objects', objects.length, 'features', features.length, 'bytes', JSON.stringify(out).length);
