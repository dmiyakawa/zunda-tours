"""ずんだもん機のテクスチャ（色・法線・粗さ/金属）を展開図に描く。AO は Blender 側で焼いて足す。

出力: .local/tex/fighter_{color,normal,rm}.png
4096 で描いて 2048 に縮める。長さは実寸 (m) で指定する。
"""
import random
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter, zoom
from scipy.signal import lfilter

from charts import ATLAS, CHARTS, FUS_Y, WING, NAC_Y, POD_Y, SPINE_Y, PLAIN_PPM

S = 2
A = ATLAS * S
OUT = Path(__file__).resolve().parent.parent / ".local/tex"
FONT = "/mnt/c/Windows/Fonts/BIZ-UDGothicB.ttc"
FONT_EN = "/mnt/c/Windows/Fonts/bahnschrift.ttf"
rnd = random.Random(7)
npr = np.random.default_rng(7)

WHITE = (0.80, 0.81, 0.78)
GREEN = (0.36, 0.60, 0.20)
LIME = (0.62, 0.80, 0.28)
DGREEN = (0.13, 0.27, 0.13)
GREY = (0.42, 0.44, 0.45)
MECH = (0.46, 0.46, 0.47)
DARK = (0.10, 0.105, 0.11)
ORANGE = (0.86, 0.42, 0.10)

color = np.zeros((A, A, 3), np.float32) + 0.5
normal = np.zeros((A, A, 3), np.float32) + (0.5, 0.5, 1.0)
rough = np.zeros((A, A), np.float32) + 0.5
metal = np.zeros((A, A), np.float32)


def noise(h, w, cell, octaves=4):
    """0..1 のなめらかなむら"""
    out = np.zeros((h, w), np.float32)
    amp, tot = 1.0, 0.0
    for _ in range(octaves):
        gh, gw = int(h / cell) + 3, int(w / cell) + 3
        g = npr.random((gh, gw)).astype(np.float32)
        z = zoom(g, (h / (gh - 2), w / (gw - 2)), order=1)[:h, :w]
        out += z * amp
        tot += amp
        amp *= 0.5
        cell = max(cell / 2, 1.5)
    return out / tot


