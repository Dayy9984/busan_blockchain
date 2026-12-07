#!/bin/sh
# 데모 영상: 화면 녹화 조각 + 장별 음성 → video/demo.mp4
set -e
cd "$(dirname "$0")"
O=video/demo; A=audio/demo; BG=0xECEFF4
VF="scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=$BG,fps=30,format=yuv420p"
still() { ffmpeg -y -loglevel error -loop 1 -i "$1" -i "$2" -af "apad=pad_dur=0.8" -vf "$VF" -c:v libx264 -tune stillimage -c:a aac -ar 44100 -shortest "$3"; }
clip()  { ffmpeg -y -loglevel error -i "$1" -i "$2" -map 0:v -map 1:a -af "apad" -vf "$VF" -c:v libx264 -c:a aac -ar 44100 -shortest "$3"; }
still deck/hi/s-01.png $A/01.mp3 $O/1.mp4
clip  demo/rec/sidepanel.mp4 $A/02.mp3 $O/2.mp4
clip  demo/rec/terminal.mp4 $A/03.mp3 $O/3.mp4
still demo/dashboard.png $A/04.mp3 $O/4.mp4
clip  demo/rec/chain.mp4 $A/05.mp3 $O/5.mp4
still deck/hi/s-06.png $A/06.mp3 $O/6.mp4
printf "file '1.mp4'\nfile '2.mp4'\nfile '3.mp4'\nfile '4.mp4'\nfile '5.mp4'\nfile '6.mp4'\n" > $O/list.txt
(cd $O && ffmpeg -y -loglevel error -f concat -safe 0 -i list.txt -c copy ../demo.mp4)
ffprobe -v error -show_entries format=duration -of csv=p=0 video/demo.mp4
