// 그래픽 공용 설정: 품질 단계, 대기(하늘·환경광·안개), 재질 보정
//   - 밝기는 태양광 + toneMappingExposure 로, 전체 조명(Hemisphere)은 낮게
//   - 하늘은 물리 기반 Sky 셰이더, 환경광(IBL)은 그 하늘을 PMREM 으로 구운 것
//     (assets/env/winter.hdr 가 있으면 Poly Haven HDRI 로 환경광을 대신 씀)
//   - 안개: 섹터 안개(FogExp2) + 거리에 따른 푸른 대기 원근(aerial perspective), 가까운 거리는 또렷하게
import * as THREE from 'three';
import { Sky } from '../vendor/objects/Sky.js';

// ---------- 품질 단계 ----------
export const QUALITY = {
  low:  { label: '낮음', maxDpr: 1,   shadow: 'single', shadowSize: 1024, shadowRange: 45, cascades: 0, maxFar: 0,   ao: false, bloom: false, smaa: false, fxaa: false, motionBlur: false, tex: 256,  aniso: 2, snow: 1500, trails: 400,  spray: 300,  castTerrain: false, treeShadow: false },
  mid:  { label: '중간', maxDpr: 1.5, shadow: 'csm',    shadowSize: 1024, shadowRange: 0,  cascades: 3, maxFar: 320, ao: 'half', bloom: true, smaa: true, fxaa: false, motionBlur: false, tex: 512,  aniso: 4, snow: 3000, trails: 900,  spray: 700,  castTerrain: false, treeShadow: true },
  high: { label: '높음', maxDpr: 2,   shadow: 'csm',    shadowSize: 2048, shadowRange: 0,  cascades: 4, maxFar: 600, ao: 'full', bloom: true, smaa: true, fxaa: false, motionBlur: true,  tex: 1024, aniso: 8, snow: 4000, trails: 1600, spray: 1200, castTerrain: true,  treeShadow: true },
};
export const isMobile = () => (typeof matchMedia !== 'undefined' && matchMedia('(pointer:coarse)').matches) || /Android|iPhone|iPad|Mobi/i.test(navigator.userAgent);
export const defaultQuality = () => (isMobile() ? 'low' : 'mid');
export const Q = q => QUALITY[q] || QUALITY[defaultQuality()];

// ---------- 태양 ----------
// 낮게 깔린 겨울 태양(고도 약 14°) → 그림자가 길고 뚜렷하게
export const SUN_ELEV = 14, SUN_AZIM = -128;
export function sunDir(elev = SUN_ELEV, azim = SUN_AZIM) {
  const e = THREE.MathUtils.degToRad(elev), a = THREE.MathUtils.degToRad(azim);
  return new THREE.Vector3(Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)).normalize();
}
export const SUN_COLOR = new THREE.Color('#ffd9ad');   // 따뜻한 양지
export const SKY_FILL = new THREE.Color('#9cc3ee');    // 푸른 음지(하늘빛)
export const GROUND_FILL = new THREE.Color('#7d8ea3');

// ---------- 공유 유니폼 (모든 보정 재질이 같은 객체를 참조) ----------
export const U = {
  uFogClear: { value: 0 },                              // 이 거리(m)까지는 섹터 안개 없음
  uAerial: { value: 1 / 2600 },                         // 대기 원근 밀도
  uAerialColor: { value: new THREE.Color('#8fb3dc') },  // 먼 산일수록 이 색으로
  uAerialMax: { value: 0.72 },
  uTime: { value: 0 },
  uSunDir: { value: sunDir() },
  uSparkle: { value: 1 },                               // 눈 반짝임 세기(품질별)
  uEnvTint: { value: new THREE.Color(1, 1, 1) },
  uEnvSpec: { value: new THREE.Color(1, 1, 1) },        // 반사 환경광(동굴 안: 하늘이 비치지 않게 크게 줄임)        // 환경광 색·세기 (얼음동굴 안에서는 푸르고 어둡게)
};

// ---------- 하늘 + 환경광 ----------
function makeSky(scale) {
  const sky = new Sky();
  sky.scale.setScalar(scale);
  const u = sky.material.uniforms;
  u.turbidity.value = 3.2; u.rayleigh.value = 1.35; u.mieCoefficient.value = 0.0035; u.mieDirectionalG.value = 0.86;
  u.sunPosition.value.copy(sunDir());
  // 지평선 근처를 대기색으로 살짝 덮어 지형 안개와 이어지게
  u.uHaze = { value: new THREE.Color('#b9d0e8') }; u.uHazeAmt = { value: 0.55 }; u.uHazeTop = { value: 0.22 }; u.uSkyGain = { value: 1.0 };
  sky.material.fragmentShader = sky.material.fragmentShader
    .replace('uniform vec3 up;', 'uniform vec3 up;\nuniform vec3 uHaze; uniform float uHazeAmt; uniform float uHazeTop; uniform float uSkyGain;')
    .replace('gl_FragColor = vec4( retColor, 1.0 );', `
      float hz = smoothstep( uHazeTop, -0.02, direction.y );
      retColor = mix( retColor * uSkyGain, uHaze, hz * uHazeAmt );
      gl_FragColor = vec4( retColor, 1.0 );`);
  sky.material.depthWrite = false; sky.frustumCulled = false; sky.renderOrder = -10;
  return sky;
}

