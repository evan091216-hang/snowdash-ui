// 트랙 절차적 메시 생성 (three.js). 물리 판정은 track.js, 이 파일은 렌더링 전용.
//   import * as THREE from 'three';
//   import { buildTrackScene } from './track/trackMesh.js';
//   const { group, update } = buildTrackScene(THREE, track);
// 캐릭터·관중 모델은 넣지 않고 자리(placeholder)만 만듭니다. 실제 에셋은 같은 위치에 교체하세요.

const COL = { snow: 0xf4f9fd, ice: 0x9fd6f2, boost: 0xff7a1a, offroad: 0xe3eef5, wall: 0xffffff, line: 0xff4b2b };

export function buildTrackScene(THREE, track, opts = {}) {
  const STEP = opts.step ?? 2;                 // 도로 메시 간격(m)
  const group = new THREE.Group(); group.name = 'Track_Northpia';
  const L = track.length, nSeg = Math.round(L / STEP);
  const v3 = a => new THREE.Vector3(a[0], a[1], a[2]);
  const tAt = k => (k % nSeg) / nSeg;
  const sectorColor = ['#ff4b2b', '#3e9a3a', '#2a8fd6', '#8c7bd6', '#8a96a3', '#1d6fa5', '#ffc83a'];

  // ---------- 도로 리본 ----------
  function ribbon({ name, latFn, hFn = () => 0, colorFn, skip = () => false, t0 = 0, t1 = 1, frameFn = t => track.frameAt(t), mat }) {
    const pos = [], col = [], idx = [], uv = []; let prev = -1;
    const c = new THREE.Color();
    const k0 = Math.floor(t0 * nSeg), k1 = Math.ceil((t1 < t0 ? t1 + 1 : t1) * nSeg);
    for (let k = k0; k <= k1; k++) {
      const t = tAt(k), f = frameFn(t);
      if (!f || skip(t)) { prev = -1; continue; }
      const [la, lb] = latFn(t, f), h = hFn(t, f);
      const A = v3(f.pos).addScaledVector(v3(f.right), la).addScaledVector(v3(f.up), h);
      const B = v3(f.pos).addScaledVector(v3(f.right), lb).addScaledVector(v3(f.up), h);
      const i = pos.length / 3; pos.push(A.x, A.y, A.z, B.x, B.y, B.z);
      c.set(colorFn ? colorFn(t, f) : COL.snow); col.push(c.r, c.g, c.b, c.r, c.g, c.b);
      uv.push(0, k * STEP / 10, 1, k * STEP / 10);
      if (prev >= 0) idx.push(prev, prev + 1, i, prev + 1, i + 1, i);
      prev = i;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }));
    m.name = name; m.receiveShadow = true; group.add(m); return m;
  }
  const isGap = t => track.groundAt(t, 0).kind === 'gap';
  const roadColor = t => {
    const s = track.surfaceAt(t, 0).key;
    if (Math.abs(t) < 0.0006 || Math.abs(t - 1) < 0.0006) return 0x222222;        // 결승선
    return s === 'ice' ? COL.ice : s === 'boost' ? COL.boost : COL.snow;
  };
  ribbon({ name: 'SM_Track_Road', latFn: (t, f) => [-f.width / 2, f.width / 2], colorFn: roadColor, skip: isGap });

  // 도로 가장자리 라인(섹터 색)
  for (const side of [-1, 1]) ribbon({
    name: 'SM_Track_EdgeLine', latFn: (t, f) => side < 0 ? [-f.width / 2, -f.width / 2 + 0.6] : [f.width / 2 - 0.6, f.width / 2],
    hFn: () => 0.03, colorFn: t => sectorColor[track.sectorAt(t).id - 1], skip: isGap,
  });

  // 둔덕/지형 스커트: 섹터에 따라 완만한 설원(오프로드) 또는 절벽
  for (const side of [-1, 1]) {
    ribbon({
      name: 'SM_Track_Bank', skip: isGap,
      latFn: (t, f) => { const g = track.groundAt(t, side * (f.width / 2 + 1)); const far = g.kind === 'cliff' ? 4 : 45; return side < 0 ? [-f.width / 2 - far, -f.width / 2] : [f.width / 2, f.width / 2 + far]; },
      colorFn: () => COL.offroad,
    });
    // 절벽 면(아래로 떨어지는 빙하 단면)
    ribbon({
      name: 'SM_Track_CliffFace', skip: t => !['cliff', 'gap'].includes(track.groundAt(t, side * 999).kind) && !isGap(t),
      latFn: (t, f) => [side * (f.width / 2 + (isGap(t) ? 0 : 4)), side * (f.width / 2 + (isGap(t) ? 0 : 4))],
      hFn: () => 0, colorFn: () => 0x6fa9cf,
      frameFn: t => { const f = track.frameAt(t); return { ...f, right: f.right, up: [0, 1, 0] }; },
    });
  }
  // 절벽 수직면: 도로 가장자리에서 아래로 80m
  for (const side of [-1, 1]) {
    const pos = [], idx = []; let prev = -1;
    for (let k = 0; k <= nSeg; k++) {
      const t = tAt(k), g = track.groundAt(t, side * 999), gap = isGap(t);
      if (!(g.kind === 'cliff' || gap || g.kind === 'bridge')) { prev = -1; continue; }
      const f = track.frameAt(t), w = gap ? 0 : (g.kind === 'cliff' ? f.width / 2 + 4 : f.width / 2);
      const A = v3(f.pos).addScaledVector(v3(f.right), side * w);
      const i = pos.length / 3; pos.push(A.x, A.y, A.z, A.x, A.y - 90, A.z);
      if (prev >= 0) idx.push(prev, prev + 1, i, prev + 1, i + 1, i); prev = i;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x4f93c4, roughness: 0.3, metalness: 0.1, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }));
    m.name = 'SM_Track_GlacierWall'; group.add(m);
  }

  // 눈벽 가드레일
  const wallMat = new THREE.MeshStandardMaterial({ color: COL.wall, roughness: 0.9, side: THREE.DoubleSide });
  for (const side of [-1, 1]) {
    const pos = [], idx = []; let prev = -1;
    for (let k = 0; k <= nSeg; k++) {
      const t = tAt(k), f = track.frameAt(t), g = track.groundAt(t, side * (f.width / 2 + 0.5));
      if (g.kind !== 'wall') { prev = -1; continue; }
      const cave = track.sectorAt(t).key === 'ice_cavern';
      const base = v3(f.pos).addScaledVector(v3(f.right), side * (f.width / 2 + 0.4));
      const top = base.clone().addScaledVector(v3(f.up), cave ? 2.2 : 1.4).addScaledVector(v3(f.right), side * 0.8);
      const i = pos.length / 3; pos.push(base.x, base.y, base.z, top.x, top.y, top.z);
      if (prev >= 0) idx.push(prev, prev + 1, i, prev + 1, i + 1, i); prev = i;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, wallMat); m.name = 'SM_Track_SnowWall'; group.add(m);
  }

  // ---------- 얼음동굴 천장 (반투명 빙벽) ----------
  const caveMat = new THREE.MeshStandardMaterial({ color: 0x7cc4ec, roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.55, side: THREE.DoubleSide, emissive: 0x0b3d66, emissiveIntensity: 0.4 });
  function caveTube(frameFn, t0, t1, name) {
    const R = 14, segA = 14, pos = [], idx = []; let rows = 0;
    for (let k = Math.floor(t0 * nSeg); k <= Math.ceil(t1 * nSeg); k++) {
      const f = frameFn(tAt(k)); if (!f) continue;
      const w = Math.max(f.width / 2 + 3, 8);
      for (let a = 0; a <= segA; a++) {
        const ang = Math.PI * a / segA, x = Math.cos(ang) * w, y = Math.sin(ang) * R * (0.85 + 0.15 * Math.sin(k * 0.37 + a));
        const p = v3(f.pos).addScaledVector(v3(f.right), x).addScaledVector(v3(f.up), y);
        pos.push(p.x, p.y, p.z);
      }
      if (rows > 0) for (let a = 0; a < segA; a++) { const r0 = (rows - 1) * (segA + 1) + a, r1 = rows * (segA + 1) + a; idx.push(r0, r1, r0 + 1, r1, r1 + 1, r0 + 1); }
      rows++;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, caveMat); m.name = name; group.add(m);
  }
  const S3 = track.sectors.find(s => s.key === 'ice_cavern');
  caveTube(t => track.frameAt(t), S3.t0, S3.t1, 'SM_Track_CaveCeiling');
  for (const b of track.branches) {
    ribbon({ name: 'SM_Track_Branch_' + b.id, t0: b.t0, t1: b.t1, frameFn: t => track.branchFrame(b.id, t), latFn: (t, f) => [-f.width / 2, f.width / 2], hFn: () => 0.05, colorFn: () => 0xbfe6fb });
    caveTube(t => track.branchFrame(b.id, t), b.t0 + 0.004, b.t1 - 0.004, 'SM_Track_CaveCeiling_Branch');
  }

  // ---------- 기믹 메시 ----------
  const place = (mesh, t, lat = 0, h = 0, branch) => {
    const f = branch ? track.branchFrame(branch, t) : track.frameAt(t);
    if (!f) return mesh;
    const p = v3(f.pos).addScaledVector(v3(f.right), lat).addScaledVector(v3(f.up), h);
    const m = new THREE.Matrix4().makeBasis(v3(f.right), v3(f.up), v3(f.tan).negate());
    mesh.quaternion.setFromRotationMatrix(m); mesh.position.copy(p); return mesh;
  };
  const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...extra });
  for (const f of track.features) {
    if (f.type === 'ramp' || f.type === 'kicker') {      // 쐐기형 점프대 (진행 방향으로 상승)
      const sh = new THREE.Shape(); sh.moveTo(-f.length / 2, 0); sh.lineTo(f.length / 2, f.height); sh.lineTo(f.length / 2, 0); sh.lineTo(-f.length / 2, 0);
      const g = new THREE.ExtrudeGeometry(sh, { depth: f.width, bevelEnabled: false }); g.translate(0, 0, -f.width / 2); g.rotateY(Math.PI / 2);
      const m = new THREE.Mesh(g, std(f.type === 'ramp' ? 0xdff1fb : 0xa7d8f2)); m.name = `SM_Track_${f.type}_${f.t}`;
      group.add(place(m, f.t, f.lat));
    } else if (f.type === 'boostPad') {
      const g = new THREE.PlaneGeometry(f.width, f.length); g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, std(COL.boost, { emissive: 0xff5a00, emissiveIntensity: 0.6 })); m.name = 'SM_Track_BoostPad';
      group.add(place(m, f.t, f.lat, 0.05));
    } else if (f.type === 'grappleAnchor') {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.6, f.height, 8), std(0x556270, { metalness: 0.6 })); m.geometry.translate(0, f.height / 2, 0);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.25, 8, 20), std(0xffc83a, { emissive: 0xffa000, emissiveIntensity: 0.5 })); ring.position.y = f.height; m.add(ring);
      m.name = 'SM_Track_GrappleAnchor'; group.add(place(m, f.t, f.lat));
    } else if (f.type === 'navSign') {
      const m = new THREE.Group(); m.name = 'SM_Track_NavSign';
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 3), std(0x333333)); post.position.y = 1.5; m.add(post);
      const board = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.2, 0.15), std(0xffc83a, { emissive: 0xff8a00, emissiveIntensity: 0.8 })); board.position.y = 3.3; m.add(board);
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.2, 3), std(0x111111)); arrow.rotation.z = f.dir === 'left' ? Math.PI / 2 : -Math.PI / 2; arrow.position.set(0, 3.3, 0.1); m.add(arrow);
      group.add(place(m, f.t, f.lat));
    } else if (f.type === 'energyPickup') {
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.8), std(0xff5fa2, { emissive: 0xff2f7a, emissiveIntensity: 0.8 })); m.name = 'SM_Track_EnergyPickup'; m.userData.spin = true;
      group.add(place(m, f.t, f.lat, 1.4));
    } else if (f.type === 'iceBridge') {
      for (const side of [-1, 1]) {
        const pts = []; for (let t = f.t0; t <= f.t1; t += 2 / L) pts.push(v3(track.toWorld(t, side * (f.width / 2 + 0.2), 1.1)));
        const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.12, 6), std(0xcfefff)); m.name = 'SM_Track_BridgeRope'; group.add(m);
      }
    }
  }

  // ---------- 인스턴스 오브젝트 ----------
  const byType = {}; for (const o of track.objects) (byType[o.type] ||= []).push(o);
  function instanced(type, geo, mat, scaleFn = () => [1, 1, 1], hFn = () => 0) {
    const list = byType[type]; if (!list) return null;
    const im = new THREE.InstancedMesh(geo, mat, list.length); im.name = 'SM_Track_' + type;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    list.forEach((o, i) => {
      const p = v3(track.objectWorld(o)); p.y += hFn(o);
      q.setFromAxisAngle(up, (i * 2.399) % 6.283); s.set(...scaleFn(o));
      im.setMatrixAt(i, m4.compose(p, q, s));
    });
    im.castShadow = true; group.add(im); return im;
  }
  const tree = new THREE.ConeGeometry(1, 1, 7); tree.translate(0, 0.5, 0);
  instanced('firTree', tree, std(0x2f6b45), o => [o.h * 0.32, o.h, o.h * 0.32]);
  instanced('firTree', new THREE.ConeGeometry(1, 1, 7).translate(0, 0.5, 0), std(0xffffff), o => [o.h * 0.2, o.h * 0.35, o.h * 0.2], o => o.h * 0.68);
  instanced('icePillar', new THREE.CylinderGeometry(1, 1.2, 1, 6).translate(0, 0.5, 0), std(0xa9dcf7, { roughness: 0.1, transparent: true, opacity: 0.85 }), o => [o.r, o.h, o.r]);
  instanced('icicle', new THREE.ConeGeometry(0.6, 3, 6).rotateX(Math.PI), std(0xd8f3ff, { roughness: 0.05 }), () => [1, 1, 1], o => o.dropHeight);
  instanced('crystal', new THREE.OctahedronGeometry(0.6), std(0x7fe3ff, { emissive: 0x3fbfff, emissiveIntensity: 1.2 }), o => [0.6, o.h, 0.6], o => o.h / 2);
  instanced('rock', new THREE.DodecahedronGeometry(1), std(0x7d8791, { flatShading: true }), o => [o.r, o.r * 0.7, o.r]);
  instanced('flag', new THREE.BoxGeometry(0.15, 1, 0.15).translate(0, 0.5, 0), std(0x444444), o => [1, o.h, 1]);
  instanced('gatePole', new THREE.CylinderGeometry(0.1, 0.1, 1).translate(0, 0.5, 0), std(0xff4b2b), o => [1, o.h, 1]);
  // 눈사태 레인 표시(바닥 경고 줄무늬)
  (byType.avalancheLane || []).forEach(o => {
    const f = track.frameAt(o.t), g = new THREE.PlaneGeometry(f.width + 10, 6); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, std(0xffd2c2, { transparent: true, opacity: 0.6 })); m.name = 'SM_Track_AvalancheLane'; group.add(place(m, o.t, 0, 0.04));
    const ball = new THREE.Mesh(new THREE.SphereGeometry(o.ballRadius, 16, 12), std(0xffffff)); ball.name = 'SM_Track_Snowball'; ball.userData = { lane: o, frame: f }; group.add(ball);
  });

  // ---------- 메인 스타디움 ----------
  const st = track.data.stadium, stadium = new THREE.Group(); stadium.name = 'SM_Stadium'; group.add(stadium);
  const tierMat = std(0xc9dbe8), tierMat2 = std(0xa9bccb);
  const crowdColors = [0xff4b2b, 0x2a8fd6, 0xffc83a, 0x3e9a3a, 0xe9649e, 0xffffff, 0x7a5238];
  const crowd = new THREE.InstancedMesh(new THREE.BoxGeometry(0.6, 1, 0.6).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ roughness: 0.8 }), 2600);
  crowd.name = 'SM_Stadium_CrowdPlaceholder'; let ci = 0; const m4 = new THREE.Matrix4(), c = new THREE.Color();
  for (const side of [-1, 1]) for (let tier = 0; tier < st.stands.tiers; tier++) {
    const pos = [], idx = []; let prev = -1;
    for (let k = Math.floor((st.t0 - 1) * nSeg); k <= Math.ceil(st.t1 * nSeg); k++) {
      const t = tAt((k + nSeg) % nSeg), f = track.frameAt(t);
      const lat = side * (f.width / 2 + st.stands.offset + tier * st.stands.tierD), y = (tier + 1) * st.stands.tierH;
      const a = v3(f.pos).addScaledVector(v3(f.right), lat), b = a.clone().addScaledVector(v3(f.right), side * st.stands.tierD);
      a.y += y; b.y += y; const i = pos.length / 3; pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
      if (prev >= 0) idx.push(prev, prev + 1, i, prev + 1, i + 1, i); prev = i;
      if (k % 2 === 0 && ci < crowd.count && Math.random() < 0.85) {
        const p = a.clone().lerp(b, 0.5); m4.makeTranslation(p.x, p.y, p.z); crowd.setMatrixAt(ci, m4);
        crowd.setColorAt(ci, c.setHex(crowdColors[ci % crowdColors.length])); ci++;
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    stadium.add(new THREE.Mesh(g, tier % 2 ? tierMat : tierMat2));
  }
  crowd.count = ci; stadium.add(crowd);
  // 아치형 전광판 + 출발 신호등
  {
    const f = track.frameAt(st.archT), w = f.width / 2 + 3;
    const arch = new THREE.Mesh(new THREE.TorusGeometry(w, 1.1, 10, 40, Math.PI), std(0x0f2740, { metalness: 0.3 })); arch.name = 'SM_Stadium_FinishArch';
    stadium.add(place(arch, st.archT, 0, 0));
    const board = new THREE.Mesh(new THREE.BoxGeometry(16, 4.5, 0.6), std(0x0f2740, { emissive: 0x123a66, emissiveIntensity: 0.6 })); board.name = 'SM_Stadium_Scoreboard';
    stadium.add(place(board, st.archT, 0, w + 2.5));
    const lights = new THREE.Group(); lights.name = 'SM_Stadium_StartLights';
    const lc = { red: 0xff2a2a, yellow: 0xffd02a, blue: 0x2a8fff };
    st.signalLights.forEach((k, i) => { const b = new THREE.Mesh(new THREE.SphereGeometry(0.9, 16, 12), new THREE.MeshStandardMaterial({ color: lc[k], emissive: lc[k], emissiveIntensity: 0.15 })); b.position.x = (i - 1) * 2.4; b.name = 'Light_' + k; lights.add(b); });
    stadium.add(place(lights, st.archT, 0, w - 1.2));
    const line = new THREE.Mesh(new THREE.PlaneGeometry(f.width, 1.5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff })); line.name = 'SM_Stadium_FinishLine';
    stadium.add(place(line, st.finishT, 0, 0.06));
  }
  // 스타팅 그리드 표시
  st.grid.forEach(g => { const m = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.3).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff })); m.name = 'SM_Stadium_Grid_' + g.slot; stadium.add(place(m, g.t, g.lat, 0.05)); });
  // 피트 텐트 + 중계석(자리만)
  const tentColors = { Penguin: 0x2b6fd6, WhiteTiger: 0x2a8fd6, BrownBear: 0x7a5238, Rhino: 0x46709e, Crocodile: 0x3e9a3a, PinkCat: 0xe9649e, Military: 0x64743a, OrangeRabbit: 0xf0841a, GiraffeMonkey: 0xe0a91c };
  st.pits.forEach(p => { const m = new THREE.Mesh(new THREE.ConeGeometry(4, 4, 4).translate(0, 2, 0), std(tentColors[p.team] || 0xffffff)); m.name = 'SM_Stadium_Pit_' + p.team; stadium.add(place(m, p.t, p.lat)); });
  { const b = st.booth, m = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d).translate(0, b.h / 2, 0), std(0x0f2740)); m.name = 'SM_Stadium_BroadcastBooth'; stadium.add(place(m, b.t, b.lat)); }

  // ---------- 환경: 바닥 설원, 심연 ----------
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(14000, 14000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xeef6fb }));
  const [gcx, gcz] = track.data.minimap.center; ground.position.set(gcx, track.meta.stats.elevMin - 90, gcz); ground.name = 'SM_Env_Ground'; group.add(ground);

  // 매 프레임 애니메이션 (눈덩이, 픽업 회전, 신호등)
  const balls = group.children.filter(o => o.name === 'SM_Track_Snowball');
  const spins = group.children.filter(o => o.userData.spin);
  function update(time) {
    for (const b of balls) {
      const { lane, frame } = b.userData, cyc = ((time + lane.phase) % lane.periodSec) / lane.periodSec;
      const span = frame.width + 40, lat = lane.dir * (cyc * span - span / 2);
      b.position.copy(v3(track.toWorld(lane.t, lat, lane.ballRadius))); b.visible = cyc < 0.9;
    }
    for (const s of spins) s.rotation.y = time * 2;
  }
  function setStartLight(k) { const L2 = stadium.getObjectByName('SM_Stadium_StartLights'); L2?.children.forEach(b => b.material.emissiveIntensity = b.name === 'Light_' + k ? 2.2 : 0.15); }
  return { group, update, setStartLight };
}
