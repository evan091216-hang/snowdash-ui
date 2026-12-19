# 로비 배경: 눈 덮인 마을 (통나무 오두막, 눈 덮인 전나무, 설산, 뭉게구름, 나무 길, 우체통, 전시 무대)
# 실행:  blender -b -P blender/build_lobby.py
#   → models/lobby_village.glb, blender/lobby_village.blend, blender/previews/lobby.png
# 좌표: Blender Z 위, 전시 무대가 원점, 기본 카메라는 -Y 쪽에서 바라봄(게임에서는 +Z 쪽).
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
from mathutils import Vector, Matrix, noise
import lib
from lib import mat, hexc, bm_prim, bm_xform, bm_add, jitter, cyl, box, rounded_box, torus

lib.reset()
R = random.Random(20261219)
C = lib.col('Lobby')

# ---------------- 재질 ----------------
M = dict(
    snow=mat('Snow', hexc('#f3f8fd'), 0.9),
    snowShade=mat('SnowBlue', hexc('#dbe9f6'), 0.9),
    log=mat('Log', hexc('#9a5a2c'), 0.75),
    logDark=mat('LogDark', hexc('#6b3a1c'), 0.8),
    logEnd=mat('LogEnd', hexc('#d89a5c'), 0.7),
    roof=mat('Roof', hexc('#7a3420'), 0.7),
    door=mat('Door', hexc('#c8742e'), 0.6),
    frame=mat('Frame', hexc('#5a3118'), 0.7),
    glass=mat('Glass', hexc('#ffcf86'), 0.2, emit=hexc('#ffb04a'), emit_strength=3.0),   # 창문 불빛(실내 등)
    stone=mat('Stone', hexc('#8b8f99'), 0.9),
    pine=mat('Pine', hexc('#2e6b45'), 0.85),
    pineDark=mat('PineDark', hexc('#235638'), 0.85),
    trunk=mat('Trunk', hexc('#6d4326'), 0.9),
    rock=mat('MountainRock', hexc('#7f98b4'), 0.95),
    cloud=mat('Cloud', hexc('#ffffff'), 0.9, emit=(1, 1, 1), emit_strength=0.35),
    ice=mat('IceBlue', hexc('#a8dcf5'), 0.1, metal=0.05),
    glow=mat('StageGlow', hexc('#53c7ff'), 0.3, emit=hexc('#53c7ff'), emit_strength=2.5),
    gold=mat('Gold', hexc('#f2b632'), 0.35, metal=0.8),
    plank=mat('Plank', hexc('#b37a45'), 0.8),
    red=mat('MailRed', hexc('#d23b2c'), 0.5),
    lamp=mat('Lamp', hexc('#ffe2a0'), 0.3, emit=hexc('#ffc964'), emit_strength=4.0),
    metal=mat('DarkMetal', hexc('#33393f'), 0.5, metal=0.6),
    sign=mat('SignText', hexc('#ffffff'), 0.5),
)


def Build(keys):
    return lib.Build(keys, M, C)


# ---------------- 지형 ----------------
def ground_h(x, y):
    r = math.hypot(x, y - 6)
    base = noise.noise(Vector((x * 0.03, y * 0.03, 0.5))) * 0.35
    rise = max(0.0, (r - 30) / 150) ** 1.6
    hills = (noise.noise(Vector((x * 0.012, y * 0.012, 2.0))) * 0.5 + 0.6) * 46
    return base + rise * hills - 0.05


g = bm_prim('grid', x=150, y=150, s=260)
for v in g.verts:
    v.co.z = ground_h(v.co.x, v.co.y)
gm = lib.from_bm('Ground', g, [M['snow']], C, smooth=True)

# 오두막 주변 눈 둔덕
mounds = bmesh.new()
for i in range(26):
    a = R.uniform(0, 6.283); rr = R.uniform(9, 40)
    x, y = math.cos(a) * rr, math.sin(a) * rr + 8
    if abs(x) < 6 and y < 10:
        continue
    s = bm_prim('uv', u=14, v=7, r=1)
    bm_xform(s, loc=(x, y, ground_h(x, y) - 0.4), scale=(R.uniform(1.5, 4), R.uniform(1.5, 3.5), R.uniform(0.5, 1.1)))
    bm_add(mounds, s, 0)
lib.from_bm('SnowMounds', mounds, [M['snow']], C, smooth=True)