export async function createAtmosphere(renderer, { hdrUrl = 'assets/env/winter.hdr' } = {}) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  // 1) 물리 기반 하늘 → PMREM (항상 사용 가능, 태양 방향과 일치)
  const envScene = new THREE.Scene();
  envScene.add(makeSky(900));
  // 눈밭 반사광: 아래쪽 반구를 밝은 회청색으로
  const ground = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color('#a9b9cc').multiplyScalar(0.55), side: THREE.BackSide }));
  envScene.add(ground);
  let envTex = pmrem.fromScene(envScene, 0, 1, 2000).texture, source = 'sky';
  // 2) HDRI 가 있으면 환경광은 HDRI 로 (Poly Haven CC0 겨울 HDRI 권장, CREDITS.md 참고)
  try {
    const head = await fetch(hdrUrl, { method: 'HEAD' });
    if (head.ok) {
      const { RGBELoader } = await import('../vendor/loaders/RGBELoader.js');
      const hdr = await new RGBELoader().loadAsync(hdrUrl);
      hdr.mapping = THREE.EquirectangularReflectionMapping;
      envTex = pmrem.fromEquirectangular(hdr).texture; hdr.dispose(); source = 'hdri';
    }
  } catch (e) { /* 없으면 하늘 PMREM */ }
  pmrem.dispose();
  return { envTex, source, makeSky };
}

// ---------- 재질 보정 ----------
// 이름(Blender 재질 이름) → 색·거칠기·환경광. 눈은 순백이 아니라 약간 낮은 반사율(0.8 안팎)이어야
// 양지(따뜻한 태양)와 음지(푸른 하늘빛)의 차이가 보입니다. 도로(다져진 눈)는 주변 눈보다 확실히 어둡고 매끈하게.
export const GRADE = {
  Snow:        { color: '#e9eef4', rough: 0.93, env: 0.9, kind: 'snow' },
  SnowBank:    { color: '#e2e9f1', rough: 0.9,  env: 0.9, kind: 'snow' },
  SnowBlue:    { color: '#d3e0ee', rough: 0.9,  env: 0.9, kind: 'snow' },
  Cloud:       { color: '#f4f7fb', rough: 1.0,  env: 0.6 },
  RoadSnow:    { color: '#aab8c7', rough: 0.58, env: 0.75, kind: 'road' },
  RampSnow:    { color: '#c3d1df', rough: 0.6,  env: 0.8, kind: 'road' },
  RoadIce:     { color: '#4c93bd', rough: 0.05, env: 1.6, kind: 'ice' },
  Ice:         { color: '#8fcbe8', rough: 0.06, env: 1.5, kind: 'ice' },
  IceBlue:     { color: '#7fbfe4', rough: 0.08, env: 1.4, kind: 'ice' },
  Glacier:     { color: '#4f9fd0', rough: 0.12, env: 1.4, kind: 'ice' },
  IceWall:     { color: '#5eaee0', rough: 0.1,  env: 1.4, kind: 'ice', emissive: '#0d4f86', ei: 0.35 },
  CaveIce:     { color: '#3f93cf', rough: 0.12, env: 1.4, kind: 'ice', emissive: '#1a6db8', ei: 0.55 },
  Rock:        { color: '#646d78', rough: 0.92, env: 0.6, kind: 'rock' },
  RockDark:    { color: '#474f5a', rough: 0.95, env: 0.5, kind: 'rock' },
  MountainRock:{ color: '#5d6876', rough: 0.95, env: 0.6, kind: 'rock' },
  Stone:       { color: '#7c818a', rough: 0.9,  env: 0.6, kind: 'rock' },
  Pine:        { color: '#25543b', rough: 0.85, env: 0.5, kind: 'foliage' },
  PineDark:    { color: '#1b4230', rough: 0.85, env: 0.5, kind: 'foliage' },
  Trunk:       { color: '#5a3a24', rough: 0.9,  env: 0.5, kind: 'bark' },
  Log:         { color: '#9a6239', rough: 0.85, env: 0.5, kind: 'log' },
  LogDark:     { color: '#6a3f22', rough: 0.88, env: 0.5, kind: 'log' },
  LogEnd:      { color: '#c99a62', rough: 0.85, env: 0.5, kind: 'log' },
  Plank:       { color: '#8f5f36', rough: 0.85, env: 0.5, kind: 'log' },
  Roof:        { color: '#6b4a3a', rough: 0.8,  env: 0.6 },
  Glass:       { color: '#ffd38a', rough: 0.2,  env: 1.0, emissive: '#ffb04a', ei: 2.2, glow: true },
  BoothGlass:  { color: '#a7d8f2', rough: 0.1,  env: 1.2, emissive: '#ffd58a', ei: 1.2, glow: true },
  Lamp:        { emissive: '#ffcf7a', ei: 4.0, glow: true },
  BoostPad:    { emissive: '#ff5a00', ei: 3.0, glow: true, fogSoft: 0.6 },
  Chevron:     { emissive: '#ffe14a', ei: 3.5, glow: true, fogSoft: 0.5 },
  SignBoard:   { emissive: '#ff8a00', ei: 1.6, glow: true, fogSoft: 0.45 },
  CheckBanner: { fogSoft: 0.6, glow: true },
  FloodLamp:   { glow: true },
  Screen:      { glow: true },
  StageGlow:   { glow: true },
  Sector:      { ei: 0.9, glow: true, fogSoft: 0.4 },   // 구간 색 가장자리 라인: 안개 속에서도 길 모양이 보이게
};

