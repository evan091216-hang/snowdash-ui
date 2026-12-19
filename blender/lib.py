# 공용 도우미: 재질, 메시 생성, 좌표 변환, glTF 내보내기, 미리보기 렌더
# Blender 5.3 에서 확인. 스크립트 폴더를 sys.path 에 넣고 import lib 으로 씁니다.
import bpy, bmesh, math, random, os
from mathutils import Vector, Matrix, noise

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.unit_settings.system = 'METRIC'
    return sc


# three.js(Y 위) → Blender(Z 위). glTF 내보내기에서 다시 Y 위로 돌아갑니다.
def T(p):
    return Vector((p[0], -p[2], p[1]))


def col(name, parent=None):
    c = bpy.data.collections.new(name)
    (parent or bpy.context.scene.collection).children.link(c)
    return c


_mats = {}

# 재질 이름 → PBR 텍스처 세트 (assets/textures/src/<세트>_albedo.png, _normal.png)
#   albedo.png 의 알파 = 거칠기. tools/gen_textures.py 가 만들고, CC0 텍스처(Poly Haven/ambientCG)로 바꿔 넣어도 됨.
#   Blender 안(Cycles 미리보기)에서는 박스 투영으로 보이고, glTF 에는 이미지를 넣지 않음(export_image_format=NONE):
#   게임은 같은 재질 이름으로 KTX2 텍스처를 품질 단계별 해상도로 따로 읽어 입힘(northpia/textures.js).
TEXSET = {
    'Snow': 'snow', 'SnowBank': 'snow', 'SnowBlue': 'snow', 'RampSnow': 'packed', 'RoadSnow': 'packed',
    'RoadIce': 'ice', 'Ice': 'ice', 'IceBlue': 'ice', 'Glacier': 'ice', 'IceWall': 'ice', 'CaveIce': 'ice',
    'Rock': 'rock', 'RockDark': 'rock', 'MountainRock': 'rock', 'Stone': 'rock',
    'Trunk': 'bark', 'Log': 'log', 'LogDark': 'log', 'LogEnd': 'log', 'Plank': 'log',
}
TEX_SCALE = {'snow': 3.2, 'packed': 4.0, 'ice': 5.0, 'rock': 4.5, 'bark': 1.6, 'log': 2.2}
_imgs = {}


def _img(path, colorspace):
    if path not in _imgs:
        im = bpy.data.images.load(path, check_existing=True)
        im.colorspace_settings.name = colorspace
        _imgs[path] = im
    return _imgs[path]


def pbr_textures(m, key):
    """Principled BSDF 에 albedo(+거칠기 알파)·노멀 텍스처를 박스 투영으로 연결."""
    src = os.path.join(ROOT, 'assets', 'textures', 'src')
    a, n = os.path.join(src, key + '_albedo.png'), os.path.join(src, key + '_normal.png')
    if not (os.path.exists(a) and os.path.exists(n)):
        return
    nt = m.node_tree; b = nt.nodes.get('Principled BSDF')
    tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (1 / TEX_SCALE[key],) * 3
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
    ta = nt.nodes.new('ShaderNodeTexImage'); ta.image = _img(a, 'sRGB'); ta.projection = 'BOX'; ta.projection_blend = 0.25
    tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = _img(n, 'Non-Color'); tn.projection = 'BOX'; tn.projection_blend = 0.25
    for t in (ta, tn):
        nt.links.new(mp.outputs['Vector'], t.inputs['Vector'])
    # 재질 색을 평균색으로 유지: 텍스처 × 색
    mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'; mix.inputs['Factor'].default_value = 1.0
    mix.inputs['A'].default_value = b.inputs['Base Color'].default_value
    nt.links.new(ta.outputs['Color'], mix.inputs['B'])
    nt.links.new(mix.outputs['Result'], b.inputs['Base Color'])
    nt.links.new(ta.outputs['Alpha'], b.inputs['Roughness'])
    nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    m['tex'] = key


