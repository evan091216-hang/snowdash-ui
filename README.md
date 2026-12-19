# 썰매 그랑프리 – 게임 UI

`index.html` 하나와 `assets/`(올려주신 턴어라운드 시트에서 잘라낸 캐릭터·썰매 이미지 19장)로 구성됩니다.
물리 엔진이 아직 연결되지 않은 상태로 열면 **데모 레이스**가 자동으로 돌아갑니다(↑ 가속, Space 부스터, Shift 아이템, Esc 일시정지).

## 화면
타이틀 → 팀 선택(9팀, 능력치, `SM_<Team>_<Part>` 피벗 이름) → 트랙 선택(3개 코스, 랩 수, 난이도) → 카운트다운 → HUD → 결과(시상대 + 기록표)
오버레이: 일시정지, 설정(사운드/그래픽/조작, localStorage 저장)

## 물리 엔진 연동 API (`window.GameUI`)
```js
// 'start' 리스너를 하나라도 등록하면 데모 대신 엔진이 레이스를 맡습니다.
GameUI.on('start', cfg => { /* cfg.team.id, cfg.track.id, cfg.laps, cfg.difficulty, cfg.settings */ });
GameUI.on('pause'|'resume'|'restart'|'quit'|'settings'|'screen'|'countdown'|'results', fn);

// 매 프레임(또는 10~20Hz) 호출 — 필요한 키만 넘기면 됩니다
GameUI.hud.update({
  speed: 152, maxSpeed: 220, boosting: false,
  boost: 0.6,              // 0~1
  position: 2, lap: 2, laps: 3,
  time: 63.2, bestLap: 30.1, wrongWay: false,
  racers: [{ id: 'Pororo', progress: 1.42, rank: 2 }, ...] // progress = 완료 랩 + 현재 랩 진행률(0~1)
});
GameUI.hud.rollItem();  GameUI.hud.setItem('번개');  GameUI.hud.setItem(null);
GameUI.toast('드리프트!', '#7a5cff');
GameUI.showResults([{ id: 'Pororo', rank: 1, time: 95.3, bestLap: 30.1 }, ...]);
GameUI.pause(); GameUI.resume(); GameUI.state;  GameUI.teams; GameUI.tracks;
```
팀 id: Pororo, WhiteTiger, BrownBear, Rhino, Crocodile, PinkCat, Military, OrangeRabbit, GiraffeMonkey
트랙 id: IceLake, SnowCanyon, AuroraPeak

---

# 노스피아 트랙 (TRACK_SPEC.md 기반)

| 파일 | 역할 |
|---|---|
| `track/build_track.mjs` | 트랙 데이터 생성기. `node track/build_track.mjs` 실행 시 아래 두 파일을 다시 만듭니다 (시드 고정, 항상 같은 결과) |
| `track/trackData.json` / `trackData.js` | 제어점 300개 `[x, y, z, 폭, 뱅킹°]`, 섹터 7개, 기믹·오브젝트, 스타디움, 미니맵 경로 |
| `track/track.js` | **물리 엔진용 런타임** (three.js 불필요, 브라우저·Node 공용) |
| `track/trackMesh.js` | three.js 절차적 메시 생성 (도로, 눈벽, 동굴 천장, 빙하 절벽, 점프대, 부스터 패드, 스타디움 등) |
| `track/viewer.html` | 3D 미리보기 (주행 카메라, 섹터별 안개, 전체 보기) |
| `vendor/` | three.js 0.160.0 (로컬 사본) |

**규격**: 길이 약 9.1 km(400 km의 1/44), 평균 40 m/s 기준 1랩 약 3.8분. 고도 −250 ~ +120 m, S1 최대 내리막 경사 33°.
좌표는 Y가 위쪽, `t`는 0~1 호 길이 진행률, `+lat`는 진행 방향 오른쪽입니다.

