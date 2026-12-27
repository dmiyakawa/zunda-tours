"""テーマ曲を作る: 伴奏（Ableton Live で書き出した楽器ごとの音。--gs なら仮の音源 GeneralUser GS）+ 歌（Synthesizer V で書き出したもの。--voicevox なら VOICEVOX の代役）→ web/assets/gen/song/theme.mp3
使い方: build/song/build.sh [--voicevox]。楽器ごとの音と MIDI は .local/song/ に出す"""
import json, sys, types, subprocess, urllib.request
from pathlib import Path
from concurrent.futures import ProcessPoolExecutor
import numpy as np, mido
from scipy.signal import resample_poly
from scipy.io import wavfile
sys.modules.setdefault("pyaudio", types.ModuleType("pyaudio"))   # 音を直接鳴らす機能は使わない
import tinysoundfont as tsf
from pedalboard import Pedalboard, Compressor, Reverb, Delay, HighpassFilter, LowpassFilter, PeakFilter, Distortion, Gain, Limiter, Chorus
from score import *

A = Path(__file__).resolve().parents[2]; OUT = A / ".local/song"; OUT.mkdir(parents=True, exist_ok=True); GEN = A / "web/assets/gen/song"; GEN.mkdir(parents=True, exist_ok=True)
SF = Path.home() / ".cache/zunda-song/gu.sf2"; SR = 44100; LEN = END_BAR * 16 * S16; T = int((LEN + 1.5) * SR)
SINGER = {"mai": 3014, "teto": 3009}   # --voicevox のときの代役: 冥鳴ひまり、波音リツ

# ---------------------------------------------------------------- 伴奏の譜面。TR[楽器] = [(16 分, 長さ, 高さ, 強さ)]
TR = {k: [] for k in ("drums", "bass", "gl", "gr", "mute", "lead", "arp", "pad", "str", "piano")}
def put(tr, t, d, p, v): TR[tr].append((t, d, p, v))
K, S_, HH, OH, CR, RD, T1, T2, T3, CR2 = 36, 38, 42, 46, 49, 51, 48, 45, 41, 57
def root(c, lo): p = N[c.rstrip("m")] + KEY; return p % 12 + (p % 12 < lo % 12) * 12 + lo - lo % 12
def drum(b, kick, snare, hat=None, hatv=70, step=2):
    for x in kick: put("drums", b * 16 + x, 1, K, 112)
    for x in snare: put("drums", b * 16 + x, 1, S_, 114)
    if hat:
        for x in range(0, 16, step): put("drums", b * 16 + x, 1, hat, hatv + (12 if x % 4 == 0 else -6))
