"""Synthesizer V Studio 2 の譜面を作る。使い方: make_svp.py 出力.svp 書き出し先（Windows のパス） [--plain]
歌い方の強弱は EXPR、速い音で高さが届かない分の補正は vocal_pitch.json（fit_pitch.py が書き出した歌の実測から作る）"""
import json, sys, uuid
from pathlib import Path
from score import *
Q = 705600000; U = Q // 4; H = Path(__file__).parent          # 4 分音符 = 705600000
DB = {"teto": ("Kasane Teto AI 2", "205", "SVR3", "ffd05050"), "mai": ("Mai 2", "205", "SVR3", "ff7db235")}
# [始まりの小節, 終わりの小節, 値]。節の強弱
EXPR = {
    "mai": {"tension": [(4, 10, .1), (28, 32, .15), (50, 54, .2), (56, 65, .3)], "breathiness": [(4, 10, .05), (21, 22, .2)], "loudness": [(28, 32, 1), (50, 54, 1), (56, 65, 2)]},
    "teto": {"tension": [(12, 18, .05), (22, 23, -.1), (29, 32, .15), (50, 54, .2), (56, 65, .3)], "breathiness": [(22, 23, .15)], "loudness": [(29, 32, 1), (50, 54, 1), (56, 65, 2)]},
}
MODES = {"mai": {"Breathy": [(21, 22, 35)], "Emotional": [(28, 32, 30), (50, 54, 40), (58, 65, 40)], "Powerful": [(30, 32, 25), (52, 54, 35), (56, 58, 60), (58, 65, 40)]}, "teto": {"Mellow": [(12, 18, 25), (22, 23, 40)], "Power": [(29, 32, 35), (50, 54, 45), (56, 58, 60), (58, 65, 50)]}}
def steps(xs):
    p = []
    for a, b, v in xs: p += [int(a * 16 * U) - U // 2, 0, int(a * 16 * U), v, int(b * 16 * U) - U, v, int(b * 16 * U) - U // 2, 0]
    out = []                                                     # 同じ時刻が続くときは後の値を残す
    for t, v in sorted(zip(p[::2], p[1::2]), key=lambda x: x[0]):
        if out and t <= out[-2]: out[-1] = v
        else: out += [t, v]
    return {"mode": "linear", "points": out}
def lyric(k, prev): return "-" if (prev, k) in (("じょ", "お"), ("ろ", "お"), ("ら", "あ")) else k   # 前の音をのばすだけの母音
def track(i, w, name, pitch, modes=True):
    db, ver, back, col = DB[w]; g = str(uuid.uuid4()); ns = parts()[w]; tk = lambda: {"activeTakeId": 0, "takes": [{"id": 0, "seedDuration": 0, "seedPitch": 0, "seedTimbre": 0, "liked": False}]}
    par = {k: {"mode": "cubic", "points": []} for k in ("pitchDelta", "vibratoEnv", "loudness", "tension", "breathiness", "voicing", "gender", "toneShift", "mouthOpening")}
    for k, xs in EXPR[w].items(): par[k] = steps(xs)
    if pitch: par["pitchDelta"] = {"mode": "linear", "points": pitch}
    return {"name": name, "dispColor": col, "dispOrder": i, "renderEnabled": True, "mixer": {"gainDecibel": -6.0, "pan": 0.0, "mute": False, "solo": False, "display": True},
        "mainGroup": {"name": "main", "uuid": g, "parameters": par, "vocalModes": {k: steps(v) for k, v in MODES[w].items()} if modes else {}, "pitchControls": [],
            "notes": [{"musicalType": "singing", "onset": a * U, "duration": d * U, "lyrics": lyric(k, p), "phonemes": "", "accent": "", "pitch": m, "detune": 0, "attributes": {"evenSyllableDuration": True, "muted": False}, "takes": tk()} for (a, d, m, k), p in zip(ns, [""] + [n[3] for n in ns])]},
        "mainRef": {"groupID": g, "blickAbsoluteBegin": 0, "blickAbsoluteEnd": -1, "blickOffset": 0, "pitchOffset": 0, "mute": False, "isInstrumental": False,
            "database": {"name": db, "language": "japanese", "phoneset": "romaji", "languageOverride": "", "phonesetOverride": "", "backendType": back, "version": ver}, "dictionary": "", "voice": {"vocalModeInherited": True, "vocalModePreset": "", "vocalModeParams": {}}, "voicePresetName": "", "takes": tk()}, "groups": []}
def save(path, dest, tracks, name="vocal"):
    Path(path).write_text(json.dumps({"version": 186, "time": {"meter": [{"index": 0, "numerator": 4, "denominator": 4}], "tempo": [{"position": 0, "bpm": float(BPM)}], "startTimeSeconds": 0.0}, "library": [], "tracks": tracks,
        "renderConfig": {"destination": dest, "filename": name, "numChannels": 1, "aspirationFormat": "noAspiration", "bitDepth": 24, "sampleRate": 44100, "exportMixDown": False, "exportPitch": False}}, ensure_ascii=False))
if __name__ == "__main__":
    f = H / "vocal_pitch.json"; P = json.loads(f.read_text()) if f.exists() and "--plain" not in sys.argv else {}
    ts = [track(i, w, w, P.get(w)) for i, w in enumerate(DB)]
    if "--compare" in sys.argv: ts.append(track(2, "mai", "mai_nomode", None, False))
    save(sys.argv[1], sys.argv[2], ts, "pass1" if "--plain" in sys.argv else "vocal")