class Chart:
    def __init__(self, name, u, v, base=WHITE, rough=0.52, metal=0.0):
        x, y, w, h = (k * S for k in CHARTS[name])
        self.box = (x, y, w, h)
        self.w, self.h = w, h
        self.u, self.v = u, v                                   # 実寸の範囲
        self.pu, self.pv = w / (u[1] - u[0]), h / (v[1] - v[0])  # 画素/m
        self.col = np.zeros((h, w, 3), np.float32) + base
        self.r = np.zeros((h, w), np.float32) + rough
        self.m = np.zeros((h, w), np.float32) + metal
        self.ht = np.zeros((h, w), np.float32)
        self.gr = Image.new("L", (w, h), 0)
        self.gd = ImageDraw.Draw(self.gr)
        self.rv = Image.new("L", (w, h), 0)
        self.rd = ImageDraw.Draw(self.rv)

    def p(self, u, v):
        return ((u - self.u[0]) * self.pu, self.h - (v - self.v[0]) * self.pv)

    def mask(self, fn, blur=0.0):
        im = Image.new("L", (self.w, self.h), 0)
        fn(ImageDraw.Draw(im))
        a = np.asarray(im, np.float32) / 255
        return gaussian_filter(a, blur) if blur else a

    def poly(self, pts, blur=0.0):
        return self.mask(lambda d: d.polygon([self.p(*q) for q in pts], fill=255), blur)

    def rect(self, u0, v0, u1, v1, blur=0.0):
        return self.poly([(u0, v0), (u1, v0), (u1, v1), (u0, v1)], blur)

    def paint(self, m, c, rough=None, metal=None):
        self.col += (np.asarray(c, np.float32) - self.col) * m[..., None]
        if rough is not None:
            self.r += (rough - self.r) * m
        if metal is not None:
            self.m += (metal - self.m) * m

    def line(self, *pts, w=0.006):
        self.gd.line([self.p(*q) for q in pts], fill=255, width=max(2, round(w * min(self.pu, self.pv))), joint="curve")

    def rivets(self, a, b, step=0.07):
        n = max(2, int(np.hypot(a[0] - b[0], a[1] - b[1]) / step))
        for i in range(n + 1):
            x, y = self.p(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n)
            self.rd.ellipse((x - 2.2, y - 2.2, x + 2.2, y + 2.2), fill=255)

    def hatch(self, u0, v0, u1, v1, tone=0.0, screws=True):
        """点検口: 溝で囲み、少しだけ色を変え、四隅にねじ"""
        self.line((u0, v0), (u1, v0), (u1, v1), (u0, v1), (u0, v0))
        if tone:
            self.col *= 1 + tone * self.rect(u0, v0, u1, v1)[..., None]
        if screws:
            for uu in (u0 + 0.03, u1 - 0.03):
                for vv in (v0 + 0.03, v1 - 0.03):
                    x, y = self.p(uu, vv)
                    self.rd.ellipse((x - 3, y - 3, x + 3, y + 3), fill=255)

    def vent(self, u0, v0, u1, v1, n=6):
        """ルーバー: 斜めの羽根が並ぶ"""
        m = self.rect(u0, v0, u1, v1)
        x = (np.arange(self.w) / self.pu + self.u[0] - u0) / (u1 - u0) * n
        saw = (x % 1.0).astype(np.float32)[None, :]
        self.ht += m * (saw - 1.0) * 0.022
        self.paint(m * (0.35 + 0.65 * (1 - saw)), DARK, 0.6, 0.3)
        self.line((u0, v0), (u1, v0), (u1, v1), (u0, v1), (u0, v0))

    def text(self, s, u, v, size, c, font=FONT_EN, rot=0, alpha=0.9):
        f = ImageFont.truetype(font, max(8, round(size * self.pv)))
        b = f.getbbox(s)
        im = Image.new("L", (b[2] - b[0] + 8, b[3] - b[1] + 8), 0)
        ImageDraw.Draw(im).text((4 - b[0], 4 - b[1]), s, font=f, fill=255)
        im = im.resize((max(1, round(im.width * self.pu / self.pv)), im.height), Image.LANCZOS)
        if rot:
            im = im.rotate(rot, expand=True)
        full = Image.new("L", (self.w, self.h), 0)
        x, y = self.p(u, v)
        full.paste(im, (round(x - im.width / 2), round(y - im.height / 2)))
        self.paint(np.asarray(full, np.float32) / 255 * alpha, c, 0.5)

    def emblem(self, u, v, r, rot=0.0):
        """枝豆の部隊章: 丸の中にさやと豆三つ"""
        def ell(d, cu, cv, a, b, ang=0.0):
            pts = []
            for i in range(48):
                t = i / 48 * 2 * np.pi
                x, y = a * np.cos(t), b * np.sin(t)
                pts.append(self.p(cu + x * np.cos(ang) - y * np.sin(ang), cv + x * np.sin(ang) + y * np.cos(ang)))
            d.polygon(pts, fill=255)
        self.paint(self.mask(lambda d: ell(d, u, v, r, r)), DGREEN, 0.45)
        self.paint(self.mask(lambda d: ell(d, u, v, r * 0.9, r * 0.9)), (0.86, 0.86, 0.80), 0.45)
        a = 0.6 + rot
        self.paint(self.mask(lambda d: ell(d, u, v, r * 0.8, r * 0.33, a)), GREEN, 0.45)
        for k in (-0.46, 0, 0.46):
            self.paint(self.mask(lambda d: ell(d, u + r * k * np.cos(a), v + r * k * np.sin(a), r * 0.2, r * 0.2)), LIME, 0.45)

    def panels(self, us, vs, jitter=0.06, skip=0.18, rivet=0.35):
        """パネル割り。us, vs は境目の実寸。ところどころ境目を抜いて単調さを避ける"""
        for i in range(len(us) - 1):
            for j in range(len(vs) - 1):
                t = rnd.uniform(-jitter, jitter)
                x0, y1 = self.p(us[i], vs[j])
                x1, y0 = self.p(us[i + 1], vs[j + 1])
                self.col[int(max(y0, 0)):int(y1), int(max(x0, 0)):int(x1)] *= 1 + t
                self.r[int(max(y0, 0)):int(y1), int(max(x0, 0)):int(x1)] += rnd.uniform(-0.12, 0.10)
                if i and rnd.random() > skip:
                    self.line((us[i], vs[j]), (us[i], vs[j + 1]))
                    if rnd.random() < rivet:
                        self.rivets((us[i] + 0.035, vs[j] + 0.03), (us[i] + 0.035, vs[j + 1] - 0.03))
                if j and rnd.random() > skip:
                    self.line((us[i], vs[j]), (us[i + 1], vs[j]))

    def detail(self, dens=5.0):
        """小さな点検口・ねじの列・注意書き・当て板をまばらに散らす（寄ったときの情報量）"""
        U, V = self.w / self.pu, self.h / self.pv
        for _ in range(int(U * V * dens)):
            u, v, k = self.u[0] + rnd.random() * U, self.v[0] + rnd.random() * V, rnd.random()
            a, b = rnd.uniform(0.05, 0.22), rnd.uniform(0.04, 0.12)
            if k < 0.30:
                self.line((u, v), (u + a, v), (u + a, v + b), (u, v + b), (u, v), w=0.004)
                self.col *= 1 + rnd.uniform(-0.10, 0.08) * self.rect(u, v, u + a, v + b)[..., None]
            elif k < 0.48:
                self.rivets((u, v), (u + a * 1.8, v), 0.035)
            elif k < 0.62:
                self.line((u, v), (u + a * 2.4, v), w=0.004)
            elif k < 0.74:                                        # 小さな丸いふた
                x, y = self.p(u, v)
                r = 0.028 * min(self.pu, self.pv)
                self.gd.ellipse((x - r, y - r, x + r, y + r), outline=255, width=2)
            elif k < 0.86:                                        # 読めない大きさの注意書き
                for i in range(rnd.randint(2, 4)):
                    self.paint(self.rect(u, v - i * 0.022, u + a * rnd.uniform(0.5, 1), v - i * 0.022 + 0.009) * 0.75, DARK)
            elif k < 0.93:
                self.paint(self.rect(u, v, u + a * 0.7, v + b * 0.5) * 0.8, ORANGE if rnd.random() < 0.35 else GREY, 0.5)
            else:                                                 # 色の違う当て板
                self.col *= 1 + rnd.uniform(-0.16, -0.05) * self.rect(u, v, u + a * 1.6, v + b * 2)[..., None]

    def hazard(self, u0, v0, u1, v1, n=8):
        """斜めの縞"""
        m = self.rect(u0, v0, u1, v1)
        uu = (np.arange(self.w) / self.pu + self.u[0] - u0)[None, :]
        vv = ((self.h - np.arange(self.h)) / self.pv + self.v[0] - v0)[:, None]
        s = (((uu + vv) / (max(u1 - u0, v1 - v0) / n)) % 1.0 < 0.5).astype(np.float32)
        self.paint(m, (0.80, 0.62, 0.10), 0.5)
        self.paint(m * s, DARK, 0.5)

    def finish(self, wear=1.0, streak=1.0, flow=1, dens=5.0):
        """溝・リベットを凹凸にし、使用感を足して、全体の画像に書き込む"""
        self.detail(dens)
        g = np.asarray(self.gr, np.float32) / 255
        rv = np.asarray(self.rv, np.float32) / 255
        near = np.clip(gaussian_filter(g, 5) * 3.0, 0, 1)
        n1, n2 = noise(self.h, self.w, 160), noise(self.h, self.w, 26, 3)
        # 溝のきわの塗装はがれ（むらの濃いところだけ）
        chip = np.clip((near * 0.55 + n2 * 0.75 + n1 * 0.35 - 1.02) * 9, 0, 1) * (1 - g) * wear
        self.paint(chip * 0.8, (0.50, 0.51, 0.52), 0.35, 0.85)
        # 溝のまわりの汚れと、気流に沿って後ろへ伸びる筋
        self.col *= (1 - 0.16 * near * (0.4 + n1))[..., None]
        src = np.clip(g * (n2 > 0.55), 0, 1)
        q = np.exp(-1 / 70.0).astype(np.float32)                         # 指数で減る尾（IIR なので速い）
        st = lfilter([1.0], [1.0, -q], src[:, ::-1] if flow > 0 else src, axis=1).astype(np.float32)
        st = gaussian_filter(st[:, ::-1] if flow > 0 else st, (1.2, 0)) / 14
        self.col *= (1 - np.clip(st, 0, 1) * 0.22 * streak)[..., None]
        self.col *= (0.76 + 0.36 * n1 + 0.06 * n2)[..., None]
        self.r += (n1 - 0.5) * 0.16 + (n2 - 0.5) * 0.10 + 0.1 * near
        # 溝そのもの
        self.col *= (1 - 0.6 * g)[..., None]
        self.r += 0.2 * g
        self.col *= (1 - 0.35 * rv)[..., None]
        ht = self.ht - 0.007 * gaussian_filter(g, 0.8) - 0.003 * gaussian_filter(rv, 0.7) + (n2 - 0.5) * 0.0006
        dx = np.gradient(ht, axis=1) * self.pu
        dy = -np.gradient(ht, axis=0) * self.pv
        nrm = np.dstack([-dx, -dy, np.ones_like(dx)])
        nrm /= np.linalg.norm(nrm, axis=2, keepdims=True)
        x, y, w, h = self.box
        color[y:y + h, x:x + w] = np.clip(self.col, 0, 1)
        normal[y:y + h, x:x + w] = nrm * 0.5 + 0.5
        rough[y:y + h, x:x + w] = np.clip(self.r, 0.12, 0.95)
        metal[y:y + h, x:x + w] = np.clip(self.m, 0, 1)


