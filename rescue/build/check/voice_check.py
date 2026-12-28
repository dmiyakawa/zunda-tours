"""声の候補（wav）を文字起こしし、声の高さ（中央値）と長さ、最大音量を出す。
   uv run --with faster-whisper --with nvidia-cublas-cu12 --with "nvidia-cudnn-cu12<10" --with scipy python build/check/voice_check.py *.wav"""
import sys, glob, os, ctypes, importlib.util, pathlib
for m in ("nvidia.cublas.lib", "nvidia.cudnn.lib"):
    d = pathlib.Path(list(importlib.util.find_spec(m).submodule_search_locations)[0])
    for f in sorted(d.glob("lib*.so*")):
        try: ctypes.CDLL(str(f), mode=ctypes.RTLD_GLOBAL)
        except OSError: pass
import numpy as np
from faster_whisper import WhisperModel
from scipy.io import wavfile
from scipy.signal import resample_poly
w = WhisperModel("large-v3", device="cuda", compute_type="int8_float16", local_files_only=True)
def load(p):
    sr, x = wavfile.read(p)
    x = x / 32768 if x.dtype == np.int16 else x
    x = x.mean(1) if x.ndim > 1 else x
    return resample_poly(x, 16000, sr).astype(np.float32)
def f0(x, sr=16000):
    o = []
    for i in range(0, len(x) - 1024, 320):
        a = x[i:i+1024]
        if np.sqrt((a*a).mean()) < 0.02: continue
        a = a - a.mean(); c = np.correlate(a, a, "full")[1023:]; lo, hi = sr//450, sr//60
        k = lo + int(np.argmax(c[lo:hi]))
        if c[k] > 0.45 * c[0]: o.append(sr / k)
    return np.median(o) if o else 0, (np.percentile(o, 90) / np.percentile(o, 10)) if o else 0
for p in sorted(sum((glob.glob(a) for a in sys.argv[1:]), [])):
    x = load(p); s, _ = w.transcribe(x, language="ja", beam_size=3)
    h, r = f0(x)
    print(f"{os.path.basename(p):16} {len(x)/16000:4.1f}s {h:4.0f}Hz 幅{r:3.1f} peak{abs(x).max():.2f} {''.join(q.text for q in s)}", flush=True)