def fill(b, frm=8):
    for i, x in enumerate(range(frm, 16)): put("drums", b * 16 + x, 1, [S_, S_, T1, T1, T2, T2, T3, T3][(i * 8 // (16 - frm)) % 8], 84 + i * 4)
def crash(b, v=112): put("drums", b * 16, 12, CR, v)
def bass8(b, v=100, step=2):
    for x in range(0, 16, step): put("bass", b * 16 + x, step * 0.9, root(chord_at(b, x), 28), v - (0 if x % 4 == 0 else 10))
def power(b, hits, v=96):   # hits: [(位置, 長さ)]
    for x, d in hits:
        r = root(chord_at(b, x), 40)
        for tr, dt in (("gl", 0.0), ("gr", 0.12)):
            for i in (0, 7, 12): put(tr, b * 16 + x + dt, d, r + i, v)
def chug(b, v=88):
    for x in range(0, 16, 2): put("mute", b * 16 + x, 1.4, root(chord_at(b, x), 40), v + (8 if x % 8 == 0 else 0)); put("mute", b * 16 + x, 1.4, root(chord_at(b, x), 40) + 7, v - 8)
def pad(b, n=1, v=70, tr="pad", up=0):
    if len(CH[b]) > 1 and n == 1:   # 半小節で和音が変わる小節
        for q in (0, 8):
            for i in tones(chord_at(b, q)): put(tr, b * 16 + q, 7.7, (i + KEY) % 12 + 60 + up, v)
            put(tr, b * 16 + q, 7.7, root(chord_at(b, q), 40), v - 8)
        return
    for i in tones(chord_at(b)): p = (i + KEY) % 12 + 60 + up; put(tr, b * 16, n * 16 - 0.3, p, v)
    put(tr, b * 16, n * 16 - 0.3, root(chord_at(b), 40), v - 8)
def arp(b, v=62):
    t = sorted((i + KEY) % 12 + 72 for i in tones(chord_at(b))); seq = [t[0], t[1], t[2], t[1] + 0, t[2], t[0] + 12, t[2], t[1]]
    for x in range(0, 16, 2): put("arp", b * 16 + x, 1.6, seq[x // 2], v)
def line(tr, b, s, v=96, up=0):
    for p, d, m, _ in notes(s)[0]: put(tr, b * 16 + p, d * 0.95, m + KEY + up, v)

FULL, DRIVE = ([0, 6, 8, 14], [4, 12]), ([0, 3, 8, 10], [4, 12])
RIFF = ["x:B4:2 x:B4:2 x:A4:2 x:B4:2 x:D5:2 x:B4:6", "x:D5:2 x:D5:2 x:B4:2 x:D5:2 x:G5:2 x:D5:6", "x:F#5:2 x:F#5:2 x:E5:2 x:F#5:2 x:A5:2 x:F#5:6", "x:E5:2 x:E5:2 x:C#5:2 x:E5:2 x:A5:4 x:G5:2 x:E5:2"]
for b in range(0, 4):
    drum(b, *FULL, OH, 74, 4); drum(b, [], [], HH, 58); bass8(b); power(b, [(0, 5.5), (6, 9.5)], 100); line("lead", b, RIFF[b]); pad(b, v=58, tr="str", up=12)
crash(0, 124); crash(2); fill(3, 12)
for b in range(4, 10): drum(b, *DRIVE, HH, 72); bass8(b, 98); chug(b)
crash(4, 92); fill(9, 12)
for b in (10, 11):   # 隔壁: ギターを抜き、ドラムとベースは走る
    bass8(b, 104); drum(b, [0, 4, 8, 12], [])
    for x in range(0, 16, 2): put("drums", b * 16 + x, 1, [T3, T3, T2, T3][x // 2 % 4], 92 + 2 * (b - 10) * x // 2)
fill(11, 10)
for b in range(12, 18): drum(b, *DRIVE, HH, 76); bass8(b, 100); chug(b); arp(b); pad(b, v=50)
crash(12, 120); power(12, [(0, 14)], 88); fill(17, 12)
for b in range(18, 21):  # 炎: 低いリフ
    drum(b, [0, 3, 6, 10], [4, 12], HH, 66); bass8(b, 98); power(b, [(0, 2.5), (3, 2.5), (6, 4), (10, 2), (12, 3.5)], 78)
crash(18, 100)
for b in (21, 22): drum(b, [0], [8], HH, 56, 4); put("bass", b * 16, 15, root(chord_at(b), 28), 92); pad(b, v=76); pad(b, v=54, tr="str", up=12); arp(b, 48)
crash(21, 84)
for b in range(23, 28):  # 右折: 小さく始めて盛り上げる
    k = b - 23; drum(b, [0, 8] if k < 2 else [0, 4, 8, 12], [] if k < 2 else [4, 12] if k < 4 else [0, 2, 4, 6, 8, 10, 12, 13, 14, 15], HH, 48 + 6 * k); bass8(b, 78 + 6 * k); pad(b, v=52 + 5 * k); arp(b, 46 + 4 * k)
    if k > 1: chug(b, 62 + 8 * k)
def chorus(b0, n, big=False):
    for b in range(b0, b0 + n):
        drum(b, *FULL, None); drum(b, [], [], OH, 82, 4); bass8(b, 108); power(b, [(0, 7.5), (8, 7.5)] if len(CH[b]) > 1 or not big else [(0, 5.5), (6, 9.5)], 104); pad(b, v=70 if big else 60, tr="str", up=12); arp(b, 64 if big else 54)
        if (b - b0) % 2 == 0: crash(b, 116)
chorus(28, 4)            # 32 の頭で断ち切る（ドラムの最後のおかずは入れない: 不意に終わらせる）
# 落ち: 余韻 → 低い持続音 → ピアノ → 心拍 → せり上がり
power(31, [(15, 3)], 104); put("bass", 31 * 16 + 15, 3, root("F#", 28), 108)   # 切れる瞬間まで鳴らしておく
put("piano", 32 * 16, 40, 23 + 12 + KEY, 70); 
for b in (33, 37, 41): pad(b, 4 if b < 41 else 3, 40, up=-12)
for b, n in ((44, 1), (45, 1), (46, 2)): pad(b, n, 42)
for x, m in ((4, "A4"), (8, "C#5"), (12, "C#5"), (18, "C#5"), (22, "B4")): put("piano", 45 * 16 + x, 6, midi(m) + KEY, 62)
for b in (47, 48, 49):
    for x in ((0, 2) if b == 47 else (0, 2, 8, 10) if b == 48 else (0, 4, 8, 12)): put("drums", b * 16 + x, 1, K, 70 + 10 * (b - 47) + x)
for b, v in ((48, 56), (49, 74)): pad(b, 1, v); pad(b, 1, v - 4, "str", 12); put("bass", b * 16, 15.5, root(chord_at(b), 28), v + 10)
for x in range(4, 16): put("drums", 49 * 16 + x, 1, S_, 34 + 6 * x)
chorus(50, 4, True); fill(53, 12)
for b in (54, 55):       # ブレイク: ドラムとベースの低い B。最後の 1 拍は声だけ
    for x in range(0, 16 if b == 54 else 12, 2): put("bass", b * 16 + x, 1.7, root("B", 28), 104)
    drum(b, [0, 3, 6, 8, 11], [4]) if b == 55 else drum(b, *FULL, HH, 70)
for x in range(8, 12): put("drums", 55 * 16 + x, 1, [S_, S_, T1, T3][x - 8], 112)
crash(54, 104)
chorus(56, 8, True)
for b in range(56, 64): pad(b, v=54)
fill(59, 12); fill(63, 12)
line("lead", 56, "r:16 x:F#5:16", 66); line("lead", 62, "r:16 x:B4:4 x:E5:4 x:G#5:8", 74)
crash(64, 122); put("drums", 64 * 16, 1, K, 120); power(64, [(0, 8)], 104); put("bass", 64 * 16, 8, root("E", 28), 108); pad(64, 0.55, 72, "str", 12)

PROG = {"bass": 34, "gl": 30, "gr": 29, "mute": 28, "lead": 81, "arp": 80, "pad": 89, "str": 48, "piano": 0}
def render(tr):
    rng = np.random.default_rng(len(TR[tr]))
    s = tsf.Synth(samplerate=SR, gain=-6); sid = s.sfload(str(SF)); drums = tr == "drums"; c = 9 if drums else 0
    s.program_select(c, sid, 128 if drums else 0, 16 if drums else PROG[tr], drums)
    ev = []
    for i, (t, d, p, v) in enumerate(TR[tr]):
        j = 0 if t % 16 == 0 else rng.normal(0, 0.003); v = int(np.clip(v + rng.normal(0, 3), 1, 127)); ev += [(max(0, t * S16 + j), 1, int(p), v), ((t + d) * S16 + j, 0, int(p), 0)]
    ev.sort(key=lambda e: (e[0], e[1])); out = np.zeros((T, 2), np.float32); at = 0
    for t, on, p, v in ev + [(T / SR, 2, 0, 0)]:
        n = min(T, int(t * SR)) - at
        if n > 0: out[at:at + n] = np.frombuffer(bytes(s.generate(n)), np.float32).reshape(-1, 2); at += n
        if on == 1: s.noteon(c, p, v)
        elif on == 0: s.noteoff(c, p)
    return out.T

def vv(path, body):
    r = urllib.request.Request("http://localhost:50021/" + path, json.dumps(body).encode(), {"Content-Type": "application/json"}); return urllib.request.urlopen(r, timeout=60).read()
def tune(f0, q):
    """速い音で前の音に引きずられるので、譜面の高さへ寄せる。揺れは少しだけ残す"""
    m = np.concatenate([np.full(n["frame_length"], n["key"] or np.nan, float) for n in q])[: len(f0)]; i = np.arange(len(m)); ok = ~np.isnan(m); m = np.interp(i, i[ok], m[ok])
    # 子音のぶん早めに次の高さへ動き出し、約 50ms で移る
    m = np.convolve(np.pad(np.roll(m, -2), 3, mode="edge"), np.hanning(9)[1:-1] / np.hanning(9).sum(), "valid"); f = np.array(f0); v = f > 0
    out = np.zeros(len(f)); d = 69 + 12 * np.log2(np.where(v, f, 440) / 440) - m[: len(f)]; out[v] = 440 * 2 ** ((m[: len(f)] + np.clip(d * 0.3, -0.25, 0.25) - 69) / 12)[v]; return out.tolist()
def sing(who, sid):
    """連なった音をまとめて歌わせ、元の時刻へ置く。長さは 1/93.75 秒の枠に、始まりからの累計で丸める"""
    ns = parts()[who]; groups = [[ns[0]]]
    for a in ns[1:]: (groups[-1].append(a) if a[0] - sum(groups[-1][-1][:2]) < 5 else groups.append([a]))
    out = np.zeros(T, np.float32); FR = 93.75; LEAD = 24
    for g in groups:
        t0 = g[0][0] * S16; fr = lambda x: round((x * S16 - t0) * FR); q = [dict(key=None, frame_length=LEAD, lyric="")]; at = 0
        for a, d, m, k in g:
            if fr(a) > at: q.append(dict(key=None, frame_length=fr(a) - at, lyric=""))
            q.append(dict(key=m, frame_length=fr(a + d) - fr(a), lyric=k)); at = fr(a + d)
        q.append(dict(key=None, frame_length=20, lyric="")); f = json.loads(vv("sing_frame_audio_query?speaker=6000", dict(notes=q))); f["f0"] = tune(f["f0"], q); f["outputSamplingRate"] = 24000; f["outputStereo"] = False
        w = vv(f"frame_synthesis?speaker={sid}", f); x = np.frombuffer(w[44:], np.int16).astype(np.float32) / 32768; x = resample_poly(x, 147, 80).astype(np.float32); s = int(round((t0 - LEAD / FR) * SR)); out[s:s + len(x)] += x[: T - s]
    return out

def midi_file():
    f = mido.MidiFile(ticks_per_beat=480); m = mido.MidiTrack(); f.tracks.append(m); m.append(mido.MetaMessage("set_tempo", tempo=mido.bpm2tempo(BPM))); V = parts()
    for c, (name, ns) in enumerate([*TR.items(), *[(f"vocal_{w}", [(a, d, p, 100) for a, d, p, _ in v]) for w, v in V.items()]]):
        t = mido.MidiTrack(); f.tracks.append(t); t.append(mido.MetaMessage("track_name", name=name)); ch_ = 9 if name == "drums" else [x for x in range(16) if x != 9][c % 15]; ev = []
        if name in PROG: t.append(mido.Message("program_change", channel=ch_, program=PROG[name]))
        for a, d, p, v in ns: ev += [(round(a * 120), 1, int(p), int(min(127, v))), (round((a + d) * 120), 0, int(p), 0)]
        ev.sort(); at = 0
        for a, on, p, v in ev: t.append(mido.Message("note_on" if on else "note_off", channel=ch_, note=p, velocity=v, time=a - at)); at = a
    f.save(OUT / "theme.mid")

def synthv(who):
    """Synthesizer V で書き出した歌（.local/song/synthv/）。曲の頭から始まる"""
    x = np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", OUT / f"synthv/{who}.wav", "-f", "f32le", "-ac", "1", "-ar", str(SR), "-"], capture_output=True, check=True).stdout, np.float32)[:T]; return np.pad(x, (0, T - len(x)))

def stem(k):
    """Ableton Live で書き出した楽器ごとの音（.local/song/live/）"""
    x = wavfile.read(OUT / f"live/theme {k}.wav")[1].astype(np.float32).T[:, :T]; return np.pad(x, ((0, 0), (0, T - x.shape[1])))
db = lambda x: 10 ** (x / 20)
def rms(x): y = x[np.abs(x) > 1e-4]; return np.sqrt(np.mean(y ** 2) + 1e-12) if y.size else 1.0      # 無音はそのまま
def to(x, d): return x * (db(d) / rms(x))
def pan(x, p): l, r = np.cos((p + 1) * np.pi / 4), np.sin((p + 1) * np.pi / 4); m = x.mean(0) if x.ndim > 1 else x; return np.stack([m * l, m * r]) * 1.414

if __name__ == "__main__":
    midi_file(); VV = "--voicevox" in sys.argv; GS = "--gs" in sys.argv      # --gs: 伴奏も仮の音源（GeneralUser GS）で鳴らす
    vo = {w: sing(w, sid) if VV else synthv(w) for w, sid in SINGER.items()}   # 先に読み終える（並列処理と重ねると互いを待って止まる）
    if GS:
        with ProcessPoolExecutor(5) as ex: st = dict(zip(TR, ex.map(render, TR)))
    else: st = {k: stem(k) for k in ("kit", "rock", "bass", "gtr_l", "gtr_r", "mute_l", "mute_r", "clean", "lead", "synth", "arp", "pad", "strings", "strhi", "piano")}
    FX = {"drums": [Compressor(-16, 3, 8, 120), PeakFilter(3500, 2, 0.8)], "bass": [HighpassFilter(35), Compressor(-18, 4, 10, 120), Distortion(6), LowpassFilter(3200)], "gl": [Distortion(12), HighpassFilter(100), LowpassFilter(6500), PeakFilter(2600, -6, 0.8)], "gr": [Distortion(14), HighpassFilter(110), LowpassFilter(6000), PeakFilter(2300, -6, 0.8)],
          "mute": [Distortion(20), HighpassFilter(90), LowpassFilter(5000)], "lead": [LowpassFilter(5500), Chorus(), Delay(0.281, 0.25, 0.18)], "arp": [HighpassFilter(300), LowpassFilter(4500), Delay(0.1875, 0.3, 0.25)], "pad": [HighpassFilter(120), Reverb(0.7, wet_level=0.3)], "str": [HighpassFilter(200), Reverb(0.6, wet_level=0.25)], "piano": [Reverb(0.85, wet_level=0.45)]}
    LV = {"drums": (-19, 0), "bass": (-22, 0), "gl": (-26, -0.75), "gr": (-26, 0.75), "mute": (-28, 0.15), "lead": (-28, -0.2), "arp": (-34, 0.4), "pad": (-33, 0), "str": (-31, 0), "piano": (-27, 0)}
    if not GS:      # 音作りは Live で済んでいる。ここでは住み分け（歌の 1〜4kHz を空ける）と響きだけ
        FX = {"kit": [HighpassFilter(30), Compressor(-18, 3, 10, 120), PeakFilter(300, -2.5, 1), PeakFilter(4500, 3, 0.7), Reverb(0.25, wet_level=0.08, dry_level=0.95)], "rock": [HighpassFilter(40), Compressor(-20, 4, 6, 100), PeakFilter(5000, 3, 0.7), Reverb(0.35, wet_level=0.1, dry_level=0.95)],
              "bass": [HighpassFilter(38), Compressor(-20, 4, 12, 120), PeakFilter(800, 2, 0.8)], "gtr_l": [HighpassFilter(95), PeakFilter(200, -2, 0.8), PeakFilter(2400, -1.5, 0.8), LowpassFilter(8000)], "gtr_r": [HighpassFilter(105), PeakFilter(200, -2, 0.8), PeakFilter(2000, -1.5, 0.8), LowpassFilter(8000)],
              "mute_l": [HighpassFilter(95), PeakFilter(2400, -3, 0.8)], "mute_r": [HighpassFilter(105), PeakFilter(2000, -3, 0.8)], "clean": [HighpassFilter(180), Chorus(), Delay(0.1875, 0.25, 0.18), Reverb(0.45, wet_level=0.15)], "lead": [HighpassFilter(200), LowpassFilter(6500), Delay(0.281, 0.25, 0.18), Reverb(0.4, wet_level=0.12)],
              "synth": [HighpassFilter(200), Delay(0.1875, 0.2, 0.12)], "arp": [HighpassFilter(300), LowpassFilter(7000), Delay(0.1875, 0.3, 0.2)], "pad": [HighpassFilter(130), LowpassFilter(5000), Reverb(0.7, wet_level=0.25)], "strings": [HighpassFilter(180), Reverb(0.6, wet_level=0.22)], "strhi": [HighpassFilter(250), Reverb(0.6, wet_level=0.22)], "piano": [HighpassFilter(60), Compressor(-30, 2.5, 10, 200), Reverb(0.8, wet_level=0.35)]}
        LV = {"kit": (-19, 0), "rock": (-23, 0), "bass": (-21.5, 0), "gtr_l": (-23, -0.8), "gtr_r": (-23, 0.8), "mute_l": (-28, -0.7), "mute_r": (-28.5, 0.7), "clean": (-29, 0.35), "lead": (-28, -0.15), "synth": (-31, 0.2), "arp": (-35, 0.4), "pad": (-33, 0), "strings": (-32, 0), "strhi": (-30, 0), "piano": (-28, 0)}
    mix = np.zeros((2, T), np.float32)
    for k, x in st.items():
        x = Pedalboard(FX[k])(x, SR); lv, p = LV[k]; x = to(x, lv)
        if k == "piano" and not GS: i = int(50 * 16 * S16 * SR); x = np.concatenate([x[:, :i] * db(8), x[:, i:] * db(-4.5)], 1)       # 落ちの「きみが呼んだら」を前へ、最後の和音は後ろへ
        if k in ("strings", "strhi"): m = x.mean(0); x = m + (x - m) * 0.6      # モノラルで痩せないよう広がりを狭める
        st[k] = pan(x, p) if p else x; mix += st[k]
    # 節ごとの大きさ: 盛り上げの小節はサビより小さく、外へ抜けた後をいちばん大きく
    g = np.zeros(T)
    for a, b, d in [(0, 4, -2), (10, 12, -2), (18, 21, -2), (23, 27, -2), (27, 28, -4), (49, 50, -4), (54, 56, -1.5), (56, 66, 1.2)] + ([] if GS else [(4, 10, -1.5), (12, 18, -2), (28, 32, -0.5), (48, 49, -2), (49, 50, -1), (50, 54, -0.5), (56, 66, 0.2)]): g[int(a * 16 * S16 * SR):int(b * 16 * S16 * SR)] = d
    mix *= db(g); st = {k: x * db(g) for k, x in st.items()}
    # 計器が死ぬ瞬間（32 小節）に伴奏も歌も断ち切り、短い響きだけ残す。ブレイクの最後の 1 拍も切る
    def gate(x, a, b, tail): i, j = int(a * 16 * S16 * SR), int(b * 16 * S16 * SR); e = np.ones(T, np.float32); n = j - i; e[i:j] = np.exp(-np.arange(n) / (tail * SR)); return x * e
    cut = mix.copy(); wet = Pedalboard([Reverb(0.9, wet_level=1, dry_level=0)])(gate(mix, 32, 50, 0.01), SR)
    late = sum(st[k] for k in ("pad", "str", "strings", "strhi", "piano") if k in st) + gate(sum(st[k] for k in ("bass", "drums", "kit", "rock") if k in st), 32, 46.9, 0.01); i32, i33, i50 = (int(b * 16 * S16 * SR) for b in (32, 32.02, 50))
    mix[:, i32:i50] = late[:, i32:i50] * np.where(np.arange(i50 - i32) < (i33 - i32), 0, 1); mix[:, i32:i50] += 0.13 * wet[:, i32:i50]; mix = gate(mix, 55.75, 56, 0.02)
    vm = np.zeros((2, T), np.float32)
    for w, x in vo.items():
        solo = np.zeros(T)                                       # 節ごとの歌の持ち上げ（dB）。最後の数行はテトのハモりが痩せる「い」段と「ん」
        for a, b, d in {"mai": [(4, 10, 2), (21, 22, 1.5), (28, 29, 4.5), (51, 52, 4), (52, 54, 1.5), (56, 65, 2.5)],
                        "teto": [(12, 18, 2.5), (22, 23, 4), (29, 30, 2.5), (50, 51, 2.5), (52, 54, 1.5), (56, 65, 2.5), (30.5, 30.625, 4), (56.25, 56.5, 6.5), (60, 60.125, 6.5), (61.5, 61.75, 6.5)]}[w]: solo[int(a * 16 * S16 * SR):int(b * 16 * S16 * SR)] = d
        solo = np.convolve(np.r_[solo[::441], 0], np.hanning(7)[1:-1] / np.hanning(7).sum(), "same").repeat(441)[:T]
        x = to(x, -20); x = Pedalboard([HighpassFilter(130), Compressor(-22, 3.5, 4, 90), PeakFilter(3200, 2.5, 0.9), PeakFilter(4500, 2 if w == "mai" else 0, 0.8), Gain(2)])(x[None], SR)[0] * db(solo).astype(np.float32); wavfile.write(OUT / f"vocal_{w}.wav", SR, x)
        fx = Pedalboard([Reverb(0.55, wet_level=0.22, dry_level=0.9), Delay(0.1875, 0.2, 0.1)]) if w == "mai" else Pedalboard([Reverb(0.25, wet_level=0.1, dry_level=0.95)]); x = fx(np.stack([x, x]), SR); vm += pan(x, 0) * 0 + x * np.array([[1.06], [0.94]] if w == "mai" else [[0.94], [1.06]], np.float32) * db(0.5 if w == "mai" else -0.5)
    vm = gate(vm, 32, 34, 0.012); vm = gate(vm, 64.75, 66, 0.12); mix = gate(mix, 64.45, 66, 0.18)
    np.savez_compressed(OUT / "stems.npz", band=mix.astype(np.float16), vocal=vm.astype(np.float16))
    full = Pedalboard([Compressor(-14, 1.8, 20, 200), Limiter(-1.5, 100)])((mix + vm) * db(-9), SR); assert np.isfinite(full).all(), "音が壊れている"; wavfile.write(OUT / "theme.wav", SR, full.T)
    I = float([l for l in subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", OUT / "theme.wav", "-af", "ebur128", "-f", "null", "-"], capture_output=True, text=True).stderr.splitlines() if "I:" in l][-1].split()[1])
    g = min(-17.5 - I, 1.3 - 20 * np.log10(np.abs(full).max()) - 1.5 - 0.5); subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", OUT / "theme.wav", "-af", f"volume={g}dB,alimiter=limit=0.84:level=false", "-b:a", "192k", GEN / "theme.mp3"], check=True); print("音量", I, "→ 調整", round(g, 1), "長さ", round(T / SR, 2))