def fuselage():
    P = 4.0                                      # 周長の代表値。v は 0..P（0=下, P/4=右, P/2=上, 3P/4=左）
    c = Chart("fus", FUS_Y, (0, P))
    R, T, L = P / 4, P / 2, 3 * P / 4
    # 塗り分け: 下面は灰色、機首と側面に緑の帯
    for a, b in ((0, 0.62), (P - 0.62, P)):
        c.paint(c.rect(-5, a, 7.2, b), GREY, 0.5)
    for sgn, s0 in ((1, R), (-1, L)):
        q = lambda u, d: (u, s0 + sgn * d)
        c.paint(c.poly([q(-4.7, -0.12), q(1.2, -0.12), q(4.6, 0.02), q(7.15, 0.10), q(7.15, 0.34), q(4.4, 0.26), q(1.0, 0.26), q(-4.7, 0.26)]), GREEN, 0.38)
        c.paint(c.poly([q(-4.7, 0.31), q(1.0, 0.31), q(4.4, 0.31), q(6.0, 0.35), q(6.0, 0.39), q(4.4, 0.36), q(1.0, 0.36), q(-4.7, 0.36)]), LIME, 0.38)
    c.paint(c.rect(6.35, 0, 7.2, P), DGREEN, 0.45)                       # 機首の先（レドーム）
    c.paint(c.rect(6.30, 0, 6.35, P), LIME, 0.45)
    c.paint(c.poly([(3.35, T - 0.42), (6.2, T - 0.5), (6.2, T + 0.5), (3.35, T + 0.42)]), DGREEN, 0.8)   # 反射よけのつや消し
    us = [-4.7, -4.1, -3.3, -2.6, -1.7, -0.9, 0.0, 0.8, 1.7, 2.6, 3.35, 4.1, 4.9, 5.6, 6.3, 7.15]
    vs = [0, 0.33, 0.62, R - 0.12, R + 0.26, R + 0.62, T, L - 0.62, L - 0.26, L + 0.12, P - 0.62, P - 0.33, P]
    c.panels(us, vs)
    for u in (-4.1, -1.7, 3.35, 6.3):
        c.line((u, 0), (u, P), w=0.02)
    for sgn, s0, rot in ((1, R, 0), (-1, L, 180)):
        q = lambda u, d: (u, s0 + sgn * d)
        def h(u0, d0, u1, d1, **k):
            a, b = q(u0, d0), q(u1, d1)
            c.hatch(u0, min(a[1], b[1]), u1, max(a[1], b[1]), **k)
        h(3.6, -0.34, 4.0, -0.16, tone=-0.08)
        h(4.3, -0.30, 4.55, -0.14, tone=0.05)
        h(5.0, 0.42, 5.4, 0.56, tone=-0.1)
        h(2.0, -0.42, 2.5, -0.18, tone=-0.06)
        a, b = q(2.75, -0.36), q(3.2, -0.2)
        c.vent(2.75, min(a[1], b[1]), 3.2, max(a[1], b[1]), 7)
        c.text("RESCUE", *q(2.15, 0.07), 0.22, (0.92, 0.93, 0.88), rot=rot)
        c.text("枝豆燃料 注入口", *q(3.8, -0.42), 0.06, DARK, FONT, rot)
        c.emblem(*q(3.35, 0.10), 0.16, 0 if sgn > 0 else np.pi)
        tri = c.poly([q(1.72, 0.40), q(1.90, 0.40), q(1.81, 0.55)])
        c.paint(tri, ORANGE, 0.5)
    c.finish()


