// 같은 카메라 위치(로비, S1, S3, S5, S7)에서 게임 화면을 찍어 비교용 PNG 로 저장합니다.
//   node tools/screenshots.mjs <출력폴더> [quality=high] [width=1280] [height=720]
// Playwright + Chromium 이 필요합니다(설치된 것 사용). 정적 서버는 스크립트가 직접 띄웁니다.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('playwright')); }

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(process.argv[2] || 'shots');
const QUALITY = process.argv[3] || 'high';
const W = +(process.argv[4] || 1280), H = +(process.argv[5] || 720);
fs.mkdirSync(OUT, { recursive: true });

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.wasm': 'application/wasm', '.ktx2': 'image/ktx2', '.hdr': 'application/octet-stream', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
await new Promise(r => server.listen(0, r));
const port = server.address().port;

// 사진 위치: 트랙 진행률 t (섹터 대표 지점)
const SHOTS = [
  { name: 'lobby' },
  { name: 's1', t: 0.045 },
  { name: 's3', t: 0.385 },
  { name: 's5', t: 0.715 },
  { name: 's7', t: 0.952 },
];

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.log('[page]', m.type(), m.text().slice(0, 300)); });
page.on('pageerror', e => console.log('[pageerror]', e.message));
await page.addInitScript(q => {
  try { const k = 'northpia_profile_v1'; const d = JSON.parse(localStorage.getItem(k) || '{}'); d.settings = { ...(d.settings || {}), quality: q, snow: true }; localStorage.setItem(k, JSON.stringify(d)); } catch (e) {}
}, QUALITY);
// TEXTURE_PNG=1: 웹 공유 페이지처럼 KTX2 대신 PNG 텍스처(assets/textures/png512)로 확인
if (process.env.TEXTURE_PNG) await page.addInitScript(() => { window.TEXTURE_PNG = true; });
await page.goto(`http://localhost:${port}/lobby.html`);
await page.waitForFunction(() => window.Northpia && !document.getElementById('load'), null, { timeout: 300000, polling: 1000 });
const frames = n => page.evaluate(n => new Promise(r => { let i = 0; const f = () => (++i >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);

for (const s of SHOTS) {
  if (s.name === 'lobby') {
    await page.evaluate(() => { const S = Northpia.S; S.controls.autoRotate = false; S.cam.position.set(-3.6, 2.7, 9.6); S.controls.target.set(0.6, 1.4, 0); S.cam.lookAt(S.controls.target); });
  } else {
    await page.evaluate(async t => {
      const { S, track } = Northpia, L = track.length;
      S.setView('race'); S.controls.enabled = false; S.controls.autoRotate = false;
      document.getElementById('lobby').style.display = 'none'; document.getElementById('dragHint').style.display = 'none';
      // 썰매 하나를 그 자리에 둠 (현재 선택 팀)
      if (!window.__shotSled) {
        const { createVisual } = await import('/northpia/scene.js');
        const { teamById, store } = await import('/northpia/teams.js');
        const tm = teamById(store.data.team);
        window.__shotSled = await createVisual(S, tm.sled.img, { height: 1.7, model: tm.sled.model, label: tm.sled.name, color: tm.color, kind: 'sled', riders: tm.crew?.length || 1 });
        S.scene.add(S.adopt ? S.adopt(window.__shotSled.group) : window.__shotSled.group);
      }
      const v = window.__shotSled, f = track.frameAt(t), T = window.THREE_NS || S.THREE;
      v.group.position.set(...track.toWorld(t, 0, 0.02));
      v.setHeading(new T.Vector3(...f.tan), new T.Vector3(...f.right));
      const back = track.toWorld(t - 9 / L, 0, 3.6), look = track.toWorld(t + 14 / L, 0, 1.4);
      S.cam.position.set(...back); S.controls.target.set(...look); S.cam.lookAt(S.controls.target);
      const sec = track.sectorAt(t);
      if (S.applySector) S.applySector(sec, { instant: true, speed: 30 });
      else { S.scene.fog.density = 2.6 / Math.max(25, sec.fog.far); S.scene.fog.color.set(sec.fog.color); S.cam.fov = 62 + sec.camera.fovAdd + 30 * 0.06; S.cam.updateProjectionMatrix(); }
      if (v.setState) { v.setState('ride'); v.setInput(0.35, 0.85); for (let k = 0; k < 40; k++) v.update(S.cam); }   // 주행 자세로 맞춤
      v.update(S.cam);
      // 효과 미리보기: 썰매가 뒤에서 약 2초간(30 m/s) 코너를 그리며 달려온 것처럼 자국·눈가루를 남김
      if (S.fx) {
        S.fx.clear();
        const fake = { ai: false, sled: { t: 0, lat: 0, v: 30, vl: 0, h: 0, falling: 0 } };
        for (let k = 0; k <= 60; k++) {
          const tt = t - (60 - k) * (1 / 30) * 30 / L;
          fake.sled.t = tt; fake.sled.lat = Math.sin(k * 0.08) * 1.6; fake.sled.vl = Math.cos(k * 0.08) * 4;
          S.fx.racer(fake, 1 / 30); S.fx.update(1 / 30, k / 30);
        }
      }
      if (S.post) S.post.setSpeed(0.95);
    }, s.t);
  }
  await frames(6);
  if (s.name !== 'lobby') await page.evaluate(() => window.__shotSled.update(Northpia.S.cam));
  await frames(2);
  const file = path.join(OUT, s.name + '.png');
  await page.screenshot({ path: file });
  console.log('saved', file);
}
const fps = await page.evaluate(() => new Promise(r => { let n = 0; const t0 = performance.now(); const f = () => { if (++n < 20) requestAnimationFrame(f); else r(n / ((performance.now() - t0) / 1000)); }; requestAnimationFrame(f); }));
console.log('swiftshader fps (참고용, GPU 아님):', fps.toFixed(1));
await browser.close(); server.close();
