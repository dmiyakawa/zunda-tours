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
# 低音と打楽器を主役にする。弦だけの軽い響きに寄らないよう、太鼓・シンセベース・低い金管を先に書く
O="modern AAA video game battle music, hybrid orchestral, huge low end, no vocals"
P[jingle]="instrumental final stage start jingle, enormous taiko and bass drum hits, deep sub bass drop, low brass braam, bold trombones and french horns fanfare, cymbal swell, ends with one gigantic final hit with long sub bass tail, 150 BPM, minor key, $O"
D[jingle]=15
P[assault]="instrumental fast assault battle theme, relentless pounding taiko ensemble and heavy drum kit, driving distorted synth bass ostinato, deep sub bass, growling low trombones and tuba, bold heroic french horn melody on top, small squadron storming a giant fortress, tense and brave, starts at full energy immediately, percussion never stops, 160 BPM, minor key, $O"
D[assault]=150
P[crisis]="instrumental desperate dogfight battle theme, thundering low taiko, pounding kick drum, pulsing dark synth bass, menacing low brass braams, sub bass drone, comrades falling one by one, begins low and ominous then hits hard, urgent and dangerous yet courageous, percussion driven, 152 BPM, minor key, $O"
D[crisis]=75
P[core]="instrumental dark ambient orchestral underscore, stays very quiet and static from beginning to end, low sustained double basses and cellos, cold glassy violin harmonics, sparse deep heartbeat drum far away, no melody, no brass, no build up, no climax, unsettling stillness inside a vast machine, 50 BPM, minor key, film score, no vocals"
D[core]=110
P[counter]="instrumental triumphant cinematic trailer music, massive taiko drums and orchestral percussion pounding from the first second, deep sub bass hits, pulsing low synth bass, powerful trombones and tuba, soaring heroic french horn and trumpet melody, hero declares who they are and strikes back, warm and unstoppable, no guitars, 164 BPM, major key, $O"
D[counter]=75
P[home]="instrumental gentle orchestral homecoming, warm strings and solo piano, soft woodwinds, tender french horn, reunion of friends after a long battle, quiet stars, peaceful and a little nostalgic, 80 BPM, major key, film score, full symphony orchestra, no vocals"
D[home]=100
SEED[jingle]=11; SEED[assault]=11; SEED[crisis]=11; SEED[core]=4; SEED[counter]=14; SEED[home]=2   # 一桁の seed は、低音を主役にする前の注文で作ったもの（core・home を除く）
CUT[assault]="atrim=start=40.4:end=149.4,asetpts=PTS-STARTPTS"   # 頭の 40 秒は一撃ごとに間のあく予告編ふうなので、太鼓が走り出す所から使う
CUT[jingle]="atrim=end=11.9,afade=t=out:st=10.5:d=1.4"   # 3.2 秒ごとの大きな一撃の、4 つ目が響き終わるところで切る
gen() { local f="$WORK/$1_$2.flac"; [ -f "$f" ] && return 0; echo "== $1 $2 $(date +%T)"; acemusic run "${P[$1]}" --duration "${D[$1]}" --seed "$((30500 + $2))" -o "$f.part.flac" --json -q > "${f%.flac}.json" && mv "$f.part.flac" "$f"; }
if [ "${1:-}" = "--seeds" ]; then shift; for s in ${SEEDS:-1 2 3}; do for k in "${@:-jingle assault crisis core counter home}"; do for x in $k; do gen "$x" $s; done; done; done; exit 0; fi
# core: 静かなのは頭の 40 秒だけ（後半は派手になる）。0.5〜41 秒を取り、終わりの 1.5 秒を頭へ重ねて、切れ目なく繰り返せるようにする
CUT[core]="asplit=3[a][b][c];[a]atrim=2:39.5,asetpts=PTS-STARTPTS[A];[b]atrim=39.5:41,asetpts=PTS-STARTPTS,afade=out:d=1.5:curve=qsin[B];[c]atrim=0.5:2,asetpts=PTS-STARTPTS,afade=in:d=1.5:curve=qsin[C];[B][C]amix=2:normalize=0[D];[A][D]concat=n=2:v=0:a=1"
for k in jingle assault crisis core counter home; do
  gen "$k" "${SEED[$k]}"
  ffmpeg -v error -y -i "$WORK/${k}_${SEED[$k]}.flac" -af "${CUT[$k]:+${CUT[$k]},}loudnorm=I=-20:TP=-1.5:LRA=11" -ar 44100 -ac 2 -b:a 160k "$OUT/$k.mp3"; echo "$OUT/$k.mp3"
done
