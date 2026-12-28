"""ずんだもんの戦闘機（X 字に開く 4 枚翼 + 翼端に枝豆のさや形の砲身）。

blender -b --factory-startup -P build/blender/zundafighter.py [-- --noao]
目印: engine_L/R（噴射口）, gun_*（砲口）, eye（操縦席の視点）, wing_*（翼の回転軸。Y 軸まわり）
"""
import math
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]
import bpy
import numpy as np
import kit as K
from charts import ATLAS, CHARTS, FUS_Y, WING, NAC_Y, POD_Y, SPINE_Y, PLAIN_PPM

ROOT = HERE.parent.parent
TEX = ROOT / ".local/tex"
OUT = ROOT / "web/assets/gen/models/zundafighter.glb"
NOAO = "--noao" in sys.argv

K.reset()
HULL = K.mat("hull")
GLASS = K.mat("glass", (0.55, 0.75, 0.6), 0, 0.03, alpha=0.22)
GLOW = K.mat("engine", (0, 0, 0), emit=(0.5, 1.0, 0.45))
SCREEN = K.mat("screen", (0, 0.02, 0), emit=(0.3, 0.9, 0.35))
SKIN = K.mat("pilot_skin", (0.96, 0.76, 0.66), 0, 0.65)
HAIR = K.mat("pilot_hair", (0.42, 0.80, 0.14), 0, 0.55)
HAIRD = K.mat("pilot_hair_dark", (0.16, 0.42, 0.24), 0, 0.6)
BEAN = K.mat("pilot_bean", (0.80, 0.92, 0.28), 0, 0.5)
SHIRT = K.mat("pilot_shirt", (0.78, 0.78, 0.80), 0, 0.75)
SUIT = K.mat("pilot_suit", (0.18, 0.32, 0.05), 0, 0.75)
EYEW = K.mat("pilot_eyewhite", (0.95, 0.95, 0.93), 0, 0.4)
EYE = K.mat("pilot_eye", (0.90, 0.42, 0.03), 0, 0.25)
INK = K.mat("pilot_ink", (0.05, 0.025, 0.03), 0, 0.5)
STRIP = K.mat("strip", (0, 0, 0), emit=(0.7, 1.0, 0.5))      # 編隊灯（面で光る帯）。色は機体ごとに変える
NAV = K.mat("nav", (0, 0, 0), emit=(1.0, 1.0, 1.0))          # 点滅する灯り
DECAL = K.mat("decal", (1, 1, 1), 0, 0.5, alpha=0.99)        # 名前と番号（画像は実行時に描く）
GRID = {}                                                    # 曲面の点と展開図の座標。装甲板を同じ面から起こすのに使う


def uvmap(chart, a, b):
    """a, b は 0..1（長さ方向, 周方向）"""
    x, y, w, h = CHARTS[chart]
    m = 1.5
    return ((x + m + a * (w - 2 * m)) / ATLAS, 1 - (y + h - m - b * (h - 2 * m)) / ATLAS)


def ring(w, ht, hb, nt, nb, seg):
    """下 → 右 → 上 → 左 と回る超楕円の断面（上下で高さと角ばりを変えられる）"""
    out = []
    for j in range(seg):
        t = -math.pi / 2 + 2 * math.pi * j / seg
        c, s = math.cos(t), math.sin(t)
        n, h = (nt, ht) if s >= 0 else (nb, hb)
        out.append((w * math.copysign(abs(c) ** (2 / n), c), h * math.copysign(abs(s) ** (2 / n), s)))
    return out


def body(name, chart, ys, yr, sect, seg=64, rake=0.0, **kw):
    """sect(y) → (x0, z0, w, ht, hb, nt, nb)。周方向の UV は実際の弧長で割り振る"""
    P, U = [], []
    for y in ys:
        x0, z0, w, ht, hb, nt, nb = sect(y)
        r = ring(w, ht, hb, nt, nb, seg)
        k = 1.0 if not rake else max(0.0, min(1.0, (y - rake[1]) / (rake[2] - rake[1])))
        P.append([(x0 + a, y + (rake[0] * b * k if rake else 0), z0 + b) for a, b in r])
        d = [math.dist(r[j], r[(j + 1) % seg]) for j in range(seg)]
        q, T = seg // 4, []
        for s in range(4):                                # 右・上・左・下が必ず 1/4 ずつの位置に来る
            part = d[s * q:(s + 1) * q]
            acc = 0
            for e in part:
                T.append(s / 4 + acc / max(sum(part), 1e-9) / 4)
                acc += e
        T.append(1.0)
        a = (y - yr[0]) / (yr[1] - yr[0])
        U.append([uvmap(chart, min(max(a, 0), 1), t) for t in T])
    GRID[name] = (np.array(P), np.array(U))
    return K.grid(name, P, HULL, U, **kw)


def plate(src, r0, r1, c0, c1, h=0.022, mat=None, uv=None, flip=False, wrap=True):
    """もとの曲面の一部を h だけ持ち上げた板。縁は斜めに落とす。r, c は行・列（小数可）。塗りは元の面のまま続く"""
    P, U = GRID[src]
    m = P.shape[1]
    if wrap:
        P = np.concatenate([P, P, P], 1)
        U = np.concatenate([U[:, :m]] * 3, 1)
    def smp(A, r, c):
        i, j = int(min(r, A.shape[0] - 1.001)), int(min(c, A.shape[1] - 1.001))
        a, b = r - i, c - j
        return (A[i, j] * (1 - b) + A[i, j + 1] * b) * (1 - a) + (A[i + 1, j] * (1 - b) + A[i + 1, j + 1] * b) * a
    off = m if wrap else 0
    e = 0.05 * min(r1 - r0, 3)
    rs = [r0, r0 + e] + list(np.linspace(r0 + e, r1 - e, max(3, int((r1 - r0) * 1.2)))[1:-1]) + [r1 - e, r1]
    f = 0.05 * min(c1 - c0, 3)
    cs = [c0, c0 + f] + list(np.linspace(c0 + f, c1 - f, max(3, int((c1 - c0) * 1.2)))[1:-1]) + [c1 - f, c1]
    Q, T = [], []
    for a, r in enumerate(rs):
        q, t = [], []
        for b, c in enumerate(cs):
            p = smp(P, r, c + off)
            du, dv = smp(P, min(r + .2, P.shape[0] - 1.01), c + off) - smp(P, max(r - .2, 0), c + off), smp(P, r, min(c + off + .2, P.shape[1] - 1.01)) - smp(P, r, max(c + off - .2, 0))
            n = np.cross(du, dv)
            n /= max(np.linalg.norm(n), 1e-9)
            edge = a in (0, len(rs) - 1) or b in (0, len(cs) - 1)
            q.append(p + n * ((-0.004 if edge and uv is None else h) * (-1 if flip else 1)))
            t.append(uv(a / (len(rs) - 1), b / (len(cs) - 1)) if uv else smp(U, r, c + off))
        Q.append(q)
        T.append(t)
    return K.grid("plate", Q, mat or HULL, T, wrap=False, sharp=25, flip=not flip)


