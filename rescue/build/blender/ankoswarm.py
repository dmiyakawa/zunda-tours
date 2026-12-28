"""あんこ軍の量産機と巡洋艦。材質は色だけ（web/js/kit.js の flock が材質ごとに束ねて並べる）。

blender -b --factory-startup -P build/blender/ankoswarm.py
anmochi.glb: あんファイター。白い餅に餡をかぶせた丸い胴に、左右の大きな板翼
yokan.glb:   羊羹のような長い箱の巡洋艦（遠景用。軽い）
"""
import math
import random
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE)]
import bpy
import kit as K

OUT = HERE.parent.parent / "web/assets/gen/models"
rnd = random.Random(5)


def mats():
    return {n: K.mat(n, c, m, r, emit=e) for n, c, m, r, e in (
        ("mochi", (0.93, 0.80, 0.78), 0, 0.55, None), ("anko", (0.13, 0.025, 0.09), 0.1, 0.22, None),
        ("frame", (0.80, 0.045, 0.22), 0.3, 0.35, None), ("panel", (0.035, 0.02, 0.06), 0.6, 0.28, None),
        ("steel", (0.10, 0.09, 0.13), 0.7, 0.4, None), ("gold", (0.85, 0.52, 0.12), 0.8, 0.3, None),
        ("glass", (0.05, 0.01, 0.04), 0.4, 0.08, None), ("glow_pink", (1, 0.08, 0.38), 0, 1, (1, 0.08, 0.38)),
        ("engine_core", (1, 0.12, 0.42), 0, 1, (1, 0.12, 0.42)))}


def fighter():
    K.reset()
    M = mats()
    R, sq = 2.05, 0.88
    K.sphere("mochi", R, (0, 0, 0), M["mochi"], (1.02, 1.0, sq), 40, 24)
    # 餡: 上からかぶせ、縁は垂れてうねる
    P, n, rows = [], 72, 14
    for i in range(rows + 1):
        row = []
        for j in range(n):
            a = 2 * math.pi * j / n
            front = max(0, math.sin(a)) ** 6                         # 正面の窓は避ける
            lo = 0.02 + 0.20 * math.sin(3 * a + 0.6) + 0.13 * math.sin(7 * a + 1.1) + 0.62 * front
            t = math.pi / 2 - (math.pi / 2 - lo) * i / rows
            rr = R * (1.075 if i < rows - 1 else 1.05 if i == rows - 1 else 0.98)
            rr *= 1 + 0.012 * math.sin(9 * a + 5 * t) * math.sin(6 * t)
            row.append((rr * 1.02 * math.cos(t) * math.cos(a), rr * math.cos(t) * math.sin(a), rr * sq * math.sin(t)))
        P.append(row)
    K.fix_normals(K.grid("anko", P, M["anko"], sharp=0))
    for k in range(16):                                              # 粒あんの粒
        a, t = rnd.uniform(0, 6.28), rnd.uniform(0.45, 1.35)
        r = R * 1.075
        K.sphere("tsubu", 0.20, (r * math.cos(t) * math.cos(a), r * math.cos(t) * math.sin(a), r * sq * math.sin(t)), M["anko"], (1.25, 0.9, 0.7), 12, 8, (0, 0, a))
    # 正面の丸窓
    K.tube("win", [(1.62, 0.001), (1.90, 0.60), (1.94, 0.86)], (0, 0, 0.12), M["glass"], 36)
    K.tube("ring", [(1.62, 0.84), (1.98, 0.86), (2.05, 0.95), (2.00, 1.08), (1.60, 1.14)], (0, 0, 0.12), M["gold"], 36)
    K.tube("iris", [(1.93, 0.18), (1.965, 0.20), (1.965, 0.33), (1.93, 0.35)], (0, 0, 0.12), M["glow_pink"], 28)
    for k in range(6):
        a = k * math.pi / 3 + 0.52
        K.box("spoke", (0.62, 0.05, 0.07), (0.62 * math.cos(a), 1.93, 0.12 + 0.62 * math.sin(a)), M["gold"], (0, -a, 0), 0.015, 1)
    for sx in (-1, 1):
        K.tube("gun", [(1.2, 0.13), (1.9, 0.13), (1.95, 0.085), (2.75, 0.075), (2.8, 0.11), (3.0, 0.10), (3.0, 0.04)], (sx * 0.72, 0, -1.02), M["steel"], 14)
        # 噴射口
        K.tube("noz", [(-1.55, 0.50), (-1.95, 0.60), (-2.35, 0.54), (-2.35, 0.44), (-1.9, 0.42)], (sx * 0.72, 0, 0.0), M["steel"], 24)
        K.tube("jet", [(-2.05, 0.001), (-2.10, 0.30), (-2.05, 0.43)], (sx * 0.72, 0, 0.0), M["engine_core"], 20)
        # 腕
        K.tube("arm", [(1.7, 0.86), (2.2, 0.62), (3.4, 0.40), (4.1, 0.46), (4.45, 0.72)] if sx > 0 else [(-1.7, 0.86), (-2.2, 0.62), (-3.4, 0.40), (-4.1, 0.46), (-4.45, 0.72)], (0, 0, 0), M["steel"], 20, "X")
        K.tube("cuff", [(sx * 2.45, 0.50), (sx * 2.45, 0.66), (sx * 2.75, 0.62), (sx * 2.75, 0.46)], (0, 0, 0), M["frame"], 20, "X")
        # 板翼。上下を内へ折った、花びら形
        S = [(0.0, 5.3), (1.55, 4.1), (2.75, 1.5), (2.95, 0), (2.75, -1.5), (1.55, -4.1), (0.0, -5.3), (-1.55, -4.1), (-2.75, -1.5), (-2.95, 0), (-2.75, 1.5), (-1.55, 4.1)]
        X = 4.62
        at = lambda y, z, d=0.0: (sx * (X + d - 0.30 * max(0.0, abs(z) - 1.4)), y, z)
        # 面（表と裏）
        for d, fl in ((0.09, sx < 0), (-0.09, sx > 0)):
            rings = []
            for k in (0.02, 0.35, 0.7, 1.0):
                r = []
                for i, (y, z) in enumerate(S):
                    y2, z2 = S[(i + 1) % len(S)]
                    for q in range(4):
                        yy, zz = (y + (y2 - y) * q / 4) * k, (z + (z2 - z) * q / 4) * k
                        r.append(at(yy, zz, d))
                rings.append(r)
            K.grid("panel", rings, M["panel"], sharp=20, flip=fl)
        edge = [at(y, z) for y, z in S]
        for i in range(len(S)):
            a, b = edge[i], edge[(i + 1) % len(S)]
            K.pipe("rim", [a, tuple((a[k] + b[k]) / 2 for k in range(3)), b], 0.23, M["frame"], 10)
            K.sphere("knot", 0.235, a, M["frame"], (1, 1, 1), 12, 8)
        for i in range(0, len(S)):
            y, z = S[i]
            K.pipe("rib", [at(y * 0.16, z * 0.16, 0), at(y * 0.55, z * 0.55, 0), at(y * 0.98, z * 0.98, 0)], 0.115 if i % 3 else 0.16, M["frame"], 8)
        for i in range(len(S)):                                       # 骨のあいだの光る筋
            y, z = (S[i][0] + S[(i + 1) % len(S)][0]) / 2, (S[i][1] + S[(i + 1) % len(S)][1]) / 2
            for d in (0.12, -0.12):
                K.pipe("lit", [at(y * 0.52, z * 0.52, d), at(y * 0.66, z * 0.66, d), at(y * 0.82, z * 0.82, d)], 0.05, M["glow_pink"], 6)
        K.tube("hub", [(sx * (X - 0.35), 0.95), (sx * (X + 0.25), 0.92), (sx * (X + 0.42), 0.70), (sx * (X + 0.44), 0.001)], (0, 0, 0), M["gold"], 28, "X")
        for k in range(3):
            a = k * 2.094 + 1.57
            K.sphere("bean", 0.22, (sx * (X + 0.44), 0.34 * math.cos(a), 0.34 * math.sin(a)), M["anko"], (0.6, 1, 1), 12, 8)
    print("anmochi", K.tris())
    K.export(OUT / "anmochi.glb")


