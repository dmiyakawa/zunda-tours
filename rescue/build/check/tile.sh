#!/bin/sh
# 撮った画を並べる。 tile.sh 画のフォルダ 出力.jpg 列数
n=$(ls "$1"/*.jpg | wc -l); c=${3:-4}
ffmpeg -loglevel error -y -pattern_type glob -i "$1/*.jpg" -vf "scale=480:-1,tile=${c}x$(( (n + c - 1) / c ))" -frames:v 1 "$2"
