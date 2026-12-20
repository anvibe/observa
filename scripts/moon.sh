#!/bin/sh
# Phones cannot hold the 8K Moon, so it is also cut into overlapping 2048 px windows, one every 45 degrees. They load the one in view.
# Usage: sh scripts/moon.sh   (needs cwebp, dwebp and ffmpeg)
set -e
dir="$(cd "$(dirname "$0")/.." && pwd)/public/textures"
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
dwebp -quiet "$dir/moon_8k.webp" -o "$tmp/a.png"
# Repeat the first columns on the right, so the last window runs past the edge of the map
ffmpeg -v error -i "$tmp/a.png" -filter_complex "[0]split[a][b];[b]crop=1024:4096:0:0[c];[a][c]hstack" -pix_fmt rgb24 "$tmp/wide.png"
mkdir -p "$dir/moon"
for row in 0 1 2; do for col in 0 1 2 3 4 5 6 7; do echo "$col $row"; done; done |
  xargs -P 4 -L 1 sh -c 'cwebp -quiet -q 80 -m 4 -crop $(($2 * 1024)) $(($3 * 1024)) 2048 2048 "$0" -o "$1/moon/$2-$3.webp"' "$tmp/wide.png" "$dir"
