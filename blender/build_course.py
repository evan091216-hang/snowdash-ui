# 노스피아 코스 전체를 Blender 로 다시 만듭니다.
#   node blender/export_course_input.mjs          (트랙 데이터 → blender/data/course_input.json)
#   blender -b -P blender/build_course.py         (→ models/course_northpia.glb, blender/course_northpia.blend)
# 도로 높이·폭·기믹 위치는 trackData.json 그대로라서 물리 판정(track.js)과 정확히 맞습니다.
# 움직이는 것(눈덩이, 에너지 픽업)은 게임 코드가 만들고, 출발 신호등은 Light_red/yellow/blue 이름으로 찾습니다.
import sys, os, math, random, json, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
from mathutils import Vector, Matrix, noise
from mathutils.kdtree import KDTree
import lib
from lib import mat, hexc, bm_prim, bm_xform, bm_add, jitter, cyl, box, rounded_box, torus, text_mesh, smoothstep, Build

t_start = time.time()
def log(*a):
    print(f'[{time.time() - t_start:6.1f}s]', *a, flush=True)

lib.reset()
D = json.load(open(os.path.join(lib.ROOT, 'blender/data/course_input.json')))
S = D['samples']; N = len(S); L = D['meta']['length']; STEP = D['meta']['step']
SECT = {s['id']: s for s in D['sectors']}
ROAD, OFF, WALL, CLIFF, GAP, BRIDGE = 0, 1, 2, 3, 4, 5
R = random.Random(20261219)
ROOTC = lib.col('Course')
def sub(name):
    return lib.col(name, ROOTC)

# ---------------- 재질 ----------------
SECTOR_COL = ['#ff4b2b', '#3e9a3a', '#2a8fd6', '#8c7bd6', '#8a96a3', '#1d6fa5', '#ffc83a']
M = dict(
    road=mat('RoadSnow', hexc('#eef4fa'), 0.75),
    roadIce=mat('RoadIce', hexc('#9fd8f4'), 0.08, metal=0.1),
    snow=mat('Snow', hexc('#f5f9fd'), 0.9),
    snowBank=mat('SnowBank', hexc('#e4eef7'), 0.85),
    rock=mat('Rock', hexc('#7d8a9c'), 0.95),
    rockDark=mat('RockDark', hexc('#5d6878'), 0.95),
    glacier=mat('Glacier', hexc('#6fb6e3'), 0.12, metal=0.05),
    iceWall=mat('IceWall', hexc('#7cc4ec'), 0.1, emit=hexc('#0b3d66'), emit_strength=0.6),
    caveIce=mat('CaveIce', hexc('#5aa9dd'), 0.15, emit=hexc('#1a5d96'), emit_strength=0.9, double=True),
    ice=mat('Ice', hexc('#bfe7fb'), 0.05),
    plank=mat('Plank', hexc('#a8703f'), 0.8),
    rope=mat('Rope', hexc('#e2c48a'), 0.9),
    boost=mat('BoostPad', hexc('#ff7a1a'), 0.4, emit=hexc('#ff5a00'), emit_strength=2.0),
    chevron=mat('Chevron', hexc('#fff3a0'), 0.4, emit=hexc('#ffe14a'), emit_strength=2.5),
    rampTop=mat('RampSnow', hexc('#dff1fb'), 0.6),
    rampSide=mat('RampSide', hexc('#2a8fd6'), 0.5),
    stripeR=mat('StripeRed', hexc('#ff4b2b'), 0.5),
    stripeY=mat('StripeYellow', hexc('#ffc83a'), 0.5, emit=hexc('#ffb300'), emit_strength=0.4),
    black=mat('Black', hexc('#1b1f24'), 0.6),
    white=mat('White', hexc('#ffffff'), 0.5),
    metal=mat('Metal', hexc('#5b6670'), 0.4, metal=0.7),
    gold=mat('Gold', hexc('#ffc83a'), 0.35, metal=0.6, emit=hexc('#ffa000'), emit_strength=0.8),
    sign=mat('SignBoard', hexc('#ffc83a'), 0.5, emit=hexc('#ff8a00'), emit_strength=1.2),
    trunk=mat('Trunk', hexc('#6d4326'), 0.9),
    pine=mat('Pine', hexc('#2e6b45'), 0.85),
    pineDark=mat('PineDark', hexc('#235638'), 0.85),
    navy=mat('Navy', hexc('#0f2740'), 0.5, metal=0.3),
    screen=mat('Screen', hexc('#123a66'), 0.3, emit=hexc('#2a7fd6'), emit_strength=1.5),
    glass=mat('BoothGlass', hexc('#a7d8f2'), 0.1, emit=hexc('#ffd58a'), emit_strength=0.8),
    seat=mat('Seats', hexc('#2a8fd6'), 0.6),
    concrete=mat('Concrete', hexc('#c9d6e2'), 0.85),
    lamp=mat('FloodLamp', hexc('#fffbe8'), 0.3, emit=hexc('#fff3c8'), emit_strength=6.0),
    frost=mat('FrostDrain', hexc('#b79bff'), 0.3, emit=hexc('#7a4bff'), emit_strength=1.2),
    hazard=mat('Hazard', hexc('#ffd23a'), 0.6),
    cyan=mat('CheckBanner', hexc('#53c7ff'), 0.4, emit=hexc('#53c7ff'), emit_strength=1.5),
)
for i, c in enumerate(SECTOR_COL):
    M[f'sec{i + 1}'] = mat(f'Sector{i + 1}', hexc(c), 0.5, emit=hexc(c), emit_strength=0.5)

# ---------------- 샘플 접근 (three.js → Blender 좌표) ----------------
def P(i): s = S[i % N]; return Vector((s[0], -s[2], s[1]))
def RT(i): s = S[i % N]; return Vector((s[3], -s[5], s[4]))
def UP(i): s = S[i % N]; return Vector((s[6], -s[8], s[7]))
def W(i): return S[i % N][9]
def SEC(i): return S[i % N][10]
def GL(i): return S[i % N][12]
def GR(i): return S[i % N][13]
def GC(i): return S[i % N][14]
def RH(i):
    r = RT(i); r.z = 0; return r.normalized()
def TAN(i): return (P(i + 1) - P(i - 1)).normalized()
def FR(f):   # 내보낸 frame(dict) → (pos, right, up, tan) Blender 좌표
    T_ = lambda a: Vector((a[0], -a[2], a[1]))
    return T_(f['p']), T_(f['r']), T_(f['u']), T_(f['tn']), f['w']

def basis(pos, right, up, tan):
    """로컬 X=오른쪽, Y=진행방향, Z=위 → 월드 행렬."""
    m = Matrix((right.to_4d(), tan.to_4d(), up.to_4d(), (0, 0, 0, 1))).transposed()
    m.translation = pos
    return m