def wing(name, outer):
    c = Chart(name, (0, WING["span"]), (WING["y_te"], WING["y_le"]), base=WHITE if outer else (0.62, 0.64, 0.62))
    te, sp = WING["y_te"], WING["span"]
    # 前縁の線: 付け根 0.7 → 折れ点 (1.1, -0.55) → 翼端 (4.3, -1.75)
    le = lambda s: 0.7 - 1.25 * s / 1.1 if s < 1.1 else -0.55 - 1.2 * (s - 1.1) / 3.2
    tr = lambda s: -2.7 - 0.25 * s / 4.3
    if outer:
        band = [(2.75, -4), (3.35, -4), (3.35, 1), (2.75, 1)]
        c.paint(c.poly(band), GREEN, 0.38)
        c.paint(c.rect(3.42, -4, 3.50, 1), LIME, 0.38)
        c.paint(c.rect(2.60, -4, 2.68, 1), LIME, 0.38)
        c.paint(c.poly([(0, 0.8), (1.1, -0.45), (4.3, -1.65), (4.3, -1.95), (1.1, -0.82), (0, 0.32)]), GREEN, 0.38)
        c.emblem(1.75, -1.62, 0.36)
    else:
        c.paint(c.poly([(0, 0.8), (1.1, -0.45), (4.3, -1.65), (4.3, -1.9), (1.1, -0.75), (0, 0.4)]), DGREEN, 0.45)
    us = [0, 0.55, 1.1, 1.75, 2.4, 2.71, 3.38, 3.85, sp]
    for i, u in enumerate(us[1:-1]):
        c.line((u, tr(u) + 0.55), (u, le(u) - 0.12))
        if i % 2:
            c.rivets((u + 0.04, tr(u) + 0.6), (u + 0.04, le(u) - 0.2))
    ss = np.linspace(0, sp, 20)
    c.line(*[(s, le(s) - 0.17) for s in ss])                             # 前縁の別部材
    c.line(*[(s, (le(s) + tr(s)) / 2 + 0.1) for s in ss])                # 桁
    c.rivets((0.1, (le(0.1) + tr(0.1)) / 2 + 0.14), (sp, (le(sp) + tr(sp)) / 2 + 0.14), 0.09)
    # 動翼: 太い溝
    c.line(*[(s, tr(s) + 0.55) for s in np.linspace(0.3, 3.85, 12)], w=0.03)
    for s in (0.3, 2.05, 2.10, 3.85):
        c.line((s, tr(s) - 0.2), (s, tr(s) + 0.55), w=0.03)
    for i in range(len(us) - 1):
        c.col *= 1 + rnd.uniform(-0.03, 0.03) * c.rect(us[i], -4, us[i + 1], 1)[..., None]
    c.hatch(0.65, -1.35, 1.0, -1.05, -0.08)
    if outer:
        c.hazard(3.90, -2.35, 4.20, -2.27, 7)
        c.text("NO STEP", 0.75, -2.0, 0.07, DARK, rot=90)
        c.text("RESCUE", 3.05, -1.95, 0.20, (0.92, 0.93, 0.88), rot=90)
    c.hatch(2.5, -1.6, 2.68, -1.35, -0.1) if not outer else None
    c.hatch(3.5, -2.1, 3.78, -1.9, 0.06)
    c.vent(0.12, -2.0, 0.48, -1.55, 6)
    if not outer:
        c.vent(1.25, -1.9, 1.65, -1.5, 8)
    # 気流は翼弦方向なので、筋は弱めに
    c.finish(streak=0.25)


