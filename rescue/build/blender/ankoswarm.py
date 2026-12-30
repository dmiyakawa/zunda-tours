"""あんこ軍の量産機と巡洋艦。材質は色だけ（web/js/kit.js の flock が材質ごとに束ねて並べる）。

blender -b --factory-startup -P build/blender/ankoswarm.py
anmochi.glb: あんファイター。白い餅に餡をかぶせた丸い胴に、左右の大きな板翼
cruiser.glb: 艦隊を埋める巡洋艦（近くも通る）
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
    """艦隊を埋める巡洋艦。刃のような艦首、段になった艦橋、三連砲、太い機関部。全長約 340 m。近くも通るので、装甲板と窓で大きさを出す"""
    K.reset()
    M = mats()
    M["anko"] = K.mat("hull", (0.050, 0.014, 0.026), 0.45, 0.42)
    M["plate"] = K.mat("plate", (0.095, 0.026, 0.044), 0.5, 0.36)
    M["dark"] = K.mat("dark", (0.020, 0.016, 0.026), 0.6, 0.5)
    M["warm"] = K.mat("glow_warm", (1, 0.55, 0.22), 0, 1, (1, 0.55, 0.22))
    b = lambda n, s, p, m, **k: K.box(n, s, p, M[m], bevel=0, **k)
    # 船体: 六角の断面を並べる。上の面・張り出した稜線・細い船底
    Y = [-150, -118, -60, 0, 55, 105, 145, 172]
    T = {"wt": [15, 17, 16, 14, 11, 7.5, 3.5, 0.6], "zt": [14, 15, 14, 12, 10, 7, 3.5, 0.5], "wc": [25, 29, 29, 27, 23, 17, 9, 1.4],
         "zb": [-16, -19, -21, -20, -17, -12, -7, -2.5], "wb": [9, 11, 11, 10, 8, 5.5, 3, 0.5]}
    at = lambda k, y: float(K.np.interp(y, Y, T[k]))
    ring = lambda y: [(-at("wt", y), y, at("zt", y)), (at("wt", y), y, at("zt", y)), (at("wc", y), y, -1), (at("wb", y), y, at("zb", y)), (-at("wb", y), y, at("zb", y)), (-at("wc", y), y, -1)]
    K.fix_normals(K.grid("hull", [ring(y) for y in Y], M["anko"], sharp=12, cap0=True, cap1=True))
    for sx in (-1, 1):                                               # 稜線の帯と、その下の暗い溝に並ぶ窓
        for i in range(len(Y) - 2):
            y0, y1 = Y[i], Y[i + 1]
            x0, x1 = at("wc", y0), at("wc", y1)
            ln, an = math.hypot(y1 - y0, x1 - x0), math.atan2(x0 - x1, y1 - y0)
            b("belt", (2.4, ln, 3.2), (sx * (x0 + x1) / 2, (y0 + y1) / 2, -1), "dark", rot=(0, 0, sx * an))
            b("trim", (0.7, ln, 0.5), (sx * ((x0 + x1) / 2 + 1.1), (y0 + y1) / 2, 1.1), "gold", rot=(0, 0, sx * an))
        for k in range(64):
            y = rnd.uniform(-140, 120)
            b("win", (0.5, rnd.choice((0.9, 0.9, 2.2)), 0.7), (sx * (at("wc", y) + 1.15), y, -1 + rnd.choice((-0.8, 0.5))), "warm" if rnd.random() < 0.75 else "glow_pink")
        # 装甲板: 上の斜面と下の斜面へ、向きをそろえて貼る
        for lo in (False, True):
            for k in range(58):
                y, t, l = rnd.uniform(-140, 128), rnd.uniform(0.16, 0.86), rnd.uniform(7, 24)
                xa, za, xb, zb = (at("wc", y), -1, at("wb", y), at("zb", y)) if lo else (at("wt", y), at("zt", y), at("wc", y), -1)
                w = math.hypot(xb - xa, zb - za)
                b("arm", (rnd.uniform(0.14, 0.34) * w, l, rnd.uniform(0.7, 1.8)), (sx * (xa + (xb - xa) * t), y, za + (zb - za) * t), rnd.choice(("plate", "plate", "anko", "dark")), rot=(0, sx * math.atan2(za - zb, xb - xa) if not lo else sx * math.atan2(za - zb, xb - xa), 0))
        # 舷側の張り出しと副砲
        for y in (-84, -36, 12, 56):
            x = at("wc", y)
            b("spon", (9, 17, 7), (sx * (x + 1), y, 3.5), "plate", taper=(0.7, 0.7))
            for d in (-1.3, 1.3):
                K.tube("sgun", [(0, 0.55), (15, 0.42)], (sx * (x + 3) + d, y + 4, 5.5), M["steel"], 6)
        # 機関部の張り出しと、斜めの大きな尾翼
        b("pod", (17, 60, 21), (sx * 27, -138, -1), "anko", taper=(0.72, 0.9))
        b("podb", (17.8, 5, 22), (sx * 27, -122, -1), "gold", taper=(0.72, 0.9))
        b("podc", (18, 9, 22), (sx * 27, -152, -1), "dark", taper=(0.76, 0.95))
        for z, l in ((1, 46), (-1, 30)):
            b("fin", (2.2, 34, l), (sx * (30 + l * 0.28), -146, z * (8 + l * 0.38)), "anko", rot=(-0.38 * z, sx * z * 0.62, 0))
            b("finl", (0.8, 2, l * 0.9), (sx * (31 + l * 0.28), -164 + (0 if z > 0 else 3), z * (8 + l * 0.38)), "glow_pink", rot=(-0.38 * z, sx * z * 0.62, 0))
    # 噴射口
    for x, z, r in ((-27, -1, 9), (27, -1, 9), (-9, 3, 7), (9, 3, 7), (0, -11, 6)):
        K.tube("noz", [(-150, r * 0.9), (-166, r * 1.05), (-174, r * 0.92), (-174, r * 0.78), (-160, r * 0.7)], (x, 0, z), M["steel"], 16)
        K.tube("jet", [(-162, 0.01), (-163, r * 0.76)], (x, 0, z), M["engine_core"], 16)
    # 上甲板: 段、艦橋の塔、煙突のような放熱塔
    b("t1", (29, 104, 8), (0, -76, 17), "plate", taper=(0.84, 0.94))
    b("t1d", (24, 100, 1.4), (0, -76, 21.4), "dark")
    b("t2", (21, 58, 9), (0, -88, 26), "anko", taper=(0.8, 0.88))
    b("tower", (14, 24, 30), (0, -84, 44), "plate", taper=(0.62, 0.6), rot=(0.06, 0, 0))
    b("head", (27, 12, 7), (0, -80, 60), "anko", taper=(0.8, 0.7))
    b("headw", (25.5, 0.8, 1.5), (0, -74.1, 59.4), "warm")
    b("headt", (12, 9, 5), (0, -82, 66), "dark", taper=(0.7, 0.7))
    b("mast", (1.1, 1.1, 30), (0, -86, 82), "steel")
    b("yard", (15, 0.8, 0.8), (0, -86, 86), "steel")
    b("yard2", (9, 0.8, 0.8), (0, -86, 91), "steel")
    K.tube("dish", [(0, 5.2), (0.9, 5.6), (1.8, 5.2), (0.9, 4.6)], (0, -78, 73), M["gold"], 24)
    for sx in (-1, 1):
        for y in (-112, -124):
            b("vent", (6, 8, 15), (sx * 7.5, y, 32), "dark", taper=(0.8, 0.7), rot=(0.3, 0, 0))
            b("ventl", (4.2, 5, 0.6), (sx * 7.5, y - 2.4, 39.6), "glow_pink", rot=(0.3, 0, 0))
        for k in range(16):
            b("tw", (0.4, 1.2, 0.8), (sx * (6.3 - 0.0), -92 + (k % 4) * 4, 36 + (k // 4) * 4.4), "warm")
    # 主砲。前は三基が段になり、船底にも二基
    def turret(y, z, up=1, k=1.0):
        K.tube("tb", [(0, 7.4 * k), (3 * up, 7.0 * k)], (0, y, z), M["dark"], 14, "Z")
        o = b("th", (15 * k, 17 * k, 6 * k), (0, y, z + up * 5.4 * k), "plate", taper=(0.76, 0.62), rot=(0 if up > 0 else math.pi, 0, 0))
        for d in (-4.4, 0, 4.4):
            K.tube("bar", [(5 * k, 1.25 * k), (17 * k, 0.95 * k), (25 * k, 0.85 * k), (25.2 * k, 1.3 * k), (28 * k, 1.3 * k), (28 * k, 0.7 * k)], (d * k, y, z + up * 5.4 * k), M["steel"], 8)
    turret(-8, at("zt", -8) + 5.5)
    b("barb", (17, 20, 6), (0, -8, at("zt", -8) + 2.5), "anko")
    turret(27, at("zt", 27) - 0.4)
    turret(66, at("zt", 66) - 0.4, 1, 0.82)
    turret(24, at("zb", 24) + 0.4, -1, 0.9)
    turret(-44, at("zb", -44) + 0.4, -1, 0.9)
    # 艦首: 二又に割れた刃のあいだに、光る砲口
    for z in (-1, 1):
        b("prow", (6, 58, 4.6), (0, 158, z * 5.0 - 1), "plate", taper=(0.6, 0.94) if z > 0 else (0.6, 0.94), rot=(z * -0.045, 0, 0))
    b("lance", (1.5, 34, 1.6), (0, 160, -1), "glow_pink")
    # 甲板の細かな箱
    for k in range(46):
        y = rnd.uniform(-20, 118)
        x = rnd.uniform(0.35, 0.95) * at("wt", y) * rnd.choice((-1, 1))
        h = rnd.uniform(0.8, 3.2)
        b("deck", (rnd.uniform(1.4, 3.6), rnd.uniform(2, 9), h), (x, y, at("zt", y) + h / 2 - 0.3), rnd.choice(("plate", "dark", "steel", "anko")))
    print("cruiser", K.tris())
    K.export(OUT / "cruiser.glb")


fighter()
cruiser()
