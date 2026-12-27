"""Live で書き出した楽器ごとの音の点検: 頂点、音量、明るさ、高さ（譜面の音の強さ対 半音隣）、立ち上がりのずれ。使い方: check_stems.py フォルダ"""
import sys, numpy as np
from concurrent.futures import ThreadPoolExecutor
from scipy.io import wavfile
from arrange import live
SR = 44100; B = 60 / 160
def one(a):
    k, ns = a; sr, x = wavfile.read(f"{sys.argv[1]}/theme {k}.wav"); x = x.astype(np.float32); m = x.mean(1); act = np.abs(m) > 1e-4; r = np.sqrt((m[act] ** 2).mean()) if act.any() else 0
    s = np.abs(np.fft.rfft(m[: 2 ** 21])) ** 2; f = np.fft.rfftfreq(2 ** 21, 1 / SR); cen = (s * f).sum() / (s.sum() + 1e-9); res, off, cents = [], [], []
    if k not in ("kit", "rock"):
        for t, d, p, v in ns[:: max(1, len(ns) // 60)]:
            i = int((t * B + .04) * SR); n = int(min(d * B, .5) * SR) - 1500
            if n < 3500: continue
            w = m[i:i + n] * np.hanning(n); q = np.abs(np.fft.rfft(w, 2 ** 17)); g = np.fft.rfftfreq(2 ** 17, 1 / SR); e = lambda c: max(q[(g > 440 * 2 ** ((p + c - 69) / 12 + h) * .985) & (g < 440 * 2 ** ((p + c - 69) / 12 + h) * 1.015)].max() for h in (0, 1))
            res.append(20 * np.log10((e(0) + 1e-9) / (max(e(-1), e(1)) + 1e-9))); f0 = 440 * 2 ** ((p - 69) / 12); z = (g > f0 * .97) & (g < f0 * 1.03); cents.append(1200 * np.log2(g[z][np.argmax(q[z])] / f0))
    env = np.abs(m); h = 88; env = env[: len(env) // h * h].reshape(-1, h).max(1); dv = np.maximum(0, np.diff(np.log(env + 1e-4)))
    for t in sorted({round(n[0], 3) for n in ns}):
        i = int(t * B * SR / h); w = dv[max(0, i - 15):i + 40]
        if len(w) > 30 and w.max() > .25: off.append((np.argmax(w) - min(i, 15)) * h / SR * 1000)
    return f"{k:8} 頂点 {np.abs(x).max():.2f} 音量 {20 * np.log10(r + 1e-9):6.1f} dB 明るさ {cen:5.0f}Hz 左右差 {20 * np.log10(np.sqrt(((x[:, 0] - x[:, 1]) ** 2).mean() / ((x[:, 0] + x[:, 1]) ** 2).mean() + 1e-9)):6.1f} 高さ {np.median(res) if res else 0:5.1f} dB上 {np.mean(np.array(res) > 0) * 100 if res else 0:3.0f}% ずれ {np.median(cents) if cents else 0:4.0f}セント 立ち上がり {np.median(off) if off else -1:4.0f}ms"
with ThreadPoolExecutor(3) as ex: [print(l, flush=True) for l in ex.map(one, live().items())]
