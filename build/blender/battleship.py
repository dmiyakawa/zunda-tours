"""漆黒のめたんの戦艦。blender -b --factory-startup -P battleship.py -- out.glb [preview.png]

three.js 側で使う目印（Empty）: turret_*（砲塔。メッシュ）, engine_*（噴射の位置）, blink_*（航行灯）, mouth（トラクタービームの出口）, bay_in（格納口の奥）
動かす部品: bay_door_U / bay_door_D（格納口の扉。上下に開く）
材質名: hull / hull_dark / glow / engine_core / bay_inner / bay_light
"""
import math
import random
import sys
from pathlib import Path

import bmesh
import bpy

sys.path.insert(0, str(Path(__file__).parent))
from common import *  # noqa

reset()
random.seed(66)
HULL = mat("hull", (0.23, 0.21, 0.27), 0.75, 0.45)
DARK = mat("hull_dark", (0.06, 0.055, 0.07), 0.8, 0.5)
GLOW = mat("glow", (1, 0.2, 0.55), 0, 1, emit=(1, 0.18, 0.54))
CORE = mat("engine_core", (1, 0.4, 0.7), 0, 1, emit=(1, 0.38, 0.7))

# 断面: 平たい六角（上が少し広い）
HEX = [(1, 0), (0.55, 0.62), (-0.55, 0.62), (-1, 0), (-0.5, -0.55), (0.5, -0.55)]
TRAP = [(1, -1), (0.78, 1), (-0.78, 1), (-1, -1)]
SQ = [(1, 1), (-1, 1), (-1, -1), (1, -1)]

# ---- 主船体（艦尾 -Y → 艦首 +Y）
MAIN = [(-800, 150, 120), (-760, 190, 150), (-450, 215, 160), (-120, 200, 140), (150, 160, 110), (300, 118, 80, 0, -10)]
hull = loft(MAIN, HEX, "hull_main", HULL, bevel=2.0)
# 二股の艦首（あいだに格納口）
for s in (-1, 1):
    loft([(220, 52, 72, s * 72, -10), (450, 40, 52, s * 84, -14), (650, 17, 26, s * 90, -20), (780, 0, 0, s * 92, -24)],
         HEX, f"prong_{'LR'[s > 0]}", HULL, bevel=1.5)
# 縁の光る線（主船体の一番広いところに沿って）
for s in (-1, 1):
    loft([(y, 2.2, 2.2, s * (w + 1.0), z0 if len(st) > 4 else 0) for st in MAIN for (y, w, _h, *rest) in [st] for z0 in [rest[1] if len(rest) > 1 else 0]],
         SQ, f"edge_glow_{'LR'[s > 0]}", GLOW)
    loft([(230, 1.8, 1.8, s * (72 + 53), -10), (450, 1.6, 1.6, s * (84 + 41), -14), (650, 1.2, 1.2, s * (90 + 18), -20), (770, 0.6, 0.6, s * 92, -24)],
         SQ, f"prong_glow_{'LR'[s > 0]}", GLOW)

# ---- 段になった甲板
loft([(-690, 140, 40, 0, 120), (-220, 150, 40, 0, 126), (90, 100, 30, 0, 102), (210, 40, 18, 0, 82)], TRAP, "deck1", HULL, bevel=1.5)
loft([(-640, 100, 34, 0, 182), (-260, 96, 34, 0, 182), (-110, 50, 22, 0, 166)], TRAP, "deck2", HULL, bevel=1.5)
loft([(-560, 70, 28, 0, 232), (-330, 66, 28, 0, 232), (-260, 30, 16, 0, 220)], TRAP, "deck3", HULL, bevel=1.2)

# ---- 艦橋（ゴシック風の尖塔）
box("tower", (56, 90, 170), (0, -440, 330), HULL, taper=0.62, bevel=1.2)
box("bridge", (136, 54, 28), (0, -430, 420), HULL, taper=0.85, bevel=1.0)
box("bridge_win", (128, 2, 6), (0, -402.5, 424), GLOW)
cylinder("spire", 7, 0.6, 190, (0, -440, 525), DARK, axis="Z", seg=8)
for s in (-1, 1):
    box(f"spike_{s}", (10, 14, 110), (s * 58, -436, 470), DARK, rot=(0, s * -0.35, 0), taper=0.15)
    box(f"spike2_{s}", (8, 10, 70), (s * 36, -420, 450), DARK, rot=(0, s * -0.2, 0), taper=0.1)
torus("rose_window", 20, 2.2, (0, -394, 330), GLOW, axis="Y", seg=32, rseg=6)
torus("rose_window2", 10, 1.4, (0, -393, 330), GLOW, axis="Y", seg=24, rseg=6)

