"""台本・声・顔の確認ページを作る（公開用ではない）。 uv run python build/build_casting.py
出力: web/assets/gen/casting/index.html （配信中なら http://localhost:8766/assets/gen/casting/ ）"""
import html, json, subprocess
from pathlib import Path
import yaml
from PIL import Image
APP = Path(__file__).resolve().parent.parent; GEN = APP / "web/assets/gen"; OUT = GEN / "casting"; OUT.mkdir(parents=True, exist_ok=True)
conf = yaml.safe_load((APP / "build/lines.yaml").read_text()); pick = yaml.safe_load((APP / "build/casting.yaml").read_text())
meta = json.loads((GEN / "voice_meta.json").read_text()); e = html.escape
h = []
def audio(src): return f'<button class="play" data-src="{src}" aria-label="再生">▶</button>'
def fx(who): return ["-af", __import__("re").search(r'CORE_FX = \((.*?)\)\n\n', (APP/"build/build_voices.py").read_text(), 16).group(1).replace('"', "").replace("\n", "").replace(" ", "")] if who == "core" else []
h.append('<section id="voice"><h2>モブと電子音の声</h2><p>数字は同じ指定での読み直しです。「仮採用」の声は下の台本の再生にも使っています。</p>')
for who, c in pick["voices"].items():
    h.append(f'<div class="role"><h3>{e(conf["speakers"][who]["name"])}</h3><p class="q">「{e(c["text"])}」</p>')
    for k, desc in c["cands"].items():
        h.append(f'<div class="cand"><b>{k.upper()}</b><span>{e(desc)}</span><div>')
        for n in "123":
            src = APP / f".local/voice_try/{who}_{k}{n}.wav"; dst = OUT / f"{who}_{k}{n}.mp3"
            if not dst.exists() or dst.stat().st_mtime < src.stat().st_mtime:
                subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", src, *fx(who), "-b:a", "112k", dst], check=True)
            on = c["pick"] == k + n
            h.append(f'<span class="v{" on" if on else ""}">{audio(dst.name)}{k.upper()}{n}{" 仮採用" if on else ""}</span>')
        h.append('</div></div>')
    h.append('</div>')
h.append('</section><section id="face"><h2>モブの顔</h2><p>左端はアヒルさんの立ち絵です。並べたときに浮かないかを見てください。</p>')
def fig(src, cap, on=False): return f'<figure class="{"on" if on else ""}"><img src="{src}" alt="{e(cap)}" loading="lazy"><figcaption>{e(cap)}</figcaption></figure>'
for who, c in pick["faces"].items():
    h.append(f'<h3>{e(conf["speakers"][who]["name"])}</h3><div class="faces">' + fig("../tachie/zundamon_normal.webp", "ずんだもん"))
    for n in c["show"]:
        Image.open(APP / f".local/face_try/{who}_{n}.png").convert("RGB").resize((416, 512), Image.LANCZOS).save(OUT / f"{who}_{n}.webp", quality=86)
        h.append(fig(f"{who}_{n}.webp", n.upper() + (" 仮採用" if n == c["pick"] else ""), n == c["pick"]))
    h.append('</div>')
h.append('<h3>きりたん（表情差分）</h3><div class="faces">' + "".join(fig(f"../tachie/kiritan_{f}.webp", t) for f, t in (("normal","基本"),("happy","なごみ"),("deadpan","じと目"),("troubled","困り"),("serious","きりっ"))) + '</div></section>')
tot = sum(m["duration"] for m in meta.values())
h.append(f'<section id="script"><h2>台本</h2><p>全{sum(len(s["lines"]) for s in conf["scenes"])}行、台詞だけで{int(tot//60)}分{int(tot%60)}秒です。声は台詞を続けて並べただけで、間と効果音はまだありません。</p>')
for i, sc in enumerate(conf["scenes"]):
    h.append(f'<div class="scene"><h3>{i}　{e(sc["title"])} <button class="all">この場面を通して聴く</button></h3><p class="stage">{e(sc["stage"])}</p>')
    for l in sc["lines"]:
        o = l[3] if len(l) > 3 else {}; sp = conf["speakers"][l[1]]
        h.append(f'<div class="ln" style="--c:{sp["color"]}">{audio("../voice/"+l[0]+".mp3?"+meta[l[0]]["key"])}<b>{e(sp["name"])}</b><div>{e(l[2])}' + (f'<small>{e(o["note"])}</small>' if o.get("note") else "") + '</div></div>')
    h.append('</div>')
