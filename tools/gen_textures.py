"""절차적 PBR 텍스처 생성기 (이음매 없이 반복되는 1024² 원본).

외부 CC0 텍스처(Poly Haven / ambientCG)를 받을 수 없는 환경에서도 같은 파이프라인이 돌도록,
numpy 로 직접 만듭니다. 만든 이미지는 이 저장소의 작업물이므로 출처 표기가 필요 없습니다(CREDITS.md 참고).
받은 CC0 텍스처로 바꾸려면 같은 이름(<재질>_albedo.png, <재질>_normal.png)으로 assets/textures/src/ 에 넣고
node tools/encode_textures.mjs 만 다시 실행하면 됩니다.

  python3 tools/gen_textures.py            # → assets/textures/src/*.png
재질: snow(눈), packed(다져진 눈 도로), ice(얼음), rock(바위), bark(나무껍질), log(통나무)
albedo.png: RGB = 색(sRGB), A = 거칠기(roughness, 선형)
normal.png: RGB = 접선공간 노멀(OpenGL, +Y 위)
"""
import os
import numpy as np
from PIL import Image

N = 1024
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OUT = os.path.join(ROOT, 'assets', 'textures', 'src')


def rng(seed):
    return np.random.default_rng(seed)


def spectral(seed, beta=2.0, fmin=1.0, fmax=None, aniso=(1.0, 1.0)):
    """1/f^beta 스펙트럼 노이즈 — FFT 로 만들어 그대로 이음매 없이 반복됨. 결과 -1..1 정규화."""
    r = rng(seed)
    fx = np.fft.fftfreq(N) * N
    fy = np.fft.fftfreq(N) * N
    FX, FY = np.meshgrid(fx, fy)
    f = np.sqrt((FX * aniso[0]) ** 2 + (FY * aniso[1]) ** 2)
    f[0, 0] = 1
    amp = 1.0 / f ** (beta / 2)
    amp[f < fmin] = 0
    if fmax:
        amp *= np.exp(-(f / fmax) ** 2)
    ph = r.uniform(0, 2 * np.pi, (N, N))
    z = np.real(np.fft.ifft2(amp * np.exp(1j * ph)))
    z -= z.mean()
    return z / (np.abs(z).max() + 1e-9)


def voronoi_edges(seed, cells=24):
    """주기 경계 보로노이: (가장 가까운 점까지 거리, 두 번째와의 차 = 균열선)."""
    r = rng(seed)
    pts = r.uniform(0, 1, (cells * cells, 2))
    yy, xx = np.mgrid[0:N, 0:N] / N
    d1 = np.full((N, N), 9.0)
    d2 = np.full((N, N), 9.0)
    for px, py in pts:
        dx = np.abs(xx - px); dx = np.minimum(dx, 1 - dx)
        dy = np.abs(yy - py); dy = np.minimum(dy, 1 - dy)
        d = np.sqrt(dx * dx + dy * dy)
        m = d < d1
        d2 = np.where(m, d1, np.minimum(d2, d))
        d1 = np.where(m, d, d1)
    return d1, d2 - d1


def normal_from_height(h, strength):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * 0.5
    nx, ny, nz = -dx * strength, dy * strength, np.ones_like(h)   # 이미지 아래쪽 = -V → OpenGL 노멀
    l = np.sqrt(nx * nx + ny * ny + nz * nz)
    return np.stack([nx / l, ny / l, nz / l], -1) * 0.5 + 0.5


def lerp_col(a, b, t):
    a = np.array(a, float) / 255; b = np.array(b, float) / 255
    return a + (b - a) * t[..., None]


def save(name, albedo, rough, height, strength):
    os.makedirs(OUT, exist_ok=True)
    a = np.clip(np.concatenate([albedo, np.clip(rough, 0, 1)[..., None]], -1), 0, 1)
    Image.fromarray((a * 255 + 0.5).astype(np.uint8), 'RGBA').save(os.path.join(OUT, f'{name}_albedo.png'))
    n = normal_from_height(height, strength)
    Image.fromarray((n * 255 + 0.5).astype(np.uint8), 'RGB').save(os.path.join(OUT, f'{name}_normal.png'))
    print('saved', name)


yy, xx = np.mgrid[0:N, 0:N] / N
s01 = lambda z: z * 0.5 + 0.5


def snow():
    # 바람 결(사스트루기): 한 방향으로 늘어진 물결 + 둔덕 + 결정 알갱이
    warp = spectral(11, 2.4, 2) * 0.08
    ripple = np.sin(2 * np.pi * (yy * 9 + warp * 6 + spectral(12, 2.2, 2) * 0.35)) * 0.5 + 0.5
    ripple = ripple ** 2.2 * s01(spectral(13, 2.0, 1))
    mounds = spectral(14, 3.0, 1)
    grain = spectral(15, 0.6, 64)
    h = mounds * 1.0 + ripple * 0.55 + grain * 0.06
    t = np.clip(s01(h / np.abs(h).max()) * 1.2 - 0.1, 0, 1)
    alb = lerp_col((214, 225, 238), (247, 248, 250), t)          # 파인 곳은 살짝 푸르게
    alb *= (0.985 + 0.015 * grain)[..., None]
    rough = 0.86 + 0.08 * s01(spectral(16, 1.5, 8))
    save('snow', alb, rough, h, 9.0)