## 섹터 (스펙의 t 구간 그대로)
| S | t | 노면 | 벽 | 주요 기믹 |
|---|---|---|---|---|
| 1 급경사 | 0.00–0.15 | 설원 0.35 | 양쪽 눈벽 | 33° 하강, 점프대 2개(t 0.055 / 0.088), 착지 판정 규칙 |
| 2 전나무 숲 | 0.15–0.30 | 설원 | 없음 | 연속 S자(코너 반경 약 35 m), 충돌 나무(속도 0, 스턴 1.5초) |
| 3 얼음동굴 | 0.30–0.48 | 빙판 0.12 | 양쪽 | 동굴 천장, 지름길(상층) 분기, 고드름(1초 예고), 빙벽 기둥, 에너지 획득/감소 |
| 4 설산 능선 | 0.48–0.65 | 설원 + 빙판 패치 | 일부 구간만 | 업다운, 가드레일 없는 절벽(추락 패널티), 눈사태 레인 4곳, 부스터 패드 |
| 5 안개 | 0.65–0.80 | 설원 + 빙판 패치 | 없음 | 안개 2~20 m, 숨은 급커브 3곳, 자동 배치된 방향 표지판, 숨은 바위 |
| 6 크레바스 | 0.80–0.93 | 설원 | 없음(절벽) | 단절 구간 3곳 + 킥 점프대 + 갈고리 앵커, 폭 7 m 얼음 다리 2개(3초 후 붕괴) |
| 7 피니시 | 0.93–1.00 | 설원 | 양쪽 | 연속 부스터 패드 6개, 측면 충돌 내구도 규칙 |
스타디움(t 0.965–0.035): 결승선·아치 전광판·적황청 신호등은 t=0, 12칸 스타팅 그리드(3열), 계단식 관중석, 팀별 피트 텐트, 중계석 부스.
관중과 중계진은 **모양만 잡아둔 자리 표시(placeholder)**입니다. 같은 위치에 실제 에셋을 넣으세요.

## 물리 엔진에서 쓰는 법
```js
import { TrackRuntime } from './track/track.js';
const data = await (await fetch('track/trackData.json')).json();
const track = new TrackRuntime(data);

const grid = track.startGrid();                // [{slot, pos, frame}] 12칸
let hint = grid[0].t;
// 매 프레임
const p = track.project(sledPos, hint);  hint = p.t;   // {t, lat, height, ground, frame}
const surf = track.surfaceAt(p.t, p.lat);              // {key:'snow'|'ice'|'boost'|'offroad', friction, accelMul, steerInertiaMul}
const g = p.ground;                                    // {kind:'road'|'bridge'|'gap'|'wall'|'cliff'|'offroad', fall?}
const sec = track.sectorAt(p.t);                       // fog, bgm, camera.fovAdd/shake, rules(스턴·패널티 수치)
track.featuresBetween(p.t, p.t + track.metersToT(80)); // 앞쪽 점프대·갭·부스터
track.objectsBetween(t0, t1, 'firTree');               // 충돌 오브젝트(hit:true), 위치는 track.objectWorld(o)
track.nextTurn(p.t, 60);                               // 안개 구간 화살표: {dir:'left'|'right', angleDeg}

GameUI.hud.update({ sector: sec.id, navArrow: track.nextTurn(p.t)?.dir ?? null, /* ... */ });
```
UI의 트랙 선택에 '노스피아 그랑프리'가 맨 앞에 추가되었습니다. 미니맵이 섹터 색으로 표시되고, HUD에 섹터 진입 배너와 안개 구간 방향 화살표(`sector`, `navArrow`)가 생겼습니다.

---

# 로비 · 360° 회전 (UI v2)

화면 흐름: 타이틀 → **로비** → (빠른 레이스 / 그랑프리 컵 / 타임어택 → 팀 선택 → 트랙 선택 → 레이스) · (멀티플레이 → 방 목록 → 대기실 → 레이스) → 결과 → 로비

| 파일 | 내용 |
|---|---|
| `ui/turntable.js` | 360° 턴테이블. 드래그·화살표 키·◀▶ 버튼으로 회전, 가만히 두면 자동 회전, 썰매는 위로 드래그하거나 ⤒ 버튼으로 위에서 보기(TOP 뷰가 있는 썰매만) |
| `ui/lobby.js`, `ui/lobby.css` | 로비, 방 목록, 대기실, 프로필·랭킹·미션·상점·친구·우편함·방 만들기 모달 |
| `assets/views/` | 시트에서 잘라낸 FRONT/SIDE/BACK(+TOP) 이미지 62장 |
| `models/` | 실제 3D 모델(GLB/GLTF)을 넣는 곳 |

