"""仮の曲の点検: 歌の音程（半音のずれ）、節ごとの伴奏と歌の大きさ、断ち切り・歌い出しの時刻"""
import numpy as np, yaml
from pathlib import Path
from scipy.io import wavfile
from score import *
O = Path(__file__).resolve().parents[2] / ".local/song"; SR = 44100
def f0(x, m):
    f = 440 * 2 ** ((m - 69) / 12); a = x - x.mean(); n = len(a); s = np.fft.irfft(np.abs(np.fft.rfft(a * np.hanning(n), 4 * n)) ** 2); lo, hi = int(SR / (f * 1.35)), int(SR / (f / 1.35)); k = lo + np.argmax(s[lo:hi]); return 12 * np.log2(SR / k / f)
for w, ns in parts().items():
    x = wavfile.read(O / f"vocal_{w}.wav")[1]; e = []
    for a, d, m, k in ns:
        i, j = int((a + d * 0.45) * S16 * SR), int((a + d * 0.95) * S16 * SR); y = x[i:j]; e.append((99 if np.sqrt((y ** 2).mean()) < 0.01 else f0(y, m), a // 16, k))
    v = np.array([z[0] for z in e]); print(w, len(ns), "音 / 0.5 半音以内", int((abs(v) < 0.5).sum()), "/ 外れ", [(round(float(a), 1), b, k) for a, b, k in e if abs(a) >= 0.5])
z = np.load(O / "stems.npz"); B, V = z["band"].astype(np.float32), z["vocal"].astype(np.float32); L = lambda x: round(20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-9), 1)
for a, b, n in [(0, 4, "前奏"), (4, 10, "A1"), (10, 12, "隔壁"), (12, 18, "A2"), (18, 21, "炎"), (21, 23, "B"), (23, 28, "右折"), (28, 32, "サビ前半"), (32, 45, "落ち"), (45, 50, "落ち後"), (50, 54, "最後 前半"), (54, 56, "ブレイク"), (56, 64, "最後 後半"), (64, 65, "余韻")]:
    s = slice(int(a * 16 * S16 * SR), int(b * 16 * S16 * SR)); print(f"{n:8} 伴奏 {L(B[:, s])} 歌 {L(V[:, s])}")
F = wavfile.read(O / "theme.wav")[1]
for n, t in [("32 の断ち切り", 48.0), ("ブレイク最後の拍", 55.75 * 1.5), ("最後の切れ", 64.45 * 1.5)]:
    print(n, "直前", L(F[int((t - .15) * SR):int(t * SR)]), "直後 0.05〜0.2 秒", L(F[int((t + .05) * SR):int((t + .2) * SR)]))
