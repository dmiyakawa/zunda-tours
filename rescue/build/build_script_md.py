"""lines.yaml から人が読む台本 (Markdown) を作る。 uv run python build/build_script_md.py > 出力先"""
from pathlib import Path
import yaml
c = yaml.safe_load((Path(__file__).parent / "lines.yaml").read_text())
print("# ずんだレスキュー 台本\n\n`~/src/zunda-rescue/build/lines.yaml` から生成したもの。直すときは元の yaml を直す。\n")
for i, s in enumerate(c["scenes"]):
    print(f"## {i}. {s['title']}\n\n*{s['stage']}*\n")
    for l in s["lines"]:
        n = l[3].get("note") if len(l) > 3 else None
        print(f"- **{c['speakers'][l[1]]['name']}**「{l[2]}」" + (f"（{n}）" if n else ""))
    print()