# ---- 両舷の張り出し（砲台）と支柱
for s in (-1, 1):
    loft([(-480, 44, 40, s * 200, -10), (-120, 50, 46, s * 218, -5), (150, 30, 30, s * 194, -10), (240, 0, 0, s * 178, -12)],
         HEX, f"sponson_{s}", HULL, bevel=1.5)
    for y in (-380, -150, 60):
        box(f"strut_{s}_{y}", (60, 34, 24), (s * 175, y, -6), DARK, bevel=0.8)
    box(f"wing_{s}", (170, 230, 10), (s * 300, -560, -14), HULL, rot=(0, s * 0.08, s * 0.12), taper=0.7, bevel=0.8)
    loft([(-670, 1.4, 1.4, s * 384, -2), (-450, 1.4, 1.4, s * 360, -8)], SQ, f"wing_glow_{s}", GLOW)

# ---- ひれ
box("fin_top", (8, 260, 150), (0, -660, 260), HULL, taper=0.35, bevel=0.6)
for s in (-1, 1):
    box(f"fin_low_{s}", (8, 200, 130), (s * 70, -640, -150), HULL, rot=(0, s * 0.5, 0), taper=0.35, bevel=0.6)

# ---- 艦尾: エンジンと輪
loft([(-860, 175, 125), (-800, 160, 125)], HEX, "engine_block", DARK, bevel=1.0)
for i, (x, z) in enumerate([(-110, 30), (0, 30), (110, 30), (-55, -45), (55, -45)]):
    cylinder(f"nozzle_{i}", 40, 31, 70, (x, -890, z), DARK, axis="Y", seg=24, open_ends=True)
    cylinder(f"core_{i}", 29, 29, 2, (x, -885, z), CORE, axis="Y", seg=24)
    empty(f"engine_{i}", (x, -930, z))
torus("stern_ring", 230, 10, (0, -860, 0), HULL, axis="Y", seg=64, rseg=10)
torus("stern_ring_glow", 230, 4, (0, -846, 0), GLOW, axis="Y", seg=64, rseg=6)
for k in range(4):
    a = math.pi / 4 + k * math.pi / 2
    box(f"ring_strut_{k}", (16, 40, 120), (math.cos(a) * 175, -860, math.sin(a) * 140), DARK, rot=(0, -a + math.pi / 2, 0))

# ---- 艦首の格納口（トラクタービームの出口）。上下に開く扉の奥に、暗い通路が続く
BAY = mat("bay_inner", (0.03, 0.025, 0.035), 0.3, 0.8)
BAYL = mat("bay_light", (1, 0.15, 0.3), 0, 1, emit=(1, 0.15, 0.3))
BX, BZ0, BZ1, BY0, BY1 = 26, -32, 6, -120, 300     # 通路: x ±BX, z BZ0..BZ1, y BY0..BY1（BY1 が入口）
BZM = (BZ0 + BZ1) / 2
cutter = box("bay_cutter", (BX * 2, BY1 + 40 - BY0, BZ1 - BZ0), (0, (BY0 + BY1 + 40) / 2, BZM), BAY)
for ob in [hull, bpy.data.objects["prong_L"], bpy.data.objects["prong_R"]]:
    md = ob.modifiers.new("bay", "BOOLEAN")
    md.operation = "DIFFERENCE"
    md.object = cutter
    md.solver = "EXACT"
    md.material_mode = "TRANSFER"
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_move_to_index(modifier="bay", index=0)
    bpy.ops.object.modifier_apply(modifier="bay")
bpy.data.objects.remove(cutter)
# 通路の壁の赤い誘導灯（奥へ並ぶ）
for i, y in enumerate(range(BY0 + 20, BY1 - 5, 26)):
    for s in (-1, 1):
        box(f"bay_lamp_{i}_{s}", (1.2, 8, 2.4), (s * (BX - 0.5), y, BZM), BAYL)
    box(f"bay_lamp_top_{i}", (14, 3, 0.8), (0, y, BZ1 - 0.4), BAYL)
# 扉（上下 2 枚。three.js 側で bay_door_U / bay_door_D を上下に動かして開ける）
DH = (BZ1 - BZ0) / 2
doors = {}
for name, zc in (("bay_door_U", BZ1 - DH / 2), ("bay_door_D", BZ0 + DH / 2)):
    d = box(name, (BX * 2 + 2, 3, DH), (0, BY1 - 4, zc), HULL, bevel=0.4)
    doors[name] = d
bpy.context.view_layer.update()
for name, d in doors.items():
    edge = BZM + (0.6 if name.endswith("U") else -0.6)
    g = box(f"{name}_glow", (BX * 2 - 2, 3.4, 0.7), (0, BY1 - 4, edge), GLOW)
    g.parent = d
    g.matrix_parent_inverse = d.matrix_world.inverted()
    for x in (-BX * 0.5, BX * 0.5):   # 扉の模様（縦の溝）
        r = box(f"{name}_rib_{x}", (1.2, 3.6, DH - 2), (x, BY1 - 4, d.location.z), DARK)
        r.parent = d
        r.matrix_parent_inverse = d.matrix_world.inverted()
