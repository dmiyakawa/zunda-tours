#!/usr/bin/env bash
# sheet.sh 出力 a b c d … 4 枚を 2x2 に並べる
o=$1; shift; ffmpeg -v error -y -i $1 -i $2 -i $3 -i $4 -filter_complex "[0][1]hstack[a];[2][3]hstack[b];[a][b]vstack,scale=1920:-1" $o
