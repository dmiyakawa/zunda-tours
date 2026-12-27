"""casting.yaml で仮採用（pick）になっているモブの顔を web/assets/gen/faces/ に書き出す。"""
# /// script
# dependencies = ["pillow", "pyyaml"]
# ///
from pathlib import Path

import yaml
from PIL import Image

APP = Path(__file__).resolve().parents[1]
OUT = APP / "web/assets/gen/faces"
OUT.mkdir(parents=True, exist_ok=True)
for who, c in yaml.safe_load((APP / "build/casting.yaml").read_text())["faces"].items():
    Image.open(APP / f".local/face_try/{who}_{c['pick']}.png").convert("RGB").resize((416, 512), Image.LANCZOS).save(OUT / f"{who}.webp", quality=88)
    print(who, c["pick"])