**이미지 방식**: 0° 정면 → 90° 오른쪽 측면(SIDE 좌우 반전) → 180° 후면 → 270° 왼쪽 측면. 각도에 따라 이미지가 바뀌고, 바뀌는 지점 근처에서는 살짝 좁아지며 기울어집니다. 아기곰은 후면 이미지가 없어서 측면으로 대신 보여줍니다.
**3D 모델 방식**: `index.html`의 `MODELS`에 경로를 넣으면 해당 캐릭터·썰매가 three.js로 완전한 360° 회전이 됩니다. 이름은 `assets/views` 파일명 앞부분과 같습니다. 로드에 실패하면 이미지 방식으로 돌아갑니다.
```js
const MODELS = { pororo: 'models/pororo.glb', sled_pororo: 'models/sled_pororo.glb' };
// 또는 실행 중: GameUI.models.crong = 'models/crong.glb';
```

**서버 연동** (방·랭킹·상점 등은 지금 샘플 데이터이고, 대기실의 다른 플레이어는 데모 봇입니다)
```js
GameUI.lobby.serverMode = true;                 // 데모 봇 끄기
GameUI.lobby.setRooms([{ id, title, track, laps, max, n, lock, state:'wait'|'play', items }]);
GameUI.lobby.enterRoom(room, isHost);
GameUI.lobby.setRoomPlayers([{ nick, team, level, ready, host, me }]);
GameUI.lobby.addChat(nick, text);               // nick 생략 시 시스템 메시지
GameUI.lobby.setProfile({ nick, level, exp, coins, gems });
GameUI.on('room:create'|'room:join'|'room:host'|'room:ready'|'room:start'|'room:leave'|'room:kick'|'chat:send', fn);
GameUI.on('lobby:mode'|'lobby:buy'|'lobby:claim'|'lobby:invite'|'lobby:mail'|'lobby:profile', fn);
// 'start' 이벤트의 cfg 에 mode('quick'|'multi'|'cup'|'time') 와 room 이 추가되었습니다.
```

---

# 메인 로비 + 3D 쇼케이스 (`lobby.html`)

새 메인 진입점입니다. 서버를 띄운 뒤 `http://localhost:8000/lobby.html` 로 엽니다.

| 파일 | 내용 |
|---|---|
| `lobby.html` | 로비 오버레이(상단 프로필·로고·골드/보석/사운드/설정, 좌측 메뉴 4종, 하단 모드 토글·선택 팀 스탯·PLAY) + 인게임 HUD |
| `northpia/scene.js` | 로우폴리 3D 배경(골든아워 하늘, 산맥, 빙하 절벽, 전나무, 눈 파티클, FogExp2) + 트랙 메시 + 썰매/크루 표시 |
| `northpia/teams.js` | 팀 2개 + 라이벌 AI 5팀 데이터, 팀 특성, 썰매 레벨(1~10) 강화, 도전과제, localStorage 저장 |
| `northpia/physics.js` | **물리 브리지**: `core_logic_blueprint.js` 의 `updateSledPhysics` 를 자동으로 찾아 쓰고, 없으면 내장 물리 |
| `northpia/race.js` | 그랑프리(4대)/타임어택/구간 연습 주행, AI, HUD, 결과 |
| `northpia/commentary.js` | 너오리·나오리 중계 자막 멘트 |

**썰매 표시**: 3D 모델(GLB)이 있으면 그것을, 없으면 `assets/views`의 턴어라운드 이미지를 카메라 각도에 맞춰 FRONT/SIDE/BACK/TOP으로 바꿔 보여줍니다. 둘 다 없으면 이름표가 달린 자리 표시 상자가 나옵니다.
GLB는 `northpia/teams.js`의 `sled.model`에 경로를 넣으세요.

**팀**: 선택 가능한 팀은 뽀로로 & 크롱 팀, 백호 팀 2개입니다. 그랑프리에서는 불곰·코뿔소·악어·핑크 고양이·밀리터리 팀 썰매가 라이벌 AI로 함께 달립니다(`RIVALS`).