# ---------------- 단면 프로필 (도로 가장자리 밖, 도로 중심 높이 기준 상대 높이) ----------------
# 종류: 0 완만한 설원, 1 눈 협곡 벽, 2 얼음동굴 벽, 3 낭떠러지.  구간이 바뀌는 곳은 앞뒤 60 m 에 걸쳐 섞어서 계단이 생기지 않게 함
BR = D['branches'][0] if D['branches'] else None
def prof_c(c, dlat):
    if c == 3:
        rim = 2.5
        if dlat < rim: return -0.15 * dlat
        return -min(135.0, 1.6 * (dlat - rim) ** 1.55) - 0.4
    if c == 2:
        return 2.2 * min(1.0, dlat / 2.0) + min(38.0, max(0.0, dlat - 2.0) * 0.9)
    if c == 1:
        return 1.0 * min(1.0, dlat / 2.5) + min(42.0, max(0.0, dlat - 2.5) * 0.55)
    return -0.35 * min(1.0, dlat / 4.0) + min(60.0, 0.05 * max(0.0, dlat - 8.0) ** 1.32)

def cls(i, side):
    kind = GR(i) if side > 0 else GL(i)
    if GC(i) == GAP: kind = GAP
    if kind in (CLIFF, GAP, BRIDGE): return 3
    if kind == WALL: return 2 if SEC(i) == 3 else 1
    return 0
MIXW = {}
for side in (-1, 1):
    raw = [[0.0] * 4 for _ in range(N)]
    for i in range(N): raw[i][cls(i, side)] = 1.0
    win = 30
    ker = [math.exp(-(k / (win * 0.5)) ** 2) for k in range(-win, win + 1)]
    ks = sum(ker)
    out = []
    for i in range(N):
        acc = [0.0] * 4
        for k, wk in zip(range(-win, win + 1), ker):
            r_ = raw[(i + k) % N]
            for c in range(4): acc[c] += r_[c] * wk
        out.append([v / ks for v in acc])
    MIXW[side] = out

def fbm(x, y, o=4):
    a, f, s_ = 1.0, 1.0, 0.0
    for _ in range(o):
        s_ += a * noise.noise(Vector((x * f, y * f, 0.3)))
        a *= 0.5; f *= 2.0
    return s_

def terrain_noise(x, y):
    return fbm(x * 0.012, y * 0.012, 3) * 1.6

def prof(i, side, dlat):
    w = MIXW[side][i % N]
    return sum(w[c] * prof_c(c, dlat) for c in range(4) if w[c] > 1e-3)

def prof_cap(i, side, dlat, h):
    """얼음동굴 상층 지름길 아래쪽(왼편)은 선반처럼 평평하게."""
    if BR is None or side > 0: return h
    t = (i % N) / N
    if not (BR['t0'] <= t <= BR['t1']): return h
    u = (t - BR['t0']) / (BR['t1'] - BR['t0'])
    lat = abs(BR.get('latAmp', -38)) * math.sin(math.pi * u) ** 2 - W(i) / 2
    deck = BR['deckHeight'] * math.sin(math.pi * max(0, min(1, u * 1.4 - 0.2))) ** 2
    if dlat < lat + 11:
        return min(h, deck - 0.6)
    return h

DL = [0.0, 1.0, 2.5, 4.0, 6.0, 9.0, 13.0, 18.0, 24.0, 31.0, 39.0, 48.0, 64.0]
NEAR = 48.0          # 여기까지는 띠가 지형을 덮고, 그 밖(56, 64)은 지형 함수 값을 그대로 따라감

# ---------------- 1) 도로 ----------------
log('road')
CR = sub('Road')
def road_mesh():
    bm = bmesh.new()
    prev = None; prev_gap = False
    gap_ends = []
    cols = [-0.5, -0.25, 0.0, 0.25, 0.5]
    uvd = {}
    for i in range(N + 1):
        k = i % N
        gc = GC(k)
        if gc == GAP:
            if prev is not None: gap_ends.append((k - 1, -1))
            prev = None; prev_gap = True; continue
        if prev_gap:
            gap_ends.append((k, 1)); prev_gap = False
        p, r, w = P(k), RT(k), W(k)
        if gc == BRIDGE:
            w = 7.0
        row = [bm.verts.new(p + r * (c * w)) for c in cols]
        for c, v in zip(cols, row):      # UV: 가로 = 폭(m), 세로 = 진행 거리(m), 4 m 마다 반복 → 썰매 자국이 진행 방향으로
            uvd[v] = (c * w / 4.0, i * STEP / 4.0)
        if prev is not None:
            ice = SECT[SEC(k)]['surface'] == 'ice'
            mi = 3 if gc == BRIDGE else (1 if ice else 0)
            for j in range(len(cols) - 1):
                f = bm.faces.new([prev[j], prev[j + 1], row[j + 1], row[j]])
                f.material_index = mi
        prev = row
    # 단절 구간 끝면(낭떠러지 단면)
    for k, d in gap_ends:
        p, r, w, u = P(k), RT(k), W(k), Vector((0, 0, 1))
        a, b = p - r * (w / 2 + 3), p + r * (w / 2 + 3)
        vs = [bm.verts.new(v) for v in (a, b, b - u * 120, a - u * 120)]
        f = bm.faces.new(vs if d > 0 else vs[::-1]); f.material_index = 2
    uvl = bm.loops.layers.uv.new('UVMap')
    for f in bm.faces:
        for l in f.loops:
            l[uvl].uv = uvd.get(l.vert, (0.0, 0.0))
    ob = lib.from_bm('Course_Road', bm, [M['road'], M['roadIce'], M['glacier'], M['plank']], CR, smooth=True)
    return ob
road_mesh()

# 가장자리 라인(구간 색)
def edge_lines():
    bm = bmesh.new()
    for side in (-1, 1):
        prev = None
        for i in range(N + 1):
            k = i % N
            if GC(k) in (GAP, BRIDGE):
                prev = None; continue
            p, r, u, w = P(k), RT(k), UP(k), W(k)
            a = p + r * side * (w / 2 - 0.25) + u * 0.03
            b = p + r * side * (w / 2 - 0.75) + u * 0.03
            row = (bm.verts.new(a), bm.verts.new(b))
            if prev is not None:
                f = bm.faces.new([prev[0], prev[1], row[1], row[0]] if side > 0 else [prev[0], row[0], row[1], prev[1]])
                f.material_index = SEC(k) - 1
            prev = row
    lib.from_bm('Course_EdgeLines', bm, [M[f'sec{i}'] for i in range(1, 8)], CR, smooth=True)
edge_lines()

