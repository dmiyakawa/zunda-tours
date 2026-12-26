"""ずんだツアーズの素材（音声・口パク・立ち絵）を作る。

tts/ の ttsx（VOICEVOX クライアントと PSD 合成）を流用する。tts の venv で実行する:

    tts/.venv/bin/python zunda-tours/build/build_assets.py

前提: VOICEVOX ENGINE が http://127.0.0.1:50021 で動いていること（tts/systemd/README.md）、
      立ち絵 PSD が .local/cache/tts/tachie/ に展開されていること（ttsx fetch-assets）。

出力: zunda-tours/web/assets/gen/
    voice/<id>.mp3   台詞の音声
    tachie/<who>_<face>_<mouth>.webp   立ち絵（mouth = closed/half/open/blink）
    icon/icon-<px>.png                 アプリのアイコン（漆黒のめたん）
    data.js          台詞・立ち絵の一覧（window.ZT_DATA。file:// でも読めるよう JS にしている）
"""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
APP = HERE.parent
REPO = APP.parent
sys.path.insert(0, str(REPO / "tts" / "src"))

import numpy as np  # noqa: E402
import yaml  # noqa: E402
from PIL import Image, ImageFilter  # noqa: E402

from ttsx.config import Profile  # noqa: E402
from ttsx.psd import RigCache  # noqa: E402
from ttsx.render import MOUTH_BY_VOWEL  # noqa: E402
from ttsx.voicevox import SAMPLE_RATE, VoicevoxClient  # noqa: E402
from ttsx.config import CACHE_ROOT  # noqa: E402

OUT = APP / "web" / "assets" / "gen"
TACHIE_HEIGHT = 720


def write_wav(path: Path, audio: np.ndarray) -> None:
    import wave

    pcm = (np.clip(audio, -1, 1) * 32767).astype("<i2")
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SAMPLE_RATE)
        w.writeframes(pcm.tobytes())


def mouth_track(moras, duration: float) -> list[list]:
    """モーラ列 -> [[時刻, 口の形], ...]（形が変わる点だけ）。"""
    track: list[list] = [[0.0, "closed"]]
    for m in moras:
        shape = MOUTH_BY_VOWEL.get(m.vowel, "closed")
        # 短いモーラでも口が動いて見えるよう、母音の最後に少しだけ閉じ気味にする
        if track[-1][1] != shape:
            track.append([round(m.start, 3), shape])
        if shape != "closed" and m.end - m.start > 0.09:
            track.append([round(m.end - 0.035, 3), "half" if shape == "open" else "closed"])
    track.append([round(duration, 3), "closed"])
    # 同じ形の連続を畳む
    out: list[list] = []
    for t, s in track:
        if out and out[-1][1] == s:
            continue
        out.append([t, s])
    return out


def build_voices(conf: dict, client: VoicevoxClient, force: bool) -> dict:
    vdir = OUT / "voice"
    vdir.mkdir(parents=True, exist_ok=True)
    meta_path = OUT / "voice_meta.json"
    old = json.loads(meta_path.read_text()) if meta_path.exists() else {}
    meta: dict = {}
    for ln in conf["lines"]:
        sp = conf["speakers"][ln["who"]]
        style = ln.get("style", sp.get("style", "normal"))
        params = dict(
            text=ln.get("say", ln["text"]),
            speaker=sp["styles"][style],
            speed=ln.get("speed", sp.get("speed", 1.0)),
            pitch=ln.get("pitch", sp.get("pitch", 0.0)),
            intonation=ln.get("intonation", sp.get("intonation", 1.0)),
            volume=ln.get("volume", sp.get("volume", 1.0)),
            post=ln.get("post", 0.15),
        )
        key = hashlib.sha1(json.dumps(params, sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:12]
        mp3 = vdir / f"{ln['id']}.mp3"
        prev = old.get(ln["id"])
        if not force and prev and prev.get("key") == key and mp3.exists():
            meta[ln["id"]] = prev
            continue
        text = params.pop("text")
        speaker = params.pop("speaker")
        post = params.pop("post")
        syn = client.synthesize(text, speaker, pre=0.05, post=post, **params)
        with tempfile.TemporaryDirectory() as td:
            wav = Path(td) / "a.wav"
            write_wav(wav, syn.audio)
            subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(wav), "-ac", "1",
                            "-ar", "44100", "-b:a", "80k", str(mp3)], check=True)
        meta[ln["id"]] = dict(key=key, duration=round(syn.duration, 3),
                              mouth=mouth_track(syn.moras, syn.duration))
        print(f"voice {ln['id']}: {syn.duration:.2f}s  {text}")
    meta_path.write_text(json.dumps(meta, ensure_ascii=False, indent=1))
    return meta


