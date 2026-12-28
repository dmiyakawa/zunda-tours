"""ComfyUI (Z-Image-Turbo) でモブの顔の候補を作る。 python3 build/face_try.py [役 ...]  出力: .local/face_try/<役>_<案><seed>.png"""
import json, sys, time, urllib.request, urllib.parse
from pathlib import Path
API = "http://127.0.0.1:8199"
OUT = Path(__file__).resolve().parent.parent / ".local/face_try"; OUT.mkdir(parents=True, exist_ok=True)
STYLE = ("Japanese anime character illustration for a visual novel, bust-up portrait, facing the viewer, clean bold dark-brown outlines, "
         "flat cel shading with only one soft shadow tone, simple bright colors, slightly deformed cute proportions with a big head, "
         "large simple eyes, minimal detail, plain solid white background, no text, no logo. ")
# 2 巡目の絵柄: 立ち絵（細めの色つきの線、紫寄りの柔らかい影、小さな口と鼻）に寄せる
STYLE2 = ("Cute Japanese anime tachie sprite for a VOICEROID video, chibi-like proportions with a large round head and small shoulders, "
          "thin soft dark-purple line art, delicate hand-drawn cel shading with muted purple-tinted shadows, glossy hair highlights, slightly desaturated pastel colors, "
          "tiny nose, small mouth, expressive anime eyes with layered irises, upper body, facing the viewer, plain pure white background, no text. ")
P = {
 "mobiwa": {
  "a": "A huge muscular middle-aged man, square jaw, short black crew cut, thick eyebrows, stubble beard, a scar on the cheek, broad confident grin showing teeth, wearing an olive green pilot flight suit with a thick collar.",
  "b": "A giant burly bald man in his forties with a big brown mustache and thick neck, hearty laughing face, wearing a brown leather flight jacket with a fur collar over a green pilot suit."},
 "mobuse": {
  "a": "A handsome slender young adult man, wavy light blond hair with bangs over one eye, long eyelashes, gentle self-confident smile, wearing a white and pale blue pilot flight suit with a silk scarf.",
  "b": "A handsome young adult man with side-parted silver-blue medium hair, narrow gentle eyes, a slight smirk, one mole under the eye, wearing a navy blue pilot flight suit with an open collar."},
 "taiman": {
  "a": "An utterly ordinary plain adult man with short messy black hair, sleepy half-closed eyes, bored slack expression, mouth slightly open, wearing a plain grey security patrol uniform and a headset microphone.",
  "b": "An utterly ordinary plain adult man in his thirties, round face, small dot-like sleepy eyes, faint stubble, dull expression, wearing a grey patrol pilot cap and grey uniform with a headset microphone."},
}
P["mobiwa"].update({
  "c": "A big macho adult man soldier with broad shoulders and a thick neck, tanned skin, spiky short dark red hair, thick eyebrows, a small bandage on the nose bridge, sharp fierce but friendly eyes, wide toothy grin, olive green pilot suit with an orange scarf.",
  "d": "A big burly middle-aged man pilot with broad shoulders, swept-back dark brown hair, full short beard, an eyepatch over one eye, one lively amber eye, hearty open-mouth laugh, brown leather flight jacket with fur collar over a green pilot suit."})
P["mobuse"].update({
  "c": "A princely narcissistic adult young man, long wavy platinum blond hair swept to one side, half-lidded violet eyes with long lashes, flirtatious wink, sly smile, one hand brushing his hair, white pilot suit with blue trim and a rose-colored scarf.",
  "d": "A suave slender adult young man, silver-blue layered hair covering one eye, half-lidded pale blue eye, elegant smirk, a mole under the eye, chin slightly raised, navy pilot suit with a loosely tied white scarf."})
P["taiman"].update({
  "c": "A boring ordinary adult man, plain short black hair with bed-head, tiny half-closed sleepy eyes with dull dark irises, dark circles, slack open mouth mid-yawn, slouching shoulders, plain light grey security uniform and a cheap headset microphone.",
  "d": "A boring ordinary adult man in a grey patrol cap, flat sleepy eyes looking sideways, expressionless straight mouth, slight stubble, slouching, plain light grey pilot uniform and a headset microphone."})
