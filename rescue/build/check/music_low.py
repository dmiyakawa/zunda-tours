"""曲の帯域ごとの割合と、打楽器の強さを比べる。 uv run --with librosa --with soundfile python build/check/music_low.py 曲…
sub 20〜60 / low 60〜150 / lowmid 150〜400 / mid 400〜2k / high 2k〜 の、全体に対する dB。punch: 150Hz 以下の音の立ち上がりの強さ（大きいほど太鼓が効いている）、hits: 1 秒あたりの低い一打の数"""
import subprocess, sys, warnings; warnings.filterwarnings("ignore")
import numpy as np, librosa
from concurrent.futures import ThreadPoolExecutor
B = [(20, 60), (60, 150), (150, 400), (400, 2000), (2000, 11000)]
def one(f):
    y = np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-ac", "1", "-ar", "22050", "-f", "f32le", "-"], capture_output=True, check=True).stdout, "<f4")
    S = np.abs(librosa.stft(y, n_fft=4096, hop_length=512)) ** 2; fr = librosa.fft_frequencies(sr=22050, n_fft=4096); tot = S.sum()
    r = [10 * np.log10(S[(fr >= a) & (fr < b)].sum() / tot + 1e-9) for a, b in B]
    lo = np.sqrt(np.abs(librosa.stft(y, n_fft=1024, hop_length=256))[1:7].sum(0)); d = np.maximum(0, np.diff(lo)); p = d.std() / (lo.mean() + 1e-9)
    on = librosa.util.peak_pick(d / (d.max() + 1e-9), pre_max=6, post_max=6, pre_avg=20, post_avg=20, delta=0.12, wait=10)
    t = librosa.feature.tempo(y=y, sr=22050)[0]
    return f"{f.split('/')[-1]:18}" + " ".join(f"{x:6.1f}" for x in r) + f"  punch {p:.3f}  hits {len(on) / (len(y) / 22050):.2f}  bpm {t:.0f}"
print(" " * 18 + "   sub    low lowmid    mid   high")
with ThreadPoolExecutor(4) as ex:
    for x in ex.map(one, sys.argv[1:]): print(x, flush=True)