# ---------------- 2) 도로 옆 지형 띠 + 눈벽 ----------------
log('banks')
def bank_ribbons():
    bm = bmesh.new()
    # 재질 0 눈, 1 바위, 2 빙하, 3 동굴 빙벽
    for side in (-1, 1):
        prev = None; prev_kind = None
        for i in list(range(0, N, 2)) + [N]:  # 4 m 간격 (도로는 2 m), 마지막은 출발점과 이어 붙임
            k = i % N
            kind = GR(k) if side > 0 else GL(k)
            if GC(k) == GAP: kind = GAP
            sec = SEC(k)
            p, r, w = P(k), RT(k), W(k)
            rh = RH(k)
            half = 3.5 if GC(k) == BRIDGE else w / 2
            edge = p + r * side * half
            row = []
            for j, dl in enumerate(DL):
                if j == 0:
                    row.append(bm.verts.new(edge)); continue
                q = p + rh * side * (half + dl)
                if dl > NEAR:
                    q.z = terrain_h(q.x, q.y, raw=True)
                else:
                    h = prof_cap(k, side, dl, prof(k, side, dl))
                    q.z = p.z + h + terrain_noise(q.x, q.y) * smoothstep(2, 12, dl)
                row.append(bm.verts.new(q))
            if prev is not None:
                for j in range(len(DL) - 1):
                    quad = [prev[j], prev[j + 1], row[j + 1], row[j]]
                    if side < 0: quad = quad[::-1]
                    f = bm.faces.new(quad)
                    dz = abs(row[j + 1].co.z - row[j].co.z) / max(0.3, DL[j + 1] - DL[j])
                    if MIXW[side][k][3] > 0.5 and j >= 1: f.material_index = 2
                    elif kind == WALL and sec == 3: f.material_index = 3
                    elif dz > 0.95: f.material_index = 1
                    else: f.material_index = 0
            prev = row
    lib.from_bm('Course_Banks', bm, [M['snow'], M['rock'], M['glacier'], M['iceWall']], CR, smooth=True)
def snow_walls():
    """가드레일 구간: 둥근 눈 둔덕(얼음동굴은 얼음 블록)."""
    bm = bmesh.new()
    prof_snow = [(0.0, 0.0), (0.15, 0.8), (0.55, 1.25), (1.1, 1.3), (1.7, 1.05), (2.3, 0.5), (2.8, 0.0)]
    prof_ice = [(0.0, 0.0), (0.05, 2.1), (0.4, 2.3), (1.4, 2.3), (1.8, 2.0), (2.4, 1.0), (2.8, 0.6)]
    for side in (-1, 1):
        prev = None
        for i in range(N + 1):
            k = i % N
            kind = GR(k) if side > 0 else GL(k)
            if kind != WALL or GC(k) != ROAD:
                prev = None; continue
            p, r, u, w = P(k), RT(k), UP(k), W(k)
            rh = RH(k)
            cave = SEC(k) == 3
            pr = prof_ice if cave else prof_snow
            edge = p + r * side * (w / 2)
            n = noise.noise(edge * 0.15) * 0.18
            row = []
            for dl, hh in pr:
                q = edge + rh * side * dl + Vector((0, 0, hh * (1 + n)))
                row.append(bm.verts.new(q))
            if prev is not None:
                for j in range(len(pr) - 1):
                    quad = [prev[j], prev[j + 1], row[j + 1], row[j]]
                    if side < 0: quad = quad[::-1]
                    f = bm.faces.new(quad); f.material_index = 1 if cave else 0
            prev = row
    lib.from_bm('Course_SnowWalls', bm, [M['snowBank'], M['iceWall']], CR, smooth=True)
snow_walls()

# ---------------- 3) 넓은 지형(높이장) ----------------
log('terrain')
CT = sub('Terrain')
kd = KDTree(N)
for i in range(N):
    p = P(i); kd.insert((p.x, p.y, 0.0), i)
kd.balance()
xs = [P(i).x for i in range(N)]; ys = [P(i).y for i in range(N)]
X0, X1 = min(xs) - 900, max(xs) + 900
Y0, Y1 = min(ys) - 900, max(ys) + 900
CELL = 18.0
NX, NY = int((X1 - X0) / CELL) + 1, int((Y1 - Y0) / CELL) + 1
ELEV_MIN = min(P(i).z for i in range(N))

def fbm(x, y, o=4):
    a, f, s = 1.0, 1.0, 0.0
    for _ in range(o):
        s += a * noise.noise(Vector((x * f, y * f, 0.3)))
        a *= 0.5; f *= 2.0
    return s

def side_of(i, x, y):
    p = P(i); r = RH(i)
    return 1 if (x - p.x) * r.x + (y - p.y) * r.y > 0 else -1

def h_from(i, d, x, y):
    side = side_of(i, x, y)
    dl = max(0.0, d - W(i) / 2)
    return P(i).z + prof_cap(i, side, dl, prof(i, side, dl)), dl

def terrain_noise(x, y):
    return fbm(x * 0.012, y * 0.012, 3) * 1.6

def terrain_h(x, y, raw=False):
    co, i1, d1 = kd.find((x, y, 0.0))
    h1, dl1 = h_from(i1, d1, x, y)
    if not raw and dl1 < NEAR + 2:       # 도로 옆 띠(ribbon) 아래 → 띠보다 낮게 숨김
        if GC(i1) in (GAP, BRIDGE): return P(i1).z - 150.0   # 단절 구간·얼음다리 밑은 깊은 골짜기
        return h1 - 15.0
    h = h1
    if d1 > 60:
        co, i2, d2 = kd.find((x, y, 0.0), filter=lambda j: min(abs(j - i1), N - abs(j - i1)) > 300)
        h2, _ = h_from(i2, d2, x, y)
        tt = d1 / (d1 + d2)
        w2 = smoothstep(0.12, 0.5, tt) * 0.5
        h = (1 - w2) * h1 + w2 * h2
    m = smoothstep(120, 700, d1) * (fbm(x * 0.0016, y * 0.0016) * 0.5 + 0.55) * 360
    h += m + terrain_noise(x, y) * smoothstep(2, 12, dl1)
    return max(h, ELEV_MIN - 150)

def terrain():
    bm = bmesh.new()
    vs = []
    for j in range(NY):
        row = []
        y = Y0 + j * CELL
        for i in range(NX):
            x = X0 + i * CELL
            row.append(bm.verts.new((x, y, terrain_h(x, y))))
        vs.append(row)
    for j in range(NY - 1):
        for i in range(NX - 1):
            bm.faces.new([vs[j][i], vs[j][i + 1], vs[j + 1][i + 1], vs[j + 1][i]])
    bm.normal_update()
    for f in bm.faces:
        nz = f.normal.z
        c = f.calc_center_median()
        if nz < 0.55: f.material_index = 1
        elif nz < 0.75 and c.z < ELEV_MIN - 60: f.material_index = 2
        else: f.material_index = 0
    ob = lib.from_bm('Course_Terrain', bm, [M['snow'], M['rock'], M['glacier']], CT, smooth=True)
    # 아주 넓은 바닥(지형 밖이 하늘로 뚫려 보이지 않게)
    g = bmesh.new(); bmesh.ops.create_grid(g, x_segments=1, y_segments=1, size=12000)
    bm_xform(g, loc=((X0 + X1) / 2, (Y0 + Y1) / 2, ELEV_MIN - 155))
    lib.from_bm('Course_GroundFar', g, [M['snow']], CT)
    return ob