# ---------------- 전시 무대 ----------------
st = Build(['snowShade', 'glow', 'gold', 'snow'])
p = cyl(3.6, 0.35, 48); bm_xform(p, loc=(0, 0, 0.12)); st.add(p, 'snowShade')
p = cyl(3.25, 0.06, 48); bm_xform(p, loc=(0, 0, 0.32)); st.add(p, 'snow')
p = bm_prim('cone', seg=64, r1=3.62, r2=3.62, d=0.08); bm_xform(p, loc=(0, 0, 0.27)); st.add(p, 'glow')
tor = bmesh.new(); bmesh.ops.create_circle(tor, segments=64, radius=3.66)
bm_xform(tor, loc=(0, 0, 0.31))
ext = bmesh.ops.extrude_edge_only(tor, edges=list(tor.edges))
for v in [e for e in ext['geom'] if isinstance(e, bmesh.types.BMVert)]:
    v.co.z -= 0.06; v.co.xy *= 1.03
st.add(tor, 'gold')
st.done('ShowcaseStage', smooth=True)

# ---------------- 통나무 오두막 ----------------
HW, HD, HH = 4.2, 3.2, 3.3      # 반폭, 반깊이, 벽 높이
LR = 0.21                         # 통나무 반지름
cab = Build(['log', 'logDark', 'logEnd', 'roof', 'snow', 'door', 'frame', 'glass', 'stone', 'ice', 'gold'])
# 속이 비어 보이지 않게 안쪽 상자
p = box(HW * 2 - 0.2, HD * 2 - 0.2, HH); bm_xform(p, loc=(0, 0, HH / 2)); cab.add(p, 'logDark')
rows = int(HH / (LR * 1.8))
for i in range(rows):
    z = LR + i * LR * 1.8
    for sy in (-1, 1):   # 앞/뒤 벽: X 방향 통나무
        zz = z + (LR * 0.9 if sy > 0 else 0)
        p = cyl(LR, HW * 2 + 0.7, 14); bm_xform(p, loc=(0, sy * HD, zz), rot=(0, math.pi / 2, 0)); cab.add(p, 'log')
        for sx in (-1, 1):
            e = cyl(LR * 0.92, 0.02, 14); bm_xform(e, loc=(sx * (HW + 0.36), sy * HD, zz), rot=(0, math.pi / 2, 0)); cab.add(e, 'logEnd')
    for sx in (-1, 1):   # 옆 벽: Y 방향 통나무
        zz = z + LR * 0.9
        p = cyl(LR, HD * 2 + 0.7, 14); bm_xform(p, loc=(sx * HW, 0, zz), rot=(math.pi / 2, 0, 0)); cab.add(p, 'log')
# 박공(삼각 벽)
RIDGE = 2.5
for sy in (-1, 1):
    tri = bmesh.new()
    vs = [tri.verts.new(c) for c in [(-HW - 0.1, sy * HD, HH), (HW + 0.1, sy * HD, HH), (0, sy * HD, HH + RIDGE)]]
    tri.faces.new(vs if sy < 0 else vs[::-1])
    bmesh.ops.solidify(tri, geom=list(tri.faces), thickness=0.35)
    cab.add(tri, 'logDark')
    for k in range(1, 6):   # 박공 판자 줄
        zz = HH + k * RIDGE / 6; w = (HW + 0.1) * (1 - k / 6)
        p = cyl(0.05, w * 2, 6); bm_xform(p, loc=(0, sy * (HD + 0.18), zz), rot=(0, math.pi / 2, 0)); cab.add(p, 'log')
# 지붕(두 판) + 두꺼운 눈
EAVE_X, EAVE_Y = HW + 0.9, HD + 0.9
for side in (-1, 1):
    # 용마루는 Y 축과 나란하고 지붕은 ±X 로 경사 → 앞(-Y)에서 박공이 보임
    cx = side * EAVE_X / 2
    a = math.atan2(RIDGE + 0.35, EAVE_X)
    sl = math.hypot(EAVE_X, RIDGE + 0.35)
    p = box(sl + 0.2, EAVE_Y * 2 + 0.4, 0.22)
    bm_xform(p, loc=(cx, 0, HH + (RIDGE + 0.35) / 2 - 0.1), rot=(0, side * a, 0)); cab.add(p, 'roof')
    # 두껍게 쌓인 눈(약 1 m): 잘게 나눠 바람에 깎인 굴곡 + 처마 끝에서 둥글게 말려 늘어짐
    sn = rounded_box(sl + 0.55, EAVE_Y * 2 + 1.0, 1.0, 0.42, 4)
    bmesh.ops.subdivide_edges(sn, edges=list(sn.edges), cuts=3, use_grid_fill=True)
    for v in sn.verts:
        v.co.z += noise.noise(v.co * 0.7) * 0.12 + noise.noise(v.co * 2.3) * 0.04
        if v.co.z < 0.1 and abs(v.co.x) > sl / 2 - 0.35:     # 처마 쪽 늘어짐(cornice)
            v.co.z -= 0.28 + 0.12 * noise.noise(v.co * 1.7)
            v.co.x += math.copysign(0.12, v.co.x)
    bm_xform(sn, loc=(cx + side * 0.05, 0, HH + (RIDGE + 0.35) / 2 + 0.45), rot=(0, side * a, 0)); cab.add(sn, 'snow')
