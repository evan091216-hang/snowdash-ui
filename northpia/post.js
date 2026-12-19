// 후처리: GTAO(주변광 차폐) → 은은한 Bloom → 속도 모션 블러 + 비네팅 → 톤매핑(OutputPass) → SMAA
// 품질: 저 = 후처리 없음(MSAA 직접 렌더), 중 = AO 절반 해상도 + Bloom + SMAA, 고 = AO 전체 + Bloom + 모션 블러 + SMAA
import * as THREE from 'three';
import { EffectComposer } from '../vendor/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/postprocessing/RenderPass.js';
import { ShaderPass } from '../vendor/postprocessing/ShaderPass.js';
import { OutputPass } from '../vendor/postprocessing/OutputPass.js';

// 비네팅 + 화면 중심(소실점) 쪽으로 번지는 속도 블러. 선형 HDR 단계에서 적용.
const FinishShader = {
  uniforms: { tDiffuse: { value: null }, uBlur: { value: 0 }, uVignette: { value: 0.22 }, uCenter: { value: new THREE.Vector2(0.5, 0.52) }, uAspect: { value: 1.7 } },
  vertexShader: /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uBlur; uniform float uVignette; uniform vec2 uCenter; uniform float uAspect;
    varying vec2 vUv;
    void main() {
      vec2 d = vUv - uCenter;
      vec4 col = texture2D( tDiffuse, vUv );
      if ( uBlur > 0.001 ) {
        // 가장자리일수록 강하게(가운데 썰매·트랙은 또렷하게)
        float edge = smoothstep( 0.12, 0.62, length( d * vec2( uAspect / 1.7, 1.0 ) ) );
        vec2 stepv = d * uBlur * edge * 0.035;
        vec4 acc = col; float w = 1.0;
        for ( int i = 1; i <= 7; i ++ ) { float k = float( i ) / 7.0; acc += texture2D( tDiffuse, vUv - stepv * k ) * ( 1.0 - k * 0.5 ); w += 1.0 - k * 0.5; }
        col = acc / w;
      }
      float v = smoothstep( 0.95, 0.25, length( d * vec2( uAspect / 1.6, 1.0 ) ) );
      col.rgb *= mix( 1.0 - uVignette, 1.0, v );
      gl_FragColor = col;
    }`,
};

export async function createPost(renderer, q) {
  if (!q.ao && !q.bloom && !q.smaa && !q.motionBlur) return null;
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType });
  const composer = new EffectComposer(renderer, rt);
  const scene0 = new THREE.Scene(), cam0 = new THREE.PerspectiveCamera();
  const renderPass = new RenderPass(scene0, cam0); composer.addPass(renderPass);

  let gtao = null;
  if (q.ao) {
    const { GTAOPass } = await import('../vendor/postprocessing/GTAOPass.js');
    gtao = new GTAOPass(scene0, cam0, size.x, size.y);
    gtao.output = GTAOPass.OUTPUT.Default; gtao.blendIntensity = 0.85;
    gtao.updateGtaoMaterial({ radius: 1.4, distanceExponent: 1.6, thickness: 1.2, scale: 1.0, samples: q.ao === 'full' ? 16 : 8, distanceFallOff: 1.0 });
    gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: q.ao === 'full' ? 16 : 8 });
    if (q.ao === 'half') { const ss = gtao.setSize.bind(gtao); gtao.setSize = (w, h) => ss(Math.max(1, w >> 1), Math.max(1, h >> 1)); gtao.setSize(size.x, size.y); }
    // 썰매 자국·입자처럼 바닥에 붙은 반투명 효과는 AO 계산에서 제외(노멀 패스에서 불투명하게 그려지면 검게 됨)
    const ov = gtao.overrideVisibility.bind(gtao);
    gtao.overrideVisibility = () => { ov(); gtao.scene.traverse(o => { if (o.userData.noAO || (o.material && o.material.transparent)) o.visible = false; }); };
    composer.addPass(gtao);
  }
  let bloom = null;
  if (q.bloom) {
    const { UnrealBloomPass } = await import('../vendor/postprocessing/UnrealBloomPass.js');
    // 은은하게: 높은 문턱값 → 부스터 패드·조명·역광 반짝임만 번짐
    bloom = new UnrealBloomPass(new THREE.Vector2(size.x >> 1, size.y >> 1), 0.28, 0.5, 2.2);
    composer.addPass(bloom);
  }
  const finish = new ShaderPass(FinishShader); composer.addPass(finish);
  composer.addPass(new OutputPass());
  if (q.smaa) {
    const { SMAAPass } = await import('../vendor/postprocessing/SMAAPass.js');
    composer.addPass(new SMAAPass(size.x, size.y));
  }
  let blurTarget = 0;
  return {
    composer, gtao, bloom, finish,
    setSize(w, h, pr) { composer.setPixelRatio(pr); composer.setSize(w, h); finish.uniforms.uAspect.value = w / Math.max(1, h); },
    // 속도(0~1)에 따른 약한 모션 블러: 고품질만, 설정의 흔들림 끄기와 무관
    setSpeed(k) { blurTarget = q.motionBlur ? Math.max(0, k - 0.55) * 1.2 : 0; },
    render(scene, cam, dt) {
      renderPass.scene = scene; renderPass.camera = cam;
      if (gtao) { gtao.scene = scene; gtao.camera = cam; gtao.gtaoMaterial.uniforms.cameraNear.value = cam.near; }
      const u = finish.uniforms; u.uBlur.value += (blurTarget - u.uBlur.value) * Math.min(1, dt * 4);
      composer.render(dt);
    },
  };
}
