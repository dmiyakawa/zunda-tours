"""web/index.html の読み込み先（自前の JS と CSS）に中身のハッシュ（?v=…）を付ける。デプロイの前に実行する（deploy.sh が呼ぶ）。
サーバーがキャッシュの指示を返さないので、付けないとブラウザが古いファイルを使い続けることがある。"""
import hashlib, json, re
from pathlib import Path
W = Path(__file__).resolve().parent.parent / "web"; H = W / "index.html"; h = H.read_text()
v = lambda p: hashlib.md5((W / p).read_bytes()).hexdigest()[:8]
imp = {"three": "./vendor/three/three.module.js", "three/addons/": "./vendor/three/examples/jsm/"} | {f"./js/{p.name}": f"./js/{p.name}?v={v(f'js/{p.name}')}" for p in sorted((W / "js").glob("*.js")) if p.name != "proto.js"}
h, n = re.subn(r'<script type="importmap">.*?</script>', lambda _: '<script type="importmap">\n' + json.dumps({"imports": imp}, indent=1) + "\n</script>", h, flags=re.S); assert n == 1
h, n = re.subn(r'(href|src)="(css/style\.css|js/film\.js|assets/gen/icon/[^"?]+)(?:\?v=\w+)?"', lambda m: f'{m[1]}="{m[2]}?v={v(m[2])}"', h); assert n == 5, n
H.write_text(h); print(f"stamp: JS {len(imp) - 2} 本、ほか {n} 件")