# 용마루 눈
p = cyl(0.55, EAVE_Y * 2 + 0.9, 12); bm_xform(p, loc=(0, 0, HH + RIDGE + 0.62), rot=(math.pi / 2, 0, 0), scale=(1, 1, 0.7)); cab.add(p, 'snow')
# 고드름(앞 처마)
for i in range(16):
    x = -HW + i * HW * 2 / 15 + R.uniform(-0.1, 0.1)
    for sx in (-1, 1):
        L_ = R.uniform(0.3, 0.9)
        ic = bm_prim('cone', seg=5, r1=0.07, r2=0.0, d=L_)
        bm_xform(ic, loc=(sx * (EAVE_X + 0.05), x * 0.9, HH - 0.35 - L_ / 2), rot=(math.pi, 0, 0)); cab.add(ic, 'ice')
# 굴뚝
ch = box(1.0, 1.0, 3.4); jitter(ch, 0.04, 3, 3.0); bm_xform(ch, loc=(-HW * 0.45, HD * 0.4, HH + 1.9)); cab.add(ch, 'stone')
cs = rounded_box(1.35, 1.35, 0.45, 0.18); bm_xform(cs, loc=(-HW * 0.45, HD * 0.4, HH + 3.65)); cab.add(cs, 'snow')
# 굴뚝 연기 위치 표시(빈 객체) → 게임이 이 자리에서 연기 입자를 피움
SMOKE_LOCAL = Vector((-HW * 0.45, HD * 0.4, HH + 3.95))
# 둥근 창(앞 박공)
def porthole(loc, r, rot):
    ring = bmesh.new()
    bmesh.ops.create_circle(ring, segments=24, radius=r, cap_ends=False)
    bm_xform(ring, rot=(math.pi / 2, 0, 0))
    res = bmesh.ops.extrude_edge_only(ring, edges=list(ring.edges))
    for v in [e for e in res['geom'] if isinstance(e, bmesh.types.BMVert)]:
        v.co.x *= 1.35; v.co.z *= 1.35
    bmesh.ops.solidify(ring, geom=list(ring.faces), thickness=0.18)
    bm_xform(ring, loc=loc, rot=rot); cab.add(ring, 'door')
    gl = cyl(r, 0.04, 24); bm_xform(gl, rot=(math.pi / 2, 0, 0)); bm_xform(gl, loc=loc, rot=rot); cab.add(gl, 'glass')
porthole((0, -HD - 0.3, HH + 1.0), 0.55, (0, 0, 0))
porthole((0, HD + 0.3, HH + 1.0), 0.55, (0, 0, 0))
# 사각 창 + 덧문
for x in (1.9, -1.2):
    fr = box(1.4, 0.2, 1.2); bm_xform(fr, loc=(x, -HD - 0.22, 1.75)); cab.add(fr, 'frame')
    gl = box(1.15, 0.22, 0.95); bm_xform(gl, loc=(x, -HD - 0.25, 1.75)); cab.add(gl, 'glass')
    cr = box(0.08, 0.24, 0.95); bm_xform(cr, loc=(x, -HD - 0.27, 1.75)); cab.add(cr, 'frame')
    sill = rounded_box(1.6, 0.4, 0.2, 0.08); bm_xform(sill, loc=(x, -HD - 0.3, 1.18)); cab.add(sill, 'snow')
# 둥근 별채(문이 달린 원통)
AX, AY = -HW - 0.6, -HD + 0.4
an = cyl(2.0, 3.0, 28); bm_xform(an, loc=(AX, AY, 1.5)); cab.add(an, 'logEnd')
for z in (0.4, 1.2, 2.0, 2.8):
    rg = cyl(2.06, 0.14, 28); bm_xform(rg, loc=(AX, AY, z)); cab.add(rg, 'log')
