"""モブの表情差分を作る。仮採用の顔（casting.yaml）の、顔の中だけを描き直し、髪・服・線は元の絵のまま残す。
ComfyUI（8199）を起動してから: uv run build/face_express.py [役_表情 ...]   出力: .local/face_express/<役>_<表情>_<番号>.png と一覧 sheet_<役>.jpg"""
# /// script
# dependencies = ["pillow", "pyyaml"]
# ///
import io, json, sys, time, urllib.parse, urllib.request
from pathlib import Path

import yaml
from PIL import Image, ImageDraw, ImageFilter

from face_try import API, P, STYLE, STYLE3   # noqa

APP = Path(__file__).resolve().parents[1]
OUT = APP / ".local/face_express"; OUT.mkdir(parents=True, exist_ok=True)
CAST = yaml.safe_load((APP / "build/casting.yaml").read_text())["faces"]
# 顔の範囲（楕円。832x1024 の座標）。hand: 顔に添えた手まで含めた広い範囲
BOX = {"mobiwa": (268, 190, 612, 545), "mobuse": (292, 170, 560, 468), "taiman": (185, 235, 625, 690)}
WHO = {"mobiwa": "A huge macho soldier in his forties, strong square jaw with stubble, tanned skin, short spiky dark red hair, thick eyebrows, small round bandage on the cheek, olive green pilot suit with an orange scarf.",
       "mobuse": "A tall elegant man in his twenties, long platinum blond hair, violet eyes with long lashes, white officer pilot suit with blue trim and a wine-red scarf.",
       "taiman": "An ordinary man with short black hair, big black oval eyes, wearing a plain grey security patrol uniform and a headset microphone."}
FACE = {
    "mobiwa": {
        "laugh": "He is roaring with hearty laughter, eyes squeezed shut into happy upward arcs, huge wide-open laughing mouth showing upper teeth and tongue.",
        "shout": "He is yelling a fierce battle cry with a thrilled look, eyes wide and blazing, eyebrows slanted down, big wide-open shouting mouth with teeth.",
        "rage": "He is furious with rage, teeth clenched and bared in a snarl, deep angry wrinkles between the eyebrows, eyes glaring with tiny pupils, an anger vein on the temple.",
        "shock": "He is shocked and panicking, eyes wide open with tiny shrunken pupils, eyebrows raised high, jaw dropped with open mouth, cold sweat drops running down the face.",
        "pain": "He is in severe pain, one eye squeezed shut, the other eye narrowed, eyebrows twisted, teeth tightly clenched in a grimace, sweat drops on the face."},
    "mobuse": {
        "cool": "He is deadly serious and focused, narrowed sharp cold eyes looking straight ahead, eyebrows lowered, mouth closed in a thin line.",
        "wink": "He is winking playfully, one eye closed, the other eye half-lidded, charming smirk with slightly open mouth.",
        "gentle": "He smiles very gently and warmly, both eyes softly closed in calm arcs, eyebrows relaxed, small kind smile.",
        "pain": "He is wounded and in pain but forcing a crooked smile, one eye squeezed shut, eyebrows knitted upward, clenched teeth visible, sweat drops running down the cheek."},
    "taiman": {
        "panic": "He is panicking badly, eyes wide open as white circles with tiny black pupils, eyebrows raised high in distress, huge wide-open screaming mouth, many cold sweat drops flying off the face.",
        "ghast": "He is stunned and pale, eyes wide open with small pupils, eyebrows raised, mouth agape, a blue shade over the forehead and sweat drops."},
}


def ask(r):   # 生成中は応答が遅れることがあるので、少し待って聞き直す
    for _ in range(20):
        try: return urllib.request.urlopen(r, timeout=30).read()
        except OSError: time.sleep(3)
    raise SystemExit("ComfyUI が応答しない")


