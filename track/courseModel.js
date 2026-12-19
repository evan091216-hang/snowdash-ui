// Blender 로 만든 코스(models/course_northpia.glb)를 불러와 trackMesh.js 와 같은 모양의 객체를 돌려줍니다.
//   const T = await loadCourseModel(THREE, track);   // { group, update(time), setStartLight(key), source: 'blender' }
// 정적인 지형·도로·기믹·스타디움은 GLB, 움직이는 것(에너지 픽업, 눈사태 눈덩이)은 여기서 만듭니다.
// 파일이 없거나 읽지 못하면 null 을 돌려주니, 호출하는 쪽에서 buildTrackScene(절차적 메시)으로 대체하세요.
// 파일을 다른 주소에 올려 둔 경우(예: 웹 공유 페이지) window.ASSET_URLS = { 'models/…glb': '실제 주소' } 로 바꿔 부를 수 있음
export const assetUrl = p => globalThis.ASSET_URLS?.[p] || p;

export async function loadCourseModel(THREE, track, url = 'models/course_northpia.glb') {
  url = assetUrl(url);
  let gltf;
  try {
    const { GLTFLoader } = await import('../vendor/loaders/GLTFLoader.js');
    const { MeshoptDecoder } = await import('../vendor/libs/meshopt_decoder.module.js');
    const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
    gltf = await loader.loadAsync(url);
  } catch (e) { console.warn('[코스] Blender GLB 를 읽지 못해 절차적 메시로 대체합니다:', url, e); return null; }

  const group = new THREE.Group(); group.name = 'Track_Northpia_Blender';
  group.add(gltf.scene);
  const v3 = a => new THREE.Vector3(a[0], a[1], a[2]);
  gltf.scene.traverse(o => {
    if (!o.isMesh) return;
    o.matrixAutoUpdate = false; o.updateMatrix();
    const m = o.material;
    // 동굴 천장은 안쪽에서 보이도록 양면 (Blender 쪽 면 방향과 무관하게)
    if (m && /Cave|Branch_Ceiling/.test(m.name + o.name)) m.side = THREE.DoubleSide;
    if (/Course_Terrain|Course_GroundFar|Course_FarMountains/.test(o.name)) o.frustumCulled = false;
  });
  gltf.scene.updateMatrixWorld(true);

  // 출발 신호등: 재질을 따로 갖고 있는 Light_red / Light_yellow / Light_blue
  const lights = {};
  for (const k of ['red', 'yellow', 'blue']) {
    const o = gltf.scene.getObjectByName('Light_' + k);
    if (o) { o.material = o.material.clone(); o.material.emissiveIntensity = 0.15; lights[k] = o; }
  }
  function setStartLight(k) { for (const [key, o] of Object.entries(lights)) o.material.emissiveIntensity = key === k ? 3.0 : 0.15; }

  // 움직이는 것: 에너지 픽업(회전), 눈사태 눈덩이
  const place = (mesh, t, lat = 0, h = 0) => {
    const f = track.frameAt(t);
    mesh.position.copy(v3(f.pos).addScaledVector(v3(f.right), lat).addScaledVector(v3(f.up), h));
    mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(v3(f.right), v3(f.up), v3(f.tan).negate()));
    return mesh;
  };
  const spins = [], balls = [];
  const pickMat = new THREE.MeshStandardMaterial({ color: 0xff5fa2, emissive: 0xff2f7a, emissiveIntensity: 1.2, roughness: 0.3 });
  for (const f of track.features) if (f.type === 'energyPickup') {
    const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.8), pickMat); m.name = 'Dyn_EnergyPickup';
    group.add(place(m, f.t, f.lat, 1.4)); spins.push(m);
  }
  const ballMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 });
  for (const o of track.objects) if (o.type === 'avalancheLane') {
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(o.ballRadius, 2), ballMat); b.name = 'Dyn_Snowball';
    b.userData = { lane: o, frame: track.frameAt(o.t) }; group.add(b); balls.push(b);
  }
  function update(time) {
    for (const b of balls) {
      const { lane, frame } = b.userData, cyc = ((time + lane.phase) % lane.periodSec) / lane.periodSec;
      const span = frame.width + 40, lat = lane.dir * (cyc * span - span / 2);
      b.position.copy(v3(track.toWorld(lane.t, lat, lane.ballRadius))); b.rotation.x = time * 3; b.visible = cyc < 0.9;
    }
    for (const s of spins) s.rotation.y = time * 2;
  }
  return { group, update, setStartLight, source: 'blender' };
}

// 로비 배경(models/lobby_village.glb). 실패하면 null.
export async function loadLobbyModel(THREE, url = 'models/lobby_village.glb') {
  url = assetUrl(url);
  try {
    const { GLTFLoader } = await import('../vendor/loaders/GLTFLoader.js');
    const { MeshoptDecoder } = await import('../vendor/libs/meshopt_decoder.module.js');
    const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
    const g = await loader.loadAsync(url);
    g.scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return g.scene;
  } catch (e) { console.warn('[로비] 배경 GLB 를 읽지 못했습니다:', url, e); return null; }
}
