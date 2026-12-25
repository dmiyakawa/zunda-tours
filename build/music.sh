#!/usr/bin/env bash
# ずんだツアーズの中盤の BGM 6 曲を ACE Music v1 Flash（acemusic）で作り、web/assets/gen/music/ に mp3 で置く。
# 開始（lobby）と終わり（triumph など）は web/js/audio.js でその場で合成する曲のまま。
#
#   acemusic service start --models ~/.local/share/acemusic/models   # 先にサービスを起動しておく
#   zunda-tours/build/music.sh            # 採用した seed で作り直す
#   zunda-tours/build/music.sh --seeds    # 候補を seed 違いで作る（.local/out/... に）
#
# 20261224_001 では seed 12241 / 12242 の 2 案ずつ作り、下の SEED の案を採用した。
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$HERE/../web/assets/gen/music"
WORK="${WORK:-$HERE/../../.local/out/20261224_001/music}"
mkdir -p "$OUT" "$WORK"

declare -A P D SEED
P[depart]="instrumental cinematic space adventure theme, hopeful and exciting departure, soaring orchestral strings and french horns, bright synth arpeggios, steady drums building up, wonder and excitement, 118 BPM, major key, theme park ride soundtrack, no vocals"
D[depart]=110; SEED[depart]=12241
P[scenic]="instrumental majestic orchestral space soundtrack, awe and wonder, slow lush strings, wordless choir pads, harp and celesta sparkles, gentle piano, wide reverb, 76 BPM, major key, floating past a giant ringed planet, no vocals"
D[scenic]=110; SEED[scenic]=12242
P[danger]="instrumental intense sci-fi battle music, urgent brass stabs like an alarm, fast staccato string ostinato, pounding taiko and war drums, distorted synth bass, sudden ambush in space, 150 BPM, minor key, action movie soundtrack, no vocals"
D[danger]=90; SEED[danger]=12242
P[dark]="instrumental dark villain theme, ominous pipe organ and low brass, deep wordless choir, slow heavy drums, dissonant tremolo strings, gothic and menacing, sinister queen of darkness, 72 BPM, minor key, no vocals"
D[dark]=120; SEED[dark]=12242
P[escape]="instrumental heroic high-speed escape music, driving fast drums, heroic brass fanfare melody, racing strings, electric guitar power chords, synth arpeggios, explosions all around, triumphant determination, 160 BPM, major key, space shooter game soundtrack, no vocals"
D[escape]=140; SEED[escape]=12242
# フォローアップ 8: あんこもんの登場（劇的なオーケストラの入りから、手ごわい好敵手の戦闘曲へ）と、脱出の曲の差し替え（激しさと希望）
P[rival]="instrumental rival ace squadron entrance theme, opens with a dramatic orchestral fanfare: thunderous timpani roll and bold unison french horns and trumpets announcing a formidable rival, then bursts into fierce high-tension battle music, aggressive brass stabs, driving staccato strings, rock drums, distorted electric guitar riff, pulsing synth bass, dangerous elite enemy pilot, 156 BPM, minor key, retro space shooter boss battle soundtrack, no vocals"
D[rival]=100; SEED[rival]=12251     # 12251: 入りのファンファーレのあとに一度引いて、激しい本編へ
P[escape2]="instrumental exhilarating high-speed escape theme, intense and hopeful at the same time, racing sixteenth-note strings, pounding drums and snare rolls, heroic soaring brass melody, uplifting wordless choir swells, driving electric guitar, breaking free toward the light, 168 BPM, major key, epic space adventure game finale, no vocals"
D[escape2]=90; SEED[escape2]=12251  # 12251: 金管のファンファーレで始まる長調。旧 escape と差し替え

gen() {   # gen <name> <seed> <out.flac>
  [ -f "$3" ] && return 0
  echo "== $1 seed=$2"
  acemusic run "${P[$1]}" --duration "${D[$1]}" --seed "$2" -o "$3" --json -q > "${3%.flac}.json"
}

if [ "${1:-}" = "--seeds" ]; then
  for s in 1 2; do for k in depart scenic danger dark escape; do gen "$k" $((12240 + s)) "$WORK/${k}_${s}.flac"; done; done
  for s in 1 2; do for k in rival escape2; do gen "$k" $((12250 + s)) "$WORK/${k}_${s}.flac"; done; done
  exit 0
fi
for k in depart scenic danger dark rival escape2; do   # escape はフォローアップ 8 で escape2 に差し替えた
  base=12240; case $k in rival|escape2) base=12250;; esac
  src="$WORK/${k}_$((SEED[$k] - base)).flac"
  gen "$k" "${SEED[$k]}" "$src"
  # 音量を揃えて（-20 LUFS）mp3 に
  ffmpeg -v error -y -i "$src" -af loudnorm=I=-20:TP=-1.5:LRA=11 -ar 44100 -ac 2 -b:a 160k "$OUT/$k.mp3"
  echo "$OUT/$k.mp3"
done
