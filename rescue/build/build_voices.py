"""lines.yaml の全台詞を音声にする（仮の通し音声も兼ねる）。
  uv run --project ~/src/tts-base --with gradio_client python build/build_voices.py [--only voicevox|irodori]
出力: web/assets/gen/voice/<id>.mp3 と voice_meta.json（長さと口の形）。変わった台詞だけ作り直す。
irodori の役は .local/voices/<voice>.wav を参照音声にして声をそろえる。core には電子音の加工をかける。"""
import argparse, hashlib, json, subprocess, tempfile
from pathlib import Path
import numpy as np, yaml, wave

APP = Path(__file__).resolve().parent.parent
OUT = APP / "web/assets/gen"
CORE_FX = ("asetrate=48000*0.94,aresample=48000,atempo=1.2,tremolo=f=52:d=0.45,chorus=0.7:0.8:18|27:0.35|0.3:0.4|0.6:1.5|2.1,"
           "aecho=0.8:0.5:60|140:0.25|0.15,volume=3.2,alimiter=limit=0.9:level=0")

def mp3(src, dst, af=None):
    pre = ["-af", af] if af else []
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(src), *pre, "-ac", "1", "-ar", "44100", "-b:a", "96k", str(dst)], check=True)
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(dst)], capture_output=True, text=True, check=True)
    return round(float(r.stdout), 3)

def lines(conf):
    for sc in conf["scenes"]:
        for l in sc["lines"]:
            yield l[0], l[1], l[2], (l[3] if len(l) > 3 else {})

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--only"); a = ap.parse_args()
    conf = yaml.safe_load((APP / "build/lines.yaml").read_text())
    (OUT / "voice").mkdir(parents=True, exist_ok=True)
    mp = OUT / "voice_meta.json"; meta = json.loads(mp.read_text()) if mp.exists() else {}
    vv = ir = None
    for id_, who, text, o in lines(conf):
        sp = conf["speakers"][who]
        if a.only and sp["engine"] != a.only: continue
        say, dst = o.get("say", text), OUT / f"voice/{id_}.mp3"
        if sp["engine"] == "voicevox":
            p = dict(speaker=sp["styles"][o.get("style", sp["style"])],
                     **{k: o.get(k, sp.get(k, d)) for k, d in (("speed", 1.0), ("pitch", 0.0), ("intonation", 1.0), ("volume", 1.0), ("post", 0.15))})
            if o.get("with"): p["sync"] = meta[o["with"]]["key"]   # 二人で同時に言う行。相手の長さに話す速さを合わせる
        else:
            ref = APP / f".local/voices/{sp['voice']}.wav"
            p = dict(ref=hashlib.sha1(ref.read_bytes()).hexdigest(), seed=o.get("seed", 1), fx=CORE_FX if who == "core" else None)
        key = hashlib.sha1(json.dumps([say, p], sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:12]
        if meta.get(id_, {}).get("key") == key and dst.exists(): continue
        with tempfile.TemporaryDirectory() as td:
            if sp["engine"] == "voicevox":
                from ttsx.voicevox import SAMPLE_RATE, VoicevoxClient
                from ttsx.render import MOUTH_BY_VOWEL
                vv = vv or VoicevoxClient(); q = dict(p); sync = q.pop("sync", None); spk, post = q.pop("speaker"), q.pop("post"); s = vv.synthesize(say, spk, pre=0.05, post=post, **q)
                if sync:
                    for _ in range(2): q["speed"] *= (len(s.audio) / SAMPLE_RATE - 0.05 - post) / (meta[o["with"]]["duration"] - 0.05 - post); s = vv.synthesize(say, spk, pre=0.05, post=post, **q)
                w = Path(td) / "a.wav"
                with wave.open(str(w), "wb") as f:
                    f.setnchannels(1); f.setsampwidth(2); f.setframerate(SAMPLE_RATE)
                    f.writeframes((np.clip(s.audio, -1, 1) * 32767).astype("<i2").tobytes())
                mouth = [[round(m.start, 3), MOUTH_BY_VOWEL.get(m.vowel, "closed")] for m in s.moras]
            else:
                from gradio_client import Client, handle_file
                ir = ir or Client("http://127.0.0.1:7861/", verbose=False)
                r = ir.predict(text=say, caption="", ref_wavs=[handle_file(str(ref))], seed_raw=str(p["seed"]), api_name="/_run_generation")
                w = r[0]["value"] if isinstance(r[0], dict) else r[0]; mouth = None
            meta[id_] = dict(key=key, duration=mp3(w, dst, p.get("fx")), mouth=mouth)
        print(id_, meta[id_]["duration"], flush=True)
        mp.write_text(json.dumps(meta, ensure_ascii=False))
    print("合計", round(sum(meta[i]["duration"] for i, *_ in lines(conf) if i in meta), 1), "秒")
main()