def packed():
    # 다져진 눈 도로: 진행 방향(V)으로 썰매 날 자국 + 다져져 반질한 띠 + 얼룩
    r = rng(21)
    h = spectral(22, 2.6, 1) * 0.35 + spectral(23, 1.0, 40) * 0.05
    grooves = np.zeros((N, N))
    wob = spectral(24, 3.0, 1, aniso=(0.2, 1.0))
    for _ in range(46):
        x0 = r.uniform(0, 1); w = r.uniform(0.0015, 0.006); dep = r.uniform(0.2, 1.0)
        dx = np.abs(((xx - x0 - wob * 0.02 + 0.5) % 1) - 0.5)
        grooves += dep * np.exp(-(dx / w) ** 2)
    h -= grooves * 0.5
    streak = s01(spectral(25, 2.0, 1, aniso=(1.0, 0.06)))           # 길게 늘어진 반질한 띠
    t = np.clip(s01(spectral(26, 2.2, 1)) * 0.8 + streak * 0.3, 0, 1)
    alb = lerp_col((168, 182, 198), (206, 214, 224), t)
    alb *= (1 - 0.12 * np.clip(grooves, 0, 1))[..., None]
    rough = np.clip(0.72 - streak * 0.38 - np.clip(grooves, 0, 1) * 0.15 + spectral(27, 1, 20) * 0.04, 0.18, 0.9)
    save('packed', alb, rough, h, 6.0)


def ice():
    # 얼음: 깊은 청록 + 기포 + 하얀 균열선, 매우 매끈(긁힌 자국만 약간 거침)
    d1, edge = voronoi_edges(31, 9)
    crack = np.exp(-(edge / 0.004) ** 2)
    _, edge2 = voronoi_edges(32, 22)
    crack2 = np.exp(-(edge2 / 0.0025) ** 2) * 0.5
    cloud = s01(spectral(33, 2.4, 1))
    bubbles = (spectral(34, 0.3, 80) > 0.82).astype(float) * 0.6
    t = np.clip(cloud * 0.8 + bubbles, 0, 1)
    alb = lerp_col((60, 128, 172), (150, 205, 232), t)
    cr = (crack * 0.55 + crack2 * 0.4) * s01(spectral(36, 2.0, 1))   # 균열은 군데군데만
    alb = alb + cr[..., None] * (np.array([0.85, 0.93, 1.0]) - alb) * 0.7
    scratch = np.clip(spectral(35, 1.0, 30, aniso=(1.0, 0.05)), 0, 1)
    rough = np.clip(0.04 + scratch * 0.18 + crack * 0.25, 0, 1)
    h = -cr * 0.6 + cloud * 0.1
    save('ice', alb, rough, h, 4.0)


def rock():
    # 화강암·편마암: 층리 + 갈라진 틈 + 얼룩
    strata = np.sin(2 * np.pi * (yy * 6 + spectral(41, 2.6, 1) * 0.6)) * 0.5 + 0.5
    ridged = 1 - np.abs(spectral(42, 2.0, 2))
    d1, edge = voronoi_edges(43, 5)
    crev = np.exp(-(edge / 0.006) ** 2) * s01(spectral(47, 2.0, 1)) ** 2   # 틈은 일부만
    speck = spectral(44, 0.5, 60)
    h = ridged * 0.8 + strata * 0.35 + spectral(48, 2.4, 3) * 0.5 - crev * 0.5 + speck * 0.05
    t = np.clip(s01(spectral(45, 2.0, 1)) * 0.7 + strata * 0.3, 0, 1)
    alb = lerp_col((70, 76, 86), (138, 142, 148), t)
    alb *= (0.9 + 0.1 * s01(speck))[..., None]
    alb *= (1 - crev * 0.3)[..., None]
    rough = 0.82 + 0.12 * s01(spectral(46, 1.5, 4))
    save('rock', alb, rough, h, 10.0)


def bark():
    # 전나무 껍질: 세로로 갈라진 골 (V 방향으로 길게)
    fib = spectral(51, 2.0, 2, aniso=(1.0, 0.08))
    plates = 1 - np.abs(spectral(52, 2.2, 3, aniso=(1.0, 0.25)))
    h = plates * 0.9 + fib * 0.4 + spectral(53, 0.8, 40) * 0.05
    t = np.clip(s01(h / np.abs(h).max()), 0, 1)
    alb = lerp_col((42, 28, 20), (118, 84, 58), t ** 1.3)
    rough = 0.85 + 0.1 * (1 - t)
    save('bark', alb, rough, h, 12.0)


def log():
    # 통나무: U 방향(통나무 길이)으로 결 + 마디 + 갈라짐
    grain = np.sin(2 * np.pi * (yy * 30 + spectral(61, 2.8, 1, aniso=(0.15, 1.0)) * 2.0)) * 0.5 + 0.5
    fine = spectral(62, 1.2, 20, aniso=(0.05, 1.0))
    r = rng(63); knots = np.zeros((N, N))
    for _ in range(5):
        cx, cy, rad = r.uniform(0, 1), r.uniform(0, 1), r.uniform(0.01, 0.025)
        dx = np.abs(((xx - cx + 0.5) % 1) - 0.5); dy = np.abs(((yy - cy + 0.5) % 1) - 0.5)
        knots += np.exp(-(dx * dx + dy * dy) / rad ** 2)
    split = np.exp(-((((yy - 0.37 + spectral(64, 3, 1) * 0.01) + 0.5) % 1 - 0.5) / 0.0018) ** 2) * (s01(spectral(65, 2, 1)) > 0.55)
    h = grain * 0.4 + fine * 0.3 - knots * 0.6 - split * 0.8
    t = np.clip(grain * 0.5 + s01(fine) * 0.5 - knots * 0.6, 0, 1)
    alb = lerp_col((92, 56, 30), (170, 118, 72), t)
    alb *= (1 - split * 0.5)[..., None]
    rough = 0.72 + 0.15 * (1 - t)
    save('log', alb, rough, h, 8.0)


if __name__ == '__main__':
    for f in (snow, packed, ice, rock, bark, log):
        f()