def upload(im, name):
    b = io.BytesIO(); im.save(b, "PNG"); B = "----zr"
    body = (f'--{B}\r\nContent-Disposition: form-data; name="overwrite"\r\n\r\ntrue\r\n--{B}\r\nContent-Disposition: form-data; name="image"; filename="{name}"\r\nContent-Type: image/png\r\n\r\n').encode() + b.getvalue() + f"\r\n--{B}--\r\n".encode()
    r = urllib.request.Request(API + "/upload/image", body, {"Content-Type": f"multipart/form-data; boundary={B}"}); return json.loads(ask(r))["name"]


def wf(img, mask, text, seed, den, name):
    n = lambda t, **i: {"class_type": t, "inputs": i}
    return {"1": n("UNETLoader", unet_name="z_image_turbo_bf16.safetensors", weight_dtype="fp8_e4m3fn"), "2": n("CLIPLoader", clip_name="qwen_3_4b.safetensors", type="lumina2", device="default"), "3": n("VAELoader", vae_name="ae.safetensors"),
            "4": n("ModelSamplingAuraFlow", model=["1", 0], shift=3.0), "5": n("CLIPTextEncode", clip=["2", 0], text=text), "6": n("ConditioningZeroOut", conditioning=["5", 0]),
            "a": n("LoadImage", image=img), "b": n("LoadImageMask", image=mask, channel="red"), "c": n("VAEEncode", pixels=["a", 0], vae=["3", 0]), "7": n("SetLatentNoiseMask", samples=["c", 0], mask=["b", 0]),
            "8": n("KSampler", model=["4", 0], positive=["5", 0], negative=["6", 0], latent_image=["7", 0], seed=seed, steps=8, cfg=1.0, sampler_name="res_multistep", scheduler="simple", denoise=den),
            "9": n("VAEDecode", samples=["8", 0], vae=["3", 0]), "10": n("SaveImage", images=["9", 0], filename_prefix=name)}


if __name__ == "__main__":
    only = sys.argv[1:]; jobs = {}; base = {}; masks = {}
    for who, fs in FACE.items():
        base[who] = Image.open(APP / f".local/face_try/{who}_{CAST[who]['pick']}.png").convert("RGB")
        m = Image.new("L", base[who].size, 0); ImageDraw.Draw(m).ellipse(BOX[who], fill=255); masks[who] = m
        a, b = upload(base[who], f"zr_{who}.png"), upload(m.convert("RGB"), f"zr_{who}_m.png")
        for f, t in fs.items():
            if only and f"{who}_{f}" not in only: continue
            for i, (s, d) in enumerate([(1, 0.85), (2, 0.92), (3, 1.0)]):
                r = urllib.request.Request(API + "/prompt", json.dumps({"prompt": wf(a, b, (STYLE if who == "taiman" else STYLE3) + t + " " + WHO[who], s, d, f"zx_{who}_{f}_{i}")}).encode(), {"Content-Type": "application/json"})
                jobs[json.loads(ask(r))["prompt_id"]] = (who, f, i)
    t0 = time.time()
    while jobs:
        for j in list(jobs):
            h = json.loads(ask(f"{API}/history/{j}"))
            if j not in h: continue
            who, f, i = jobs.pop(j)
            if h[j]["status"]["status_str"] != "success": print(who, f, h[j]["status"]); continue
            im = Image.open(io.BytesIO(ask(f"{API}/view?" + urllib.parse.urlencode(h[j]["outputs"]["10"]["images"][0])))).convert("RGB")
            Image.composite(im, base[who], masks[who].filter(ImageFilter.GaussianBlur(7))).save(OUT / f"{who}_{f}_{i}.png"); print(who, f, i, f"{time.time()-t0:.0f}s", flush=True)
        time.sleep(2)
    for who, fs in FACE.items():
        sh = Image.new("RGB", (3 * 300, len(fs) * 330), "white")
        for y, f in enumerate(fs):
            for i in range(3):
                p = OUT / f"{who}_{f}_{i}.png"
                if p.exists(): sh.paste(Image.open(p).crop((66, 60, 766, 830)).resize((300, 330)), (i * 300, y * 330))
        sh.save(OUT / f"sheet_{who}.jpg", quality=88)
