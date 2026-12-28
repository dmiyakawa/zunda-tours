"""役の立ち絵を書き出す（<役>_<表情>.webp が口を閉じた絵、_half _open が口の形）。 uv run --project ~/src/tts-base python build/build_tachie.py"""
from pathlib import Path
from PIL import Image
from ttsx.config import CACHE_ROOT, Profile
from ttsx.psd import RigCache
OUT = Path(__file__).resolve().parent.parent / "web/assets/gen/tachie"; OUT.mkdir(parents=True, exist_ok=True)
CAST = {"zundamon": ("zundamon", "normal happy question surprised troubled convinced"), "tsumugi": ("kasukabe_tsumugi", "normal happy troubled"),
        "kiritan": ("tohoku_kiritan", "normal happy deadpan troubled serious"), "metan": ("shikoku_metan", "normal smile troubled surprised"),
        "ankomon": ("ankomon", "normal angry smug flee"), "kobako": ("buibui_kobako", "normal smile proud troubled")}
# この作品だけの表情。閉じた口まで笑わない顔（くじける、はっとする）。[部品の選び方, 閉じ・半開き・開きの口]
EXTRA = {"zundamon": {"despair": ({"眉": "困り眉", "枝豆": "枝豆萎え", "目": "基本目"}, ("Δ", "お", "んえー")), "gasp": ({"眉": "上がり眉", "枝豆": "枝豆立ち", "目": "基本目2"}, ("お", "ほう", "うわー"))}}
cache = RigCache(CACHE_ROOT / "rendered")
for who, (pid, faces) in CAST.items():
    p = Profile.load(pid); t = p.tachie
    for f in faces.split():
        box = t.get("crop")
        for mouth in ("closed", "half", "open"):
            sel = dict(p.expression(f, gaze="camera" if "gaze" in t else None)); sel[t["mouth"]["group"]] = t["mouth"][mouth]
            im = cache.render(p.psd_path, sel); box = box or im.getbbox(); im = im.crop(tuple(box))
            im = im.resize((round(im.width * 720 / im.height), 720), Image.LANCZOS)
            im.save(OUT / (f"{who}_{f}.webp" if mouth == "closed" else f"{who}_{f}_{mouth}.webp"), quality=88)
    for f, (sel0, ms) in EXTRA.get(who, {}).items():
        for mouth, m in zip(("closed", "half", "open"), ms):
            im = cache.render(p.psd_path, {**p.expression("normal", gaze="camera"), **sel0, t["mouth"]["group"]: m}).crop(tuple(t["crop"])); im = im.resize((round(im.width * 720 / im.height), 720), Image.LANCZOS)
            im.save(OUT / (f"{who}_{f}.webp" if mouth == "closed" else f"{who}_{f}_{mouth}.webp"), quality=88)
    print(who, im.size)
