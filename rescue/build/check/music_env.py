"""曲の大きさの移り変わり（0.5 秒ごとの dB）と、強く鳴る時刻・終わり方を見る。 uv run --with numpy python build/check/music_env.py 曲…"""
import subprocess, sys
import numpy as np
for f in sys.argv[1:]:
    a = np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-ac", "1", "-ar", "8000", "-f", "f32le", "-"], capture_output=True, check=True).stdout, "<f4")
    r = lambda n: np.sqrt((a[:len(a) // n * n].reshape(-1, n) ** 2).mean(1)) + 1e-6
    db = 20 * np.log10(r(4000)); on = np.flatnonzero(20 * np.log10(r(400)) > -45); f10 = 20 * np.log10(r(400)); up = [round(i * .05, 2) for i in range(4, len(f10)) if f10[i] - f10[i - 4:i].mean() > 9]
    step = 1 if len(db) < 60 else 10
    if step > 1: db = np.array([db[i:i + step].mean() for i in range(0, len(db), step)])
    print(f, f"{len(a) / 8000:.1f}s 音のある所 {on[0] * .05:.2f}〜{on[-1] * .05:.2f}s\n  {step * .5:g}秒ごと", *(f"{x:.0f}" for x in db), "\n  急に強くなる", up[:14])