def plain(ob, kind, seed=0):
    K.apply(ob)
    K.boxuv(ob, CHARTS["p_" + kind], PLAIN_PPM, ATLAS, seed)
    return ob


# ------------------------------------------------------------------ 胴体
FY = [-5.08, -4.95, -4.7, -4.4, -3, -1, 0.5, 2, 3.5, 5, 6.2, 6.8, 7.05, 7.15]
FW = [.46, .53, .60, .68, .86, .92, .86, .72, .55, .39, .25, .155, .085, .004]
FT = [.30, .36, .42, .49, .62, .66, .64, .52, .36, .25, .16, .10, .055, .003]
FB = [.22, .27, .32, .38, .46, .50, .50, .46, .40, .30, .19, .12, .065, .003]
FZ = [.05, .05, .05, .05, .05, .02, 0, -.02, -.06, -.11, -.165, -.195, -.205, -.21]
fs = lambda y: tuple(float(K.pchip(FY, q, y)) for q in (FW, FT, FB, FZ))


def fus_sect(y):
    w, t, b, z = fs(y)
    e = float(np.clip((y + 1) / 5, 0, 1))
    return 0, z, w, t, b, 2.5 - 0.6 * e, 3.0 - 0.8 * e


ys = np.concatenate([np.linspace(-5.08, 5.8, 88), 7.15 - 1.35 * np.linspace(0.95, 0, 20) ** 1.7])
fus = body("fus", "fus", ys, FUS_Y, fus_sect, 72, cap0=True, cap1=True)
K.fix_normals(fus)

# 操縦席のくり抜き（角の丸い桶）
CY0, CY1 = -0.12, 2.75


def tub(z0, z1, grow=0.0):
    P = []
    for z, k in ((z0, 0.86), (z0 + 0.1, 0.95), (z1, 1.0)):
        r = []
        for j in range(48):
            t = 2 * math.pi * j / 48
            c, s = math.cos(t), math.sin(t)
            yy = math.copysign(abs(s) ** 0.6, s)
            wide = 0.455 - 0.10 * max(yy, 0) ** 2
            r.append(((wide + grow) * k * math.copysign(abs(c) ** 0.6, c), (CY0 + CY1) / 2 + ((CY1 - CY0) / 2 + grow) * k * yy, z))
        P.append(r)
    ob = K.grid("tub", P, HULL, cap0=True, cap1=True)
    K.fix_normals(ob)
    K.boxuv(ob, CHARTS["p_dark"], PLAIN_PPM, ATLAS)
    return ob


K.boolean(fus, tub(-0.22, 1.4))
hull, mirror_later = [fus], []

# 背中の盛り上がり（キャノピーの後ろから機尾へなだらかに落とす）
SY = [-4.6, -3.6, -2, -0.6, -0.05, 0.2, 0.35]


def spine_sect(y):
    w = float(K.pchip(SY, [.16, .22, .32, .43, .45, .44, .43], y))
    top = float(K.pchip(SY, [.58, .76, .98, 1.20, 1.25, 1.24, 1.22], y))
    return 0, 0.42, w, top - 0.42, 0.10, 2.2, 2.0


hull.append(body("spine", "spine", np.linspace(-4.6, -0.02, 40), SPINE_Y, spine_sect, 48, cap0=True, cap1=True))


# ------------------------------------------------------------------ キャノピー
def can(y, grow=0.0):
    """キャノピーの断面: 縁の高さ・半幅・高さ"""
    z = float(K.pchip([-0.3, 1, 2.75, 3.2], [.50, .47, .345, .30], y))
    h = float(K.pchip([-0.1, 0.35, 1.0, 1.7, 2.4, 2.9, 3.2], [.73, .83, .86, .74, .43, .15, .0], y))
    w = float(K.pchip([-0.1, 0.8, 1.7, 2.5, 3.0, 3.2], [.47, .50, .48, .39, .22, .02], y))
    return z, w + grow, h + grow


def arc(y, grow=0.0, n=33, a0=0.0):
    z, w, h = can(y, grow)
    return [(w * math.cos(t), y, z + h * math.sin(t) ** 0.92) for t in np.linspace(math.pi - a0, a0, n)]


cy = np.concatenate([np.linspace(-0.08, 2.6, 34), 3.2 - 0.6 * np.linspace(0.9, 0, 12) ** 1.6])
glass = K.grid("canopy", [arc(y) for y in cy], GLASS, wrap=False, sharp=0, flip=True)


def frame(y0, y1, th=0.035):
    """枠: ガラスの外と内を挟む帯"""
    P = [arc(y0, -0.012), arc(y0, th), arc(y1, th), arc(y1, -0.012), arc(y0, -0.012)]
    ob = K.grid("frame", P, HULL, wrap=False, sharp=30, flip=True)
    K.fix_normals(ob)
    return plain(ob, "mech")


hull += [frame(-0.10, 0.02), frame(1.93, 2.01)]
# 操縦席の後ろの隔壁（キャノピーの後端をふさぐ）
P = [[(q[0] * k, 0.0, can(-0.1)[0] - 0.1 + (q[2] - can(-0.1)[0] + 0.1) * k) for q in arc(-0.1, -0.004)] for k in (1.0, 0.6, 0.02)]
bh = K.grid("bulkhead", P, HULL, wrap=False)
hull.append(plain(bh, "dark"))
hull += [plain(K.box("rollbar", (0.62, 0.07, 0.07), (0, 0.08, 0.98), HULL, bevel=0.025, seg=3), "mech"),
         plain(K.box("rollL", (0.06, 0.07, 0.6), (-0.29, 0.08, 0.70), HULL, bevel=0.025, seg=3), "mech"),
         plain(K.box("rollR", (0.06, 0.07, 0.6), (0.29, 0.08, 0.70), HULL, bevel=0.025, seg=3), "mech")]
for sx in (-1, 1):                                        # 縁のレール
    pts = [(sx * (can(y)[1] + 0.004), y, can(y)[0] + 0.012) for y in np.linspace(-0.1, 3.16, 14)]
    hull.append(plain(K.pipe("rail", pts, 0.026, HULL, 12), "mech"))

roof = (plain(K.pipe("roof", [(0, y, can(y)[0] + can(y)[1 + 1] + 0.004) for y in np.linspace(-0.05, 1.97, 9)], 0.016, HULL, 10), "mech"))
bars = [roof]
for a in (0.62, math.pi - 0.62):
    pts = []
    for y in np.linspace(-0.05, 1.97, 9):
        z, w, h = can(y, 0.004)
        pts.append((w * math.cos(a), y, z + h * math.sin(a) ** 0.92))
    bars.append(plain(K.pipe("mullion", pts, 0.017, HULL, 10), "mech"))
