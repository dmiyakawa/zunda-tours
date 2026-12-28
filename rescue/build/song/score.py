"""テーマ曲「連れて帰ろう」（仮）の譜面。小節 0 = 場面 10 の始まり。長さの単位は 16 分音符。
割り付けは work-misc の .ai/logs/20261227_004/song.yaml と同じ。音の高さはニ長調で書き、KEY だけ移調して鳴らす"""
BPM = 160
KEY = -2                 # 全体を 1 音下げる（Mai の得意な音域 B3〜B4 に寄せる）。実際の調はハ長調、最後はニ長調
S16 = 60 / BPM / 4       # 16 分音符の秒
END_BAR = 65

N = {n: i for i, n in enumerate(["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"])}
def midi(s): return N[s[:-1]] + 12 * (int(s[-1]) + 1)

# [始まりの小節, 歌い手, "かな:高さ:長さ …"]。r:長さ は休み。っ は短い休みで表す（「どっち」だけは音として歌わせる）
VOCAL = [
    (4, "mai", "わ:F#4:2 ら:F#4:3 r:1 て:F#4:2 と:E4:2 い:D4:2 わ:E4:2 れ:F#4:2 て:D4:2 わ:D4:2 ら:E4:3 r:1 た:D4:4 r:4"),
    (6, "mai", "か:F#4:2 り:F#4:2 て:F#4:2 き:E4:2 た:F#4:2 こ:A4:2 と:A4:2 ば:G4:2 で:F#4:2 う:E4:2 た:E4:3 r:1 た:C#4:4 r:4"),
    (8, "mai", "な:D4:2 の:E4:2 に:F#4:4 は:B4:2 く:A4:2 しゅ:A4:2 が:A4:2 う:G4:2 れ:F#4:2 し:E4:2 く:D4:2 て:D4:4 r:4"),
    (12, "teto", "ひ:F#4:2 と:F#4:2 り:F#4:2 の:E4:2 よ:D4:2 る:E4:2 に:F#4:2 か:F#4:2 お:E4:2 を:D4:2 あ:D4:2 ら:E4:3 r:1 て:D4:4 r:2"),
    (14, "teto", "ど:A4:2 っ:A4:1 ち:A4:1 が:A4:2 ほ:B4:2 ん:A4:2 と:F#4:3 r:1 か:E4:2 が:F#4:2 み:G4:2 に:F#4:2 き:E4:2 い:D4:2 た:E4:4 r:2"),
    (16, "teto", "ど:F#4:2 っ:F#4:1 ち:F#4:1 も:F#4:2 だ:A4:2 ま:A4:1 r:1 て:A4:2 こ:B4:1 r:1 ち:A4:2 を:F#4:2 み:G4:2 て:E4:2 た:D4:4 r:6"),
    (21, "mai", "じょ:B4:2 お:B4:2 ず:A4:2 ね:B4:3 r:1 て:D5:4 r:2"),
    (22, "teto", "だ:E4:2 れ:E4:2 の:D4:2 こ:E4:4 と:C#4:4 r:2"),
    (28, "mai", "わ:B4:2 ら:B4:1 r:1 た:A4:2 か:B4:2 お:D5:2 も:B4:4 r:2"),
    (29, "teto", "だ:C#5:2 ま:C#5:1 r:1 た:B4:2 か:C#5:2 お:E5:2 も:C#5:4 r:2"),
    (30, "both1", "き:A4:2 み:C#5:2 が:C#5:2 よ:C#5:2 ん:C#5:2 だ:B4:2 ら:A4:4 あ:A#4:16"),   # 32 小節目の頭で断ち切る
    (50, "teto", "わ:B4:2 ら:B4:1 r:1 た:A4:2 か:B4:2 お:D5:2 も:B4:4 r:2"),
    (51, "mai", "だ:C#5:2 ま:C#5:1 r:1 た:B4:2 か:C#5:2 お:E5:2 も:C#5:4 r:2"),
    (52, "both", "き:A4:2 み:C#5:2 が:C#5:2 よ:C#5:2 ん:C#5:2 だ:B4:2 ら:A4:4 ふ:B4:2 り:C#5:2 む:D5:2 く:C#5:2 か:B4:2 ら:B4:2 r:4"),
    (56, "unison", "ぜ:E5:4 ん:C#5:4 ぶ:C#5:6 r:2 わ:B4:4 た:D#5:4 し:E5:4 だ:D#5:2 r:2"),
    (58, "both", "ひ:B4:2 と:B4:2 つ:D#5:4 も:B4:6 お:B4:2 い:C#5:2 て:C#5:4 か:E5:2 な:D#5:4 い:C#5:2 r:2"),
    (60, "both", "き:C#5:2 み:C#5:2 も:E5:4 あ:C#5:2 の:C#5:2 こ:D#5:2 も:E5:2 い:E5:1 r:2 しょ:D#5:5 に:B4:4 r:4"),
    (62, "both", "つ:A4:4 れ:C#5:4 て:C#5:4 か:B4:4 え:D#5:4 ろ:E5:4 お:E5:20"),               # 64 小節の途中まで伸ばす
]
# 和音: 小節 → (根音, 種類)。半小節で変わる所は二つ
CH = {}
def ch(bar, *xs):
    for i, x in enumerate(xs): CH[bar + i] = x if isinstance(x, tuple) else (x,)
