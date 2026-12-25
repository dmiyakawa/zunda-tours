"""あんこもんの戦闘機（あずき色の前進翼機）。blender -b --factory-startup -P ankofighter.py -- out.glb [preview.png]

目印（Empty）: engine（噴射の位置）, gun_L / gun_R（機関砲の先）, blink_L / blink_R（航行灯）
材質名: anko / anko_dark / cream / gold / glass / engine_core
"""
import math
import sys
from pathlib import Path

import bmesh
import bpy

sys.path.insert(0, str(Path(__file__).parent))
from common import *  # noqa

reset()
ANKO = mat("anko", (0.28, 0.06, 0.08), 0.4, 0.4)
DARK = mat("anko_dark", (0.07, 0.03, 0.04), 0.6, 0.45)
CREAM = mat("cream", (0.93, 0.88, 0.78), 0.1, 0.5)
GOLD = mat("gold", (0.85, 0.62, 0.2), 0.9, 0.3)
GLASS = mat("glass", (1.0, 0.4, 0.3), 0.9, 0.05)
CORE = mat("engine_core", (1, 0.45, 0.2), 0, 1, emit=(1, 0.45, 0.2))

# 断面: 上が丸く下が平たい
PROF = [(1, -0.2), (0.85, 0.45), (0.45, 0.9), (0, 1), (-0.45, 0.9), (-0.85, 0.45), (-1, -0.2), (-0.6, -0.75), (0.6, -0.75)]

# ---- 胴体（機首 +Y）。後ろは大きな丸いエンジン 1 基
loft([(-8.5, 1.9, 1.9, 0, 0.2), (-6.0, 2.2, 2.0, 0, 0.25), (-1.0, 2.0, 1.7, 0, 0.3), (4.0, 1.4, 1.2, 0, 0.15), (8.5, 0.7, 0.6, 0, -0.1), (11.5, 0, 0, 0, -0.35)],
     PROF, "body", ANKO, smooth=True)
loft([(-8.6, 1.6, 1.6, 0, 0.2), (-9.4, 1.45, 1.45, 0, 0.2)], [(math.cos(t), math.sin(t)) for t in [i * math.pi / 10 for i in range(20)]],
     "nozzle", DARK, smooth=True)
cylinder("core", 1.25, 1.25, 0.2, (0, -9.35, 0.2), CORE, axis="Y", seg=24)
torus("nozzle_ring", 1.7, 0.18, (0, -8.4, 0.2), GOLD, axis="Y", seg=28, rseg=8)
# 腹のクリーム色の帯（あんこの下の餅）
loft([(-7.5, 1.7, 0.35, 0, -1.25), (-1.0, 1.6, 0.35, 0, -1.05), (5.0, 1.0, 0.3, 0, -0.75), (9.0, 0.3, 0.15, 0, -0.5)], PROF, "belly", CREAM, smooth=True)
# 操縦席
sphere("canopy", 1.0, (0, 3.2, 1.45), GLASS, scale=(0.95, 2.6, 0.75))
box("canopy_frame", (2.0, 0.25, 0.3), (0, 4.9, 1.35), DARK, rot=(0.6, 0, 0))

# ---- 前進翼（根元が後ろ、翼端が前）。翼端に機関砲
def plate(name, pts, z, thick, material, dz_tip=0.0):
    """平面形 pts [(x, y), ...] を厚み thick の板にする（x が大きいほど dz_tip だけ上下にずらす＝上反角）"""
    bm = bmesh.new()
    xmax = max(abs(x) for x, _ in pts) or 1
    lo = [bm.verts.new((x, y, z - thick / 2 + dz_tip * abs(x) / xmax)) for x, y in pts]
    hi = [bm.verts.new((x, y, z + thick / 2 + dz_tip * abs(x) / xmax)) for x, y in pts]
    bm.faces.new(lo[::-1])
    bm.faces.new(hi)
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((lo[i], lo[j], hi[j], hi[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj_from_bmesh(bm, name, material)


for s in (-1, 1):
    side = "LR"[s > 0]
    plate(f"wing_{side}", [(s * 1.4, -0.6), (s * 1.4, -6.2), (s * 8.1, -1.6), (s * 8.1, 1.1)], -0.2, 0.35, ANKO, dz_tip=-0.35)
    plate(f"wing_edge_{side}", [(s * 1.4, -0.35), (s * 1.4, -0.95), (s * 8.1, 0.75), (s * 8.1, 1.25)], -0.18, 0.4, CREAM, dz_tip=-0.35)
    box(f"wing_tip_{side}", (0.6, 4.4, 0.9), (s * 8.35, -0.1, -0.55), GOLD, bevel=0.05)
    cylinder(f"gun_{side}_barrel", 0.22, 0.16, 3.4, (s * 8.35, 3.6, -0.55), DARK, axis="Y", seg=10)
    empty(f"gun_{side}", (s * 8.35, 5.4, -0.55))
    empty(f"blink_{side}", (s * 8.7, -1.8, -0.55))
    # 斜めの双尾翼（外へ開く）
    box(f"tail_{side}", (0.3, 3.0, 3.4), (s * 1.6, -7.0, 2.0), ANKO, rot=(0, s * 0.45, 0), taper=0.45, bevel=0.04)
    box(f"tail_stripe_{side}", (0.34, 1.0, 2.6), (s * 1.75, -6.5, 1.9), GOLD, rot=(0, s * 0.45, 0), taper=0.5)
    # 機首の小さな前翼（カナード）
    box(f"canard_{side}", (2.0, 1.2, 0.18), (s * 1.6, 6.5, -0.1), DARK, rot=(0, 0, s * -0.4), taper=0.6)
    # 吸気口
    loft([(-3.0, 0.6, 0.55, s * 2.15, -0.35), (2.0, 0.6, 0.55, s * 1.9, -0.25), (2.4, 0.5, 0.45, s * 1.9, -0.25)], PROF, f"intake_{side}", DARK, smooth=True)
# 背中の金のライン
box("spine", (0.35, 9.0, 0.2), (0, -3.2, 1.95), GOLD, rot=(0.03, 0, 0))
empty("engine", (0, -10.6, 0.2))

out = out_path(str(Path(__file__).parents[2] / "web/assets/gen/models/ankofighter.glb"))
if "--" in sys.argv and len(sys.argv) > sys.argv.index("--") + 2:
    pv = sys.argv[sys.argv.index("--") + 2]
    render_preview(pv, (20, 22, 12), (0, 0, 0), lens=40)
    render_preview(pv.replace(".png", "_b.png"), (-18, -20, 9), (0, -1, 0), lens=40)
export(out)
