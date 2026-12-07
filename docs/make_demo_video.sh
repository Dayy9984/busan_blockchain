#!/bin/sh
# 데모 영상: 실제 사용 녹화 + agy 대본 음성 → video/demo.mp4
set -e
cd "$(dirname "$0")"
O=video/demo; A=audio/demo; BG=0xECEFF4; R=demo/rec
rm -rf $O; mkdir -p $O
VF="scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=$BG,fps=30,format=yuv420p"
dur() { ffprobe -v error -show_entries format=duration -of csv=p=0 "$1"; }
still() { ffmpeg -y -loglevel error -loop 1 -i "$1" -i "$2" -af "apad=pad_dur=0.8" -vf "$VF" -c:v libx264 -tune stillimage -c:a aac -ar 44100 -shortest "$3"; }
# 영상이 음성보다 짧으면 마지막 화면을 늘려 음성 길이 + 0.8초에 맞춤
clip() { T=$(python3 -c "print(max($(dur $1), $(dur $2)+0.8))"); ffmpeg -y -loglevel error -i "$1" -i "$2" -map 0:v -map 1:a -af "apad" -vf "tpad=stop_mode=clone:stop_duration=30,$VF" -t $T -c:v libx264 -c:a aac -ar 44100 "$3"; }
still deck/hi/s-01.png   $A/01.mp3 $O/01.mp4
clip  $R/real_gemini.mp4 $A/02.mp3 $O/02.mp4
clip  $R/real_claude.mp4 $A/03.mp3 $O/03.mp4
clip  $R/real_wallet.mp4 $A/04.mp3 $O/04.mp4
still demo/explorer.png  $A/05.mp3 $O/05.mp4
still demo/dashboard.png $A/06.mp3 $O/06.mp4
clip  $R/gov.mp4         $A/07.mp3 $O/07.mp4
clip  $R/terminal.mp4    $A/08.mp3 $O/08.mp4
still deck/hi/s-13.png   $A/09.mp3 $O/09.mp4
ls $O/[0-9]*.mp4 | sed 's#^video/demo/#file #' > $O/list.txt
(cd $O && ffmpeg -y -loglevel error -f concat -safe 0 -i list.txt -c copy ../demo.mp4)
dur video/demo.mp4