# 3 巡目: 線と影は 2 巡目のまま、大人の頭身に戻す
STYLE3 = ("Japanese anime tachie character sprite, one single adult person only, grown-up body proportions, "
          "thin dark-purple line art, hand-drawn cel shading with soft muted purple-tinted shadows, glossy hair highlights, slightly desaturated colors, "
          "simplified small nose, expressive anime eyes, upper body, facing the viewer, plain pure white background, nothing else in the picture. ")
P["mobiwa"].update({
  "e": "A huge macho soldier in his forties, massive shoulders and very thick neck, strong square jaw with stubble, tanned skin, short spiky dark red hair, thick eyebrows, small bandage on the cheek, fierce but friendly eyes, wide toothy grin, olive green pilot suit with an orange scarf.",
  "f": "A huge burly veteran pilot in his fifties, massive shoulders and thick neck, square jaw, swept-back dark brown hair with grey streaks, full beard, a black eyepatch, one lively amber eye, roaring open-mouth laugh, brown leather flight jacket with fur collar over a green pilot suit."})
P["mobuse"].update({
  "e": "A tall elegant narcissistic man in his twenties, long wavy platinum blond hair swept to one side, half-lidded violet eyes with long lashes, one eyebrow raised, sly confident smirk, chin raised, fingers brushing his bangs, white pilot suit with blue trim and a rose-colored scarf."})
P["taiman"].update({
  "e": "A boring ordinary office-worker-like man in his thirties, plain short black hair with bed-head, small half-closed sleepy eyes, dark circles, faint stubble, slack open mouth, slouching, plain light grey security uniform and a cheap headset microphone."})
def post(wf):
    r = urllib.request.Request(API + "/prompt", json.dumps({"prompt": wf}).encode(), {"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(r))["prompt_id"]
def wf(text, seed, name, style):
    n = lambda t, **i: {"class_type": t, "inputs": i}
    return {"1": n("UNETLoader", unet_name="z_image_turbo_bf16.safetensors", weight_dtype="fp8_e4m3fn"),
            "2": n("CLIPLoader", clip_name="qwen_3_4b.safetensors", type="lumina2", device="default"),
            "3": n("VAELoader", vae_name="ae.safetensors"),
            "4": n("ModelSamplingAuraFlow", model=["1", 0], shift=3.0),
            "5": n("CLIPTextEncode", clip=["2", 0], text=style + text),
            "6": n("ConditioningZeroOut", conditioning=["5", 0]),
            "7": n("EmptySD3LatentImage", width=832, height=1024, batch_size=1),
            "8": n("KSampler", model=["4", 0], positive=["5", 0], negative=["6", 0], latent_image=["7", 0], seed=seed,
                   steps=8, cfg=1.0, sampler_name="res_multistep", scheduler="simple", denoise=1.0),
            "9": n("VAEDecode", samples=["8", 0], vae=["3", 0]),
            "10": n("SaveImage", images=["9", 0], filename_prefix=name)}
if __name__ == "__main__":
    jobs = {}
    for arg in sys.argv[1:] or P:
        who, _, only = arg.partition(":")
        for k, t in P[who].items():
            if only and k not in only: continue
            if (OUT / f"{who}_{k}3.png").exists(): continue
            for s in (1, 2, 3): jobs[post(wf(t, s, f"{who}_{k}{s}", STYLE if k in "ab" else STYLE2 if k in "cd" else STYLE3))] = f"{who}_{k}{s}"
    t0 = time.time()
    while jobs:
        for j in list(jobs):
            h = json.load(urllib.request.urlopen(f"{API}/history/{j}"))
            if j not in h: continue
            name = jobs.pop(j)
            if h[j]["status"]["status_str"] != "success": print(name, h[j]["status"]); continue
            im = h[j]["outputs"]["10"]["images"][0]
            (OUT / f"{name}.png").write_bytes(urllib.request.urlopen(f"{API}/view?" + urllib.parse.urlencode(im)).read())
            print(name, f"{time.time()-t0:.0f}s", flush=True)
        time.sleep(1)