bars.append(frame(0.90, 0.955, 0.022))
roof = K.join(bars, "roof")
# ------------------------------------------------------------------ 操縦席の中
hull += [plain(K.box("seat", (0.52, 0.14, 0.86), (0, 0.30, 0.24), HULL, (-0.22, 0, 0), 0.05, 3), "dark"),
         plain(K.box("headrest", (0.34, 0.13, 0.24), (0, 0.14, 0.76), HULL, (-0.12, 0, 0), 0.05, 3), "mech"),
         plain(K.box("dash", (0.66, 0.34, 0.26), (0, 2.02, 0.38), HULL, (0.42, 0, 0), 0.05, 3, (0.9, 0.8)), "dark"),
         plain(K.box("cowl", (0.60, 0.42, 0.05), (0, 2.12, 0.53), HULL, (0.12, 0, 0), 0.022, 3), "mech"),
         plain(K.box("hudbase", (0.12, 0.16, 0.07), (0, 2.10, 0.565), HULL, bevel=0.015), "mech"),
         plain(K.pipe("stick", [(0, 1.42, -0.1), (0, 1.40, 0.12), (0, 1.36, 0.24)], 0.022, HULL), "mech")]
for sx in (-1, 1):
    hull.append(plain(K.box("console", (0.13, 1.2, 0.16), (sx * 0.36, 1.2, 0.18), HULL, bevel=0.02), "mech"))
    for k in range(5):
        hull.append(plain(K.box("sw", (0.05, 0.05, 0.025), (sx * 0.36, 0.85 + 0.17 * k, 0.27), HULL, bevel=0.008), "white" if k % 2 else "green"))
screens = []
for i, x in enumerate((-0.195, 0, 0.195)):                # 画像の横 1/3 ずつを使う
    c, sn = math.cos(0.42), math.sin(0.42)
    P = [[(x + sx * 0.088, 1.812 + sz * 0.066 * sn, 0.425 + sz * 0.066 * c) for sx in (-1, 1)] for sz in (-1, 1)]
    screens.append(K.grid("scr", P, SCREEN, [[((i + q) / 3, r) for q in (0, 1)] for r in (0, 1)], wrap=False))
hud = K.box("hud", (0.20, 0.004, 0.17), (0, 2.10, 0.69), GLASS, (0.5, 0, 0), 0)

# ------------------------------------------------------------------ 吸気口とエンジン（右を作って左へ写す）
NX, NZ = 1.18, -0.02


def nac_sect(y):
    w = float(K.pchip([-4.6, -4.0, -3, -1, 0.6, 1.5], [.37, .42, .47, .47, .40, .345], y))
    h = float(K.pchip([-4.6, -4.0, -3, -1, 0.6, 1.5], [.37, .42, .50, .53, .49, .42], y))
    n = float(K.pchip([-4.6, -3.6, -2, 1.5], [2.0, 2.2, 3.2, 4.2], y))
    x = NX - 0.05 * float(np.clip((y + 1) / 2.5, 0, 1))
    return x, NZ, w, h, h, n, n


rake = (0.42, 0.2, 1.5)
nac = body("nac", "nac", np.linspace(-4.6, 1.5, 52), NAC_Y, nac_sect, 64, rake=rake)


def lip():
    """丸い縁を回って奥へ続く筒"""
    x, z, w, h, _, n, _ = nac_sect(1.5)
    P = []
    prof = [(1.5 + 0.045 * math.sin(t), -0.045 * (1 - math.cos(t))) for t in np.linspace(0, math.pi, 9)]
    prof += [(1.2, -0.095), (0.7, -0.10), (0.0, -0.11), (-0.5, -0.12)]
    for y, g in prof:
        k = max(0.0, min(1.0, (y - 0.2) / 1.3))
        P.append([(x + a, y + 0.42 * b * k, z + b) for a, b in ring(w + g, h + g, h + g, n, n, 64)])
    return K.grid("lip", P, HULL, sharp=60)


li = lip()
K.boxuv(li, CHARTS["p_dark"], PLAIN_PPM, ATLAS)
right = [nac, li]
right.append(plain(K.box("duct", (0.68, 0.03, 0.80), (NX - 0.05, -0.32, NZ), HULL, bevel=0), "dark"))
right.append(plain(K.tube("fan", [(0.05, 0.02), (-0.05, 0.10), (-0.2, 0.13), (-0.21, 0.40)], (NX - 0.05, -0.25, NZ), HULL), "mech"))
for k in range(14):
    a = 2 * math.pi * k / 14
    right.append(plain(K.box("blade", (0.25, 0.02, 0.09), (NX - 0.05 + 0.24 * math.cos(a), -0.22, NZ + 0.24 * math.sin(a)), HULL, (0.6, -a, 0), 0.004, 1), "mech"))
for dz in (-0.14, 0.14):                                  # 吸気口の仕切り
    right.append(plain(K.box("vane", (0.64, 0.42, 0.022), (NX - 0.05, 0.98 + 0.42 * dz, NZ + dz), HULL, bevel=0.009), "mech"))
# 胴体とのあいだを埋める段付きの部材
right.append(plain(K.box("web", (0.40, 4.6, 0.52), (0.86, -1.75, 0.02), HULL, bevel=0.06, seg=3), "mech"))
right.append(plain(K.box("web2", (0.34, 1.6, 0.10), (0.80, -2.4, 0.33), HULL, (0, 0.18, 0), 0.03, 3), "white"))
for k in range(6):
    right.append(plain(K.box("rib", (0.22, 0.06, 0.09), (0.83, -1.25 + 0.22 * k, 0.25), HULL, bevel=0.015), "mech"))

# 噴射口: 外の筒 → 花びら 18 枚 → 内側の奥に光る円盤
right.append(plain(K.tube("collar", [(-4.52, 0.375), (-4.62, 0.405), (-4.74, 0.405), (-4.80, 0.385), (-4.80, 0.33), (-4.5, 0.33)], (NX, 0, NZ), HULL, 48), "mech"))
for k in range(18):
    a = 2 * math.pi * (k + 0.5) / 18
    w0, w1 = 0.128, 0.094
    P = []
    for y, r, w, th in ((-4.76, 0.37, w0, 0.022), (-5.05, 0.345, (w0 + w1) / 2, 0.024), (-5.32, 0.285, w1, 0.014)):
        P.append([(r * math.cos(a) - s * w / 2 * math.sin(a) + d * math.cos(a), y, r * math.sin(a) + s * w / 2 * math.cos(a) + d * math.sin(a))
                  for s, d in ((-1, 0), (1, 0), (1, th), (-1, th))])
    p = K.grid("petal", P, HULL, cap0=True, cap1=True, sharp=30)
    p.location = (NX, 0, NZ)
    K.fix_normals(p)
    right.append(plain(p, "mech"))