def darken(img: Image.Image, y0: float = 0.30, lo: float = 0.16) -> Image.Image:
    """闇落ち: 上から下へ抜ける影を顔にかけ、全体を少し紫寄りに沈める。"""
    w, h = img.size
    rgb = np.asarray(img.convert("RGBA")).astype(np.float32) / 255.0
    y = np.linspace(0, 1, h)[:, None] * np.ones((1, w))
    # 頭〜目の下あたりまで濃い影、口元で抜けて、首から下はやや暗い程度
    shade = np.clip((y - y0) / 0.12, 0, 1)             # 0: 濃い影, 1: 影なし
    k = lo + 0.40 * shade                              # 明るさの係数
    tint = np.array([0.78, 0.60, 1.0])                   # 紫寄り
    out = rgb.copy()
    out[..., :3] = rgb[..., :3] * k[..., None] * tint
    # 目（青い虹彩）だけは影の中で赤く光らせる
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    eye = (b > r + 0.12) & (b > g + 0.04) & (y > y0 - 0.12) & (y < y0 + 0.06) & (rgb[..., 3] > 0.5)
    lum = (0.3 * r + 0.59 * g + 0.11 * b)[..., None]
    glow = np.clip(np.array([1.0, 0.16, 0.36]) * (0.55 + lum * 1.6), 0, 1)
    out[..., :3] = np.where(eye[..., None], glow, out[..., :3])
    return Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8), "RGBA")


def build_tachie(conf: dict, force: bool) -> dict:
    tdir = OUT / "tachie"
    tdir.mkdir(parents=True, exist_ok=True)
    cache = RigCache(CACHE_ROOT / "rendered")
    result: dict = {}
    for who, sp in conf["speakers"].items():
        if "profile" not in sp:
            continue
        prof = Profile.load(sp["profile"])
        t = prof.tachie
        mouth, blink = t["mouth"], t["blink"]
        crop = t.get("crop")
        faces: dict = {}
        size = None
        for face in sp["faces"]:
            base = prof.expression(face, gaze=sp.get("gaze"))
            variants = {
                "closed": {mouth["group"]: mouth["closed"]},
                "half": {mouth["group"]: mouth["half"]},
                "open": {mouth["group"]: mouth["open"]},
                "blink": {mouth["group"]: mouth["closed"], blink["group"]: blink["closed"]},
            }
            files = {}
            for name, extra in variants.items():
                fn = f"{who}_{face}_{name}.webp"
                files[name] = f"assets/gen/tachie/{fn}"
                dst = tdir / fn
                if dst.exists() and not force:
                    if size is None:
                        size = Image.open(dst).size
                    continue
                sel = dict(base)
                sel.update(extra)
                img = cache.render(prof.psd_path, sel)
                if crop:
                    img = img.crop(tuple(crop))
                scale = TACHIE_HEIGHT / img.height
                img = img.resize((round(img.width * scale), TACHIE_HEIGHT), Image.LANCZOS)
                if sp.get("dark"):
                    if face == "normal" and name == "closed":
                        # 影を落とす前の顔も残す（タブレットのニュース写真など）
                        img.save(tdir / f"{who}_plain.webp", "WEBP", quality=88, method=6)
                    img = darken(img, sp.get("dark_y", 0.30), sp.get("dark_lo", 0.16))
                img.save(dst, "WEBP", quality=88, method=6)
                size = img.size
                print(f"tachie {fn}")
            faces[face] = files
        result[who] = dict(width=size[0], height=size[1], faces=faces)
        if sp.get("dark"):
            result[who]["plain"] = f"assets/gen/tachie/{who}_plain.webp"
    return result