dome = bm_prim('uv', u=28, v=12, r=2.3)
bmesh.ops.delete(dome, geom=[v for v in dome.verts if v.co.z < -0.05], context='VERTS')
bm_xform(dome, loc=(AX, AY, 3.0), scale=(1, 1, 0.75)); cab.add(dome, 'snow')
eave = cyl(2.35, 0.25, 28); bm_xform(eave, loc=(AX, AY, 3.0)); cab.add(eave, 'roof')
# 둥근 문(원형 판자 문 + 테두리 고리)
DA = -1.75                                   # 별채 원통에서 문이 달린 방향(라디안, -Y 쪽)
dl = Vector((AX + math.cos(DA) * 2.02, AY + math.sin(DA) * 2.02, 1.12))
drot = (0, 0, DA + math.pi / 2)
dd = cyl(0.88, 0.16, 28); bm_xform(dd, rot=(math.pi / 2, 0, 0)); bm_xform(dd, loc=dl, rot=drot); cab.add(dd, 'door')
for k in (-0.45, 0, 0.45):                   # 판자 줄
    ln_ = box(0.05, 0.2, 1.6 * math.sqrt(max(0.05, 1 - (k / 0.88) ** 2))); bm_xform(ln_, loc=(k, -0.02, 0)); bm_xform(ln_, loc=dl, rot=drot); cab.add(ln_, 'frame')
fr_ = torus(0.9, 0.1, 32, 8); bm_xform(fr_, loc=dl, rot=drot); cab.add(fr_, 'frame')
knob = bm_prim('uv', u=8, v=6, r=0.09); bm_xform(knob, loc=(0.55, -0.14, 0)); bm_xform(knob, loc=dl, rot=drot); cab.add(knob, 'gold')
dw = cyl(0.22, 0.2, 16); bm_xform(dw, loc=(0, -0.02, 0.38), rot=(math.pi / 2, 0, 0)); bm_xform(dw, loc=dl, rot=drot); cab.add(dw, 'glass')
dl = Vector((dl.x, dl.y, 0.05)) + Vector((math.cos(DA), math.sin(DA), 0)) * 0.4
# 계단 + 앞 눈
step = rounded_box(1.8, 0.9, 0.28, 0.1); bm_xform(step, rot=drot); bm_xform(step, loc=dl + Vector((0, 0, 0.1))); cab.add(step, 'log')

CAB_LOC = Vector((5.0, 14.5, 0.0))
CAB_ROT = math.atan2(-CAB_LOC.x, CAB_LOC.y) * 0.6
CAB_M = Matrix.Translation((CAB_LOC.x, CAB_LOC.y, ground_h(CAB_LOC.x, CAB_LOC.y) - 0.1)) @ Matrix.Rotation(CAB_ROT, 4, 'Z') @ Matrix.Diagonal((1.15, 1.15, 1.15, 1))
cab.done('Cabin', CAB_M)
_e = bpy.data.objects.new('Chimney_Smoke', None); _e.location = CAB_M @ SMOKE_LOCAL; C.objects.link(_e)
door_world = Matrix.Translation(CAB_LOC) @ Matrix.Rotation(CAB_ROT, 4, 'Z') @ Matrix.Diagonal((1.15, 1.15, 1.15, 1)) @ (dl + Vector((math.cos(DA), math.sin(DA), 0)) * 0.6)

# ---------------- 나무 길(판자) ----------------
pl = Build(['plank', 'snow'])
A, B = Vector((1.2, 3.6, 0)), door_world.to_3d()
ctrl = Vector((-1.5, 9.5, 0))
n = 22
for i in range(n):
    u = (i + 0.5) / n
    pt = (1 - u) ** 2 * A + 2 * (1 - u) * u * ctrl + u * u * B
    d = 2 * (1 - u) * (ctrl - A) + 2 * u * (B - ctrl)
    a = math.atan2(d.y, d.x)
    b = box(0.5, 1.9, 0.12); bm_xform(b, loc=(pt.x, pt.y, ground_h(pt.x, pt.y) + 0.06), rot=(0, 0, a + R.uniform(-0.05, 0.05))); pl.add(b, 'plank')
    if R.random() < 0.4:
        s = rounded_box(0.45, R.uniform(0.4, 1.2), 0.08, 0.04, 2); bm_xform(s, loc=(pt.x, pt.y + R.uniform(-0.4, 0.4), ground_h(pt.x, pt.y) + 0.14), rot=(0, 0, a)); pl.add(s, 'snow')