right.append(plain(K.tube("inner", [(-5.24, 0.275), (-5.0, 0.325), (-4.6, 0.32), (-4.45, 0.22)], (NX, 0, NZ), HULL, 48), "dark"))
for r in (0.10, 0.19, 0.27):
    right.append(plain(K.tube("grid", [(-4.70, r), (-4.74, r + 0.012), (-4.70, r + 0.024), (-4.66, r + 0.012), (-4.70, r)], (NX, 0, NZ), HULL, 32), "dark"))
glowR = K.tube("glow", [(-4.62, 0.001), (-4.60, 0.16), (-4.60, 0.315)], (NX, 0, NZ), GLOW, 40)

# 翼の軸になる円筒
right.append(plain(K.tube("hinge", [(-2.75, 0.195), (0.55, 0.195)], (1.60, 0, 0), HULL, 40), "mech"))
right.append(plain(K.tube("hingeF", [(0.40, 0.005), (0.40, 0.19), (0.42, 0.235), (0.60, 0.235), (0.85, 0.205), (1.10, 0.145), (1.28, 0.075), (1.36, 0.003)], (1.60, 0, 0), HULL, 40), "white"))
right.append(plain(K.tube("hingeB", [(-3.55, 0.003), (-3.45, 0.075), (-3.2, 0.155), (-2.9, 0.225), (-2.72, 0.235), (-2.70, 0.19), (-2.70, 0.005)], (1.60, 0, 0), HULL, 40), "white"))
for y in (0.52, 0.86, -2.84):                            # 覆いの継ぎ目に暗い帯
    r = 0.24 if y != 0.86 else 0.21
    right.append(plain(K.tube("seam", [(y - 0.028, r - 0.05), (y - 0.025, r), (y + 0.025, r - 0.004), (y + 0.028, r - 0.05)], (1.60, 0, 0), HULL, 40), "mech"))
for y in (-2.1, -1.1, -0.1):
    right.append(plain(K.tube("band", [(y - 0.07, 0.19), (y - 0.06, 0.222), (y + 0.06, 0.222), (y + 0.07, 0.19)], (1.60, 0, 0), HULL, 32), "mech"))

# 尾翼（外へ 24 度傾ける）
def surf(name, chart_out, chart_in, stations, u_of, uv_u, uv_v, tip=True, n=20):
    """翼の形: stations = [(s, 前縁, 後縁, 厚み, 基準点)]。外の面と内の面で別の展開図を使う"""
    obs = []
    c = 0.5 * (1 - np.cos(np.linspace(0, math.pi, n)))    # 前後縁ほど細かく
    prof = 5 * (0.2969 * np.sqrt(c) - 0.126 * c - 0.3516 * c ** 2 + 0.2843 * c ** 3 - 0.1036 * c ** 4)
    prof = np.maximum(prof / prof.max() / 2, 0.02 * c)
    for side, chart in ((1, chart_out), (-1, chart_in)):
        P, U = [], []
        for s, le, te, th in stations:
            y = le + (te - le) * c
            P.append([u_of(s, side * prof[i] * th, y[i]) for i in range(n)])
            U.append([uvmap(chart, (s - uv_u[0]) / (uv_u[1] - uv_u[0]), (y[i] - uv_v[0]) / (uv_v[1] - uv_v[0])) for i in range(n)])
        GRID[name + ('' if side > 0 else '_in')] = (np.array(P), np.array(U))
        obs.append(K.grid(name, P, HULL, U, wrap=False, flip=side < 0, sharp=50))
    ob = K.join(obs, name)
    K.fix_normals(ob)
    return ob


ca, sa = math.cos(math.radians(24)), math.sin(math.radians(24))
fst = []
for s in np.concatenate([np.linspace(-0.1, 1.22, 14), 1.35 - 0.13 * np.linspace(0.8, 0, 7) ** 1.8]):
    r = max(0.0, (s - 1.18) / 0.17)
    fst.append((s, -2.45 - 1.02 * max(s, 0) - 0.35 * r ** 3, -4.35 - 0.26 * s + 0.1 * r ** 3, 0.12 * (1 - 0.35 * s / 1.35) * math.sqrt(max(1 - r ** 2, 0.002))))
right.append(surf("fin", "fin", "fin", fst, lambda s, t, y: (NX + 0.06 + s * sa + t * ca, y, 0.44 + s * ca - t * sa), (0, 1.35), (-4.9, -2.4)))
right.append(plain(K.box("finroot", (0.20, 1.9, 0.16), (NX + 0.03, -3.4, 0.46), HULL, (0, 0.42, 0), 0.06, 4), "white"))

# ------------------------------------------------------------------ 翼（右上を作り、残りへ写す）
le = lambda s: 0.7 - 1.25 * s / 1.1 if s < 1.1 else -0.55 - 1.2 * (s - 1.1) / 3.2
st = []
for s in np.concatenate([np.linspace(0, 0.9, 8), np.linspace(1.0, 1.25, 5), np.linspace(1.4, 4.3, 16)]):
    # 前縁の折れ点を少し丸める
    L = le(s) if abs(s - 1.1) > 0.2 else (le(0.9) * (1.3 - s) ** 2 + 2 * le(1.1) * (1.3 - s) * (s - 0.9) + le(1.3) * (s - 0.9) ** 2) / 0.16
    st.append((s, L, -2.7 - 0.25 * s / 4.3, 0.25 - 0.15 * s / 4.3))
WX, WZ = 1.62, 0.135
wing = [surf("wing", "wt", "wb", st, lambda s, t, y: (WX + s, y, WZ + t), (0, WING["span"]), (WING["y_te"], WING["y_le"]))]
for s in (0.75, 2.07, 3.45):                              # 動翼の駆動部のふくらみ
    y = -2.72 - 0.06 * s + 0.62
    wing.append(plain(K.sphere("act", 1, (WX + s, y, WZ + 0.045), HULL, (0.055, 0.42, 0.075), 20, 12), "white"))
# 翼端の枝豆ポッド: 豆三つ分ふくらむ
PX, PZ = WX + 4.36, WZ + 0.07


def pod_sect(y):
    r = float(K.pchip([-3.4, -3.3, -2.9, -2.6, 0.45, 0.7, 0.9], [.10, .125, .15, .165, .150, .115, .075], y))
    if -2.7 < y < 0.5:
        k = (y + 2.7) / 3.2
        r += 0.075 * abs(math.sin(math.pi * 3 * k)) ** 0.9 * (1 - 0.15 * k)
    return PX, PZ, r * 0.92, r, r, 2.0, 2.0