def fin():
    c = Chart("fin", (0, 1.35), (-4.9, -2.4))
    c.paint(c.rect(0.95, -5, 1.4, -2), GREEN, 0.38)
    c.paint(c.rect(0.86, -5, 0.92, -2), LIME, 0.38)
    c.line((0.1, -4.35), (1.3, -4.6), w=0.025)
    c.line((0.0, -3.2), (1.35, -4.05))
    for u in (0.45, 0.89):
        c.line((u, -5), (u, -2.4))
        c.rivets((u + 0.04, -4.3), (u + 0.04, -3.2))
    c.finish(streak=0.3)


def nacelle():
    P = 3.2
    c = Chart("nac", NAC_Y, (0, P))
    c.paint(c.rect(-5, 0, 2, 0.45), GREY, 0.5)
    c.paint(c.rect(-5, P - 0.45, 2, P), GREY, 0.5)
    c.paint(c.rect(1.12, 0, 1.6, P), DGREEN, 0.4)
    c.paint(c.rect(1.05, 0, 1.12, P), LIME, 0.4)
    c.paint(c.rect(-4.7, 0, -3.95, P), MECH, 0.30, 1.0)                 # 後端は素の金属
    c.paint(c.rect(-4.7, 0, -4.35, P, 14) * 0.7, (0.34, 0.27, 0.36), 0.35)      # 焼け色
    c.paint(c.rect(-4.38, 0, -4.12, P, 14) * 0.6, (0.50, 0.38, 0.24), 0.32)
    burn = np.clip(1 - (np.arange(c.w) / c.pu) / 1.1, 0, 1).astype(np.float32)[None, :] * (0.5 + noise(c.h, c.w, 60))
    c.panels([-4.6, -3.95, -3.2, -2.4, -1.6, -0.8, 0.0, 0.6, 1.08, 1.5], [0, 0.45, 0.8, 1.2, 1.6, 2.0, 2.4, 2.75, P])
    c.line((-3.95, 0), (-3.95, P), w=0.025)
    for v in np.arange(0.1, P, 0.2):
        c.line((-4.6, v), (-3.95, v), w=0.018)
    c.vent(-2.3, 1.68, -1.7, 1.94, 9)
    c.hazard(0.90, 0.55, 1.00, 1.30, 7)
    c.hazard(0.90, 1.95, 1.00, 2.65, 7)
    c.vent(-0.7, 0.86, -0.1, 1.12, 9)
    c.vent(-3.1, 0.86, -2.5, 1.12, 9)
    c.hatch(-1.5, 0.88, -1.0, 1.14, -0.08)
    c.hatch(-1.45, 1.7, -0.9, 1.94, 0.05)
    c.hatch(0.05, 1.68, 0.5, 1.92, -0.06)
    c.col *= (1 - 0.6 * np.clip(burn, 0, 1))[..., None]
    c.finish()