def cruiser():
    K.reset()
    M = mats()
    b = lambda n, s, p, m, bv=0.6, **k: K.box(n, s, p, M[m], bevel=bv, seg=1, **k)
    b("slab", (46, 300, 26), (0, 0, 0), "anko", 2.0)
    b("slab2", (38, 190, 14), (0, -34, 19), "anko", 1.5)
    b("tray", (54, 312, 5), (0, 0, -15), "gold", 1.0)                 # 羊羹の舟
    b("cutA", (47, 2.4, 27), (0, 72, 0), "frame", 0.3)
    b("cutB", (47, 2.4, 27), (0, 104, 0), "frame", 0.3)
    b("bridge", (30, 22, 22), (0, -84, 36), "mochi", 2.5)
    b("bridge2", (16, 14, 14), (0, -84, 53), "frame", 1.5)
    b("bridgewin", (31, 14, 2.2), (0, -80, 41), "glow_pink", 0.2)
    b("mast", (1.6, 1.6, 40), (0, -92, 78), "steel", 0.2)
    for sx in (-1, 1):
        for z, l in ((7, 230), (-4, 270)):
            b("win", (0.8, l, 1.6), (sx * 23.2, 4, z), "glow_pink", 0.1)
        for k in range(4):
            y = -70 + k * 46
            K.sphere("dango", 7.5, (sx * 27, y, -4), M[("mochi", "frame", "gold", "mochi")[k]], (1, 1, 1), 16, 10)
            K.tube("cannon", [(0, 1.5), (26, 1.2)], (sx * 27, y + 4, 0), M["steel"], 8)
        K.tube("noz", [(-148, 7), (-160, 8.5), (-160, 6)], (sx * 12, 0, 0), M["steel"], 16)
        K.tube("jet", [(-156, 0.01), (-157, 6.4)], (sx * 12, 0, 0), M["engine_core"], 16)
    for k in range(9):
        b("deck", (rnd.uniform(8, 20), rnd.uniform(6, 16), rnd.uniform(3, 9)), (rnd.uniform(-10, 10), 70 - k * 14, 27), ("steel", "anko", "gold")[k % 3], 0.5)
    print("yokan", K.tris())
    K.export(OUT / "yokan.glb")


fighter()
cruiser()