wing.append(body("pod", "pod", np.linspace(-3.4, 0.9, 72), POD_Y, pod_sect, 32, cap0=True))
wing.append(plain(K.box("mount", (0.30, 1.35, 0.17), (PX - 0.17, -2.30, WZ + 0.03), HULL, bevel=0.05, seg=3), "mech"))
for y in (-1.633, -0.567):
    wing.append(plain(K.tube("podband", [(y - 0.06, 0.13), (y - 0.055, 0.182), (y + 0.055, 0.182), (y + 0.06, 0.13)], (PX, 0, PZ), HULL, 32), "mech"))
wing.append(plain(K.tube("barrel", [(0.85, 0.07), (0.95, 0.075), (1.0, 0.052), (1.9, 0.045), (1.92, 0.062), (2.1, 0.062), (2.12, 0.040), (2.9, 0.036),
                                    (2.92, 0.062), (3.22, 0.055), (3.24, 0.036), (3.05, 0.03)], (PX, 0, PZ), HULL, 24), "mech"))
for k in range(4):
    a = math.pi / 4 + k * math.pi / 2
    wing.append(plain(K.box("rod", (0.016, 0.95, 0.016), (PX + 0.062 * math.cos(a), 1.45, PZ + 0.062 * math.sin(a)), HULL, bevel=0.004, seg=1), "mech"))
wing.append(plain(K.tube("podtail", [(-3.36, 0.115), (-3.5, 0.10), (-3.62, 0.055), (-3.62, 0.03), (-3.5, 0.03)], (PX, 0, PZ), HULL, 24), "mech"))
# 翼の下（内側の面）の配管と、翼端の灯り
for s0, y0, y1 in ((0.55, -2.2, -0.6), (0.72, -2.3, -0.8), (2.35, -2.4, -1.3)):
    wing.append(plain(K.pipe("wpipe", [(WX + s0, y0, WZ + 0.02), (WX + s0, (y0 + y1) / 2, WZ - 0.085), (WX + s0 + 0.12, y1, WZ + 0.0)], 0.022, HULL, 8), "mech"))
wing.append(plain(K.box("root", (0.34, 2.3, 0.17), (WX + 0.17, -1.35, WZ + 0.02), HULL, (0, 0.05, 0), 0.05, 3, (0.7, 0.92)), "white"))
for k in range(5):
    wing.append(plain(K.box("rootrib", (0.30, 0.05, 0.05), (WX + 0.19, -2.2 + 0.42 * k, WZ + 0.115), HULL, bevel=0.012), "mech"))
wRU = K.join(wing, "wingmesh_RU")

# ------------------------------------------------------------------ 胴体の細部
def on_deck(x, y):
    dg = bpy.context.evaluated_depsgraph_get()
    from mathutils import Vector
    hit, loc, nor, *_ = bpy.context.scene.ray_cast(dg, Vector((x, y, 5)), Vector((0, 0, -1)))
    return loc.z if hit else 0


hull.append(plain(K.sphere("dome", 0.17, (0, -0.55, on_deck(0, -0.55) - 0.03), HULL, (1, 1, 0.9)), "green"))
hull.append(plain(K.tube("domering", [(-0.03, 0.16), (-0.03, 0.20), (0.02, 0.20), (0.03, 0.165)], (0, -0.55, on_deck(0, -0.9) + 0.03), HULL, 32, "Z"), "mech"))
hull.append(plain(K.box("antenna", (0.018, 0.30, 0.34), (0, -1.5, on_deck(0, -1.5) + 0.12), HULL, (0.35, 0, 0), 0.007, 2, (1, 0.45)), "white"))
hull.append(plain(K.tube("pitot", [(6.95, 0.02), (7.2, 0.016), (7.75, 0.009), (7.76, 0.001)], (0, 0, -0.205), HULL, 12), "mech"))
hull.append(plain(K.sphere("sensor", 0.15, (0, 4.3, -0.42), HULL, (1, 1.2, 0.9)), "dark"))
hull.append(plain(K.box("tailplate", (0.78, 0.12, 0.40), (0, -5.06, 0.085), HULL, bevel=0.05, seg=3), "mech"))
for k, x in enumerate((-0.36, -0.12, 0.12, 0.36)):
    hull.append(plain(K.tube("rcs", [(-5.10, 0.060), (-5.24, 0.072), (-5.24, 0.055), (-5.14, 0.04)], (x * 0.75, 0, 0.14 if k in (0, 3) else 0.02), HULL, 20), "dark"))
for sx in (-1, 1):
    hull.append(plain(K.pipe("deckpipe", [(sx * 0.56, y, on_deck(sx * 0.56, y) + (0.045 if -4.0 < y < -0.6 else -0.05)) for y in (-0.5, -0.7, -1.4, -2.2, -3.0, -3.8, -4.1)], 0.035, HULL), "mech"))
    for y in (-1.0, -2.2, -3.4):
        hull.append(plain(K.box("clamp", (0.13, 0.08, 0.10), (sx * 0.56, y, on_deck(sx * 0.56, y)), HULL, bevel=0.02), "dark"))
    hull.append(plain(K.box("cheek", (0.10, 0.75, 0.20), (sx * 0.52, 2.2, -0.33), HULL, (0, -sx * 0.5, sx * 0.08), 0.04, 3, (0.6, 0.85)), "white"))

# 背中とエンジンのあいだの谷に、むき出しの機器を詰める
import random
rnd = random.Random(12)
for sx in (-1, 1):
    y = -4.1
    while y < 0.1:
        l = rnd.uniform(0.16, 0.42)
        for x in (0.70, 0.84):
            if rnd.random() < 0.78:
                hull.append(plain(K.box("gre", (rnd.uniform(0.07, 0.15), l * rnd.uniform(0.6, 0.95), rnd.uniform(0.08, 0.22)), (sx * x, y + l / 2, 0.40), HULL, bevel=0.014, seg=1), rnd.choice(("mech", "mech", "dark", "white"))))
        y += l + 0.04
    hull.append(plain(K.pipe("hose", [(sx * 0.77, -4.0, 0.50), (sx * 0.70, -3.2, 0.56), (sx * 0.80, -2.3, 0.53), (sx * 0.72, -1.3, 0.56), (sx * 0.80, -0.4, 0.50)], 0.028, HULL, 10), "mech"))
# 腹: 点検用の台、救助用の筒二本、着艦脚の扉
hull.append(plain(K.box("belly", (0.52, 2.6, 0.14), (0, -1.6, -0.50), HULL, bevel=0.05, seg=3, taper=(1.25, 1.06)), "mech"))
for k in range(7):
    hull.append(plain(K.box("bellyrib", (0.42, 0.10, 0.07), (0, -2.7 + 0.36 * k, -0.58), HULL, bevel=0.02), "dark" if k % 2 else "white"))
