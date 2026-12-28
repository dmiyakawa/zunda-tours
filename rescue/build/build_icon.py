"""アプリのアイコン（ずんだもんの顔）を web/assets/gen/icon/ に書き出す。 uv run --with pillow --with numpy python build/build_icon.py"""
from pathlib import Path
import numpy as np
from PIL import Image
G = Path(__file__).resolve().parent.parent / "web/assets/gen"; (G / "icon").mkdir(parents=True, exist_ok=True)
im = Image.open(G / "tachie/zundamon_happy.webp").convert("RGBA"); s = 0.40 * im.height; x, y = 0.37 * im.width, 0.27 * im.height
face = im.crop([round(v) for v in (x - s / 2, y - s / 2, x + s / 2, y + s / 2)])
for n in (32, 180, 192):
    yy, xx = np.mgrid[0:n, 0:n] / (n - 1) - 0.5; g = np.clip(1 - np.hypot(xx, yy) / 0.62, 0, 1) ** 1.5
    bg = Image.fromarray(np.stack([6 + 40 * g, 20 + 110 * g, 10 + 30 * g, 0 * g + 255], -1).astype(np.uint8), "RGBA"); bg.alpha_composite(face.resize((n, n), Image.LANCZOS)); bg.convert("RGB").save(G / f"icon/icon-{n}.png", optimize=True)
