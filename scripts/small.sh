#!/bin/sh
# Half-size maps for flights on phones, which have little graphics memory, and the close-up of the launch pad that src/site.js paints over.
# Usage: sh scripts/small.sh   (needs cwebp, dwebp and ffmpeg)
set -e
dir="$(cd "$(dirname "$0")/.." && pwd)/public/textures"
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
mkdir -p "$dir/small"
half() { dwebp -quiet "$dir/$1.webp" -o "$tmp/$1.png"; ffmpeg -v error -i "$tmp/$1.png" -vf "scale=iw/2:ih/2:flags=area" -pix_fmt rgb24 "$tmp/$1-s.png"; cwebp -quiet -q "$2" -m 4 "$tmp/$1-s.png" -o "$dir/small/$1.webp"; }
half earth_night 80 & half earth_clouds 80 & half moon_normal 90 & half cape_near 84 & wait
cwebp -quiet -q 95 -m 6 -crop 1920 1920 256 256 "$tmp/cape_near.png" -o "$dir/cape_pad.webp" # the middle 2250 m
