#!/bin/sh
# 슬라이드 PNG + 장별 음성 → pitch.mp4
set -e
cd "$(dirname "$0")"
mkdir -p video/tmp
for i in $(seq -w 1 10); do
  ffmpeg -y -loglevel error -loop 1 -i deck/hi/s-$i.png -i audio/pitch/$i.mp3 -af "apad=pad_dur=0.8" \
    -vf "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=0xECEFF4,format=yuv420p" \
    -c:v libx264 -tune stillimage -r 30 -c:a aac -b:a 160k -ar 44100 -shortest video/tmp/$i.mp4
done
ls video/tmp/*.mp4 | sed 's#^video/#file #' > video/list.txt
(cd video && ffmpeg -y -loglevel error -f concat -safe 0 -i list.txt -c copy pitch.mp4)
ffprobe -v error -show_entries format=duration -of csv=p=0 video/pitch.mp4