for sx in (-1, 1):
    x = sx * 0.62
    hull.append(plain(K.tube("can", [(-2.9, 0.02), (-2.86, 0.12), (-2.75, 0.17), (-1.05, 0.17), (-0.92, 0.12), (-0.86, 0.02)], (x, 0, -0.66), HULL, 24), "white"))
    for y in (-2.45, -1.3):
        hull.append(plain(K.tube("canband", [(y - 0.07, 0.165), (y - 0.06, 0.185), (y + 0.06, 0.185), (y + 0.07, 0.165)], (x, 0, -0.66), HULL, 24), "green"))
        hull.append(plain(K.box("canarm", (0.07, 0.12, 0.22), (x, y, -0.48), HULL, bevel=0.015), "mech"))
    hull.append(plain(K.box("chin", (0.05, 0.9, 0.09), (sx * 0.24, 3.5, -0.46), HULL, (0, 0, -sx * 0.05), 0.02, 2), "mech"))
    # 姿勢制御の噴射口（機首）
    for dz in (-0.05, 0.05):
        hull.append(plain(K.tube("rcsn", [(0, 0.045), (sx * 0.035, 0.05), (sx * 0.035, 0.03), (0, 0.025)], (sx * float(fs(5.35)[0]) * 0.97, 5.35 + dz * 1.4, fs(5.35)[3] + dz), HULL, 12, "X"), "dark"))
# ------------------------------------------------------------------ 光る帯と灯り
lit, nav = [], []
for sx in (-1, 1):
    lit.append(K.box("st", (0.010, 0.42, 0.035), (sx * (float(fs(3.05)[0]) + 0.004), 3.05, fs(3.05)[3] + 0.13), STRIP, (0, 0, sx * 0.105), 0.004, 1))
    lit.append(K.box("st", (0.012, 0.75, 0.06), (sx * (NX + 0.476), -2.95, 0.12), STRIP, (0, 0, 0), 0.004, 1))
    lit.append(K.box("st", (0.045, 0.42, 0.012), (sx * (NX + 0.06 + 1.02 * math.sin(math.radians(24)) + 0.055), -4.1, 0.44 + 1.02 * math.cos(math.radians(24))), STRIP, (0, sx * (math.pi / 2 + math.radians(24)), 0), 0.004, 1))
    nav.append(K.sphere("nv", 0.045, (sx * (NX + 0.06 + 1.36 * math.sin(math.radians(24))), -4.35, 0.44 + 1.36 * math.cos(math.radians(24))), NAV, (1, 1.6, 1), 12, 8))
nav.append(K.sphere("nv", 0.05, (0, -2.9, on_deck(0, -2.9) + 0.01), NAV, (1, 1.5, 0.8), 12, 8))
nav.append(K.sphere("nv", 0.05, (0, 0.6, -0.52), NAV, (1, 1.5, 0.8), 12, 8))
# ------------------------------------------------------------------ 機体ごとの追加装備（opt_名前。ほかの機体では隠す）
opt = {}
# Z: 枝豆の耳のような二本の通信翼
z = []
for sx in (-1, 1):
    z.append(plain(K.sphere("ear", 1, (sx * 0.40, -1.05, 1.32), HULL, (0.10, 0.17, 0.44), 24, 16, (0.55, sx * 0.62, 0)), "green"))
    z.append(plain(K.pipe("earstem", [(sx * 0.18, -0.85, 0.95), (sx * 0.26, -0.93, 1.08), (sx * 0.32, -0.98, 1.18)], 0.035, HULL, 10), "mech"))
opt["Z"] = z
# T: 地図係。背中に測位の球と長いアンテナ
t_ = [plain(K.tube("ped", [(1.02, 0.17), (1.22, 0.13), (1.30, 0.20), (1.36, 0.20)], (0, -1.45, 0), HULL, 24, "Z"), "mech"), plain(K.sphere("ball", 0.24, (0, -1.45, 1.50), HULL, (1, 1, 0.95), 28, 18), "white")]
for sx in (-1, 1):
    t_.append(plain(K.pipe("whip", [(sx * 0.32, -2.2, 0.85), (sx * 0.40, -2.6, 1.35), (sx * 0.52, -3.3, 1.95)], 0.012, HULL, 6), "mech"))
opt["T"] = t_
# K: 電子戦。背中に平たい円盤のレーダー
opt["K"] = [plain(K.tube("dish", [(1.42, 0.02), (1.40, 0.45), (1.45, 0.74), (1.50, 0.78), (1.55, 0.72), (1.60, 0.40), (1.61, 0.02)], (0, -1.9, 0), HULL, 48, "Z"), "white"), plain(K.box("dishleg", (0.10, 0.50, 0.55), (0, -1.95, 1.17), HULL, (0.15, 0, 0), 0.03, 2), "mech"), plain(K.tube("dishring", [(1.485, 0.77), (1.49, 0.80), (1.51, 0.80), (1.515, 0.77)], (0, -1.9, 0), HULL, 48, "Z"), "green")]
# I: 肩の大砲と増加装甲
i_ = []
for sx in (-1, 1):
    x = sx * (NX + 0.02)
    i_.append(plain(K.box("gunbox", (0.42, 1.5, 0.30), (x, -0.7, 0.66), HULL, bevel=0.06, seg=3, taper=(0.8, 0.9)), "white"))
    i_.append(plain(K.tube("gunbar", [(0.0, 0.12), (0.5, 0.12), (0.55, 0.085), (2.3, 0.08), (2.32, 0.12), (2.7, 0.115), (2.7, 0.06), (2.4, 0.05)], (x, 0, 0.68), HULL, 20), "mech"))
    i_.append(plain(K.box("armor", (0.10, 1.3, 0.42), (sx * (NX + 0.52), 0.55, 0.0), HULL, (0, 0, -sx * 0.06), 0.03, 2, (0.8, 0.8)), "green"))
opt["I"] = i_
# U: 機首の小翼と、背の高い一枚の尾翼
u_ = [plain(K.box("tall", (0.055, 1.5, 1.35), (0, -3.75, 1.25), HULL, (-0.42, 0, 0), 0.02, 2, (0.8, 0.5)), "green")]
for sx in (-1, 1):
    u_.append(plain(K.box("canard", (1.15, 0.62, 0.045), (sx * 0.98, 3.05, -0.02), HULL, (0, -sx * 0.10, -sx * 0.42), 0.018, 2, (0.98, 0.9)), "green"))
opt["U"] = u_

