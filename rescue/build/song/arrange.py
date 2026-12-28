"""テーマ曲の本番向けの伴奏の譜面（Ableton Live 用）。build_song.py の仮の譜面を骨組みに、人が弾いたような揺れ、
小さな音の刻み、左右で違うギター、低音の動き、弦とギターの対旋律を足す。位置と長さの単位は 16 分音符"""
import numpy as np
from build_song import TR, notes, root, tones, chord_at, midi, CH
from score import KEY, S16, N
rng = np.random.default_rng(160)
A = {k: [] for k in ("kit", "rock", "bass", "gtr_l", "gtr_r", "mute_l", "mute_r", "clean", "lead", "synth", "arp", "pad", "strings", "strhi", "piano")}
def put(tr, t, d, p, v): A[tr].append((float(t), float(d), int(p), float(v)))
def line(tr, bar, s, v, up=0, leg=0.97):
    for p, d, m, _ in notes(s)[0]: put(tr, bar * 16 + p, d * leg, m + KEY + up, v)
SAD, RUN, BIG = range(4, 10), range(12, 18), [*range(28, 32), *range(50, 54), *range(56, 64)]

# ---- ドラム: 骨組みを Dry Session Kit の並びへ移し、小さな刻みを足す
MAP = {36: 36, 38: 38, 42: 42, 46: 46, 49: 49, 57: 48, 51: 50, 48: 47, 45: 45, 41: 41}
for t, d, p, v in TR["drums"]:
    b = int(t // 16); x = t % 16
    if p in (42, 46) and b in BIG and b >= 50 and p == 46: continue                       # 最後のサビの刻みは下で書く
    if p == 42: v = v * (1.0 if x % 4 == 0 else 0.78)
    if p == 38 and b >= 49 and b < 50: v = v
    put("kit", t, d, MAP[p], v)
    if p in (36, 38, 48, 45, 41, 49) and v > 70: put("rock", t, d, {48: 47}.get(p, p), v * 0.92)
for b in [*SAD, *RUN]:                                                                       # A メロ: 小さなスネア
    for x in ((7, 9) if b % 2 else (9, 15)): put("kit", b * 16 + x, 1, 38, 34 + rng.integers(0, 8))
for b in RUN:
    put("kit", b * 16 + 14, 1.5, 46, 74)
for b in BIG:
    if b >= 50:                                                                              # 最後のサビ: 開いたハイハットとライドで押す
        for x in range(0, 16, 4): put("kit", b * 16 + x, 3, 50 if b >= 56 else 46, 100); put("kit", b * 16 + x + 2, 1.5, 50 if b >= 56 else 46, 74)
    if b % 4 == 3 and b not in (31, 53, 59, 63): put("kit", b * 16 + 14, 1, 38, 92); put("kit", b * 16 + 15, 1, 41, 104); put("rock", b * 16 + 15, 1, 41, 100)
    if b < 32:
        for x in range(2, 16, 4): put("kit", b * 16 + x, 1.5, 46, 70)
    for x in (3, 10, 13) if b == 61 else (6, 10, 13) if b == 60 else (10, 13) if b % 2 else (10,): put("kit", b * 16 + x, 1, 36, 96); put("rock", b * 16 + x, 1, 36, 86)

LEADIN = {1: 1, 29: 9, 51: 9, 57: 9, 60: 9, 62: 3}      # 小節: 譜面での音（0=C）。62 は導音 D# で「帰ろう」の解決へ
A["kit"] = [n for n in A["kit"] if not (n[2] == 42 and any(m[2] == 46 and abs(m[0] - n[0]) < 0.3 for m in A["kit"]))]      # 一つのハイハットは開くか閉じるか
for k in ("kit", "rock"): A[k] = [n for n in A[k] if not 26 * 16 + 8 <= n[0] < 27 * 16]                                 # 曲がる直前に一度抜く
# ---- 低音: 八分の刻みに、つなぎの音と 1 オクターブ上を足す
for t, d, p, v in TR["bass"]:
    b = int(t // 16); x = t % 16; q = p
    if (b in BIG or b in range(0, 4)) and x == 14 and CH.get(b + 1):                          # 次の和音へ半音か全音で寄る
        n = root(chord_at(b + 1), 28); q = n - 2 if n > p else n + 2 if n < p else p + 12
        if b in LEADIN: q = min((k for k in range(26, 52) if (k - KEY) % 12 == LEADIN[b]), key=lambda k: (abs(k - p), k))   # 調の外へ出る所は音を決めておく
    elif b in BIG and x in (6,): q = p + 12
    elif b in RUN and x == 10: q = p + 7 if p + 7 < 47 else p - 5
    put("bass", t, d * (1.0 if b in BIG else 0.93), q, v)

# ---- ギター: 左右で別に弾く。左は太い五度、右は一つ上の形。最後のサビは右が三和音
for t, d, p, v in TR["gl"]: put("gtr_l", t, d * 0.99, p, v)
last = None
for t, d, p, v in TR["gr"]:
    t0 = round(t - 0.12, 3); b = int(t0 // 16)
    if b >= 56: 
        if t0 != last:
            c = chord_at(b, t0 % 16); r = root(c, 40); third = 3 if c.endswith("m") else 4
            for i in (0, 7, 12, 12 + third): put("gtr_r", t0 + 0.1, d, r + i, v - 4)
        last = t0
    elif b in BIG:                                                                          # サビは左より上の転回
        if t0 != last: [put("gtr_r", t0 + 0.1, d * 0.98, root(chord_at(b, t0 % 16), 40) + i, v - 2) for i in (7, 12, 19)]
        last = t0
    else: put("gtr_r", t0 + 0.1, d * 0.98, p, v - 2)
for t, d, p, v in TR["mute"]:
    put("mute_l", t, d * 0.8, p, v)
    if t // 16 >= 8: put("mute_r", t + 0.08, d * 0.8, p, v - 3)

# ---- 前奏のリフはギターと合成音の二つで。最後は一つ上で戻す
from build_song import RIFF
for b in range(4): line("lead", b, RIFF[b], 104); line("synth", b, RIFF[b], 92, up=0)
line("lead", 57, "x:F#5:12 x:G#5:4", 84); line("lead", 59, "r:12 x:F#5:2 x:G#5:2", 88)
line("lead", 61, "r:8 x:G#5:4 x:F#5:2 x:E5:2", 88); line("lead", 62, "x:C#5:8 x:D#5:8", 84); line("lead", 63, "x:G#5:24", 92)
for b in (18, 19, 20): line("lead", b, "r:6 x:E4:2 x:G4:2 x:F#4:3 x:E4:3" if b < 20 else "r:2 x:E4:2 x:G4:2 x:A4:2 x:B4:8", 96)      # 炎: 低い短い返し
line("lead", 23, "r:4 x:F#4:4 x:E4:4 x:F#4:4", 80); line("lead", 25, "r:4 x:B4:4 x:A4:4 x:B4:4", 86); line("lead", 27, "x:C#5:4 x:D5:4 x:E5:4 x:A5:4", 98)   # 右折: 上へ登る

# ---- 鳴らす音で隙間を埋める: A2 と B は澄んだギターの分散、右折とサビは合成音
for t, d, p, v in TR["arp"]:
    b = int(t // 16); (put("clean", t, 3.5, p - 12, v + 14) if b in (*RUN, 21, 22) else put("arp", t, d, p, v))
for t, d, p, v in TR["pad"]: put("pad", t, d, p, v)
for t, d, p, v in TR["str"]: put("strings", t, d, p, v + 6)
for bar, s in ((28, "x:D5:8 x:B4:8"), (29, "x:E5:8 x:C#5:8"), (30, "x:F#5:8 x:A5:8"), (31, "x:F#5:4 x:G#5:4 x:A#5:4 x:C#6:4"), (50, "x:D5:8 x:G5:8"), (51, "x:E5:8 x:A5:8"), (52, "x:A5:16"), (53, "x:F#5:8 x:B5:8"),
               (56, "x:E5:8 x:A5:8"), (57, "x:F#5:8 x:B5:8"), (58, "x:B5:16"), (59, "x:G#5:16"), (60, "x:E5:8 x:A5:8"), (61, "x:B5:16"), (62, "x:A5:8 x:B5:8"), (63, "x:B5:16")): line("strhi", bar, s, 92, leg=1.0)

# ---- ピアノ: 落ちは「きみが呼んだら」。その前はほとんど鳴らさない。最後のサビは和音を打つ
for t, d, p, v in TR["piano"]: put("piano", t, d, p, v)
for bar, s in ((38, "r:8 x:E4:14"), (42, "r:4 x:A4:6 x:B4:12")): line("piano", bar, s, 46)
for b in (46, 47, 48, 49):
    for i in tones(chord_at(b)) if b > 46 else (): put("piano", b * 16, 15, (i + KEY) % 12 + 60, 50 + 7 * (b - 46))
    put("piano", b * 16, 15, root(chord_at(b), 40), 54 + 7 * (b - 46))
for b in range(56, 64):
    for x in (0, 6, 8) if b % 2 == 0 else (0, 8, 12):
        for i in tones(chord_at(b, x)): put("piano", b * 16 + x, 3.6, (i + KEY) % 12 + 72, 88)
        put("piano", b * 16 + x, 3.6, root(chord_at(b, x), 40), 84)

# ---- 歌が和音の隣の音に留まる所は、同じ高さの半音隣を伴奏が鳴らさない: (小節, から, まで, 譜面での音)
for b, x0, x1, pc in ((57, 8, 12, 3), (59, 8, 12, 4), (63, 0, 4, 4)):
    lo, hi = b * 16 + x0 - 0.3, b * 16 + x1
    for k in ("gtr_r", "piano", "strings", "strhi", "arp", "pad", "lead"):
        o = []
        for t, d, p, v in A[k]:
            if (p - KEY) % 12 != pc or t >= hi - 0.3 or t + d <= lo + 0.3: o.append((t, d, p, v)); continue
            if t < lo: o.append((t, lo - t, p, v))
            if t + d > hi + 1: o.append((hi, t + d - hi, p, v))
        A[k] = o
# ---- 人の揺れ: 楽器ごとに時刻と強さをずらす。断ち切り（32 の頭）と小節頭の強打は動かさない
SW = {"kit": (4, 5), "rock": (0, 4), "bass": (4, 5), "gtr_l": (6, 5), "gtr_r": (9, 6), "mute_l": (5, 7), "mute_r": (8, 7), "clean": (7, 7), "lead": (6, 4), "synth": (0, 2), "arp": (0, 5), "pad": (0, 2), "strings": (8, 4), "strhi": (6, 4), "piano": (8, 5)}
def live():
    """Live に渡す形: [(楽器, [(拍, 長さ, 高さ, 強さ)])]"""
    out = {}
    for k, xs in A.items():
        ms, dv = SW[k]; sh = {}; o = []
        for t, d, p, v in sorted(xs):
            j = 0 if t % 16 == 0 else sh.setdefault(round(t, 2), float(np.clip(rng.normal(0, ms), -2 * ms, 2 * ms)) / 1000 / S16)   # 同時に弾く音は一緒にずれる
            if t < 512 < t + d and k != "piano": d = 512 - t                                     # 32 小節の頭で必ず切る
            if k in ("strings", "strhi") and t % 512: j -= 0.045 / S16                               # 弦は立ち上がりが遅いので先に弾き始める
            o.append((max(0, t + j) / 4, d / 4, p, v + rng.normal(0, dv)))
        out[k] = o
    return out
if __name__ == "__main__":
    for k, v in live().items(): print(k, len(v), "音", "高さ", min(x[2] for x in v), max(x[2] for x in v), "終わり", round(max(x[0] + x[1] for x in v) / 4, 2), "小節")
