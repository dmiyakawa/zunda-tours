"""書き出した歌の点検: 音ごとの高さ（中ほど〜終わりの中央値）、大きさ、無音。使い方: check_vocal.py 歌い手=ファイル …"""
import sys, subprocess, numpy as np
from score import *
SR = 44100
def read(p): return np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", p, "-f", "f32le", "-ac", "1", "-ar", str(SR), "-"], capture_output=True).stdout, np.float32)
def f0(x, m):
    f = 440 * 2 ** ((m - 69) / 12); a = x - x.mean(); n = len(a); s = np.fft.irfft(np.abs(np.fft.rfft(a * np.hanning(n), 4 * n)) ** 2); lo, hi = int(SR / (f * 1.45)), int(SR / (f / 1.45)); k = lo + np.argmax(s[lo:hi]); return 12 * np.log2(SR / k / f)
if __name__ == "__main__":
    for arg in sys.argv[1:]:
        w, p = arg.split("=", 1); x = read(p); ns = parts()[w]; ok, bad = 0, []
        if abs(x).max() < 1e-4: print(p, "無音"); continue
        for a, d, m, k in ns:
            i, j = int((a + d * .35) * S16 * SR), int((a + d) * S16 * SR); y = x[i:j]; r = np.sqrt((y ** 2).mean()); W = 1400
            e = np.median([f0(y[q:q + W], m) for q in range(0, max(1, len(y) - W), 350)]) if r > .003 else 99
            if abs(e) < .6: ok += 1
            else: bad.append((round(float(e), 1), a // 16, k, round(float(20 * np.log10(r + 1e-9)))))
        print(p.split("/")[-1], "頂点", round(float(abs(x).max()), 2), "合った音", ok, "/", len(ns), bad)