# ------------------------------------------------------------------ 操縦士（ずんだもん）
HY, HZ, HR = 0.72, 0.88, 0.225
pilot = []
pilot += [K.sphere("head", HR, (0, HY, HZ), SKIN, (1.02, 0.95, 0.90), 40, 24),
          K.tube("neck", [(-0.12, 0.07), (0.1, 0.065)], (0, HY - 0.03, HZ - 0.22), SKIN, 20, "Z")]


def cap(name, r, scale, front, m, wave=0.0, loc=(0, HY, HZ)):
    """髪: 球の一部。front(φ) = 顔側の生え際の高さ（角度）"""
    P = []
    for i in range(17):
        row = []
        for j in range(72):
            a = 2 * math.pi * j / 72                      # a=0 が正面
            lo = front(a)
            t = math.pi / 2 - (math.pi / 2 - lo) * i / 16
            rr = r * (1 + wave * math.cos(9 * a) * (i / 16) ** 2)
            row.append((loc[0] + rr * math.cos(t) * math.sin(a) * scale[0], loc[1] + rr * math.cos(t) * math.cos(a) * scale[1], loc[2] + rr * math.sin(t) * scale[2]))
        P.append(row)
    o = K.grid(name, P, m, sharp=0)
    K.fix_normals(o)
    sol = o.modifiers.new("s", "SOLIDIFY")
    sol.thickness = 0.018
    return o


def fringe(a):
    a = (a + math.pi) % (2 * math.pi) - math.pi
    f = abs(a)
    if f > 1.25:
        return -0.95
    if f > 0.98:
        return -0.62
    return 0.42 - 0.30 * max(0, 1 - f / 0.22) + 0.10 * math.cos(f * 7)      # 真ん中に三角の前髪


pilot.append(cap("hair", HR * 1.09, (1.04, 1.02, 0.98), fringe, HAIR, 0.012))
for sx in (-1, 1):
    pilot.append(K.pipe("lock", [(sx * 0.225, HY + 0.06, HZ + 0.06), (sx * 0.262, HY + 0.05, HZ - 0.08), (sx * 0.235, HY + 0.07, HZ - 0.22)], 0.017, HAIR, 8))
    # 枝豆の耳（さや + 豆）
    pilot.append(K.sphere("ear", 1, (sx * 0.215, HY - 0.02, HZ + 0.215), HAIR, (0.150, 0.075, 0.078), 28, 16, (0, -sx * 0.42, 0)))
    pilot.append(K.sphere("eartip", 1, (sx * 0.345, HY - 0.03, HZ + 0.285), HAIRD, (0.045, 0.035, 0.030), 16, 10, (0, -sx * 0.7, 0)))
    for k in (-1, 0, 1):
        pilot.append(K.sphere("bean", 0.031, (sx * (0.215 + 0.066 * k), HY + 0.043, HZ + 0.215 + 0.030 * k), BEAN, (1, 0.8, 1), 16, 10))
    # 目（顔の曲面にのせた楕円を重ねる）
    ex, ez = sx * 0.088, HZ - 0.015
    ey = HY + HR * 0.95 * math.sqrt(max(0, 1 - (ex / (HR * 1.02)) ** 2 - ((ez - HZ) / (HR * 0.9)) ** 2))
    yaw = -sx * 0.40
    pilot += [K.sphere("lash", 1, (ex, ey - 0.006, ez + 0.006), INK, (0.056, 0.013, 0.070), 24, 12, (0, 0, yaw)),
              K.sphere("white", 1, (ex, ey - 0.002, ez - 0.004), EYEW, (0.050, 0.013, 0.060), 24, 12, (0, 0, yaw)),
              K.sphere("iris", 1, (ex, ey + 0.003, ez - 0.002), EYE, (0.039, 0.012, 0.053), 24, 12, (0, 0, yaw)),
              K.sphere("pupil", 1, (ex, ey + 0.008, ez + 0.006), INK, (0.017, 0.010, 0.026), 16, 10, (0, 0, yaw)),
              K.sphere("shine", 1, (ex - 0.012, ey + 0.013, ez + 0.022), EYEW, (0.010, 0.006, 0.011), 12, 8, (0, 0, yaw))]
    # 肩と腕（操縦桿とスロットルへ）
    pilot.append(K.pipe("arm", [(sx * 0.17, HY - 0.06, HZ - 0.34), (sx * 0.27, HY + 0.12, HZ - 0.52), (sx * 0.12, 1.30, HZ - 0.62)], 0.055, SHIRT, 14))
    pilot.append(K.sphere("hand", 0.05, (sx * 0.05, 1.36, 0.25), SKIN))
    pilot.append(K.pipe("strap", [(sx * 0.10, HY - 0.10, HZ - 0.245), (sx * 0.098, HY + 0.03, HZ - 0.222), (sx * 0.095, HY + 0.092, HZ - 0.36), (sx * 0.09, HY + 0.108, HZ - 0.52), (sx * 0.085, HY + 0.10, HZ - 0.66)], 0.022, SUIT, 10))
    pilot.append(K.sphere("shoulder", 0.078, (sx * 0.17, HY - 0.05, HZ - 0.33), SHIRT))
pilot.append(K.pipe("mouth", [(-0.030, HY + 0.203, HZ - 0.088), (0, HY + 0.203, HZ - 0.104), (0.030, HY + 0.203, HZ - 0.088)], 0.0045, INK, 6))
pilot.append(K.sphere("torso", 1, (0, HY - 0.03, HZ - 0.47), SHIRT, (0.20, 0.14, 0.27)))
pilot.append(K.sphere("hips", 1, (0, HY + 0.0, HZ - 0.76), SUIT, (0.22, 0.20, 0.22)))
pilot.append(K.sphere("headsetR", 1, (0.232, HY, HZ - 0.02), INK, (0.030, 0.058, 0.062)))
pilot.append(K.sphere("headsetL", 1, (-0.232, HY, HZ - 0.02), INK, (0.030, 0.058, 0.062)))
pilot.append(K.pipe("mic", [(0.235, HY + 0.03, HZ - 0.05), (0.21, HY + 0.16, HZ - 0.125), (0.09, HY + 0.235, HZ - 0.115)], 0.007, INK, 6))

# ------------------------------------------------------------------ まとめ・AO・書き出し
bodyR = K.join(right, "sideR")
bodyC = K.join(hull, "bodyC")
wLU = K.copy_mirror(wRU, 0, "wingmesh_LU")
wRD = K.copy_mirror(wRU, 2, "wingmesh_RD")
wLD = K.copy_mirror(wLU, 2, "wingmesh_LD")
bodyL = K.copy_mirror(bodyR, 0, "sideL")
glowL = K.copy_mirror(glowR, 0, "glowL")
below = [o for o in pilot if o.name.split(".")[0] in ("arm", "hand", "strap", "shoulder", "torso", "hips")]
pilotb = K.join(below, "pilot_body")
pilotm = K.join([o for o in pilot if o not in below], "pilot_head")

