// PBR 텍스처(KTX2) 불러오기 + 재질 종류별 셰이더 훅
//   - 텍스처: assets/textures/<해상도>/<세트>_{albedo,normal}.ktx2  (albedo.a = 거칠기)
//     해상도는 품질 단계별(고 1024 / 중 512 / 저 256)
//   - UV 가 없는 지형·바위·나무는 월드 좌표 삼면 투영(triplanar), 도로는 Blender 가 넣은 UV(가로 = 폭, 세로 = 진행 거리)
//   - 반복 무늬가 티 나지 않게 큰 스케일 샘플을 한 번 더 섞음(고·중)
//   - 재질 색(gfx.js GRADE)은 평균색으로 유지하고 텍스처는 명암·결만 더함
import * as THREE from 'three';
import { U } from './gfx.js';

// 세트별: 반복 크기(m), 노멀 세기, 텍스처 평균 밝기(원본 albedo 평균 근사), 거칠기 평균
export const SETS = {
  snow:   { scale: 3.2, macro: 23, normal: 0.7, mean: [0.91, 0.93, 0.96], rough: 0.9 },
  packed: { scale: 4.0, macro: 29, normal: 1.0, mean: [0.73, 0.78, 0.83], rough: 0.55 },
  ice:    { scale: 9.0, macro: 37, normal: 0.35, mean: [0.40, 0.66, 0.82], rough: 0.12 },
  rock:   { scale: 4.5, macro: 37, normal: 1.2, mean: [0.40, 0.42, 0.46], rough: 0.88 },
  bark:   { scale: 1.6, macro: 9,  normal: 1.2, mean: [0.30, 0.21, 0.15], rough: 0.9 },
  log:    { scale: 2.2, macro: 13, normal: 1.0, mean: [0.52, 0.34, 0.20], rough: 0.8 },
};
// 재질 종류(gfx.js GRADE.kind) → 텍스처 세트
const KIND_SET = { snow: 'snow', road: 'packed', ice: 'ice', rock: 'rock', bark: 'bark', log: 'log' };

export async function loadTextures(renderer, size = 512) {
  if (globalThis.TEXTURE_PNG) return loadPng(renderer);   // KTX2 를 못 올리는 곳(웹 공유 페이지 등)용: assets/textures/png512/*.png
  let loader;
  try {
    const { KTX2Loader } = await import('../vendor/loaders/KTX2Loader.js');
    loader = new KTX2Loader().setTranscoderPath('vendor/libs/basis/').detectSupport(renderer);
  } catch (e) { console.warn('[텍스처] KTX2Loader 실패', e); return null; }
  const out = {}, aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  await Promise.all(Object.keys(SETS).map(async k => {
    try {
      const [a, n] = await Promise.all(['albedo', 'normal'].map(m => loader.loadAsync(globalThis.ASSET_URLS?.[`assets/textures/${size}/${k}_${m}.ktx2`] || `assets/textures/${size}/${k}_${m}.ktx2`)));
      for (const t of [a, n]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; }
      a.colorSpace = THREE.SRGBColorSpace; n.colorSpace = THREE.NoColorSpace;
      out[k] = { albedo: a, normal: n };
    } catch (e) { console.warn('[텍스처] 없음:', k, size); }
  }));
  loader.dispose();
  return Object.keys(out).length ? out : null;
}

async function loadPng(renderer) {
  const L = new THREE.TextureLoader(), out = {}, aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  await Promise.all(Object.keys(SETS).map(async k => {
    try {
      const [a, n] = await Promise.all(['albedo', 'normal'].map(m => L.loadAsync(`assets/textures/png512/${k}_${m}.png`)));
      for (const t of [a, n]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.flipY = false; t.premultiplyAlpha = false; t.needsUpdate = true; }
      a.colorSpace = THREE.SRGBColorSpace; n.colorSpace = THREE.NoColorSpace;
      out[k] = { albedo: a, normal: n };
    } catch (e) { console.warn('[텍스처] PNG 없음:', k); }
  }));
  return Object.keys(out).length ? out : null;
}