def build_icons() -> None:
    """アプリのアイコン: 漆黒のめたん（影を落とした顔）を、通信ウィンドウと同じ切り抜きで正方形に。"""
    src = OUT / "tachie" / "metan_normal_closed.webp"
    if not src.exists():
        print("icon: no metan tachie, skipped")
        return
    img = Image.open(src).convert("RGBA")
    cx, cy, size = 0.455, 0.255, 0.30           # 小さく表示しても赤い目が分かるよう、顔に寄せる
    s = size * img.height
    face = img.crop((round(cx * img.width - s / 2), round(cy * img.height - s / 2),
                     round(cx * img.width + s / 2), round(cy * img.height + s / 2)))
    # 影の中の顔は小さいと潰れるので、少し持ち上げる（目の赤はそのまま強く）
    a = np.asarray(face).astype(np.float32)
    a[..., :3] = np.clip(255 * (a[..., :3] / 255) ** 0.7 * 1.15, 0, 255)
    face = Image.fromarray(a.astype(np.uint8), "RGBA")
    idir = OUT / "icon"
    idir.mkdir(parents=True, exist_ok=True)
    for n in (32, 180, 192, 512):
        bg = Image.new("RGBA", (n, n))
        # 背景: 中心が赤紫に光る暗い円
        yy, xx = np.mgrid[0:n, 0:n] / max(1, n - 1) - 0.5
        r = np.sqrt(xx ** 2 + yy ** 2)
        glow = np.clip(1 - r / 0.62, 0, 1) ** 1.5
        arr = np.zeros((n, n, 4), np.float32)
        arr[..., 0] = 20 + 120 * glow
        arr[..., 1] = 4 + 10 * glow
        arr[..., 2] = 14 + 70 * glow
        arr[..., 3] = 255
        bg = Image.fromarray(arr.astype(np.uint8), "RGBA")
        bg.alpha_composite(face.resize((n, n), Image.LANCZOS))
        bg.convert("RGB").save(idir / f"icon-{n}.png", optimize=True)
    print(f"icon: {idir}")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true", help="キャッシュを無視して作り直す")
    ap.add_argument("--no-voice", action="store_true")
    ap.add_argument("--no-tachie", action="store_true", help="立ち絵は作らず、前回の情報を引き継ぐ")
    ap.add_argument("--kana", nargs="*", metavar="ID",
                    help="音声は作らず、VOICEVOX がどう読むか（カナ）を表示する。ID を並べるとその行だけ")
    args = ap.parse_args()

    conf = yaml.safe_load((HERE / "lines.yaml").read_text(encoding="utf-8"))
    if args.kana is not None:
        client = VoicevoxClient()
        for ln in conf["lines"]:
            if args.kana and ln["id"] not in args.kana:
                continue
            sp = conf["speakers"][ln["who"]]
            speaker = sp["styles"][ln.get("style", sp.get("style", "normal"))]
            print(f"{ln['id']}: {client.kana(ln.get('say', ln['text']), speaker)}")
        return
    OUT.mkdir(parents=True, exist_ok=True)

    voices = {}
    if not args.no_voice:
        client = VoicevoxClient()
        print("VOICEVOX", client.version())
        voices = build_voices(conf, client, args.force)
    else:
        mp = OUT / "voice_meta.json"
        voices = json.loads(mp.read_text()) if mp.exists() else {}

    tachie = {}
    if not args.no_tachie:
        tachie = build_tachie(conf, args.force)
    else:
        # 立ち絵を作らないときは、前回の data.js にある立ち絵の情報を引き継ぐ
        prev = OUT / "data.js"
        if prev.exists():
            body = prev.read_text(encoding="utf-8").removeprefix("window.ZT_DATA = ").rstrip().rstrip(";")
            tachie = {who: sp["tachie"] for who, sp in json.loads(body)["speakers"].items() if sp.get("tachie")}

    build_icons()

    speakers = {}
    for who, sp in conf["speakers"].items():
        speakers[who] = dict(name=sp["name"], title=sp.get("title", ""), color=sp["color"],
                             dark=bool(sp.get("dark")), badge=sp.get("badge", ""), tachie=tachie.get(who))
    lines = {}
    for ln in conf["lines"]:
        v = voices.get(ln["id"], {})
        # 音声を作り直したら URL も変わるように、中身のハッシュを付ける（ブラウザに古い音声が残らないように）
        mp3 = OUT / "voice" / f"{ln['id']}.mp3"
        ver = hashlib.md5(mp3.read_bytes()).hexdigest()[:8] if mp3.exists() else "0"
        lines[ln["id"]] = dict(who=ln["who"], text=ln["text"], face=ln.get("face", "normal"),
                               audio=f"assets/gen/voice/{ln['id']}.mp3?v={ver}",
                               duration=v.get("duration", 2.0), mouth=v.get("mouth", []))
        # 名札の上書き（名乗る前は「？？？」など）と、顔を影で隠す（silhouette）
        for k in ("name", "title", "silhouette", "weak"):
            if k in ln:
                lines[ln["id"]][k] = ln[k]
    data = dict(speakers=speakers, lines=lines)
    (OUT / "data.js").write_text("window.ZT_DATA = " + json.dumps(data, ensure_ascii=False) + ";\n",
                                 encoding="utf-8")
    total = sum(x["duration"] for x in lines.values())
    print(f"wrote {OUT / 'data.js'}: {len(lines)} lines, {total:.1f}s of speech")


if __name__ == "__main__":
    main()
