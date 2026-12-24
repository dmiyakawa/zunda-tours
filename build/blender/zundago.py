"""遊覧船ずんだ号の船体（ガラスのドームの下）。blender -b --factory-startup -P zundago.py -- out.glb [preview.png]

ドーム（three.js 側の cabin.js）の縁は中心 (0, 0.3, 0)・半径 2.8 x 3.7・高さ 0（Blender 座標）。
ドームの内側から見えないよう、ドームの下では船体の上面を床（z=0）より低く収める。
目印（Empty）: engine_L / engine_R（噴射）, blink_L / blink_R（航行灯）
材質名: hull / green / dark / engine_core / glow_green
"""
import math
import sys
from pathlib import Path

import bmesh
import bpy

sys.path.insert(0, str(Path(__file__).parent))
from common import *  # noqa

reset()
HULL = mat("hull", (0.55, 0.6, 0.6), 0.35, 0.45)
GREEN = mat("green", (0.25, 0.55, 0.18), 0.1, 0.5)
DARK = mat("dark", (0.12, 0.14, 0.15), 0.5, 0.5)
CORE = mat("engine_core", (0.5, 0.85, 1.0), 0, 1, emit=(0.4, 0.8, 1.0))
GLOWG = mat("glow_green", (0.5, 1, 0.4), 0, 1, emit=(0.45, 1, 0.4))
CY, RX, RY = 0.3, 2.8, 3.7


def superellipse(n=32, p=2.6, flat_top=False):
    pts = []
    for i in range(n):
        t = 2 * math.pi * i / n
        c, s = math.cos(t), math.sin(t)
        x = math.copysign(abs(c) ** (2 / p), c)
        z = math.copysign(abs(s) ** (2 / p), s)
        if flat_top and z > 0:
            z = min(z, 0.35) / 0.35   # 上側はつぶして平らに
        pts.append((x, z))
    return pts


# ---- ドームの台座（縁の楕円から下へ広がる）
bm = bmesh.new()
rings = []
for z, k in ((0.0, 1.0), (-0.12, 1.035), (-0.65, 1.09)):
    ring = []
    for i in range(72):
        t = 2 * math.pi * i / 72
        ring.append(bm.verts.new((RX * k * math.cos(t), CY + RY * k * math.sin(t), z)))
    rings.append(ring)
for a, b in zip(rings, rings[1:]):
    for i in range(72):
        j = (i + 1) % 72
        bm.faces.new((a[i], a[j], b[j], b[i]))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
obj_from_bmesh(bm, "collar", HULL, smooth=True)
torus("collar_band", 1.0, 0.045, (0, CY, -0.14), GREEN, axis="Z", seg=72, rseg=8, scale=(RX * 1.04, RY * 1.04, 1))
torus("collar_glow", 1.0, 0.02, (0, CY, -0.3), GLOWG, axis="Z", seg=72, rseg=6, scale=(RX * 1.065, RY * 1.065, 1))

# ---- 胴体（上面は z=-0.05 で平ら。下へふくらむ）
SE = superellipse(32, 2.4)
st = []
for y, w, h in ((-9.4, 0.9, 0.45), (-8.6, 2.0, 0.75), (-6.0, 3.1, 0.95), (-2.0, 3.4, 1.05), (1.5, 3.3, 1.0), (4.5, 2.5, 0.8), (6.5, 1.4, 0.5), (7.8, 0.35, 0.18)):
    st.append((y, w, h, 0, -0.05 - h))
