#!/usr/bin/env python3
"""index.html の読み込み先に中身のハッシュ（?v=...）を付ける。デプロイの前に実行する。

サーバーがキャッシュの指示を返さないので、ブラウザが古い JS / CSS / data.js を使い続けることがある。
自前のモジュールは import map で「./js/xxx.js」→「./js/xxx.js?v=ハッシュ」に付け替える
（モジュール同士の相対 import も、解決後の URL が同じなので付け替わる）。
"""
import hashlib
import json
import re
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent / "web"


def ver(p: Path) -> str:
    return hashlib.md5(p.read_bytes()).hexdigest()[:8]


def main() -> None:
    html_path = WEB / "index.html"
    html = html_path.read_text(encoding="utf-8")
    imports = {"three": "./vendor/three/three.module.js", "three/addons/": "./vendor/three/examples/jsm/"}
    for js in sorted((WEB / "js").rglob("*.js")):
        rel = "./" + js.relative_to(WEB).as_posix()
        imports[rel] = f"{rel}?v={ver(js)}"
    block = '<script type="importmap">\n' + json.dumps({"imports": imports}, indent=1, ensure_ascii=False) + "\n</script>"
    html, n = re.subn(r'<script type="importmap">.*?</script>', block, html, count=1, flags=re.S)
    assert n == 1
    for path, pat in [("assets/gen/data.js", r'<script src="assets/gen/data\.js[^"]*">'),
                      ("css/style.css", r'<link rel="stylesheet" href="css/style\.css[^"]*">'),
                      ("js/main.js", r'<script type="module" src="js/main\.js[^"]*">')]:
        v = ver(WEB / path)
        tag = re.search(pat, html).group(0)
        attr = "href" if tag.startswith("<link") else "src"
        new = re.sub(attr + r'="[^"]*"', f'{attr}="{path}?v={v}"', tag)
        html = html.replace(tag, new)
    # アイコン
    def icon(m: re.Match) -> str:
        return f'href="{m.group(1)}?v={ver(WEB / m.group(1))}"'
    html = re.sub(r'href="(assets/gen/icon/[^"?]+)(\?v=[^"]*)?"', icon, html)
    html_path.write_text(html, encoding="utf-8")
    print(f"stamped {len(imports) - 2} modules + data.js / style.css / main.js")


if __name__ == "__main__":
    main()