bank_ribbons()
terrain_ob = terrain()
log('terrain verts', NX * NY)

# 원경 설산(지형 밖 고리)
def far_mountains():
    b = Build(['rockDark', 'snow'], M, CT)
    cx, cy = (X0 + X1) / 2, (Y0 + Y1) / 2
    rad = max(X1 - X0, Y1 - Y0) / 2
    for i in range(60):
        a = i / 60 * math.tau + R.uniform(-0.04, 0.04)
        rr = rad + R.uniform(200, 1400)
        h = R.uniform(700, 1700); r = R.uniform(600, 1100)
        m = bm_prim('ico', sub=3, r=1)
        bmesh.ops.delete(m, geom=[v for v in m.verts if v.co.z < -0.2], context='VERTS')
        for v in m.verts:
            z = max(0.0, v.co.z); v.co.z = z ** 1.4; v.co.xy *= (1 - z * 0.85)
            v.co += noise.noise_vector(v.co * 3.0 + Vector((i, i * 2, 0))) * 0.08
        bm_xform(m, loc=(cx + math.cos(a) * rr, cy + math.sin(a) * rr, ELEV_MIN - 160), rot=(0, 0, R.uniform(0, 6)), scale=(r, r * R.uniform(0.7, 1.2), h))
        b.add(m, 'rockDark')
    b.bm.normal_update()
    for f in b.bm.faces:
        if f.normal.z > 0.4 and f.calc_center_median().z > ELEV_MIN + 350: f.material_index = 1
    b.done('Course_FarMountains')
far_mountains()

# ---------------- 4) 얼음동굴 천장 + 상층 지름길 ----------------
log('cave')
CC = sub('Cave')
def cave_tube(frames, name, rad=14.0):
    bm = bmesh.new(); seg = 16; prev = None
    for (p, r, u, w) in frames:
        half = max(w / 2 + 3.0, 8.0)
        row = []
        for a in range(seg + 1):
            ang = math.pi * a / seg
            x = math.cos(ang) * half
            y = math.sin(ang) * rad * (0.85 + 0.15 * noise.noise(p * 0.05 + Vector((a, 0, 0))))
            q = p + r * x + Vector((0, 0, 1)) * (y + (2.2 if a in (0, seg) else 0))
            row.append(bm.verts.new(q))
        if prev is not None:
            for a in range(seg):
                bm.faces.new([prev[a], row[a], row[a + 1], prev[a + 1]])
        prev = row
    return lib.from_bm(name, bm, [M['caveIce']], CC, smooth=True)
s3 = SECT[3]
cave_tube([(P(i), RT(i), UP(i), W(i)) for i in range(int(s3['t0'] * N), int(s3['t1'] * N) + 1)], 'Course_CaveCeiling')
if BR:
    bf = [(Vector((s[0], -s[2], s[1])), Vector((s[3], -s[5], s[4])), Vector((s[6], -s[8], s[7])), s[9]) for s in BR['samples']]
    # 상층 데크
    bm = bmesh.new(); prev = None
    for (p, r, u, w) in bf:
        row = [bm.verts.new(p + r * (c * w)) for c in (-0.5, 0.5)] + [bm.verts.new(p + r * (c * w) - Vector((0, 0, 0.8))) for c in (0.5, -0.5)]
        if prev is not None:
            bm.faces.new([prev[0], prev[1], row[1], row[0]])
            bm.faces.new([prev[1], prev[2], row[2], row[1]])
            bm.faces.new([prev[3], prev[0], row[0], row[3]])
            bm.faces.new([prev[2], prev[3], row[3], row[2]])
        prev = row
    lib.from_bm('Course_Branch_Deck', bm, [M['roadIce']], CC)
    cave_tube(bf[3:-3], 'Course_Branch_Ceiling', rad=9.0)
    # 받침 기둥
    pil = Build(['ice'], M, CC)
    for (p, r, u, w) in bf[::8]:
        if p.z - 1 < -999: continue
        under = terrain_h(p.x, p.y)
        hgt = p.z - min(under, p.z - 1)
        if hgt < 1.5: continue
        c = cyl(0.9, hgt, 6); jitter(c, 0.15, int(p.x), 0.5); bm_xform(c, loc=(p.x, p.y, p.z - 0.8 - hgt / 2)); pil.add(c, 'ice')
    pil.done('Course_Branch_Pillars')

# ---------------- 5) 기믹(점프대, 부스터, 표지판 ...) ----------------
log('features')
CF = sub('Features')
def at(f, lat=0.0, h=0.0):
    p, r, u, tn, w = FR(f)
    return basis(p + r * lat + u * h, r, u, tn)

def wedge(Wd, Ln, H):
    bm = bmesh.new()
    a = [bm.verts.new(v) for v in [(-Wd / 2, -Ln / 2, 0), (Wd / 2, -Ln / 2, 0), (Wd / 2, Ln / 2, 0), (-Wd / 2, Ln / 2, 0),
                                    (Wd / 2, Ln / 2, H), (-Wd / 2, Ln / 2, H)]]
    bm.faces.new([a[0], a[1], a[4], a[5]])           # 경사면
    bm.faces.new([a[3], a[2], a[1], a[0]])           # 바닥
    bm.faces.new([a[2], a[3], a[5], a[4]])           # 뒷면
    bm.faces.new([a[1], a[2], a[4]]); bm.faces.new([a[0], a[5], a[3]])
    return bm

