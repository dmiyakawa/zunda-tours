"""書き出した歌の高さを実測し、譜面から離れすぎた所だけ寄せる補正（Synthesizer V の pitchDelta、単位はセント）を vocal_pitch.json に書く。
使い方: fit_pitch.py [--add] 歌い手=ファイル …（--add は今の補正に足す）"""
import json, sys, numpy as np
from pathlib import Path
from score import *
from check_vocal import read, SR
HOP = 441; F = Path(__file__).parent / "vocal_pitch.json"; KEEP = 0.25    # 譜面から 0.25 半音までの揺れは残す
def target(ns, n):
    m = np.full(n, np.nan)
    for a, d, p, _ in ns: m[int(a * S16 * 100):int((a + d) * S16 * 100)] = p
    i = np.arange(n); ok = ~np.isnan(m); gap = ~ok; m = np.interp(i, i[ok], m[ok]); w = np.hanning(9)[1:-1]     # 約 60ms で移る
    return np.convolve(np.pad(np.roll(m, -1), 3, mode="edge"), w / w.sum(), "valid"), gap
def contour(x, m):
    """10ms ごとの高さと確からしさ（譜面の上下 7 半音から探す）"""
    n = min(len(m), (len(x) - 2048) // HOP); f, c = np.full(len(m), np.nan), np.zeros(len(m)); win = np.hanning(1764)
    for i in range(3, n):
        y = x[i * HOP - 882:i * HOP + 882]
        if len(y) < 1764 or np.sqrt((y ** 2).mean()) < .004: continue
        y = (y - y.mean()) * win; s = np.fft.irfft(np.abs(np.fft.rfft(y, 4096)) ** 2)[:1000] / (np.fft.irfft(np.abs(np.fft.rfft(win, 4096)) ** 2)[:1000] + 1e-6); g = 440 * 2 ** ((m[i] - 69) / 12); lo, hi = int(SR / g / 1.5), int(SR / g * 1.5) + 1; k = lo + np.argmax(s[lo:hi]); c[i] = s[k] / s[0]; q = s[k - 1] - 2 * s[k] + s[k + 1]; k = k + (0.5 * (s[k - 1] - s[k + 1]) / q if q < 0 else 0); f[i] = 69 + 12 * np.log2(SR / k / 440)
    return f, c
def allow(ns, n):
    """補正してよい量（半音）。音の頭と終わりは自然な移り変わりを残し、長い音は揺れを残す。大きく跳ぶ音だけは遅れを取り戻す"""
    a = np.zeros(n); prev = None
    for s, d, p, _ in ns:
        i, j = int(s * S16 * 100), int((s + d) * S16 * 100); e = 3 if d <= 3 else 6; leap = prev and prev[0] + prev[1] == s and abs(p - prev[2]) >= 4; prev = (s, d, p); w = np.minimum(1, np.minimum(np.arange(j - i) / (2 if leap else e), np.arange(j - i)[::-1] / e)) * (5 if leap else 2)
        if d >= 8: w[10:] = 0
        a[i:j] = w
    return a
def error(w, p):
    x = read(p); ns = parts()[w]; m, gap = target(ns, int(END_BAR * 16 * S16 * 100)); f, c = contour(x, m); e = f - m; ok = (c > .6) & ~np.isnan(e) & ~gap; return e, ok, gap
if __name__ == "__main__":
    old = json.loads(F.read_text()) if "--add" in sys.argv else {}; out = dict(old)
    for a in [x for x in sys.argv[1:] if "=" in x]:
        w, p = a.split("=", 1); e, ok, gap = error(w, p); i = np.arange(len(e)); print(w, "有声の割合", round(ok.sum() / (~gap).sum(), 2), "ずれの中央値", round(float(np.median(np.abs(e[ok]))), 2), "0.6 半音超", round(float((np.abs(e[ok]) > .6).mean()), 3))
        d = np.where(ok, -np.sign(e) * np.maximum(0, np.abs(np.nan_to_num(e)) - KEEP), np.nan); lim = allow(parts()[w], len(e)); d = np.clip(np.nan_to_num(d), -lim, lim)   # 声の無い所は直さない
        d = np.convolve(np.pad(d, 3, mode="edge"), np.hanning(9)[1:-1] / np.hanning(9).sum(), "valid") * 100; t = i[::2]; v = np.clip(d[::2], -600, 600)
        if w in old: o = old[w]; v = v + np.interp(t * .01 / S16 * 176400000, o[::2], o[1::2])
        out[w] = [q for a_, b_ in zip(t, v) for q in (int(a_ * .01 / S16 * 176400000), round(float(b_), 1))]
    if "--dry" not in sys.argv: F.write_text(json.dumps(out))
