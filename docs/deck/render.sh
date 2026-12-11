#!/bin/sh
# 장표 HTML → PDF 렌더. 실행: sh docs/deck/render.sh
# 결과물: docs/deck/deck.pdf (12장, Pretendard 정적 웹폰트 임베드)
cd "$(dirname "$0")"
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --headless --disable-gpu \
  --print-to-pdf=deck.pdf --no-pdf-header-footer \
  "file://$PWD/index.html"
echo "deck.pdf 생성 완료"