sector_names = {1: 'THE STEEP DROP', 2: 'FIR FOREST SLALOM', 3: 'ICE CAVERN', 4: 'ALPINE RIDGE', 5: 'MIST VALLEY', 6: 'CREVASSE', 7: 'FINAL SPRINT'}
for i_f, f in enumerate(D['features']):
    ty = f['type']
    if ty in ('ramp', 'kicker'):
        b = Build(['rampTop', 'rampSide', 'stripeR', 'stripeY'], M, CF)
        w = wedge(f['width'], f['length'], f['height']); b.add(w, 'rampTop')
        for s in (-1, 1):
            sd = wedge(0.5, f['length'], f['height'] + 0.25); bm_xform(sd, loc=(s * (f['width'] / 2 + 0.25), 0, 0)); b.add(sd, 'rampSide')
        ang = math.atan2(f['height'], f['length'])
        for k in range(4):   # 셰브론 줄
            y0 = -f['length'] / 2 + (k + 0.6) * f['length'] / 4.5
            st = box(f['width'] * 0.8, 0.5, 0.04)
            bm_xform(st, rot=(ang, 0, 0)); bm_xform(st, loc=(0, y0, (y0 + f['length'] / 2) * math.tan(ang) + 0.03)); b.add(st, 'stripeR' if k % 2 else 'stripeY')
        lip = box(f['width'] + 1, 0.3, 0.3); bm_xform(lip, loc=(0, f['length'] / 2, f['height'])); b.add(lip, 'stripeY')
        b.done(f'Course_{ty}_{i_f}', at(f['frame'], f.get('lat', 0)))
    elif ty == 'boostPad':
        b = Build(['boost', 'chevron'], M, CF)
        pl = box(f['width'], f['length'], 0.06); b.add(pl, 'boost')
        for k in range(3):
            for s in (-1, 1):
                c = box(f['width'] * 0.42, 0.45, 0.05)
                bm_xform(c, loc=(s * f['width'] * 0.18, -f['length'] / 2 + (k + 0.8) * f['length'] / 3.2 - abs(s) * 0.0, 0.04), rot=(0, 0, s * 0.6))
                b.add(c, 'chevron')
        b.done('Course_BoostPad', at(f['frame'], f.get('lat', 0), 0.04))
    elif ty == 'grappleAnchor':
        b = Build(['metal', 'gold'], M, CF)
        c = cyl(0.45, f['height'], 10, 0.3); bm_xform(c, loc=(0, 0, f['height'] / 2)); b.add(c, 'metal')
        t_ = torus(1.3, 0.25, 28, 8); bm_xform(t_, loc=(0, 0, f['height'] + 1.2)); b.add(t_, 'gold')
        b.done('Course_GrappleAnchor', at(f['frame'], f.get('lat', 0)))
    elif ty == 'navSign':
        b = Build(['metal', 'sign', 'black'], M, CF)
        for s in (-1, 1):
            c = cyl(0.12, 3.4, 8); bm_xform(c, loc=(s * 1.3, 0, 1.7)); b.add(c, 'metal')
        bd = box(3.6, 0.2, 1.6); bm_xform(bd, loc=(0, 0, 3.6)); b.add(bd, 'sign')
        d = -1 if f.get('dir') == 'left' else 1
        for k in range(2):
            ar = bmesh.new(); v = [ar.verts.new(c) for c in [(d * 0.6, 0, 0), (-d * 0.3, 0, 0.55), (-d * 0.3, 0, -0.55)]]
            ar.faces.new(v if d > 0 else v[::-1]); bmesh.ops.solidify(ar, geom=list(ar.faces), thickness=0.05)
            bm_xform(ar, loc=(d * (k - 0.5) * 1.1, -0.13, 3.6)); b.add(ar, 'black')
        b.done('Course_NavSign', at(f['frame'], f.get('lat', 0)))
    elif ty == 'iceBridge':
        b = Build(['plank', 'rope', 'trunk'], M, CF)
        for idx, fr in enumerate(f['path']):
            p, r, u, tn, w = FR(fr)
            if idx % 1 == 0:
                pk = box(f['width'] + 0.4, 0.9, 0.12); bm_xform(pk, rot=(0, 0, R.uniform(-0.03, 0.03))); bmesh.ops.transform(pk, matrix=basis(p + u * 0.02, r, u, tn), verts=pk.verts); b.add(pk, 'plank')
            if idx % 3 == 0:
                for s in (-1, 1):
                    po = cyl(0.12, 1.4, 6); bm_xform(po, loc=(s * (f['width'] / 2 + 0.1), 0, 0.7)); bmesh.ops.transform(po, matrix=basis(p, r, u, tn), verts=po.verts); b.add(po, 'trunk')
        for s in (-1, 1):
            pts = [FR(fr) for fr in f['path']]
            for a_, c_ in zip(pts[:-1], pts[1:]):
                A = a_[0] + a_[1] * s * (f['width'] / 2 + 0.1) + a_[2] * 1.3
                B = c_[0] + c_[1] * s * (f['width'] / 2 + 0.1) + c_[2] * 1.3
                d = B - A
                rp = cyl(0.05, d.length, 5); bm_xform(rp, rot=(math.pi / 2, 0, 0))
                q = d.to_track_quat('Y', 'Z').to_matrix().to_4x4(); q.translation = (A + B) / 2
                bmesh.ops.transform(rp, matrix=q, verts=rp.verts); b.add(rp, 'rope')
        b.done('Course_IceBridge')
    elif ty in ('icePatch', 'energyDrain'):
        bm = bmesh.new(); prev = None
        path = f.get('path') or []
        if not path and f.get('frame'):
            p, r, u, tn, w = FR(f['frame'])
            path = [{'p': [p.x, p.z, -p.y], 'r': [r.x, r.z, -r.y], 'u': [u.x, u.z, -u.y], 'tn': [tn.x, tn.z, -tn.y], 'w': w}]
            p2 = p + tn * 6
            path.append({'p': [p2.x, p2.z, -p2.y], 'r': [r.x, r.z, -r.y], 'u': [u.x, u.z, -u.y], 'tn': [tn.x, tn.z, -tn.y], 'w': w})
            path.insert(0, {'p': [(p - tn * 6).x, (p - tn * 6).z, -(p - tn * 6).y], 'r': [r.x, r.z, -r.y], 'u': [u.x, u.z, -u.y], 'tn': [tn.x, tn.z, -tn.y], 'w': w})
        for fr in path:
            p, r, u, tn, w = FR(fr)
            c = p + r * f.get('lat', 0) + u * 0.05
            row = [bm.verts.new(c - r * f['width'] / 2), bm.verts.new(c + r * f['width'] / 2)]
            if prev: bm.faces.new([prev[0], prev[1], row[1], row[0]])
            prev = row
        lib.from_bm('Course_' + ty, bm, [M['ice'] if ty == 'icePatch' else M['frost']], CF)
    elif ty == 'checkpoint':
        b = Build(['metal', 'cyan'], M, CF)
        p, r, u, tn, w = FR(f['frame'])
        for s in (-1, 1):
            c = cyl(0.15, 5, 8); bm_xform(c, loc=(s * (w / 2 + 1.5), 0, 2.5)); b.add(c, 'metal')
            fl = box(0.08, 1.4, 2.0); bm_xform(fl, loc=(s * (w / 2 + 1.5), -0.75, 3.8)); b.add(fl, 'cyan')
        b.done('Course_Checkpoint', at(f['frame']))
    elif ty == 'sectorTrigger' and f['sector'] != 1:
        sid = f['sector']
        b = Build(['navy', f'sec{sid}', 'white'], M, CF)
        p, r, u, tn, w = FR(f['frame'])
        span = w / 2 + 4
        for s in (-1, 1):
            c = box(1.2, 1.2, 9.0); bm_xform(c, loc=(s * span, 0, 4.5)); b.add(c, 'navy')
        beam = box(span * 2 + 1.2, 1.2, 2.4); bm_xform(beam, loc=(0, 0, 9.6)); b.add(beam, f'sec{sid}')
        for s_ in (-1, 1):
            tx = text_mesh(f'SECTOR {sid}  {sector_names[sid]}', 1.0, 0.05)
            if s_ > 0: bm_xform(tx, rot=(0, 0, math.pi))
            bm_xform(tx, loc=(0, s_ * 0.65, 9.6)); b.add(tx, 'white')
        b.done(f'Course_SectorGate_{sid}', basis(p, RH(int(f['t'] * N)), Vector((0, 0, 1)), Vector((tn.x, tn.y, 0)).normalized()))

