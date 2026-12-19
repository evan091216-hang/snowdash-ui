# 출처 · 라이선스 (CREDITS)

## 코드 라이브러리
| 항목 | 위치 | 라이선스 |
|---|---|---|
| three.js r160 (본체, GLTFLoader, KTX2Loader, RGBELoader, CSM, Sky, EffectComposer·GTAO·SMAA·UnrealBloom·OutputPass 등 addons) | `vendor/` | MIT — https://github.com/mrdoob/three.js |
| Basis Universal 트랜스코더 (three.js 동봉) | `vendor/libs/basis/` | Apache-2.0 — https://github.com/BinomialLLC/basis_universal |
| meshoptimizer 디코더 | `vendor/libs/meshopt_decoder.module.js` | MIT |
| ktx2-encoder (개발 도구, KTX2 압축) | `tools/package.json` | MIT — https://github.com/gz65555/ktx2-encoder |
| glTF-Transform CLI (개발 도구, GLB 압축) | `blender/build_all.sh` 에서 npx | MIT |

## 텍스처
현재 `assets/textures/` 의 PBR 텍스처(눈·다져진 눈·얼음·바위·나무껍질·통나무)는 **이 저장소에서 절차적으로 생성**한 것입니다
(`tools/gen_textures.py`, numpy). 외부 에셋이 아니므로 별도 출처 표기 의무는 없습니다.

작업 환경에서 Poly Haven / ambientCG 에 접속할 수 없어 직접 받지 못했습니다. 실사 스캔 텍스처로 바꾸려면 아래 CC0 에셋을 받아
`assets/textures/src/<세트>_albedo.png`(RGB = 색, A = 거칠기), `<세트>_normal.png`(OpenGL 노멀)로 저장한 뒤
`cd tools && node encode_textures.mjs` 를 실행하세요. 바꾼 경우 이 표에 실제 받은 에셋 이름을 기록해 주세요.

| 세트 | 추천 CC0 에셋 (예시, 받는 곳) |
|---|---|
| snow | Poly Haven “snow_02”, “snow_field_aerial” — https://polyhaven.com/textures/snow · ambientCG “Snow006”, “Snow010” — https://ambientcg.com/list?q=snow |
| packed | ambientCG “Snow004”(다져진 눈), Poly Haven “snow_03” |
| ice | ambientCG “Ice002”, “Ice003” — https://ambientcg.com/list?q=ice |
| rock | Poly Haven “rock_face”, “aerial_rocks_02” · ambientCG “Rock030” |
| bark | Poly Haven “pine_bark”, “bark_brown_02” · ambientCG “Bark012” |
| log | Poly Haven “bark_willow”(통나무 옆면), “wood_planks_grey” · ambientCG “Wood049” |

## 환경맵(HDRI)
현재는 three.js `Sky`(물리 기반 대기 산란) 셰이더를 PMREM 으로 구워 환경광으로 씁니다(외부 파일 없음).
Poly Haven CC0 겨울 HDRI 를 `assets/env/winter.hdr` 로 넣으면 자동으로 그것을 환경광으로 사용합니다.
추천(2k .hdr): “snowy_park_01”, “snowy_forest_path_01”, “winter_evening”, “snowy_field” — https://polyhaven.com/hdris/outdoor

## 3D 모델
코스·로비 마을: 이 저장소의 Blender 스크립트(`blender/`)로 생성. 캐릭터·썰매 GLB 는 아직 없으며, 넣을 때 출처를 여기에 기록하세요.