def mat(name, color, rough=0.8, metal=0.0, emit=None, emit_strength=1.0, alpha=None, double=False, tex=None):
    if name in _mats:
        return _mats[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    c = color if len(color) == 4 else (*color, 1)
    b.inputs['Base Color'].default_value = c
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit is not None:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = emit_strength
    if alpha is not None:
        b.inputs['Alpha'].default_value = alpha
        try:
            m.surface_render_method = 'BLENDED'
        except Exception:
            pass
    m.use_backface_culling = False     # glTF doubleSided (기존과 같이 양면; double 인자는 명시용)
    key = tex or TEXSET.get(name)
    if key:
        pbr_textures(m, key)
    m.diffuse_color = c
    _mats[name] = m
    return m


def hexc(h):
    h = h.lstrip('#')
    return tuple(((int(h[i:i + 2], 16) / 255) ** 2.2) for i in (0, 2, 4))


def mesh(name, verts, faces, mats, coll, mat_idx=None, smooth=False, loc=(0, 0, 0)):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.validate(clean_customdata=False)
    for m in (mats if isinstance(mats, (list, tuple)) else [mats]):
        me.materials.append(m)
    if mat_idx is not None:
        for p, i in zip(me.polygons, mat_idx):
            p.material_index = i
    for p in me.polygons:
        p.use_smooth = smooth
    ob = bpy.data.objects.new(name, me)
    ob.location = loc
    coll.objects.link(ob)
    return ob


def from_bm(name, bm, mats, coll, smooth=False):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in (mats if isinstance(mats, (list, tuple)) else [mats]):
        me.materials.append(m)
    for p in me.polygons:
        p.use_smooth = smooth
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    return ob


def link_dup(src, coll, loc, rot_z=0.0, scale=1.0, name=None):
    """같은 메시를 공유하는 복제(내보내면 메시 1개 + 노드 여러 개 → 게임에서 인스턴싱)."""
    ob = bpy.data.objects.new(name or src.name, src.data)
    ob.location = loc
    ob.rotation_euler = (0, 0, rot_z)
    ob.scale = (scale, scale, scale) if not isinstance(scale, (tuple, list)) else scale
    coll.objects.link(ob)
    return ob


def bm_prim(kind, **kw):
    bm = bmesh.new()
    if kind == 'cone':
        bmesh.ops.create_cone(bm, cap_ends=True, segments=kw.get('seg', 8), radius1=kw.get('r1', 1), radius2=kw.get('r2', 0), depth=kw.get('d', 1))
    elif kind == 'ico':
        bmesh.ops.create_icosphere(bm, subdivisions=kw.get('sub', 1), radius=kw.get('r', 1))
    elif kind == 'uv':
        bmesh.ops.create_uvsphere(bm, u_segments=kw.get('u', 12), v_segments=kw.get('v', 8), radius=kw.get('r', 1))
    elif kind == 'cube':
        bmesh.ops.create_cube(bm, size=kw.get('s', 1))
    elif kind == 'grid':
        bmesh.ops.create_grid(bm, x_segments=kw['x'], y_segments=kw['y'], size=kw.get('s', 1))
    return bm


def bm_xform(bm, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), verts=None):
    M = Matrix.Translation(loc) @ Matrix.Rotation(rot[2], 4, 'Z') @ Matrix.Rotation(rot[1], 4, 'Y') @ Matrix.Rotation(rot[0], 4, 'X') @ Matrix.Diagonal((*scale, 1))
    bmesh.ops.transform(bm, matrix=M, verts=verts if verts is not None else bm.verts)


def bm_add(dst, src, mat_index=0):
    """src bmesh 를 dst 에 합치고 면 재질 번호를 지정."""
    me = bpy.data.meshes.new('_tmp')
    src.to_mesh(me)
    src.free()
    n0 = len(dst.faces)
    dst.from_mesh(me)
    dst.faces.ensure_lookup_table()
    for f in dst.faces[n0:]:
        f.material_index = mat_index
    bpy.data.meshes.remove(me)


def jitter(bm, amt, seed=1, scale=1.0):
    for v in bm.verts:
        n = noise.noise_vector(v.co * scale + Vector((seed * 7.1, seed * 3.3, seed * 1.7)))
        v.co += n * amt


def smooth_all(angle=38.0):
    """flat 셰이딩 대신 각도 기준 스무스 셰이딩: 둥근 면은 매끈하게, 모서리(38° 이상)는 날카롭게."""
    for me in bpy.data.meshes:
        if me.users == 0 or len(me.polygons) == 0:
            continue
        if me.get('keep_flat'):
            continue
        for p in me.polygons:
            p.use_smooth = True
        try:
            me.set_sharp_from_angle(angle=math.radians(angle))
        except Exception:
            pass


def bevel_mod(ob, width=0.04, segments=2, angle=40.0):
    """모서리 베벨(내보낼 때 적용). 각진 소품의 하이라이트가 살아남."""
    md = ob.modifiers.new('Bevel', 'BEVEL')
    md.width = width; md.segments = segments; md.limit_method = 'ANGLE'; md.angle_limit = math.radians(angle)
    md.harden_normals = False
    return md


BEVEL_NAMES = ('Stadium_', 'Course_SectorGate', 'Course_NavSign', 'Course_Checkpoint', 'Course_ramp', 'Course_kicker',
               'Course_GrappleAnchor', 'Course_Branch_Pillars', 'Fence', 'Signpost', 'Mailbox', 'Lanterns', 'ShowcaseStage', 'WoodPath')


