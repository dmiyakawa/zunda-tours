"""台本・時間割・音声の長さから、通しの時間表 web/assets/gen/film.json を作る。 uv run python build/build_film.py"""
import json
import re
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import yaml
A = Path(__file__).resolve().parent.parent; G = A / "web/assets/gen"
c = yaml.safe_load((A / "build/lines.yaml").read_text()); tm = yaml.safe_load((A / "build/timing.yaml").read_text()); meta = json.loads((G / "voice_meta.json").read_text())

def gain(i):
    """台詞ごとの大きさを -20 LUFS にそろえる倍率（上げるのは 12dB まで）"""
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", G / f"voice/{i}.mp3", "-af", "apad=whole_dur=1.2,ebur128", "-f", "null", "-"], capture_output=True, text=True).stderr
    return round(10 ** (min(12, -20 - float(re.findall(r"I:\s+(-?[\d.]+) LUFS", r)[-1])) / 20), 3)


def split(i, text):
    """「……」の後の言葉を、声がそこに来てから出すための時刻。声の中のいちばん長い間を「……」とみなす"""
    k = text.find("……", 3)
    if k < 0 or not text[k + 2:].strip("……。！？ "): return None
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", G / f"voice/{i}.mp3", "-af", "silencedetect=-38dB:0.18", "-f", "null", "-"], capture_output=True, text=True).stderr
    d = meta[i]["duration"]; q = [(float(n), float(e)) for e, n in re.findall(r"silence_end: ([\d.]+) \| silence_duration: ([\d.]+)", r) if d * .1 < float(e) < d * .92]
    k += 2
    while text[k] in "。！？": k += 1
    return [k, round(max(q)[1], 2)] if q else None


ids = [l[0] for s in c["scenes"] for l in s["lines"]]
with ThreadPoolExecutor(8) as ex: GAIN = dict(zip(ids, ex.map(gain, ids))); SPLIT = dict(zip(ids, ex.map(lambda l: split(l[0], l[2]), [l for s in c["scenes"] for l in s["lines"]])))
t = 0.0; out = []
for s in c["scenes"]:
    k = tm[s["id"]]; bf = k.get("before", {}); at = k.get("at", {}); u = k.get("lead", 0); ls = []
    if bad := (set(bf) | set(at)) - {l[0] for l in s["lines"]}: raise SystemExit(f"{s['id']}: 台本にない id {bad}")
    for i, l in enumerate(s["lines"]):
        o = l[3] if len(l) > 3 else {}; m = meta[l[0]]
        if w := o.get("with"):   # 二人で同時に言う: 相手と同じ時刻に始める
            q = next(x for x in ls if x["id"] == w); ls.append(dict(q, id=l[0], who=l[1], text=l[2], face=o.get("face", "normal"), d=m["duration"], mouth=m["mouth"], key=m["key"], gain=round(GAIN[l[0]] * o.get("up", 1), 3), duet=w)); u = max(u, q["t"] + m["duration"]); continue
        u += bf.get(l[0], 0 if i == 0 else k.get("gap", 0.3))
        if l[0] in at:
            if u - bf.get(l[0], 0 if i == 0 else k.get("gap", 0.3)) > at[l[0]] + 1e-3: raise SystemExit(f"{l[0]}: 前の台詞と重なる")
            u = at[l[0]]
        ls.append(dict(id=l[0], who=l[1], text=l[2], face=o.get("face", "normal"), t=round(u, 3), d=m["duration"], mouth=m["mouth"], key=m["key"], gain=round(GAIN[l[0]] * o.get("up", 1), 3))); u += m["duration"]
    for l in ls:
        if SPLIT[l["id"]]: l["split"] = SPLIT[l["id"]]
    D = k.get("d") or u + k["tail"]
    out.append(dict(id=s["id"], title=s["title"], t=round(t, 3), d=round(D, 3), lines=ls)); t += D
sp = {k: {x: v.get(x, "") for x in ("name", "title", "color", "engine")} for k, v in c["speakers"].items()}
(G / "film.json").write_text(json.dumps(dict(duration=round(t, 3), speakers=sp, scenes=out), ensure_ascii=False))
for s in out: print(s["id"], s["title"], f"{s['t']:6.1f} 〜 {s['t']+s['d']:6.1f}  ({s['d']:.1f} 秒)")
print(f"全体 {int(t//60)}分{t%60:.0f}秒")
