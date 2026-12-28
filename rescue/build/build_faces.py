"""casting.yaml で仮採用（pick）になっているモブの顔を web/assets/gen/faces/ に書き出す。"""
# /// script
# dependencies = ["pillow", "pyyaml"]
# ///
from pathlib import Path

import yaml
from PIL import Image, ImageDraw, ImageFilter

APP = Path(__file__).resolve().parents[1]
OUT = APP / "web/assets/gen/faces"
OUT.mkdir(parents=True, exist_ok=True)
for who, c in yaml.safe_load((APP / "build/casting.yaml").read_text())["faces"].items():
    Image.open(APP / f".local/face_try/{who}_{c['pick']}.png").convert("RGB").resize((416, 512), Image.LANCZOS).save(OUT / f"{who}.webp", quality=88)
    base = {}
    for f, n in c.get("express", {}).items():   # 表情差分（face_express.py の候補から選んだ番号）
        base[f] = im = Image.open(APP / f".local/face_express/{who}_{n if isinstance(n, str) else f'{f}_{n}'}.png").convert("RGB").resize((416, 512), Image.LANCZOS)
        for src, x, y, r in c.get("patch", {}).get(f, []):   # 描き直しで消えた小物（ばんそうこう）を、別の表情の同じ場所から移す
            m = Image.new("L", im.size); ImageDraw.Draw(m).ellipse((x - r, y - r, x + r, y + r), fill=255); im.paste(base[src], (0, 0), m.filter(ImageFilter.GaussianBlur(1.5)))
        im.save(OUT / f"{who}_{f}.webp", quality=88)
    print(who, c["pick"])
