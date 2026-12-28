"""VOICEVOX が台詞の「は」「へ」をどう読むかを一覧にする（助詞なのに「ハ」「ヘ」と読んでいないかを見る）。 uv run build/check/reading.py"""
# /// script
# dependencies = ["pyyaml"]
# ///
import json, re, urllib.parse, urllib.request
from pathlib import Path
import yaml
d = yaml.safe_load((Path(__file__).resolve().parents[1] / "lines.yaml").read_text())
sp = d["speakers"]
for s in d["scenes"]:
    for l in s["lines"]:
        i, who, text, o = (l + [{}])[:4]
        if sp[who]["engine"] != "voicevox": continue
        say = o.get("say", text)
        r = urllib.request.Request("http://127.0.0.1:50021/audio_query?" + urllib.parse.urlencode({"text": say, "speaker": 8}), method="POST")
        k = json.load(urllib.request.urlopen(r))["kana"].replace("'", "").replace("_", "")
        if re.search("[ハヘ](?![ァィェォャュョ])", k): print(f"{i:12} {say}\n{'':12} {k}")