ch(0, "Bm", "G", "D", "A"); ch(4, "Bm", "G", "D", "A", "Bm", "G"); ch(10, "A", "A"); ch(12, "Bm", "G", "D", "A", "Bm", "G"); ch(18, "Em", "G", "A"); ch(21, "G", "A")
ch(23, "Bm", "A", "G", "G", "A"); ch(28, "G", "A", "F#m", "F#"); ch(33, *["Bm"] * 11); ch(44, "G", "A", "Bm", "Bm", "G", "A"); ch(50, "G", "A", "F#m", "Bm"); ch(54, "B", "B")
ch(56, "A", "B", "G#m", "C#m", "A", "G#m", ("F#m", "B"), "E", "E")
SCALE = {"D": [2, 4, 6, 7, 9, 11, 1], "E": [4, 6, 8, 9, 11, 1, 3]}

def notes(line):
    """[(16 分での位置, 長さ, 高さ, かな)]（高さは移調前）"""
    out, p = [], 0
    for w in line.split():
        a = w.split(":")
        if a[0] == "r": p += int(a[1]); continue
        out.append((p, int(a[2]), midi(a[1]), a[0])); p += int(a[2])
    return out, p

def chord_at(bar, pos=0):
    c = CH.get(bar); return None if not c else c[1] if len(c) > 1 and pos >= 8 else c[0]
def tones(c):
    r = N[c.rstrip("m")]; return [r, (r + (3 if c.endswith("m") else 4)) % 12, (r + 7) % 12]

def harmony(p, bar, pos):
    """下のハモり: 調の音階で 3 度下。和音とぶつかるなら 4 度下の和音の音"""
    sc = SCALE["E" if bar >= 54 else "D"]; q = p - 3
    while q % 12 not in sc: q -= 1
    c = chord_at(bar, pos)
    if c and q % 12 not in tones(c):
        for d in (0, -1, -2, -3, -4):
            if (q + d) % 12 in tones(c): return q + d
    return q

def parts():
    """歌い手ごとの [(曲の頭からの 16 分, 長さ, 高さ（移調済み）, かな)]"""
    out = {"mai": [], "teto": []}
    for bar, who, line in VOCAL:
        ns, _ = notes(line)
        for p, d, m, k in ns:
            a = bar * 16 + p; b, q = divmod(a, 16)
            if who in ("mai", "teto"): out[who].append((a, d, m + KEY, k)); continue
            out["mai"].append((a, d, m + KEY, k)); out["teto"].append((a, d, (m if who == "unison" else harmony(m, b, q)) + KEY, k))
    return {k: sorted(v) for k, v in out.items()}

if __name__ == "__main__":
    for bar, who, line in VOCAL:
        ns, p = notes(line); print(bar, who, "".join(n[3] for n in ns), len(ns), "音", p, "/ 16 =", p / 16)
        assert p <= 32 or bar == 62
    for w, v in parts().items():
        print(w, "音域", min(n[2] for n in v), max(n[2] for n in v)); assert all(a[0] + a[1] <= b[0] for a, b in zip(v, v[1:])), "重なり"