hull = loft(st, [(x, min(z, 1.0)) for x, z in SE], "hull_body", HULL, smooth=True)
# 上面の平らな甲板（胴体の上半分を切る代わりに、薄い板を重ねる）
deck = [(y, w * 0.96, 0.04, 0, -0.07) for (y, w, h, _x, _z) in st[1:-1]]
loft(deck, superellipse(32, 3.0), "deck", HULL, smooth=True)
# 背中の緑の線
for s in (-1, 1):
    loft([(-9.0, 0.12, 0.02, s * 0.75, -0.02), (-3.6, 0.12, 0.02, s * 0.85, -0.02)], [(1, 1), (-1, 1), (-1, -1), (1, -1)], f"stripe_back_{s}", GREEN)
    loft([(4.0, 0.12, 0.02, s * 0.85, -0.02), (7.2, 0.1, 0.02, s * 0.3, -0.18)], [(1, 1), (-1, 1), (-1, -1), (1, -1)], f"stripe_front_{s}", GREEN)
# ドームの後ろの低い覆いと尾翼
loft([(-3.2, 1.3, 0.22, 0, 0.0), (-6.0, 1.0, 0.28, 0, 0.02), (-8.8, 0.45, 0.15, 0, -0.02)], superellipse(24, 2.2), "spine", HULL, smooth=True)
bm = bmesh.new()
pts = [(-6.2, 0.15), (-9.2, 0.15), (-9.6, 1.25), (-8.7, 1.25)]
vs = [bm.verts.new((sx * 0.06, y, z)) for sx in (-1, 1) for (y, z) in pts]
bm.faces.new(vs[3::-1]); bm.faces.new(vs[4:])
for i in range(4):
    j = (i + 1) % 4
    bm.faces.new((vs[i], vs[j], vs[4 + j], vs[4 + i]))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
obj_from_bmesh(bm, "tail_fin", HULL)
box("tail_tip", (0.14, 0.9, 0.08), (0, -9.15, 1.27), GLOWG)

# ---- 後退翼と翼端
for s in (-1, 1):
    bm = bmesh.new()
    plan = [(3.0, 0.5), (3.0, -4.6), (7.2, -6.6), (7.2, -5.0)]
    vs = [bm.verts.new((s * x, y, -0.78 + dz)) for dz in (-0.08, 0.08) for (x, y) in plan]
    bm.faces.new(vs[3::-1]); bm.faces.new(vs[4:])
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((vs[i], vs[j], vs[4 + j], vs[4 + i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj_from_bmesh(bm, f"wing_{s}", HULL, bevel=0.03)
    loft([(0.2, 0.03, 0.09, s * 3.3, -0.7), (-4.4, 0.03, 0.09, s * 6.9, -0.7)], [(1, 1), (-1, 1), (-1, -1), (1, -1)], f"wing_stripe_{s}", GREEN)
    box(f"winglet_{s}", (0.08, 1.4, 0.9), (s * 7.2, -5.9, -0.35), HULL, rot=(0, s * -0.25, 0), taper=0.6)
    empty(f"blink_{'LR'[s > 0]}", (s * 7.35, -5.2, -0.78))
    # エンジン
    loft([(-10.4, 0.42, 0.42, s * 1.7, -1.05), (-9.8, 0.62, 0.62, s * 1.7, -1.05), (-6.0, 0.66, 0.66, s * 1.7, -1.05), (-4.6, 0.4, 0.4, s * 1.7, -1.05)],
         superellipse(24, 2.0), f"nacelle_{s}", DARK, smooth=True)
    torus(f"nacelle_ring_{s}", 0.62, 0.07, (s * 1.7, -9.7, -1.05), GREEN, axis="Y", seg=24, rseg=6)
    cylinder(f"nacelle_core_{s}", 0.38, 0.38, 0.05, (s * 1.7, -10.42, -1.05), CORE, axis="Y", seg=20)
    empty(f"engine_{'LR'[s > 0]}", (s * 1.7, -10.9, -1.05))

out = out_path(str(Path(__file__).parents[2] / "web/assets/gen/models/zundago.glb"))
if "--" in sys.argv and len(sys.argv) > sys.argv.index("--") + 2:
    pv = sys.argv[sys.argv.index("--") + 2]
    render_preview(pv, (16, 14, 9), (0, -1, -0.5), lens=35)
    render_preview(pv.replace(".png", "_b.png"), (-10, -20, 6), (0, -2, -0.5), lens=35)
export(out)
