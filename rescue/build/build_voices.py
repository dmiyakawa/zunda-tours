"""lines.yaml の全台詞を音声にする（仮の通し音声も兼ねる）。
  uv run --project ~/src/tts-base --with gradio_client python build/build_voices.py [--only voicevox|irodori]
出力: web/assets/gen/voice/<id>.mp3 と voice_meta.json（長さと口の形）。変わった台詞だけ作り直す。
irodori の役は .local/voices/<voice>.wav を参照音声にして声をそろえる。core には電子音の加工をかける。
テンポ: コアの会話と目覚め（s07〜s09）と core の声のほかは TEMPO 倍で話し、句読点の間を詰める（squeeze）。間は種類で分ける: 読点は半分、文の切れ目は 8 割（0.3 秒以上）、「……」は 0.55 秒以上。irodori は作った声を .local/voice_src/ に残し、速さだけを後から変える。"""
import argparse, hashlib, json, re, shutil, subprocess, tempfile
from pathlib import Path
import numpy as np, yaml, wave

APP = Path(__file__).resolve().parent.parent
OUT = APP / "web/assets/gen"
CORE_FX = ("asetrate=48000*0.94,aresample=48000,atempo=1.2,tremolo=f=52:d=0.45,chorus=0.7:0.8:18|27:0.35|0.3:0.4|0.6:1.5|2.1,"
           "aecho=0.8:0.5:60|140:0.25|0.15,volume=3.2,alimiter=limit=0.9:level=0")

CALM = {"s07", "s08", "s09"}; TEMPO = {"mobiwa": 1.1, "mobuse": 1.1}; TEMPO_ALL = 1.05; SQ = 3   # SQ: squeeze を変えたら増やす
PAUSE = {"c": lambda d: 0.06 + 0.5 * (d - 0.06), "s": lambda d: max(0.3, 0.06 + 0.8 * (d - 0.06)), "e": lambda d: max(0.55, d)}   # 元の間 → 仕上がりの間（c 読点, s 文の切れ目, e ……）

def kinds(spans, *texts):
    """間に種類を付ける。台詞の途中の句読点の並びと数が合えば順に対応させ、合わなければ長さで見分ける"""
    for t in texts:
        k = ["e" if "…" in m else "s" if re.search("[。！？]", m) else "c" for m in re.findall("[、。！？…　 ]+", re.sub("^[、。！？…　 ]+|[、。！？…　 ]+$", "", t)) if m.strip(" ")]
        if len(k) == len(spans): return [(b, f, x) for (b, f), x in zip(spans, k)]
    return [(b, f, "s" if f - b > 0.33 else "c") for b, f in spans]

def squeeze(a, sr, spans, tail):
    """spans（(始まり, 終わり, 種類) 秒）の間を整え、頭と尻の無音を切る。返すのは音と、元の時刻 → 新しい時刻の対応"""
    e = np.sqrt(np.convolve(a.astype(np.float64) ** 2, np.ones(int(sr * .01)) / int(sr * .01), "same")); on = np.flatnonzero(e > max(e.max() * .012, 1e-4))
    s0, s1 = max(0, on[0] / sr - 0.03), min(len(a) / sr, on[-1] / sr + tail); cuts = [(0.0, s0, 0)]
    for b, f, x in spans:
        if f - b > 0.1 and b > s0 and f < s1: m = (b + f) / 2; c = (f - b - PAUSE[x](f - b)) / 2; cuts.append((m - c, m + c, 0) if c > 0 else (m, m, -2 * c))   # 3 つ目: 足す無音
    out, prev, n = [], 0, int(sr * .004)
    for b, f, add in cuts + [(s1, len(a) / sr, 0)]:
        x = a[round(prev * sr):round(b * sr)].copy(); prev = f
        if len(x) > 2 * n: r = np.linspace(0, 1, n); x[:n] *= r; x[-n:] *= r[::-1]
        out.append(x)
        if add: out.append(np.zeros(round(add * sr), x.dtype))
    return np.concatenate(out), lambda t: t - sum(min(max(t - b, 0), f - b) - (add if t > b else 0) for b, f, add in cuts)

def quiet(a, sr, least=0.15):
    """声の中の、least 秒より長い無音"""
    w = int(sr * .02); e = np.sqrt(np.convolve(a.astype(np.float64) ** 2, np.ones(w) / w, "same")); q = np.concatenate([[0], (e < e.max() * .02).astype(int), [0]]); d = np.flatnonzero(np.diff(q))
    return [(b / sr, f / sr) for b, f in zip(d[::2], d[1::2]) if (f - b) / sr > least]

def put(w, a, sr):
    with wave.open(str(w), "wb") as f: f.setnchannels(1); f.setsampwidth(2); f.setframerate(sr); f.writeframes((np.clip(a, -1, 1) * 32767).astype("<i2").tobytes())