// gradeMaterial 의 extraHook 으로 넘길 훅을 만듦 (재질 종류에 맞는 세트가 없으면 null)
export function textureHook(m, tex, { macro = true } = {}) {
  const set = tex && KIND_SET[m.userData.kind];
  if (!set || !tex[set] || !m.isMeshStandardMaterial) return null;
  const S = SETS[set], T = tex[set], uv = set === 'packed';
  const uni = {
    tAlb: { value: T.albedo }, tNrm: { value: T.normal },
    uTexScale: { value: 1 / S.scale }, uTexMacro: { value: 1 / S.macro }, uNrmStr: { value: S.normal },
    uTexMean: { value: new THREE.Vector3(...S.mean) }, uRoughMean: { value: S.rough },
  };
  const hook = (shader) => {
    Object.assign(shader.uniforms, uni);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTxW; varying vec3 vTxN; varying vec2 vTxUv;')
      .replace('#include <fog_vertex>', `#include <fog_vertex>
        {
          mat4 txM = modelMatrix;
          #ifdef USE_INSTANCING
            txM = modelMatrix * instanceMatrix;
          #endif
          vTxW = ( txM * vec4( transformed, 1.0 ) ).xyz;
          vTxN = normalize( mat3( txM ) * objectNormal );
          vTxUv = uv;
        }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vTxW; varying vec3 vTxN; varying vec2 vTxUv;
        uniform sampler2D tAlb; uniform sampler2D tNrm;
        uniform vec3 uSunDir; uniform float uSparkle;
        uniform float uTexScale; uniform float uTexMacro; uniform float uNrmStr; uniform vec3 uTexMean; uniform float uRoughMean;
        vec3 txW3( vec3 n ) { vec3 w = pow( abs( n ), vec3( 4.0 ) ); return w / ( w.x + w.y + w.z ); }
        vec4 txTri( sampler2D t, vec3 p, vec3 w ) {
          return texture2D( t, p.zy ) * w.x + texture2D( t, p.xz ) * w.y + texture2D( t, p.xy ) * w.z;
        }
        // 삼면 투영 노멀(Whiteout 블렌드) → 월드 노멀
        vec3 txTriN( vec3 p, vec3 n, vec3 w, float s ) {
          vec3 tx = texture2D( tNrm, p.zy ).xyz * 2.0 - 1.0;
          vec3 ty = texture2D( tNrm, p.xz ).xyz * 2.0 - 1.0;
          vec3 tz = texture2D( tNrm, p.xy ).xyz * 2.0 - 1.0;
          tx.xy *= s; ty.xy *= s; tz.xy *= s;
          vec3 nx = vec3( tx.xy + n.zy, abs( tx.z ) * n.x );
          vec3 ny = vec3( ty.xy + n.xz, abs( ty.z ) * n.y );
          vec3 nz = vec3( tz.xy + n.xy, abs( tz.z ) * n.z );
          return normalize( nx.zyx * w.x + ny.xzy * w.y + nz * w.z );
        }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 txN = normalize( vTxN );
        vec3 txWt = txW3( txN );
        #ifdef TX_UV
          vec4 txA = texture2D( tAlb, vTxUv );
          ${macro ? 'txA = mix( txA, texture2D( tAlb, vTxUv * 0.137 + 0.31 ), 0.35 );' : ''}
        #else
          vec4 txA = txTri( tAlb, vTxW * uTexScale, txWt );
          ${macro ? 'txA = mix( txA, txTri( tAlb, vTxW * uTexMacro + 0.37, txWt ), 0.4 );' : ''}
        #endif
        diffuseColor.rgb *= clamp( txA.rgb / uTexMean, 0.0, 1.6 );`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        #ifdef TX_SCATTER
          // 얼음 속 푸른 산란광: 얇은 곳(밝은 결)일수록, 비스듬히 볼수록 더 빛남
          float txLum = dot( txA.rgb, vec3( 0.3, 0.5, 0.2 ) );
          float txFr = pow( 1.0 - abs( dot( normalize( vNormal ), normalize( vViewPosition ) ) ), 2.0 );
          totalEmissiveRadiance *= 0.45 + txLum * 1.6 + txFr * 1.2;
        #endif`)
      .replace('#include <opaque_fragment>', `
        #ifdef TX_SPARKLE
        {
          // 눈 결정 반짝임: 5 cm 격자마다 무작위 방향의 작은 면 — 태양 반사 각이 맞으면(특히 역광) 반짝
          vec3 cell = floor( vTxW * 20.0 );
          float hs = fract( sin( dot( cell, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 );
          vec3 rn = normalize( txN * 1.6 + vec3( fract( hs * 13.17 ), fract( hs * 71.73 ), fract( hs * 5.31 ) ) - 0.5 );
          vec3 vw = normalize( cameraPosition - vTxW );
          float g = pow( max( dot( reflect( - vw, rn ), uSunDir ), 0.0 ), 900.0 ) * step( 0.55, hs );
          float dist = length( cameraPosition - vTxW );
          float lit = smoothstep( 0.0, 0.15, dot( txN, uSunDir ) );
          outgoingLight += vec3( 1.0, 0.95, 0.85 ) * g * lit * uSparkle * 14.0 * ( 1.0 - smoothstep( 25.0, 70.0, dist ) );
        }
        #endif
        #include <opaque_fragment>`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp( roughnessFactor * txA.a / uRoughMean, 0.02, 1.0 );`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 nW;
          #ifdef TX_UV
            // 도로: UV(가로 = 폭, 세로 = 진행) 기준 접선공간 — 화면 미분으로 접선 계산
            vec3 dp1 = dFdx( vTxW ), dp2 = dFdy( vTxW ); vec2 du1 = dFdx( vTxUv ), du2 = dFdy( vTxUv );
            vec3 tg = dp1 * du2.y - dp2 * du1.y;
            tg = dot( tg, tg ) > 1e-12 ? normalize( tg ) : normalize( cross( txN, vec3( 0.0, 0.0, 1.0 ) ) );
            vec3 bt = normalize( cross( txN, tg ) );
            vec3 tn = texture2D( tNrm, vTxUv ).xyz * 2.0 - 1.0; tn.xy *= uNrmStr;
            nW = normalize( tg * tn.x + bt * tn.y + txN * tn.z );
          #else
            nW = txTriN( vTxW * uTexScale, txN, txWt, uNrmStr );
            ${macro ? 'nW = normalize( nW + ( txTriN( vTxW * uTexMacro + 0.37, txN, txWt, uNrmStr * 1.6 ) - txN ) * 0.6 );' : ''}
          #endif
          #ifdef DOUBLE_SIDED
            nW *= faceDirection;
          #endif
          normal = normalize( ( viewMatrix * vec4( nW, 0.0 ) ).xyz );
        }`);
  };
  m.defines = m.defines || {};
  if (uv) m.defines.TX_UV = '';
  if (set === 'snow') m.defines.TX_SPARKLE = '';
  if (set === 'ice' && m.emissiveIntensity > 0 && m.emissive.getHex() !== 0) m.defines.TX_SCATTER = '';
  hook.key = 'tx' + set + (macro ? 'm' : '') + (m.defines.TX_SCATTER != null ? 's' : '') + (m.defines.TX_SPARKLE != null ? 'k' : '');
  return hook;
}
