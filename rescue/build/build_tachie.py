"""役の立ち絵（表情ごとに 1 枚、口は閉じ）を書き出す。 uv run --project ~/src/tts-base python build/build_tachie.py"""
from pathlib import Path
from PIL import Image
from ttsx.config import CACHE_ROOT, Profile
from ttsx.psd import RigCache
OUT = Path(__file__).resolve().parent.parent / "web/assets/gen/tachie"; OUT.mkdir(parents=True, exist_ok=True)
CAST = {"zundamon": ("zundamon", "normal happy question surprised troubled convinced"), "tsumugi": ("kasukabe_tsumugi", "normal happy troubled"),
        "kiritan": ("tohoku_kiritan", "normal happy deadpan troubled serious"), "metan": ("shikoku_metan", "normal smile troubled surprised"),
        "ankomon": ("ankomon", "normal angry smug flee"), "kobako": ("buibui_kobako", "normal smile proud troubled")}
cache = RigCache(CACHE_ROOT / "rendered")
for who, (pid, faces) in CAST.items():
    p = Profile.load(pid); t = p.tachie
    for f in faces.split():
        sel = dict(p.expression(f, gaze="camera" if "gaze" in t else None)); sel[t["mouth"]["group"]] = t["mouth"]["closed"]
        im = cache.render(p.psd_path, sel)
        if t.get("crop"): im = im.crop(tuple(t["crop"]))
        else: im = im.crop(im.getbbox())
        im = im.resize((round(im.width * 720 / im.height), 720), Image.LANCZOS); im.save(OUT / f"{who}_{f}.webp", quality=88)
    print(who, im.size)
