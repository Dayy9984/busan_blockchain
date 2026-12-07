#!/bin/sh
# ui/dist 를 extension/ui 로 복사한다. manifest.json 은 건드리지 않는다.
set -eu
here=$(CDPATH= cd -- "$(dirname "$0")" && pwd)
ui=$(CDPATH= cd -- "$here/.." && pwd)
dist="$ui/dist"
dest="$ui/../extension/ui"

if [ ! -d "$dist" ]; then
  echo "ui/dist 가 없습니다. ui 폴더에서 pnpm build 를 먼저 실행하세요." >&2
  exit 1
fi

rm -rf "$dest"
mkdir -p "$dest"
cp -R "$dist"/. "$dest"/
echo "복사했습니다: extension/ui"
echo "manifest.json 은 바꾸지 않았습니다. 통합 방법은 ui/README.md 를 보세요."