# 入口の縁の光
for z in (BZ0 - 1.5, BZ1 + 1.5):
    box(f"mouth_bar_{z}", (BX * 2 + 6, 3, 3), (0, BY1 + 2, z), GLOW)
for x in (-BX - 1.5, BX + 1.5):
    box(f"mouth_post_{x}", (3, 3, BZ1 - BZ0 + 6), (x, BY1 + 2, BZM), GLOW)
empty("mouth", (0, BY1 + 20, BZM))
empty("bay_in", (0, BY0 + 170, BZM))

bpy.context.view_layer.update()

# ---- 砲塔（甲板・張り出しの上に、光線で面を探して置く）
spots = []
for y in (-560, -470, -380, -120, -30, 60):
    for x in (-62, 62):
        spots.append((x, y, 1))
for y in (-560, -470, -380):
    spots.append((0, y + 45, 1))
for s in (-1, 1):
    for y in (-400, -280, -160, -40, 80):
        spots.append((s * 212, y, 1))
for y in (-500, -200, 50):
    spots.append((0, y, -1))
turret_n = 0
for x, y, up in spots:
    if up > 0:
        loc, nor, ob = ray((x, y, 2000), (0, 0, -1))
    else:
        loc, nor, ob = ray((x, y, -2000), (0, 0, 1))
    if loc is None or ob.name.startswith(("glow", "edge_glow", "spike", "spire", "fin")):
        continue
    bm = bmesh.new()
    bm_box(bm, (0, 0, 6), (26, 30, 12))
    bm_box(bm, (0, -2, 15), (16, 18, 8))
    tr = obj_from_bmesh(bm, f"turret_{turret_n}", DARK)
    for bx in (-5, 5):
        b = cylinder(f"barrel_{turret_n}_{bx}", 2.6, 2.0, 44, (bx, 24, 14), DARK, axis="Y", seg=8)
        b.parent = tr
    tr.location = loc
    if up < 0:
        tr.rotation_euler = (0, math.pi, 0)
    turret_n += 1
print("turrets", turret_n)

# ---- 細かい凹凸（上面と側面。ひとつのメッシュ）
bm = bmesh.new()
n_top = n_side = 0
for _ in range(1700):
    x = random.uniform(-230, 230)
    y = random.uniform(-820, 700)
    loc, nor, ob = ray((x, y, 2000), (0, 0, -1))
    if loc is None or nor.z < 0.6 or not ob.name.startswith(("hull_main", "deck", "sponson", "prong", "engine_block")):
        continue
    sx, sy, sz = random.uniform(3, 14), random.uniform(3, 28), random.uniform(1.2, 5)
    bm_box(bm, (loc.x, loc.y, loc.z + sz / 2 - 0.5), (sx, sy, sz))
    n_top += 1
for _ in range(500):
    s = random.choice((-1, 1))
    y = random.uniform(-780, 280)
    z = random.uniform(-80, 90)
    loc, nor, ob = ray((s * 1000, y, z), (-s, 0, 0))
    if loc is None or abs(nor.x) < 0.5 or not ob.name.startswith(("hull_main", "deck", "sponson", "engine_block")):
        continue
    sx, sy, sz = random.uniform(1.2, 3.5), random.uniform(6, 50), random.uniform(1.5, 6)
    bm_box(bm, (loc.x + s * (sx / 2 - 0.5), loc.y, loc.z), (sx, sy, sz))
    n_side += 1
obj_from_bmesh(bm, "greebles", HULL)
print("greebles", n_top, n_side)

# ---- 航行灯
for i in range(18):
    for _ in range(20):
        x, y = random.uniform(-240, 240), random.uniform(-800, 700)
        loc, nor, ob = ray((x, y, 2000), (0, 0, -1))
        if loc is not None:
            empty(f"blink_{i}", (loc.x, loc.y, loc.z + 4))
            break

out = out_path(str(Path(__file__).parents[2] / "web/assets/gen/models/battleship.glb"))
if "--" in sys.argv and len(sys.argv) > sys.argv.index("--") + 2:
    pv = sys.argv[sys.argv.index("--") + 2]
    render_preview(pv, (1500, 900, 700), (0, -100, 0), lens=30)
    render_preview(pv.replace(".png", "_b.png"), (-900, -1700, 300), (0, -200, 50), lens=30)
    render_preview(pv.replace(".png", "_bow.png"), (60, 560, 20), (0, 300, -13), lens=35)
export(out)