pl.done('WoodPath')

# 우체통
mb = Build(['trunk', 'red', 'snow', 'frame'])
mx, my = -3.6, 8.2
post = box(0.18, 0.18, 1.2); bm_xform(post, loc=(mx, my, 0.6)); mb.add(post, 'trunk')
body = box(0.6, 0.9, 0.4); bm_xform(body, loc=(mx, my, 1.35)); mb.add(body, 'red')
top = cyl(0.3, 0.9, 16); bm_xform(top, loc=(mx, my, 1.55), rot=(math.pi / 2, 0, 0)); mb.add(top, 'red')
cap = rounded_box(0.72, 1.0, 0.22, 0.1); bm_xform(cap, loc=(mx, my, 1.86)); mb.add(cap, 'snow')
flag = box(0.04, 0.35, 0.12); bm_xform(flag, loc=(mx + 0.33, my + 0.1, 1.55)); mb.add(flag, 'frame')
mb.done('Mailbox')

# 길가 랜턴
ln = Build(['metal', 'lamp', 'snow'])
for (x, y) in [(3.6, 5.2), (-2.6, 11.5), (-8.0, 2.0)]:
    z0 = ground_h(x, y)
    p = cyl(0.07, 2.2, 8); bm_xform(p, loc=(x, y, z0 + 1.1)); ln.add(p, 'metal')
    h = box(0.36, 0.36, 0.45); bm_xform(h, loc=(x, y, z0 + 2.35)); ln.add(h, 'lamp')
    r_ = cyl(0.3, 0.3, 4, 0.0); bm_xform(r_, loc=(x, y, z0 + 2.72), rot=(0, 0, math.pi / 4)); ln.add(r_, 'metal')
    s_ = bm_prim('uv', u=10, v=5, r=0.2); bm_xform(s_, loc=(x, y, z0 + 2.86), scale=(1.2, 1.2, 0.5)); ln.add(s_, 'snow')
ln.done('Lanterns')

# 나무 표지판 "NORTHPIA GP"
sg = Build(['trunk', 'plank', 'sign', 'snow'])
sx_, sy_ = -5.0, 4.2
z0 = ground_h(sx_, sy_)
for dx in (-1.3, 1.3):
    p = box(0.2, 0.2, 2.6); bm_xform(p, loc=(sx_ + dx, sy_, z0 + 1.3)); sg.add(p, 'trunk')
bd = rounded_box(3.4, 0.18, 1.0, 0.05, 2); bm_xform(bd, loc=(sx_, sy_, z0 + 2.15)); sg.add(bd, 'plank')
tx = lib.text_mesh('NORTHPIA GP', 0.5); bm_xform(tx, loc=(sx_, sy_ - 0.12, z0 + 2.15)); sg.add(tx, 'sign')
sc_ = rounded_box(3.6, 0.4, 0.28, 0.12); bm_xform(sc_, loc=(sx_, sy_, z0 + 2.72)); sg.add(sc_, 'snow')
sg.done('Signpost', Matrix.Translation((sx_, sy_, 0)) @ Matrix.Rotation(0.35, 4, 'Z') @ Matrix.Translation((-sx_, -sy_, 0)))

# 울타리
fe = Build(['log', 'snow'])
for i in range(9):
    x, y = 12 + i * 1.6, 9 + i * 0.5
    z0 = ground_h(x, y)
    p = cyl(0.11, 1.3, 7); bm_xform(p, loc=(x, y, z0 + 0.65)); fe.add(p, 'log')
    s = bm_prim('uv', u=8, v=4, r=0.16); bm_xform(s, loc=(x, y, z0 + 1.32), scale=(1, 1, 0.6)); fe.add(s, 'snow')
    if i < 8:
        for zz in (0.5, 1.0):
            r_ = cyl(0.06, 1.7, 6); bm_xform(r_, loc=(x + 0.8, y + 0.25, z0 + zz), rot=(0, math.pi / 2, math.atan2(0.5, 1.6))); fe.add(r_, 'log')
fe.done('Fence')