img = lambda n: bpy.data.images.load(str(TEX / f"fighter_{n}.png"))
orm = bpy.data.images.new("fighter_orm", ATLAS, ATLAS)
rm = K.pixels(img("rm")).copy()
if not NOAO:
    ao = bpy.data.images.new("ao", ATLAS, ATLAS)
    ao.generated_color = (1, 1, 1, 1)
    # 翼は開いた姿勢で遮り合う量が変わるので、弱めに載せる
    for o in (wRD, wLU, wLD, glass, bodyL):
        o.hide_render = o in (glass,)
    pilotm.hide_render = pilotb.hide_render = True
    K.bake_ao([bodyC, bodyR, wRU], ao, 0.9, 256)
    a = K.pixels(ao)[..., 0].copy()
    for n, (x, y, w, h) in CHARTS.items():
        if n.startswith("p_"):
            a[ATLAS - y - h:ATLAS - y, x:x + w] = 0.92
    for d in (1, 2, 3):                                   # 焼いた粒をならす
        a = (a + np.roll(a, d, 0) + np.roll(a, -d, 0) + np.roll(a, d, 1) + np.roll(a, -d, 1)) / 5
    rm[..., 0] = np.clip(a * 1.12, 0, 1)
orm.pixels.foreach_set(rm.ravel())
orm.pack()
for n in list(HULL.node_tree.nodes):
    if n.name == "bake":
        HULL.node_tree.nodes.remove(n)
K.pbr(HULL, img("color"), img("normal"), orm)

# 装甲板: AO を焼いたあとで、同じ曲面から起こして重ねる
fy = lambda y: float(np.interp(y, ys, np.arange(len(ys))))
lateC, lateR, lateW = [], [], []
for y0, y1, a, b in ((-4.35, -3.25, 23, 30), (-3.15, -1.9, 23, 30), (3.35, 4.35, 20.5, 25.5), (3.35, 4.35, 10, 16), (4.45, 5.45, 11, 16.5), (4.45, 5.3, 21.5, 25), (0.1, 1.25, 7, 13.5), (1.35, 3.2, 8, 13), (-4.4, -3.1, 3, 8), (0.0, 1.5, 1, 6)):
    lateC += [plate("fus", fy(y0), fy(y1), a, b), plate("fus", fy(y0), fy(y1), 72 - b, 72 - a)]
lateC += [plate("fus", fy(3.55), fy(4.6), 32, 40, 0.018), plate("fus", fy(4.7), fy(5.7), 32.5, 39.5, 0.016)]
ny = lambda y: float(np.interp(y, np.linspace(-4.6, 1.5, 52), np.arange(52)))
for y0, y1, a, b in ((-3.75, -2.75, 25, 39), (-2.65, -1.75, 25, 31.5), (-2.65, -1.75, 32.5, 39), (-1.65, -0.5, 25, 39), (-0.4, 0.85, 25, 39), (-3.75, -2.4, 11, 22), (-2.3, -1.2, 14, 22), (-1.1, 0.0, 14, 22), (0.1, 0.95, 10, 22), (-2.2, 0.2, 2, 9), (-3.7, -2.4, 2, 9)):
    lateR.append(plate("nac", ny(y0), ny(y1), a, b, 0.02))
wr = lambda s: float(np.interp(s, [q[0] for q in st], np.arange(len(st))))
for s0, s1, a, b in ((0.38, 1.0, 5.5, 9.3), (1.15, 1.7, 4.2, 9.2), (1.3, 1.68, 10.2, 14), (2.45, 2.68, 4.2, 9.2), (3.45, 3.8, 4.2, 9.2), (2.1, 2.55, 10.2, 13.6), (3.42, 3.8, 10.2, 13.6), (0.6, 1.05, 10.2, 14)):
    lateW.append(plate("wing", wr(s0), wr(s1), a, b, 0.014, flip=True, wrap=False))
    lateW.append(plate("wing_in", wr(s0), wr(s1), a, b, 0.012, wrap=False))
plateR = K.join(lateR, "plateR")
plateL = K.copy_mirror(plateR, 0, "plateL")
plateW = K.join(lateW, "plateW")
pw = {"RU": plateW}
pw["LU"] = K.copy_mirror(plateW, 0, "pLU")
pw["RD"] = K.copy_mirror(plateW, 2, "pRD")
pw["LD"] = K.copy_mirror(pw["LU"], 2, "pLD")
wRU, wLU, wRD, wLD = (K.join([w, pw[n]], "wingmesh_" + n) for w, n in ((wRU, "RU"), (wLU, "LU"), (wRD, "RD"), (wLD, "LD")))
# 名前と番号の札（胴体の面に沿わせる）。画像の上半分が名前、下半分が番号
dec = []
for y0, y1, d0, d1, v0, v1 in ((1.86, 2.92, 0.385, 0.555, 0.5, 1.0), (4.02, 5.02, 0.055, 0.235, 0.0, 0.5)):
    c = lambda d: (1 + d) / 4 * 72
    dec.append(plate("fus", fy(y0), fy(y1), c(d0), c(d1), 0.028, DECAL, lambda a, b, v0=v0, v1=v1: (a, v0 + (v1 - v0) * b)))
    dec.append(plate("fus", fy(y0), fy(y1), 72 - c(d1), 72 - c(d0), 0.028, DECAL, lambda a, b, v0=v0, v1=v1: (1 - a, v0 + (v1 - v0) * (1 - b))))

root = K.empty("zundafighter", (0, 0, 0))
main = K.join([bodyC, bodyR, bodyL, plateR, plateL] + lateC, "body")
for k, l in opt.items():
    K.join(l, "opt_" + k).parent = root
for l, n in ((lit, "strips"), (nav, "navs"), (dec, "decals")):
    K.join(l, n).parent = root
for o in (main, roof, glass, hud, pilotm, pilotb, K.join([glowR, glowL], "engine_glow"), K.join(screens, "screens")):
    o.parent = root
for o, n, sx, sz in ((wRU, "RU", 1, 1), (wLU, "LU", -1, 1), (wRD, "RD", 1, -1), (wLD, "LD", -1, -1)):
    piv = K.empty("wing_" + n, (sx * 1.60, 0, 0), root)
    K.apply(o)
    for v in o.data.vertices:
        v.co.x -= sx * 1.60
    o.parent = piv
    K.empty("gun_" + n, (sx * (PX - 1.60), 3.25, sz * PZ), piv)
K.empty("engine_R", (NX, -5.0, NZ), root)
K.empty("engine_L", (-NX, -5.0, NZ), root)
K.empty("eye", (0, HY + 0.10, HZ + 0.03), root)
K.export(OUT)