def export_glb(path, coll_names=None, draco=False):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    for ob in bpy.data.objects:      # 각진 소품: 모서리 베벨(내보낼 때 적용)
        if ob.type == 'MESH' and ob.name.startswith(BEVEL_NAMES) and not ob.name.startswith(('Stadium_Crowd', 'Stadium_Stands', 'Stadium_Grid')) and not ob.modifiers.get('Bevel') and len(ob.data.vertices) < 20000:
            bevel_mod(ob, width=0.035, segments=2, angle=35.0)
    bpy.ops.object.select_all(action='DESELECT')
    use_sel = False
    if coll_names:
        use_sel = True
        for c in coll_names:
            for ob in bpy.data.collections[c].all_objects:
                ob.select_set(True)
    smooth_all()
    kw = dict(filepath=path, export_format='GLB', use_selection=use_sel, export_apply=True, export_yup=True,
              export_cameras=False, export_lights=False, export_extras=True, export_image_format='NONE')
    if draco:
        kw.update(export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
                  export_draco_position_quantization=14, export_draco_normal_quantization=8)
    bpy.ops.export_scene.gltf(**kw)
    print('exported', path, os.path.getsize(path) // 1024, 'KB')


def render_preview(path, cam_loc, look, lens=35, res=(1280, 720), samples=24, sky=(0.45, 0.68, 0.95), sun_rot=(0.9, 0.2, 0.8), sun=3.0):
    sc = bpy.context.scene
    cam = bpy.data.cameras.new('PreviewCam')
    cam.lens = lens
    cam.clip_end = 20000
    co = bpy.data.objects.new('PreviewCam', cam)
    sc.collection.objects.link(co)
    co.location = cam_loc
    d = Vector(look) - Vector(cam_loc)
    co.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    sc.camera = co
    if not sc.world:
        sc.world = bpy.data.worlds.new('W')
    sc.world.use_nodes = True
    bg = sc.world.node_tree.nodes.get('Background')
    bg.inputs[0].default_value = (*sky, 1)
    bg.inputs[1].default_value = 1.0
    ld = bpy.data.lights.new('PreviewSun', 'SUN')
    ld.energy = sun
    lo = bpy.data.objects.new('PreviewSun', ld)
    lo.rotation_euler = sun_rot
    sc.collection.objects.link(lo)
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = False
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.filepath = path
    sc.view_settings.view_transform = 'AgX' if 'AgX' in [i.identifier for i in sc.view_settings.bl_rna.properties['view_transform'].enum_items] else 'Standard'
    bpy.ops.render.render(write_still=True)
    # 미리보기용 카메라/조명은 .blend 에 남기지 않음
    bpy.data.objects.remove(co)
    bpy.data.objects.remove(lo)


# ---------------- 모델링 도우미 (코스·로비 공용) ----------------
class Build:
    """여러 재질 조각을 하나의 메시(재질 슬롯 여러 개)로 합칩니다."""
    def __init__(self, keys, mats, coll):
        self.keys, self.mats, self.coll = keys, mats, coll
        self.bm = bmesh.new()

    def add(self, part, key):
        bm_add(self.bm, part, self.keys.index(key))

    def done(self, name, M4=None, smooth=False):
        if M4 is not None:
            bmesh.ops.transform(self.bm, matrix=M4, verts=self.bm.verts)
        return from_bm(name, self.bm, [self.mats[k] for k in self.keys], self.coll, smooth)


def cyl(r, h, seg=12, r2=None):
    return bm_prim('cone', seg=seg, r1=r, r2=r if r2 is None else r2, d=h)


def box(sx, sy, sz):
    b = bm_prim('cube', s=1)
    bm_xform(b, scale=(sx, sy, sz))
    return b


def rounded_box(sx, sy, sz, bevel, seg=3):
    b = box(sx, sy, sz)
    bmesh.ops.bevel(b, geom=list(b.edges), offset=bevel, segments=seg, affect='EDGES', profile=0.5)
    return b


def torus(R_, r_, seg=32, sseg=8):
    """XZ 평면에 놓인 고리(축 = Y)."""
    b = bmesh.new(); rows = []
    for i in range(seg):
        a = i / seg * math.tau; row = []
        for j in range(sseg):
            c = j / sseg * math.tau
            row.append(b.verts.new(((R_ + r_ * math.cos(c)) * math.cos(a), r_ * math.sin(c), (R_ + r_ * math.cos(c)) * math.sin(a))))
        rows.append(row)
    for i in range(seg):
        for j in range(sseg):
            b.faces.new([rows[i][j], rows[(i + 1) % seg][j], rows[(i + 1) % seg][(j + 1) % sseg], rows[i][(j + 1) % sseg]])
    return b


def text_mesh(txt, size=0.55, extrude=0.04):
    """글자를 메시로 (기본 폰트: 영문/숫자)."""
    cu = bpy.data.curves.new('txt', 'FONT'); cu.body = txt; cu.size = size; cu.extrude = extrude; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.resolution_u = 2
    ob = bpy.data.objects.new('txt', cu); bpy.context.scene.collection.objects.link(ob)
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    bm = bmesh.new(); bm.from_mesh(me); bpy.data.objects.remove(ob); bpy.data.meshes.remove(me)
    bm_xform(bm, rot=(math.pi / 2, 0, 0))    # 글자 면이 -Y 를 보도록 세움
    return bm


def pine(name, mats, coll, seed, tiers=5, H=9.0, Rb=2.6, snow=True, seg=9, detail=1.0):
    """눈 덮인 전나무 (높이 H, 원점 = 밑동). mats: trunk/pine/pineDark/snow.
    원뿔을 겹친 대신 층(輪生)마다 가지 덩어리가 바깥으로 뻗어 처지고, 각 가지 윗면에 눈이 쌓인 형태.
    detail < 1 이면 층·가지 수를 줄인 원경용."""
    rr = random.Random(seed)
    b = Build(['trunk', 'pine', 'pineDark', 'snow'], mats, coll)
    t = cyl(0.26 * H / 9, H * 0.9, 7, r2=0.05 * H / 9); bm_xform(t, loc=(0, 0, H * 0.45)); b.add(t, 'trunk')
    # 안쪽 어두운 속 (가지 사이로 보이는 그늘)
    core = bm_prim('cone', seg=7, r1=Rb * 0.5, r2=0.0, d=H * 0.82); jitter(core, 0.1, seed, 0.8)
    bm_xform(core, loc=(0, 0, H * 0.16 + H * 0.41)); b.add(core, 'pineDark')
    whorls = max(3, int(round(tiers * 2 * detail)))
    for i in range(whorls):
        k = i / max(1, whorls - 1)
        z = H * (0.16 + 0.78 * k) + rr.uniform(-0.1, 0.1) * H / 9
        r = Rb * (1.0 - k * 0.86) * rr.uniform(0.9, 1.08) + 0.25
        n = max(4, int((4 + r * 1.6) * (0.75 + 0.25 * detail)))
        a0 = rr.uniform(0, math.tau)
        for j in range(n):
            ang = a0 + j / n * math.tau + rr.uniform(-0.25, 0.25)
            ln = r * rr.uniform(0.85, 1.1); wd = 0.32 * ln + 0.3; th = 0.22 * ln + 0.18
            droop = math.radians(rr.uniform(14, 30) * (1.1 - 0.5 * k))
            c = bm_prim('cone', seg=5, r1=wd, r2=0.02, d=ln)
            # +Z 를 바깥(+X)으로 눕히고 납작하게, 끝이 처지도록
            bm_xform(c, loc=(0, 0, ln / 2)); bm_xform(c, scale=(1.0, 1.0, 1.0))
            bm_xform(c, rot=(0, math.pi / 2 + droop, 0)); bm_xform(c, scale=(1.0, 1.0, th / wd))
            jitter(c, 0.06 * ln, seed * 31 + i * 7 + j, 1.7)
            bm_xform(c, loc=(0, 0, z), rot=(0, 0, ang)); b.add(c, 'pine' if (i + j) % 3 else 'pineDark')
            if snow:
                cov = 0.55 + 0.45 * k     # 아래층일수록 위층에 가려 눈이 적음
                sn = bm_prim('cone', seg=5, r1=wd * 0.82, r2=0.02, d=ln * 0.86 * cov + 0.2)
                bm_xform(sn, loc=(0, 0, (ln * 0.86 * cov + 0.2) / 2))
                bm_xform(sn, rot=(0, math.pi / 2 + droop * 0.92, 0)); bm_xform(sn, scale=(1.0, 1.0, (th * 0.55) / (wd * 0.82)))
                jitter(sn, 0.05 * ln, seed * 17 + i * 5 + j, 2.1)
                bm_xform(sn, loc=(0, 0, z + th * 0.62), rot=(0, 0, ang)); b.add(sn, 'snow')
    # 꼭대기 눈 모자
    if snow:
        top = bm_prim('cone', seg=6, r1=0.35, r2=0.0, d=H * 0.08); bm_xform(top, loc=(0, 0, H * 0.97)); b.add(top, 'snow')
    return b.done(name, smooth=True)


def smoothstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)