h.append('</section>')
CSS = """:root{--bg:#f7f7f4;--fg:#22251f;--sub:#666b60;--line:#dcded5;--card:#fff;--ac:#3f7d24}@media(prefers-color-scheme:dark){:root{--bg:#171915;--fg:#e8eae2;--sub:#a0a598;--line:#363a31;--card:#20231d;--ac:#8fd06a}}
*{box-sizing:border-box}body{margin:0 auto;max-width:1000px;padding:24px 16px 80px;background:var(--bg);color:var(--fg);font:16px/1.7 system-ui,"Yu Gothic UI","Noto Sans JP",sans-serif}h1{font-size:26px;margin:0}h2{margin:48px 0 4px;font-size:21px}h3{margin:28px 0 6px;font-size:17px}p{margin:4px 0}
nav a{color:var(--ac);margin-right:16px}button{font:inherit;color:var(--ac);background:none;border:1px solid var(--line);border-radius:6px;cursor:pointer}.play{width:32px;height:32px;padding:0;flex:none}.playing{background:var(--ac);color:var(--bg)}.all{font-size:13px;padding:2px 10px;margin-left:8px;font-weight:400}
.q,.stage,small{color:var(--sub)}small{display:block;font-size:13px}.cand{border-top:1px solid var(--line);padding:8px 0;display:grid;grid-template-columns:24px 1fr;gap:4px 8px}.cand>div{grid-column:2;display:flex;flex-wrap:wrap;gap:8px 20px}.v{display:flex;align-items:center;gap:8px}.v.on{font-weight:700;color:var(--ac)}
.faces{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px}figure{margin:0;background:#fff;border:2px solid var(--line);border-radius:8px;overflow:hidden}figure.on{border-color:var(--ac)}figure img{width:100%;aspect-ratio:13/16;object-fit:contain;display:block}figcaption{background:var(--card);padding:4px 10px;font-size:14px}
.ln{display:grid;grid-template-columns:32px 8.5em 1fr;gap:10px;padding:6px 0;border-top:1px solid var(--line);align-items:start}.ln b{border-left:4px solid var(--c);padding-left:8px;font-size:14px;line-height:32px}.ln>div{padding-top:2px}.stage{margin-bottom:8px}@media(max-width:560px){.ln{grid-template-columns:32px 1fr}.ln>div{grid-column:2}}"""
JS = """const a=new Audio();let q=[],cur;function next(){cur&&(cur.classList.remove('playing'),cur.textContent='▶');cur=q.shift();if(!cur)return;cur.classList.add('playing');cur.textContent='■';a.src=cur.dataset.src;a.play()}
a.onended=()=>setTimeout(next,250);document.onclick=e=>{const b=e.target.closest('button');if(!b)return;a.pause();if(b===cur){q=[];next();return}q=b.classList.contains('all')?[...b.closest('.scene').querySelectorAll('.play')]:[b];next()}"""
(OUT / "index.html").write_text(f'<!DOCTYPE html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ずんだレスキュー 台本と配役</title><style>{CSS}</style><h1>ずんだレスキュー 台本と配役</h1><nav><a href="#voice">声</a><a href="#face">顔</a><a href="#script">台本</a></nav>{"".join(h)}<script>{JS}</script></html>')
print("ok", round(tot))