**물리 연결**: `core_logic_blueprint.js`를 `snowdash-ui/` 또는 그 상위 폴더에 두면 자동으로 불러옵니다(ES 모듈 `export function updateSledPhysics` 또는 전역 함수 둘 다 지원).
```js
updateSledPhysics(sled, input, dt, env)
// sled : { t, lat, v, vl, h, vy, air, boost, boosting, stun, falling, lap, lastCp, events[] }  ← 직접 갱신
// input: { throttle, steer, jump, drift, boost, respawn }
// env  : { track(TrackRuntime), params, sector, hazards, time }
// params = 팀 스탯 × 썰매 레벨 × 팀 특성:
//   { topSpeed, accel, handling, jumpMul, stunMul, smashKeep, boostDurMul, iceGrip, fogMul }
// sled.events 에 {type:'sector'|'jump'|'superJump'|'land'|'boostPad'|'crash'|'fall'|'pickup'|'drain'|'bridge'|'lap'} 를 넣으면 중계 자막과 HUD가 반응합니다.
```

# Blender 로 만든 로비 마을 · 코스 (`blender/`, `models/`)
로비 배경과 노스피아 코스 전체를 Blender 5.3 Python 스크립트로 다시 만들었습니다. 게임은 GLB 를 읽고, 파일이 없으면 예전 절차적 메시로 자동 대체합니다.

| 파일 | 내용 |
|---|---|
| `blender/build_lobby.py` | 로비 눈 마을: 통나무 오두막(둥근 문 별채·굴뚝·고드름), 눈 덮인 전나무 230그루, 설산, 뭉게구름, 나무 길, 우체통, 랜턴, 표지판, 울타리, 전시 무대 → `models/lobby_village.glb`, `blender/lobby_village.blend` |
| `blender/build_course.py` | 코스 전체: 도로(설원/빙판/얼음다리), 구간 색 가장자리 라인, 눈 둔덕 가드레일, 도로 옆 지형 띠 + 넓은 지형(협곡·능선 낭떠러지·크레바스), 원경 설산, 얼음동굴 천장, 상층 지름길 데크·기둥, 점프대·부스터·표지판·그래플 앵커·체크포인트·구간 게이트, 전나무·바위·얼음기둥·고드름·크리스털·깃발·슬라럼 폴, 숲 1,800그루, 스타디움(관중석·지붕·관중 블록·결승 아치·전광판·출발 신호등·체커·그리드·피트 텐트·중계석·조명탑) → `models/course_northpia.glb`, `blender/course_northpia.blend` |
| `blender/export_course_input.mjs` | `track/trackData.json` 을 2 m 간격 샘플로 펼쳐 `blender/data/course_input.json` 으로 저장 (블렌더가 읽는 유일한 입력) |
| `blender/lib.py` | 재질·메시·전나무·글자 등 공용 도우미 |
| `blender/render_views.py` | 코스 .blend 를 열어 트랙 지점별 미리보기 렌더 |
| `blender/build_all.sh` | 위 과정 전부 + GLB 압축(meshopt·인스턴싱) |
| `track/courseModel.js` | 게임에서 GLB 를 읽음 (`loadCourseModel`, `loadLobbyModel`) |

- 도로 높이·폭·기믹 위치는 trackData.json 그대로라 물리 판정(track.js)과 정확히 맞습니다. 트랙을 바꾸면 `node track/build_track.mjs` → `bash blender/build_all.sh` 순서로 다시 만드세요.
- 움직이는 것(눈사태 눈덩이, 에너지 픽업)은 `courseModel.js` 가 만들고, 출발 신호등은 GLB 안의 `Light_red / Light_yellow / Light_blue` 노드를 찾아 켭니다.
- Windows: `BLENDER="/c/Program Files/Blender Foundation/Blender 5.3/blender.exe" bash blender/build_all.sh` (Git Bash). 압축에는 Node.js 가 필요하고, 압축 없이도(약 23 MB) 게임은 돌아갑니다.
- 로비: PLAY 를 누르면 무대 쪽으로 카메라가 다가간 뒤 하얗게 전환되어 스타디움 위에서 출발선으로 내려갑니다. 로비로 돌아올 때도 같은 전환을 씁니다.
- 캐릭터·썰매는 여전히 업로드한 시트 이미지(또는 GLB 경로가 있으면 GLB)로 보여주며, Blender 로 만든 것은 배경·코스뿐입니다.
