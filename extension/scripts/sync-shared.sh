#!/usr/bin/env bash
# 크롬 확장은 패키지 밖 파일을 읽지 못한다. shared 분류·광고 선택을 lib로 복사한다.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
EXT="$(cd "$HERE/.." && pwd)"
ROOT="$(cd "$EXT/.." && pwd)"
DEST="$EXT/lib"
mkdir -p "$DEST"
mkdir -p "$DEST/img" && cp "$ROOT"/shared/img/*.jpg "$DEST/img/"
for f in classify.js taxonomy.js pickAd.js auction.js ads.sample.json; do
  cp "$ROOT/shared/$f" "$DEST/$f"
done
echo "synced shared -> extension/lib"
