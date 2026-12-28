#!/bin/sh
# 公開するファイルだけを送る。  sh build/deploy.sh [-n] 宛先（例: mowa-net.jp:/var/www/html/zunda_rescue/） [別の版の web フォルダ]   -n は確認だけ
set -eu
cd "$(dirname "$0")/.."; DRY=; [ "$1" = -n ] && { DRY=-n; shift; }; W=${2:-web}
case "$1" in */zunda_rescue/) [ "$W" = web ];; */zunda_rescue_1st/) [ "$W" != web ];; *) false;; esac || { echo "宛先かフォルダが違うので中止: $1 $W（--delete で送るため）" >&2; exit 1; }
[ -n "$DRY" ] || [ "$W" != web ] || python3 build/stamp.py
# 「shuffle shuffle」の元の MP3 は公開できない（OpenTracks の規約）。混ぜた ad.mp3 だけを置く
if find -L "$W" -iname '*shuffle*' | grep .; then echo '曲だけのファイルがあるので中止' >&2; exit 1; fi
SUM=$(md5sum < .local/shuffle_shuffle.mp3); find -L "$W" -name '*.mp3' -exec md5sum {} + | grep "^${SUM%% *}" && { echo '曲だけのファイルがあるので中止' >&2; exit 1; }
[ -s "$W/assets/gen/ad/ad.mp3" ] || { echo 'ad.mp3 がない（node build/build_ad.mjs）' >&2; exit 1; }
# 台本から外れて使っていない声は送らない
EX=$(mktemp); trap 'rm -f "$EX"' EXIT; python3 - "$W" > "$EX" <<'P'
import json, sys; from pathlib import Path
G = Path(sys.argv[1]) / "assets/gen"; use = {l["id"] for s in json.loads((G / "film.json").read_text())["scenes"] for l in s["lines"] if not l["id"].startswith("m_ad")}
for p in sorted((G / "voice").glob("*.mp3")):
    if p.stem not in use: print(f"/assets/gen/voice/{p.name}")
P
rsync -rltz --delete --delete-excluded -i --stats $DRY --exclude-from "$EX" --exclude /proto.html --exclude /js/proto.js --exclude /assets/gen/casting --exclude /assets/gen/local --exclude /assets/gen/voice_meta.json $([ "$W" = web ] && echo --exclude=/assets/gen/prev/depart.mp3) -e 'ssh -o BatchMode=yes' "$W/" "$1"
