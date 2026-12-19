# 코스 .blend 를 열어 지정한 트랙 지점들을 미리보기로 렌더합니다.
#   blender -b blender/course_northpia.blend -P blender/render_views.py -- 0.05 0.2 0.35
import sys, os, json, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
from mathutils import Vector
import lib
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['0.05']
D = json.load(open(os.path.join(lib.ROOT, 'blender/data/course_input.json')))
S = D['samples']; N = len(S)
P = lambda i: Vector((S[i % N][0], -S[i % N][2], S[i % N][1]))
R = lambda i: Vector((S[i % N][3], -S[i % N][5], S[i % N][4]))
for a in args:
    mode = 'high' if a.endswith('h') else 'chase'
    t = float(a.rstrip('h')); i = int(t * N)
    p, r = P(i), R(i); tn = (P(i + 3) - P(i - 3)).normalized()
    if mode == 'chase':
        cam = p - tn * 22 + Vector((0, 0, 7)); look = p + tn * 30 + Vector((0, 0, 1))
    else:
        cam = p - tn * 160 + r * 120 + Vector((0, 0, 140)); look = p + tn * 40
    lib.render_preview(os.path.join(lib.ROOT, f'blender/previews/view_{a}.png'), cam, look, lens=22, res=(960, 540), samples=8)