# ---------------- 눈 덮인 전나무 ----------------
pines = [lib.pine(f'PineTree_{s}', M, C, s, tiers=t, H=h, Rb=r) for s, t, h, r in [(1, 5, 9, 2.6), (2, 4, 7, 2.3), (3, 6, 11, 2.9)]]
for p in pines:
    p.location = (0, 0, -1000)   # 원본은 숨김 위치 (내보낼 때 제외)
trees = lib.col('Trees', C)
placed = []
def free(x, y, d):
    return all((x - a) ** 2 + (y - b) ** 2 > d * d for a, b in placed)
tries = 0
while len(placed) < 230 and tries < 8000:
    tries += 1
    x, y = R.uniform(-120, 120), R.uniform(-110, 130)
    r = math.hypot(x, y)
    if r < 13: continue
    if math.hypot(x - CAB_LOC.x, y - CAB_LOC.y) < 9: continue
    if -9 < x < 9 and y < 4 and r < 40: continue            # 카메라 앞쪽은 비움
    if r < 24 and R.random() < 0.6: continue
    if not free(x, y, 4.2): continue
    placed.append((x, y))
    s = R.uniform(0.7, 1.35) * (1.0 + max(0, r - 40) / 120)
    lib.link_dup(R.choice(pines), trees, (x, y, ground_h(x, y) - 0.2), R.uniform(0, 6.28), s, name='Tree')
for p in pines:
    C.objects.unlink(p)
    bpy.context.scene.collection.objects.link(p)

# ---------------- 설산(원경) ----------------
mt = Build(['rock', 'snow'])
for i in range(34):
    a = i / 34 * math.tau + R.uniform(-0.05, 0.05)
    rr = R.uniform(380, 560)
    h = R.uniform(90, 200) * (1.25 if 1.2 < a < 2.0 else 1.0)
    r = R.uniform(90, 170)
    m = bm_prim('ico', sub=3, r=1)
    bmesh.ops.delete(m, geom=[v for v in m.verts if v.co.z < -0.2], context='VERTS')
    for v in m.verts:
        z = max(0.0, v.co.z)
        v.co.z = z ** 1.4
        v.co.xy *= (1 - z * 0.85)
        v.co += noise.noise_vector(v.co * 3.0 + Vector((i, i * 2, 0))) * 0.09
    bm_xform(m, loc=(math.cos(a) * rr, math.sin(a) * rr + 10, -8), rot=(0, 0, R.uniform(0, 6)), scale=(r, r * R.uniform(0.7, 1.2), h))
    m.faces.ensure_lookup_table()
    tmp = bmesh.new(); bm_add(mt.bm, m, 0)
    tmp.free()
mt.bm.faces.ensure_lookup_table()
mt.bm.normal_update()
for f in mt.bm.faces:
    c = f.calc_center_median()
    if f.normal.z > 0.42 and c.z > 40 or c.z > 150:
        f.material_index = 1
mt.done('Mountains')

# ---------------- 뭉게구름 ----------------
cl = Build(['cloud'])
for i in range(16):
    a = i / 16 * math.tau + R.uniform(-0.15, 0.15)
    rr = R.uniform(240, 420); z = R.uniform(120, 190)
    cx, cy = math.cos(a) * rr, math.sin(a) * rr
    sz = R.uniform(0.8, 1.4)
    for k in range(R.randint(5, 8)):
        s = bm_prim('ico', sub=2, r=1)
        rad = R.uniform(9, 17) * sz
        bm_xform(s, loc=(cx + R.uniform(-22, 22) * sz, cy + R.uniform(-10, 10) * sz, z + R.uniform(0, 8) * sz), scale=(rad * 1.3, rad, rad * 0.75))
        cl.add(s, 'cloud')
cl.done('Clouds', smooth=True)

# ---------------- 저장 / 내보내기 / 미리보기 ----------------
# 숨긴 원본 나무 3그루는 내보내지 않도록 Lobby 컬렉션만 내보냄
lib.export_glb(os.path.join(lib.ROOT, 'models/lobby_village.glb'), ['Lobby'], draco=False)
bpy.context.preferences.filepaths.save_version = 0   # .blend1 백업 파일 만들지 않음
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(lib.ROOT, 'blender/lobby_village.blend'), compress=True)
if '--no-render' not in sys.argv:
    os.makedirs(os.path.join(lib.ROOT, 'blender/previews'), exist_ok=True)
    lib.render_preview(os.path.join(lib.ROOT, 'blender/previews/lobby.png'), (-2.0, -11.0, 3.2), (1.5, 8.0, 2.4), lens=24, res=(1280, 720), samples=16)
print('lobby done')