def pod():
    P = 1.6
    c = Chart("pod", POD_Y, (0, P), base=(0.30, 0.50, 0.18), rough=0.34)
    c.paint(c.rect(-3.4, 0, -2.75, P), MECH, 0.42, 0.8)
    c.paint(c.rect(0.55, 0, 0.9, P), MECH, 0.42, 0.8)
    for u in (-2.72, 0.50):
        c.paint(c.rect(u, 0, u + 0.05, P), LIME, 0.4)
    for v in (0.0, P / 2, P):                                            # さやの合わせ目
        c.paint(c.rect(-2.7, v - 0.035, 0.5, v + 0.035), DGREEN, 0.45)
        c.line((-2.7, v), (0.5, v), w=0.02)
    for u in (-2.75, -1.65, -0.6, 0.55):
        c.line((u, 0), (u, P), w=0.018)
        c.rivets((u + 0.05, 0.05), (u + 0.05, P - 0.05), 0.08)
    c.hatch(-1.4, 0.28, -1.0, 0.5, -0.1)
    c.hatch(-0.4, 1.05, 0.0, 1.3, -0.1)
    c.finish()


def spine():
    P = 1.8
    c = Chart("spine", SPINE_Y, (0, P))
    c.paint(c.rect(-5, P / 2 - 0.12, 0.4, P / 2 + 0.12), GREEN, 0.38)
    c.paint(c.rect(-5, P / 2 - 0.19, 0.4, P / 2 - 0.15), LIME, 0.38)
    c.paint(c.rect(-5, P / 2 + 0.15, 0.4, P / 2 + 0.19), LIME, 0.38)
    c.panels([-4.6, -3.7, -2.9, -2.0, -1.2, -0.4, 0.35], [0, 0.35, P / 2 - 0.22, P / 2 + 0.22, P - 0.35, P])
    for u in (-3.6, -1.9):
        c.vent(u, 0.42, u + 0.5, 0.62, 8)
        c.vent(u, P - 0.62, u + 0.5, P - 0.42, 8)
    c.hatch(-1.0, P / 2 - 0.09, -0.6, P / 2 + 0.09, -0.08)
    c.finish()


def plain():
    for n, col, r, m in (("p_white", WHITE, 0.42, 0), ("p_mech", MECH, 0.30, 1.0), ("p_green", GREEN, 0.4, 0), ("p_dark", DARK, 0.65, 0.1)):
        w, h = CHARTS[n][2] / PLAIN_PPM, CHARTS[n][3] / PLAIN_PPM
        c = Chart(n, (0, w), (0, h), base=col, rough=r, metal=m)
        c.finish(wear=0.6 if n != "p_dark" else 0, dens=0)


def save(a, name):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))
    (im.resize((ATLAS, ATLAS), Image.LANCZOS) if name.endswith("_rm.png") else im).save(OUT / name)   # 色と凹凸は 4096、粗さと金属は 2048


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    fuselage(); wing("wt", True); wing("wb", False); fin(); nacelle(); pod(); spine(); plain()
    save(color, "fighter_color.png")
    save(normal, "fighter_normal.png")
    save(np.dstack([np.ones_like(rough), rough, metal]), "fighter_rm.png")
    print("ok")
