#!/usr/bin/env bash
# レスキューの劇伴を ACE Music v1 Flash（acemusic）で作り、web/assets/gen/music/ に mp3 で置く。
# あんこもんの曲（rival）だけは前作のもの（fetch_prev.sh）。
#
#   acemusic service start --models ~/.local/share/acemusic/models   # 先に起動しておく。終わったら acemusic service stop
#   build/music.sh --seeds [曲名…]   # 候補を seed 3 通りで作る（.local/music/ に）
#   build/music.sh                   # 採用した seed（SEED）を書き出す
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; OUT="$HERE/../web/assets/gen/music"; WORK="$HERE/../.local/music"; mkdir -p "$OUT" "$WORK"
declare -A P D SEED CUT
O="film score, full symphony orchestra, no vocals"
P[jingle]="instrumental final stage start jingle, short epic orchestral stinger, thunderous timpani and cymbal swell, bold unison french horns and trumpets heroic fanfare, racing string run, choir hit, ends with one huge final orchestral stab, 150 BPM, minor key turning to major, video game last stage intro, $O"
D[jingle]=15
P[assault]="instrumental heroic orchestral assault march, small brave squadron charging into the enemy fortress, starts at full energy immediately, galloping staccato strings, bold french horn and trumpet melody, snare drum and timpani driving forward, soaring counter melody in violins, fast and valiant, adventurous, confident, 160 BPM, epic space opera battle, $O"
D[assault]=150
P[crisis]="instrumental orchestral dogfight music with comrades falling, begins with tense low string tremolo and a lonely french horn call, then urgent spiccato string ostinato builds with taiko and snare, determined noble brass, fighting on against the odds, desperate but courageous, 152 BPM, minor key, space opera battle, $O"
D[crisis]=75
P[core]="instrumental dark ambient orchestral underscore, stays very quiet and static from beginning to end, low sustained double basses and cellos, cold glassy violin harmonics, sparse deep heartbeat drum far away, no melody, no brass, no build up, no climax, unsettling stillness inside a vast machine, 50 BPM, minor key, film score, no vocals"
D[core]=110
P[counter]="instrumental triumphant orchestral counterattack, hero declares who they are and strikes back, starts immediately with a brilliant brass fanfare, racing strings, wordless choir rising, crashing cymbals and timpani, brave warm and unstoppable, builds to a glorious climax, 164 BPM, major key, space opera finale, $O"
D[counter]=75
P[home]="instrumental gentle orchestral homecoming, warm strings and solo piano, soft woodwinds, tender french horn, reunion of friends after a long battle, quiet stars, peaceful and a little nostalgic, 80 BPM, major key, $O"
D[home]=100
SEED[jingle]=1; SEED[assault]=2; SEED[crisis]=1; SEED[core]=4; SEED[counter]=2; SEED[home]=2   # core の 1〜3 は、途中から派手になる前の注文で作ったもの
CUT[jingle]="atrim=start=2.4,asetpts=PTS-STARTPTS"   # 頭の静かな所を切り、最初の一撃を、隊が頭上を抜ける時刻（0.4 秒後）に合わせる
gen() { local f="$WORK/$1_$2.flac"; [ -f "$f" ] && return 0; echo "== $1 $2 $(date +%T)"; acemusic run "${P[$1]}" --duration "${D[$1]}" --seed "$((30500 + $2))" -o "$f.part.flac" --json -q > "${f%.flac}.json" && mv "$f.part.flac" "$f"; }
if [ "${1:-}" = "--seeds" ]; then shift; for s in ${SEEDS:-1 2 3}; do for k in "${@:-jingle assault crisis core counter home}"; do for x in $k; do gen "$x" $s; done; done; done; exit 0; fi
# core: 静かなのは頭の 40 秒だけ（後半は派手になる）。0.5〜41 秒を取り、終わりの 1.5 秒を頭へ重ねて、切れ目なく繰り返せるようにする
CUT[core]="asplit=3[a][b][c];[a]atrim=2:39.5,asetpts=PTS-STARTPTS[A];[b]atrim=39.5:41,asetpts=PTS-STARTPTS,afade=out:d=1.5:curve=qsin[B];[c]atrim=0.5:2,asetpts=PTS-STARTPTS,afade=in:d=1.5:curve=qsin[C];[B][C]amix=2:normalize=0[D];[A][D]concat=n=2:v=0:a=1"
for k in jingle assault crisis core counter home; do
  gen "$k" "${SEED[$k]}"
  ffmpeg -v error -y -i "$WORK/${k}_${SEED[$k]}.flac" -af "${CUT[$k]:+${CUT[$k]},}loudnorm=I=-20:TP=-1.5:LRA=11" -ar 44100 -ac 2 -b:a 160k "$OUT/$k.mp3"; echo "$OUT/$k.mp3"
done
