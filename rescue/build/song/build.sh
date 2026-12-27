#!/bin/bash
# テーマ曲（仮）を作る。VOICEVOX は使う間だけ起こす。初回は音源と Python の道具を ~/.cache/zunda-song に用意する
set -e
C=~/.cache/zunda-song; mkdir -p $C; cd "$(dirname "$0")"
[ -f $C/gu.sf2 ] || curl -sfL -o $C/gu.sf2 https://github.com/mrbumpy409/GeneralUser-GS/raw/main/GeneralUser-GS.sf2
[ -d $C/venv ] || { uv venv -q --python 3.12 $C/venv; uv pip install -q --python $C/venv/bin/python numpy scipy pedalboard mido; uv pip install -q --python $C/venv/bin/python --no-deps tinysoundfont; }
systemctl --user start voicevox-engine; trap 'systemctl --user stop voicevox-engine' EXIT
for i in $(seq 40); do curl -s -m2 localhost:50021/version > /dev/null && break; sleep 1; done
$C/venv/bin/python build_song.py