# 눈사태 경고 줄무늬
for o in D['objects']:
    if o['type'] != 'avalancheLane': continue
    b = Build(['hazard', 'black'], M, CF)
    p, r, u, tn, w = FR(o['frame'])
    n = 10
    for k in range(n):
        st = box((w + 10) / n, 6, 0.04); bm_xform(st, loc=(-(w + 10) / 2 + (k + 0.5) * (w + 10) / n, 0, 0.03)); b.add(st, 'hazard' if k % 2 else 'black')
    b.done('Course_AvalancheLane', at(o['frame']))

# ---------------- 6) 트랙 위/옆 오브젝트 (공유 메시 → 게임에서 인스턴싱) ----------------
log('objects')
CO = sub('Objects')
PROTO = lib.col('Prototypes')    # 원본(내보내지 않음)
pines = [lib.pine(f'Proto_Pine_{s}', M, PROTO, s, tiers=t, H=9, Rb=r) for s, t, r in [(11, 5, 2.6), (12, 4, 2.3), (13, 6, 2.9), (14, 5, 2.2)]]
# 멀리 있는 숲용 가벼운 나무(삼각형 약 1/3)
far_pines = [lib.pine(f'Proto_FarPine_{s}', M, PROTO, s, tiers=t, H=9, Rb=r, seg=6, detail=0.5) for s, t, r in [(21, 4, 2.6), (22, 3, 2.4), (23, 4, 2.9)]]
def proto(name, build):
    ob = build(); ob.name = name
    if ob.users_collection[0] != PROTO:
        ob.users_collection[0].objects.unlink(ob); PROTO.objects.link(ob)
    return ob
def mk_rock():
    b = Build(['rock'], M, PROTO); r_ = bm_prim('ico', sub=1, r=1); jitter(r_, 0.25, 5, 1.2); bm_xform(r_, scale=(1, 0.9, 0.7)); b.add(r_, 'rock'); return b.done('rock')
def mk_pillar():
    b = Build(['ice'], M, PROTO); c = cyl(1.0, 1.0, 6, 0.85); jitter(c, 0.06, 2, 3); bm_xform(c, loc=(0, 0, 0.5)); b.add(c, 'ice'); return b.done('pillar')
def mk_icicle():
    b = Build(['ice'], M, PROTO); c = bm_prim('cone', seg=6, r1=0.6, r2=0.0, d=3.0); bm_xform(c, rot=(math.pi, 0, 0)); b.add(c, 'ice'); return b.done('icicle')
CRYS = {}
def mk_crystal(color):
    key = color.lower()
    if key in CRYS: return CRYS[key]
    m = mat('Crystal_' + key, hexc(color), 0.1, emit=hexc(color), emit_strength=2.0)
    M['c_' + key] = m
    b = Build(['c_' + key], M, PROTO)
    for k in range(3):
        c = cyl(0.35, 1.0, 6, 0.0); bm_xform(c, loc=(0, 0, 0.5)); bm_xform(c, rot=(0.25 * (k - 1), 0.2 * k, k * 2.1), scale=(1, 1, 1.0 - k * 0.25)); b.add(c, 'c_' + key)
    ob = b.done('crystal_' + key); CRYS[key] = ob; return ob
def mk_flag(ci):
    b = Build(['metal', f'sec{ci}'], M, PROTO)
    c = cyl(0.08, 1.0, 6); bm_xform(c, loc=(0, 0, 0.5)); b.add(c, 'metal')
    fl = bmesh.new(); v = [fl.verts.new(c_) for c_ in [(0, 0, 0.98), (0, 0, 0.62), (0.0, 0.42, 0.8)]]; fl.faces.new(v); bmesh.ops.solidify(fl, geom=list(fl.faces), thickness=0.01); b.add(fl, f'sec{ci}')
    return b.done(f'flag_{ci}')
def mk_gate(red):
    b = Build(['stripeR' if red else 'rampSide', 'white'], M, PROTO)
    c = cyl(0.07, 1.0, 6); bm_xform(c, loc=(0, 0, 0.5)); b.add(c, 'stripeR' if red else 'rampSide')
    fl = box(0.03, 0.7, 0.45); bm_xform(fl, loc=(0, 0.36, 0.72)); b.add(fl, 'stripeR' if red else 'rampSide')
    return b.done('gate_' + ('r' if red else 'b'))
ROCK, PILLAR, ICICLE = mk_rock(), mk_pillar(), mk_icicle()
FLAGS = [mk_flag(c) for c in (1, 3, 7)]
GATES = [mk_gate(True), mk_gate(False)]

def world_of(o):
    w = o['world']; return Vector((w[0], -w[2], w[1]))
gi = 0
for n_, o in enumerate(D['objects']):
    ty = o['type']; p = world_of(o); rz = R.uniform(0, math.tau)
    if ty == 'firTree':
        s = o['h'] / 9.0
        lib.link_dup(pines[n_ % len(pines)], CO, p, rz, s, name='Obj_firTree')
    elif ty == 'rock':
        r_ = o['r']; lib.link_dup(ROCK, CO, p, rz, (r_, r_, r_), name='Obj_rock')
    elif ty == 'icePillar':
        lib.link_dup(PILLAR, CO, p, rz, (o['r'], o['r'], o['h']), name='Obj_icePillar')
    elif ty == 'icicle':
        lib.link_dup(ICICLE, CO, p + Vector((0, 0, o['dropHeight'] + 1.5)), rz, 1.0, name='Obj_icicle')
    elif ty == 'crystal':
        lib.link_dup(mk_crystal(o.get('color', '#7fe3ff')), CO, p, rz, (1.2, 1.2, o['h']), name='Obj_crystal')
    elif ty == 'flag':
        lib.link_dup(FLAGS[n_ % 3], CO, p, 0, (1, 1, o['h']), name='Obj_flag')
    elif ty == 'gatePole':
        lib.link_dup(GATES[gi % 2], CO, p, 0, (1, 1, o['h']), name='Obj_gatePole'); gi += 1

# 지형 위 숲 (트랙 밖)
log('forest')
CFo = sub('Forest')
def slope_ok(x, y):
    h0 = terrain_h(x, y); hx = terrain_h(x + 4, y); hy = terrain_h(x, y + 4)
    return math.hypot(hx - h0, hy - h0) / 4 < 0.45, h0
