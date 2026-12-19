// assets/textures/src/*.png → assets/textures/{1024,512,256}/*.ktx2 (Basis Universal, GPU 압축 텍스처)
//   cd tools && npm install && node encode_textures.mjs
// 품질 단계별 해상도: 고 1024 / 중 512 / 저 256 (gfx.js QUALITY.tex)
// albedo: sRGB + 알파(거칠기) → ETC1S(작은 용량) / normal: 선형 → UASTC(노멀은 블록 손실에 민감)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { encodeToKTX2 } from 'ktx2-encoder';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'assets/textures/src');
const SIZES = [1024, 512, 256];

const decode = buf => { const p = PNG.sync.read(Buffer.from(buf)); return { data: new Uint8Array(p.data), width: p.width, height: p.height }; };
function downsample(img, size) {   // 2x 박스 필터 반복 (이음매 없이 반복되는 텍스처라 가장자리도 그대로)
  let { data, width } = img;
  while (width > size) {
    const w2 = width / 2, out = new Uint8Array(w2 * w2 * 4);
    for (let y = 0; y < w2; y++) for (let x = 0; x < w2; x++) for (let c = 0; c < 4; c++) {
      const i = (a, b) => ((y * 2 + b) * width + (x * 2 + a)) * 4 + c;
      out[(y * w2 + x) * 4 + c] = (data[i(0, 0)] + data[i(1, 0)] + data[i(0, 1)] + data[i(1, 1)] + 2) >> 2;
    }
    data = out; width = w2;
  }
  return { data, width, height: width };
}
function toPng({ data, width, height }, normal) {
  const p = new PNG({ width, height });
  p.data = Buffer.from(data);
  if (normal) for (let i = 0; i < width * height; i++) {   // 줄인 뒤 노멀 다시 정규화
    const x = data[i * 4] / 127.5 - 1, y = data[i * 4 + 1] / 127.5 - 1, z = data[i * 4 + 2] / 127.5 - 1, l = Math.hypot(x, y, z) || 1;
    p.data[i * 4] = (x / l + 1) * 127.5; p.data[i * 4 + 1] = (y / l + 1) * 127.5; p.data[i * 4 + 2] = (z / l + 1) * 127.5; p.data[i * 4 + 3] = 255;
  }
  return new Uint8Array(PNG.sync.write(p));
}

const files = fs.readdirSync(SRC).filter(f => f.endsWith('.png'));
let total = 0;
for (const f of files) {
  const normal = f.includes('_normal'), img = decode(fs.readFileSync(path.join(SRC, f)));
  for (const size of SIZES) {
    const png = toPng(downsample(img, size), normal);
    const ktx = await encodeToKTX2(png, {
      isUASTC: normal, generateMipmap: true, imageDecoder: decode,
      isPerceptual: !normal, isSetKTX2SRGBTransferFunc: !normal, isNormalMap: normal,
      qualityLevel: 200, compressionLevel: 2, needSupercompression: true, enableRDO: normal, rdoQualityLevel: 1.5,
    });
    const out = path.join(ROOT, `assets/textures/${size}`, f.replace('.png', '.ktx2'));
    fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, ktx); total += ktx.length;
    console.log(size, f, (ktx.length / 1024).toFixed(0) + ' KB');
  }
}
console.log('합계', (total / 1024 / 1024).toFixed(2), 'MB');
