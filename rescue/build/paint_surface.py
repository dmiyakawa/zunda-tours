"""あんこスター表面のタイル（20m 四方で繰り返す）。色・法線・粗さ/金属。出力: .local/tex/anko_*.png"""
import random
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter

OUT = Path(__file__).resolve().parent.parent / ".local/tex"
N, M = 2048, 20.0
PPM = N / M
r = random.Random(11)
npr = np.random.default_rng(11)


def tn(cell):
    """継ぎ目のないむら"""
    a = gaussian_filter(npr.random((N, N)).astype(np.float32), cell, mode="wrap", truncate=3)
    return (a - a.min()) / (a.max() - a.min())


tone = np.ones((N, N), np.float32)
hue = np.zeros((N, N), np.float32)
kind = np.full((N, N), -1, np.int8)
ht = np.zeros((N, N), np.float32)
rough = np.full((N, N), 0.55, np.float32)
groove = Image.new("L", (N, N), 0)
gd = ImageDraw.Draw(groove)


def split(x, y, w, h, d):
    if d == 0 or (d < 5 and r.random() < 0.20) or min(w, h) < 40:
        t = r.gauss(0, 0.07)
        tone[y:y + h, x:x + w] += t
        rough[y:y + h, x:x + w] += r.uniform(-0.12, 0.12)
        if r.random() < 0.20:
            hue[y:y + h, x:x + w] = r.uniform(0.5, 1)
            kind[y:y + h, x:x + w] = r.randrange(5)
        k = r.random()
        if k < 0.22 and min(w, h) > 60:                       # 一段下がった板
            m = 9
            ht[y + m:y + h - m, x + m:x + w - m] -= 0.05
            tone[y + m:y + h - m, x + m:x + w - m] -= 0.10
        elif k < 0.40 and min(w, h) > 50:                     # 小さな部品の列
            nx, ny = max(2, w // 34), max(1, h // 34)
            for i in range(nx):
                for j in range(ny):
                    if r.random() < 0.6:
                        a, b = x + 10 + i * (w - 20) // nx, y + 10 + j * (h - 20) // ny
                        q, s = max(4, (w - 20) // nx - 8), max(4, (h - 20) // ny - 8)
                        ht[b:b + s, a:a + q] += r.choice((0.03, 0.06, -0.05))
                        tone[b:b + s, a:a + q] += r.uniform(-0.16, 0.10)
        elif k < 0.48:                                        # 放熱の細い溝
            for i in range(x + 8, x + w - 8, 10):
                ht[y + 8:y + h - 8, i:i + 5] -= 0.05
                tone[y + 8:y + h - 8, i:i + 5] -= 0.22
        gd.rectangle((x, y, x + w, y + h), outline=255, width=3 if d < 2 else 4)
        return
    if w > h * r.uniform(0.7, 1.4):
        c = int(w * r.choice((0.3, 0.4, 0.5, 0.6, 0.7)))
        split(x, y, c, h, d - 1); split(x + c, y, w - c, h, d - 1)
    else:
        c = int(h * r.choice((0.3, 0.4, 0.5, 0.6, 0.7)))
        split(x, y, w, c, d - 1); split(x, y + c, w, h - c, d - 1)


split(0, 0, N, N, 8)
g = np.asarray(groove, np.float32) / 255
n1, n2 = tn(60), tn(9)
near = np.clip(gaussian_filter(g, 6, mode="wrap") * 2.5, 0, 1)
tone *= (0.82 + 0.36 * n1) * (1 - 0.25 * near * n1) * (1 - 0.6 * g)
chip = np.clip((near * 0.5 + n2 * 0.9 - 1.0) * 8, 0, 1) * (1 - g)
base = np.array([0.36, 0.335, 0.47], np.float32)              # 青紫がかった灰
ALT = np.array([[0.52, 0.14, 0.28], [0.13, 0.40, 0.48], [0.62, 0.44, 0.16], [0.70, 0.60, 0.58], [0.26, 0.18, 0.46]], np.float32)   # 紅・青緑・金・餅の白・紫
col = np.broadcast_to(base, (N, N, 3)).copy()
for i, a in enumerate(ALT):
    m = (kind == i)[..., None] * hue[..., None]
    col += (a - col) * m * 0.85
col = col * tone[..., None] * (1 - chip[..., None] * 0.6) + chip[..., None] * 0.6 * np.array([0.6, 0.56, 0.55])
ht += -0.03 * gaussian_filter(g, 0.8, mode="wrap") + (n2 - 0.5) * 0.004
ht = gaussian_filter(ht, 0.7, mode="wrap")
dx = (np.roll(ht, -1, 1) - np.roll(ht, 1, 1)) / 2 * PPM
dy = -(np.roll(ht, -1, 0) - np.roll(ht, 1, 0)) / 2 * PPM
nrm = np.dstack([-dx, -dy, np.ones_like(dx)])
nrm /= np.linalg.norm(nrm, axis=2, keepdims=True)
rough = np.clip(rough + (n1 - 0.5) * 0.3 + 0.15 * near, 0.25, 0.95)
metal = np.clip(0.35 + chip * 0.5, 0, 1)
for a, n in ((col, "color"), (nrm * 0.5 + 0.5, "normal"), (np.dstack([np.ones_like(rough), rough, metal]), "orm")):
    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(OUT / f"anko_{n}.png")
print("ok")