def mp3(src, dst, af=None):
    pre = ["-af", af] if af else []
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(src), *pre, "-ac", "1", "-ar", "44100", "-b:a", "96k", str(dst)], check=True)
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(dst)], capture_output=True, text=True, check=True)
    return round(float(r.stdout), 3)

def lines(conf):
    for sc in conf["scenes"]:
        for l in sc["lines"]:
            yield l[0], l[1], l[2], (l[3] if len(l) > 3 else {}), 1 if sc["id"] in CALM or l[1] == "core" else TEMPO.get(l[1], TEMPO_ALL)

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--only"); a = ap.parse_args()
    conf = yaml.safe_load((APP / "build/lines.yaml").read_text())
    (OUT / "voice").mkdir(parents=True, exist_ok=True)
    mp = OUT / "voice_meta.json"; meta = json.loads(mp.read_text()) if mp.exists() else {}
    vv = ir = None
    for id_, who, text, o, k in lines(conf):
        sp = conf["speakers"][who]
        if a.only and sp["engine"] != a.only: continue
        say, dst = o.get("say", text), OUT / f"voice/{id_}.mp3"
        if sp["engine"] == "voicevox":
            p = dict(speaker=sp["styles"][o.get("style", sp["style"])],
                     **{k: o.get(k, sp.get(k, d)) for k, d in (("speed", 1.0), ("pitch", 0.0), ("intonation", 1.0), ("volume", 1.0), ("post", 0.15))})
            if k != 1: p["speed"] = round(p["speed"] * k, 4); p["sq"] = SQ
            if o.get("with"): p["sync"] = meta[o["with"]]["key"]   # 二人で同時に言う行。相手の長さに話す速さを合わせる
        else:
            ref = APP / f".local/voices/{sp['voice']}.wav"
            p = dict(ref=hashlib.sha1(ref.read_bytes()).hexdigest(), seed=o.get("seed", 1), fx=CORE_FX if who == "core" else None)
        key = hashlib.sha1(json.dumps([say, p], sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:12]; key0 = key
        if sp["engine"] != "voicevox" and k != 1: key = hashlib.sha1(f"{key0} {k} {SQ}".encode()).hexdigest()[:12]
        if meta.get(id_, {}).get("key") == key and dst.exists(): continue
        with tempfile.TemporaryDirectory() as td:
            if sp["engine"] == "voicevox":
                from ttsx.voicevox import SAMPLE_RATE, VoicevoxClient
                from ttsx.render import MOUTH_BY_VOWEL
                vv = vv or VoicevoxClient(); q = dict(p); sync = q.pop("sync", None); sq = q.pop("sq", None); spk, post = q.pop("speaker"), q.pop("post"); s = vv.synthesize(say, spk, pre=0.05, post=post, **q)
                tight = lambda s: squeeze(s.audio, SAMPLE_RATE, kinds([(m.start, m.end) for m in s.moras if m.vowel == "pau" and m.end - m.start > 0.1], text, say), 0.07) if sq else (s.audio, lambda t: t)
                if sync:
                    for _ in range(5): q["speed"] *= (len(tight(s)[0]) / SAMPLE_RATE - 0.05) / (meta[o["with"]]["duration"] - 0.05); s = vv.synthesize(say, spk, pre=0.05, post=post, **q)
                w = Path(td) / "a.wav"; au, at = tight(s); put(w, au, SAMPLE_RATE)
                mouth = [[round(max(0, at(m.start)), 3), MOUTH_BY_VOWEL.get(m.vowel, "closed")] for m in s.moras]
            else:
                mouth = None; src = APP / f".local/voice_src/{id_}.{key0}.mp3"; src.parent.mkdir(exist_ok=True)
                if not src.exists() and meta.get(id_, {}).get("key") == key0 and dst.exists(): shutil.copy(dst, src)
                if not src.exists():
                    from gradio_client import Client, handle_file
                    ir = ir or Client("http://127.0.0.1:7861/", verbose=False)
                    r = ir.predict(text=say, caption="", ref_wavs=[handle_file(str(ref))], seed_raw=str(p["seed"]), api_name="/_run_generation")
                    mp3(r[0]["value"] if isinstance(r[0], dict) else r[0], src, p.get("fx"))
                w = src
                if k != 1:
                    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", str(src), "-af", f"rubberband=tempo={k}:formant=preserved", "-ac", "1", "-ar", "44100", "-f", "f32le", "-"], capture_output=True, check=True).stdout
                    au = np.frombuffer(raw, "<f4"); w = Path(td) / "a.wav"; put(w, squeeze(au, 44100, kinds(quiet(au, 44100), text, say), 0.07)[0], 44100)
            meta[id_] = dict(key=key, duration=mp3(w, dst), mouth=mouth)
        print(id_, meta[id_]["duration"], flush=True)
        mp.write_text(json.dumps(meta, ensure_ascii=False))
    print("合計", round(sum(meta[i]["duration"] for i, *_ in lines(conf) if i in meta), 1), "秒")
main()
