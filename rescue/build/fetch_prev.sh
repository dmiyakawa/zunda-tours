#!/bin/sh
# 動く絵コンテの仮素材: 前作（隣の zunda-tours）で作ったモデルと曲を写す
set -eu
cd "$(dirname "$0")/.."
S=${1:-../zunda-tours}/web/assets/gen; D=web/assets/gen/prev; mkdir -p "$D"
cp "$S"/models/*.glb "$D"/; cp "$S"/music/*.mp3 "$D"/