count = 0; tries = 0
forest_sec = {2: 1.0, 5: 0.7, 1: 0.45, 7: 0.5, 4: 0.25, 3: 0.15, 6: 0.15}
while count < 1800 and tries < 30000:
    tries += 1
    x, y = R.uniform(X0 + 300, X1 - 300), R.uniform(Y0 + 300, Y1 - 300)
    co, idx, d = kd.find((x, y, 0.0))
    if d < W(idx) / 2 + 14 or d > 520: continue
    dens = forest_sec.get(SEC(idx), 0.3) * (1.0 if d < 160 else 0.5)
    if noise.noise(Vector((x * 0.004, y * 0.004, 7))) < -0.15: dens *= 0.2
    if R.random() > dens: continue
    ok, h = slope_ok(x, y)
    if not ok: continue
    s = R.uniform(0.9, 1.8)
    lib.link_dup(far_pines[count % len(far_pines)], CFo, Vector((x, y, h - 0.4)), R.uniform(0, math.tau), s, name='Forest_pine')
    count += 1
log('forest trees', count)

# ---------------- 7) 메인 스타디움 ----------------
log('stadium')
CS = sub('Stadium')
st = D['stadium']
path = [FR(f) for f in st['path']]
M['roof'] = mat('StandRoof', hexc('#e9f3fb'), 0.6)
stand = Build(['concrete', 'seat', 'navy', 'roof'], M, CS)
crowd_cols = ['#ff4b2b', '#2a8fd6', '#ffc83a', '#3e9a3a', '#e9649e', '#ffffff', '#7a5238', '#8c7bd6']
crowd = [bmesh.new() for _ in crowd_cols]
tiers, tH, tD, off = st['stands']['tiers'], st['stands']['tierH'], st['stands']['tierD'], st['stands']['offset']
for side in (-1, 1):
    for tier in range(tiers):
        prev = None
        for k, (p, r, u, tn, w) in enumerate(path):
            rh = Vector((r.x, r.y, 0)).normalized()
            lat = w / 2 + off + tier * tD
            base = Vector((p.x, p.y, p.z))
            a = base + rh * side * lat; b = a + rh * side * tD
            z = p.z + (tier + 1) * tH
            row = [Vector((a.x, a.y, z - tH)), Vector((a.x, a.y, z)), Vector((b.x, b.y, z))]
            if prev is not None:
                for j in range(2):
                    q = [prev[j], prev[j + 1], row[j + 1], row[j]]
                    vv = [stand.bm.verts.new(c) for c in (q if side > 0 else q[::-1])]
                    f = stand.bm.faces.new(vv); f.material_index = 0 if j == 0 else 1
            prev = row
            if k % 1 == 0 and R.random() < 0.85:       # 관중(색 블록)
                ci = R.randrange(len(crowd_cols))
                for s_ in (0.5,):
                    c = a.lerp(b, s_) + tn * R.uniform(-1.2, 1.2)
                    body = cyl(0.3, 0.9, 5, 0.2); bm_xform(body, loc=(c.x, c.y, z + 0.45)); bm_add(crowd[ci], body, 0)
                    hd = bm_prim('ico', sub=0, r=0.22); bm_xform(hd, loc=(c.x, c.y, z + 1.08)); bm_add(crowd[ci], hd, 0)
    # 지붕
    prev = None
    for k, (p, r, u, tn, w) in enumerate(path):
        rh = Vector((r.x, r.y, 0)).normalized()
        lat0 = w / 2 + off + tiers * tD * 0.25; lat1 = w / 2 + off + tiers * tD + 1.5
        z = p.z + tiers * tH + 6.5
        A = Vector((p.x, p.y, 0)) + rh * side * lat0; B = Vector((p.x, p.y, 0)) + rh * side * lat1
        row = [Vector((A.x, A.y, z + 0.6)), Vector((B.x, B.y, z + 2.2))]
        if prev is not None:
            q = [prev[0], prev[1], row[1], row[0]]
            vv = [stand.bm.verts.new(c) for c in (q if side > 0 else q[::-1])]
            stand.bm.faces.new(vv).material_index = 3
        prev = row
        if k % 6 == 0:
            col_ = cyl(0.35, tiers * tH + 8.5, 8); bm_xform(col_, loc=(B.x, B.y, p.z + (tiers * tH + 8.5) / 2)); stand.add(col_, 'navy')
stand.done('Stadium_Stands')
for ci, bm_ in enumerate(crowd):
    m = mat('Crowd_' + str(ci), hexc(crowd_cols[ci]), 0.7)
    lib.from_bm(f'Stadium_Crowd_{ci}', bm_, [m], CS)

# 결승 아치 + 전광판 + 출발 신호등
p, r, u, tn, w = FR(st['arch'])
rh = Vector((r.x, r.y, 0)).normalized(); tnh = Vector((tn.x, tn.y, 0)).normalized()
AM = basis(p, rh, Vector((0, 0, 1)), tnh)
span = w / 2 + 3
arch = Build(['navy', 'white', 'screen', 'stripeR', 'sec1', 'sec3', 'sec7'], M, CS)
for s in (-1, 1):
    c = box(2.2, 2.2, 14); bm_xform(c, loc=(s * span, 0, 7)); arch.add(c, 'navy')
    for k, ck in enumerate(['sec1', 'sec3', 'sec7']):
        bnd = box(2.3, 2.3, 0.6); bm_xform(bnd, loc=(s * span, 0, 3 + k * 3)); arch.add(bnd, ck)
beam = box(span * 2 + 2.2, 2.4, 3.2); bm_xform(beam, loc=(0, 0, 13.0)); arch.add(beam, 'navy')
for s_ in (-1, 1):
    tx = text_mesh('NORTHPIA SUPER SLED GRAND PRIX', 1.25, 0.06)
    if s_ > 0: bm_xform(tx, rot=(0, 0, math.pi))
    bm_xform(tx, loc=(0, s_ * 1.25, 13.0)); arch.add(tx, 'white')
scr = box(16, 0.6, 5); bm_xform(scr, loc=(0, 0, 17.6)); arch.add(scr, 'navy')
scf = box(15, 0.7, 4.2); bm_xform(scf, loc=(0, -0.05, 17.6)); arch.add(scf, 'screen')
lb = box(9, 1.0, 2.2); bm_xform(lb, loc=(0, -1.6, 10.6)); arch.add(lb, 'navy')
arch.done('Stadium_FinishArch', AM)
LIGHTS = sub('StartLights')
for i_l, key in enumerate(st['signalLights']):
    c = {'red': '#ff2a2a', 'yellow': '#ffd02a', 'blue': '#2a8fff'}[key]
    m = mat('Light_' + key, hexc(c), 0.3, emit=hexc(c), emit_strength=0.3)
    bm_ = bm_prim('uv', u=16, v=10, r=0.85)
    bm_xform(bm_, loc=((i_l - 1) * 2.6, -2.15, 10.6))
    bmesh.ops.transform(bm_, matrix=AM, verts=bm_.verts)
    ob = lib.from_bm('Light_' + key, bm_, [m], LIGHTS, smooth=True)
