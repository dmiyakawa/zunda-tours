"""配送船コバコ号（段ボール箱を積んだ宅配船）。blender -b --factory-startup -P kobako.py -- out.glb [preview.png]

目印（Empty）: thruster_*（噴射の位置）, blink_L / blink_R（航行灯）, pom（帽子のポンポン風の灯り）
材質名: orange / white / green / dark / cardboard / tape / label / glass / engine_core
label の面だけ UV を持つ（three.js 側で「コバコ便」の絵を貼る）
"""
import math
import sys
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).parent))
from common import *  # noqa

reset()
ORANGE = mat("orange", (0.94, 0.42, 0.06), 0.3, 0.4)
WHITE = mat("white", (0.92, 0.9, 0.85), 0.2, 0.5)
GREEN = mat("green", (0.1, 0.4, 0.22), 0.2, 0.5)
DARK = mat("dark", (0.08, 0.08, 0.09), 0.6, 0.5)
CARD = mat("cardboard", (0.62, 0.45, 0.25), 0.0, 0.9)
TAPE = mat("tape", (0.55, 0.38, 0.18), 0.0, 0.5)
LABEL = mat("label", (1, 1, 1), 0.0, 0.9)
GLASS = mat("glass", (0.4, 0.8, 1.0), 0.9, 0.05)
CORE = mat("engine_core", (0.4, 0.95, 1.0), 0, 1, emit=(0.4, 0.95, 1.0))


def rounded(n=24, p=4.0):
    """角の丸い四角（超楕円）の断面"""
    pts = []
    for i in range(n):
        t = 2 * math.pi * i / n
        c, s = math.cos(t), math.sin(t)
        pts.append((math.copysign(abs(c) ** (2 / p), c), math.copysign(abs(s) ** (2 / p), s)))
    return pts


RR = rounded()

# ---- 荷台: 段ボール箱（角を少し丸めて、ふたが少し開いている）
box("cargo", (6.4, 8.5, 5.0), (0, -0.8, 0.8), CARD, bevel=0.12)
box("tape_top", (1.2, 8.6, 0.05), (0, -0.8, 3.31), TAPE)
box("tape_front", (1.2, 0.05, 2.0), (0, 3.46, 2.3), TAPE)
box("tape_back", (1.2, 0.05, 2.0), (0, -5.06, 2.3), TAPE)
for s in (-1, 1):
    # 開きかけのふた
    a = 1.0   # ふたが外側へ開いている角度
    box(f"flap_{s}", (3.2, 8.3, 0.08), (s * (3.2 + 1.6 * math.cos(a)), -0.8, 3.3 + 1.6 * math.sin(a)), CARD, rot=(0, -s * a, 0))
    # 側面のラベル（UV つきの板）
    bpy.ops.mesh.primitive_plane_add(size=1, location=(s * 3.22, -0.8, 0.9))
    lb = bpy.context.active_object
    lb.name = f"label_{'LR'[s > 0]}"
    lb.scale = (7.2, 3.6, 1)
    lb.rotation_euler = (math.pi / 2, 0, s * math.pi / 2)
    lb.data.materials.append(LABEL)
    # 荷台を支える緑の枠
    box(f"rail_{s}", (0.35, 8.9, 0.35), (s * 3.3, -0.8, -1.75), GREEN, bevel=0.05)
    box(f"rail_up_{s}", (0.35, 8.9, 0.35), (s * 3.3, -0.8, 3.35), GREEN, bevel=0.05)
    for y in (-5.0, 3.4):
        box(f"post_{s}_{y}", (0.35, 0.35, 5.4), (s * 3.3, y, 0.8), GREEN, bevel=0.05)
box("floor", (6.8, 9.0, 0.45), (0, -0.8, -1.95), WHITE, bevel=0.08)

# ---- 機首（オレンジ）と操縦席
loft([(3.3, 2.6, 1.9, 0, 0.1), (5.5, 2.7, 2.0, 0, 0.2), (8.0, 2.2, 1.6, 0, 0.0), (9.8, 1.3, 0.9, 0, -0.3), (10.6, 0.5, 0.35, 0, -0.45)],
     RR, "nose", ORANGE, smooth=True, bevel=0.0)
loft([(3.3, 2.65, 0.35, 0, -1.4), (9.0, 1.7, 0.3, 0, -1.2)], RR, "chin", WHITE, smooth=True)
sphere("canopy", 1.0, (0, 6.2, 1.75), GLASS, scale=(1.6, 2.4, 0.95))
box("visor_band", (3.6, 0.2, 0.25), (0, 8.15, 1.15), DARK, rot=(0.5, 0, 0))
for s in (-1, 1):
    box(f"headlight_{s}", (0.7, 0.1, 0.35), (s * 1.3, 10.0, -0.2), CORE, rot=(0, 0, s * 0.2))

# ---- エンジン（左右のポッド）
for s in (-1, 1):
    loft([(-6.2, 1.0, 1.0, s * 4.7, -0.6), (-5.4, 1.3, 1.3, s * 4.7, -0.6), (0.5, 1.3, 1.3, s * 4.7, -0.6), (2.2, 0.8, 0.8, s * 4.7, -0.6)],
         rounded(20, 2.0), f"pod_{s}", WHITE, smooth=True)
    torus(f"pod_ring_{s}", 1.25, 0.22, (s * 4.7, -6.0, -0.6), ORANGE, axis="Y", seg=24, rseg=8)
    torus(f"pod_ring2_{s}", 1.33, 0.12, (s * 4.7, -1.5, -0.6), ORANGE, axis="Y", seg=24, rseg=6)
    cylinder(f"pod_core_{s}", 0.95, 0.95, 0.1, (s * 4.7, -6.25, -0.6), CORE, axis="Y", seg=20)
    box(f"pylon_{s}", (2.0, 3.2, 0.45), (s * 3.6, -2.4, -0.6), ORANGE, bevel=0.06)
    box(f"wing_{s}", (2.4, 2.4, 0.18), (s * 6.4, -3.0, -0.7), ORANGE, rot=(0, s * -0.12, 0), taper=0.6, bevel=0.04)
    empty(f"thruster_{'LR'[s > 0]}", (s * 4.7, -7.5, -0.6))
    empty(f"blink_{'LR'[s > 0]}", (s * 7.6, -3.0, -0.75))

# ---- 帽子のポンポン風の灯りとアンテナ
cylinder("antenna", 0.08, 0.05, 1.4, (0, -0.8, 4.0), DARK, axis="Z", seg=8)
sphere("pom_ball", 0.45, (0, -0.8, 4.8), ORANGE)
empty("pom", (0, -0.8, 4.8))

out = out_path(str(Path(__file__).parents[2] / "web/assets/gen/models/kobako.glb"))
if "--" in sys.argv and len(sys.argv) > sys.argv.index("--") + 2:
    pv = sys.argv[sys.argv.index("--") + 2]
    render_preview(pv, (22, 20, 12), (0, 0, 0.5), lens=40)
    render_preview(pv.replace(".png", "_b.png"), (-16, -22, 8), (0, -1, 0), lens=40)
export(out)