// 재질 하나를 보정: 그림자·안개·환경광. 같은 재질을 두 번 처리하지 않음.
export function gradeMaterial(m, { csm = null, extraHook = null, texFor = null } = {}) {
  if (!m || m.userData.graded) return m;
  m.userData.graded = true;
  const key = Object.keys(GRADE).find(k => m.name === k || m.name.startsWith(k + '.')) || (/^Sector\d/.test(m.name) ? 'Sector' : null);
  const g = GRADE[key] || {};
  if (m.isMeshStandardMaterial) {
    if (g.color) m.color.set(g.color);
    if (g.rough != null) m.roughness = g.rough;
    m.envMapIntensity = g.env ?? 0.8;
    if (g.emissive) { m.emissive.set(g.emissive); m.emissiveIntensity = g.ei ?? 1; } else if (g.ei != null) m.emissiveIntensity = g.ei;
    if (m.flatShading) { m.flatShading = false; m.needsUpdate = true; }
  }
  m.userData.kind = g.kind || null; m.userData.glow = !!g.glow;
  patchShader(m, { fogSoft: g.fogSoft ?? 1, csm, extraHook: extraHook || (texFor ? texFor(m) : null) });
  return m;
}

// onBeforeCompile 체인: CSM(있으면) → 안개/대기 → 추가 훅(텍스처 등)
export function patchShader(m, { fogSoft = 1, csm = null, extraHook = null } = {}) {
  if (csm && (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial)) csm.setupMaterial(m);
  const csmHook = m.onBeforeCompile;
  const soft = { value: fogSoft };
  m.onBeforeCompile = (shader, r) => {
    if (csmHook && csmHook !== THREE.Material.prototype.onBeforeCompile) csmHook.call(m, shader, r);
    Object.assign(shader.uniforms, U, { uFogSoft: soft });
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>
        uniform float uFogClear; uniform float uAerial; uniform vec3 uAerialColor; uniform float uAerialMax; uniform float uFogSoft; uniform vec3 uEnvTint; uniform vec3 uEnvSpec;`)
      .replace('#include <fog_fragment>', FOG_GLSL)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        #if defined( USE_ENVMAP ) && defined( STANDARD )
          iblIrradiance *= uEnvTint; radiance *= uEnvSpec;
        #endif`);
    if (extraHook) extraHook(shader, m);
    m.userData.shader = shader;
  };
  const prevKey = m.customProgramCacheKey?.bind(m);
  m.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|nf' + (extraHook ? extraHook.key || 'x' : '') + (csm ? 'c' + csm.cascades : '');
  m.needsUpdate = true;
}

const FOG_GLSL = /* glsl */`
#ifdef USE_FOG
  float fogD = max( vFogDepth - uFogClear, 0.0 );
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * fogD * fogD );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  // 대기 원근: 멀수록 푸르고 흐리게 (섹터 안개와 별개, km 단위)
  float aer = ( 1.0 - exp( - vFogDepth * uAerial ) ) * uAerialMax;
  gl_FragColor.rgb = mix( gl_FragColor.rgb, uAerialColor, aer );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor * uFogSoft );
#endif
`;

// 섹터 안개 색: trackData 의 색을 기본으로 하되, 하늘빛 대기색 쪽으로 당겨 깊이감을 줌
const ATMOS = new THREE.Color('#9dbbdb');
export function sectorFog(sec) {
  const c = new THREE.Color(sec.fog.color);
  // 안개 구간: 바로 앞(약 12 m)은 또렷하게 → 트랙·표지판 대비 확보, 그 너머는 trackData 의 시야(20 m) 그대로 흐려짐
  if (sec.key === 'mist_valley') return { color: c.lerp(new THREE.Color('#e2eaf2'), 0.6), clear: Math.max(sec.fog.near, 12), aerial: 1 / 900, env: [1, 1, 1], sky: [0.95, 0.9] };
  if (sec.key === 'ice_cavern') return { color: c.lerp(new THREE.Color('#2a6fa8'), 0.45), clear: 14, aerial: 1 / 1800, env: [0.38, 0.62, 0.95], spec: [0.05, 0.12, 0.22], sky: [0.7, 0.4] };
  return { color: c.lerp(ATMOS, 0.5), clear: Math.min(60, sec.fog.near * 0.25), aerial: 1 / 2600, env: [1, 1, 1], sky: [0.55, 0.22] };
}