# 결승선 체커
chk = Build(['black', 'white'], M, CS)
pf, rf, uf, tf, wf = FR(st['arch'])
n = 16
for a_ in range(n):
    for b_ in range(2):
        q = box(wf / n, 0.75, 0.03); bm_xform(q, loc=(-wf / 2 + (a_ + 0.5) * wf / n, (b_ - 0.5) * 0.75, 0.04))
        bmesh.ops.transform(q, matrix=basis(pf, rf, uf, tf), verts=q.verts); chk.add(q, 'black' if (a_ + b_) % 2 else 'white')
chk.done('Stadium_FinishLine')
# 스타팅 그리드
grd = Build(['white'], M, CS)
for g in st['grid']:
    p, r, u, tn, w = FR(g['frame'])
    for (sx, sy, lx, ly) in [(0, 1.6, 3.4, 0.25), (-1.6, 0.5, 0.25, 2.4), (1.6, 0.5, 0.25, 2.4)]:
        q = box(lx, ly, 0.03); bm_xform(q, loc=(g['lat'] + sx, sy, 0.05)); bmesh.ops.transform(q, matrix=basis(p, r, u, tn), verts=q.verts); grd.add(q, 'white')
    tx = text_mesh(str(g['slot']), 1.0, 0.0); bm_xform(tx, rot=(-math.pi / 2, 0, 0)); bm_xform(tx, loc=(g['lat'], -0.6, 0.06)); bmesh.ops.transform(tx, matrix=basis(p, r, u, tn), verts=tx.verts); grd.add(tx, 'white')
grd.done('Stadium_Grid')
# 피트 텐트
TEAMC = {'Penguin': '#2b6fd6', 'WhiteTiger': '#2a8fd6', 'BrownBear': '#7a5238', 'Rhino': '#46709e', 'Crocodile': '#3e9a3a', 'PinkCat': '#e9649e', 'Military': '#64743a', 'OrangeRabbit': '#f0841a', 'GiraffeMonkey': '#e0a91c'}
for pt in st['pits']:
    m = mat('Tent_' + pt['team'], hexc(TEAMC.get(pt['team'], '#ffffff')), 0.6)
    M['tent_' + pt['team']] = m
    b = Build(['tent_' + pt['team'], 'white', 'metal'], M, CS)
    rf_ = cyl(5.2, 2.4, 4, 0.0); bm_xform(rf_, loc=(0, 0, 4.4), rot=(0, 0, math.pi / 4)); b.add(rf_, 'tent_' + pt['team'])
    val = box(7.2, 7.2, 0.5); bm_xform(val, loc=(0, 0, 3.0)); b.add(val, 'white')
    for sx in (-1, 1):
        for sy in (-1, 1):
            c = cyl(0.1, 3.2, 6); bm_xform(c, loc=(sx * 3.4, sy * 3.4, 1.6)); b.add(c, 'metal')
    p, r, u, tn, w = FR(pt['frame'])
    b.done('Stadium_Pit_' + pt['team'], basis(p + Vector((r.x, r.y, 0)).normalized() * pt['lat'], Vector((r.x, r.y, 0)).normalized(), Vector((0, 0, 1)), Vector((tn.x, tn.y, 0)).normalized()))
# 중계석(자리만)
bo = st['booth']; p, r, u, tn, w = FR(bo['frame'])
b = Build(['navy', 'glass', 'white', 'stripeR'], M, CS)
base_ = box(bo['w'] + 1, bo['d'] + 1, 3); bm_xform(base_, loc=(0, 0, 1.5)); b.add(base_, 'white')
cab = box(bo['w'], bo['d'], bo['h']); bm_xform(cab, loc=(0, 0, 3 + bo['h'] / 2)); b.add(cab, 'navy')
win2 = box(0.2, bo['d'] * 0.9, bo['h'] * 0.45); bm_xform(win2, loc=(-bo['w'] / 2 - 0.05, 0, 3 + bo['h'] * 0.55)); b.add(win2, 'glass')
tx = text_mesh('LIVE', 1.2, 0.08); bm_xform(tx, rot=(0, 0, -math.pi / 2)); bm_xform(tx, loc=(-bo['w'] / 2 - 0.2, 0, 3 + bo['h'] + 0.9)); b.add(tx, 'stripeR')
rh = Vector((r.x, r.y, 0)).normalized(); tnh = Vector((tn.x, tn.y, 0)).normalized()
b.done('Stadium_BroadcastBooth', basis(p + rh * bo['lat'], -tnh, Vector((0, 0, 1)), rh))
# 조명탑
lt = Build(['metal', 'lamp'], M, CS)
for (fi, side) in [(0, -1), (0, 1), (len(path) - 1, -1), (len(path) - 1, 1), (len(path) // 2, -1), (len(path) // 2, 1)]:
    p, r, u, tn, w = path[fi]
    rh = Vector((r.x, r.y, 0)).normalized()
    q = p + rh * side * (w / 2 + off + tiers * tD + 6)
    c = cyl(0.6, 34, 8, 0.4); bm_xform(c, loc=(q.x, q.y, p.z + 17)); lt.add(c, 'metal')
    hd = box(6, 1.0, 3); bm_xform(hd, loc=(q.x, q.y, p.z + 35), rot=(0, 0, math.atan2(-rh.y * side, -rh.x * side) + math.pi / 2)); lt.add(hd, 'lamp')
lt.done('Stadium_LightTowers')

# ---------------- 저장 / 내보내기 ----------------
log('export')
# 원본(프로토타입)은 멀리 치워 두고 내보내기에서 제외
for ob in PROTO.objects:
    ob.location = (0, 0, -5000)
out = os.path.join(lib.ROOT, 'models/course_northpia.glb')   # 압축 전 원본(약 23 MB). optimize 단계에서 같은 파일을 4~5 MB 로 줄임
lib.export_glb(out, ['Course'], draco=False)
bpy.context.preferences.filepaths.save_version = 0   # .blend1 백업 파일 만들지 않음
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(lib.ROOT, 'blender/course_northpia.blend'), compress=True)
log('saved')

if '--render' in sys.argv:
    os.makedirs(os.path.join(lib.ROOT, 'blender/previews'), exist_ok=True)
    cx, cy = (X0 + X1) / 2, (Y0 + Y1) / 2
    lib.render_preview(os.path.join(lib.ROOT, 'blender/previews/course_overview.png'), (cx + 300, cy - 3600, 2600), (cx + 300, cy - 200, -150), lens=30, res=(1280, 720), samples=8)
    log('rendered')
