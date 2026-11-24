#!/usr/bin/env bash
# Stitch walkthrough phases into a 1080p60 H.264 MP4 master.
#
#   ./walkthrough/stitch.sh [raw_dir] [output.mp4]
#
# Defaults: raw_dir = walkthrough/raw, output = artifacts/fleetfr-walkthrough.mp4
#
# Clips are picked up in order (phase1, phase2, phase3, then any remaining *.webm
# sorted by name), normalised to 1920x1080 / 60 fps / yuv420p / H.264, given an
# audio track (silent if the recording has none — Playwright's WebM recorder
# writes video only), then concatenated. FFmpeg is fetched as a static build into
# ~/.local/bin when it isn't already on PATH, because this sandbox has no root.
set -euo pipefail

RAW_DIR="${1:-walkthrough/raw}"
OUT="${2:-artifacts/fleetfr-walkthrough.mp4}"
FFMPEG_HOME="${FFMPEG_HOME:-$HOME/.local/bin}"
FFMPEG="$FFMPEG_HOME/ffmpeg"
FFPROBE="$FFMPEG_HOME/ffprobe"
FFMPEG_VERSION="6.1"

ensure_ffmpeg() {
  [ -x "$FFMPEG" ] && [ -x "$FFPROBE" ] && return 0
  echo "· ffmpeg not found — downloading static build to $FFMPEG_HOME"
  mkdir -p "$FFMPEG_HOME" /tmp/ffmpeg-dl
  curl -fsSL -o /tmp/ffmpeg-dl/ffmpeg.tar.xz \
    "https://johnvansickle.com/ffmpeg/releases/ffmpeg-release-amd64-static.tar.xz"
  tar -xJf /tmp/ffmpeg-dl/ffmpeg.tar.xz -C /tmp/ffmpeg-dl
  local dir
  dir="$(find /tmp/ffmpeg-dl -maxdepth 1 -type d -name 'ffmpeg-*-amd64-static' | head -1)"
  cp "$dir/ffmpeg" "$dir/ffprobe" "$FFMPEG_HOME/"
  rm -rf /tmp/ffmpeg-dl
}

ensure_ffmpeg

[ -d "$RAW_DIR" ] || { echo "No such directory: $RAW_DIR" >&2; exit 1; }

# Ordered clip list.
clips=()
for phase in phase1 phase2 phase3; do
  for f in "$RAW_DIR/$phase".*; do
    [ -e "$f" ] && clips+=("$f")
  done
done
while IFS= read -r f; do
  skip=0
  for c in "${clips[@]:-}"; do [ "$c" = "$f" ] && skip=1; done
  [ "$skip" -eq 0 ] && clips+=("$f")
done < <(find "$RAW_DIR" -maxdepth 1 -type f \( -name '*.webm' -o -name '*.mp4' -o -name '*.mov' -o -name '*.mkv' \) | sort)

if [ "${#clips[@]}" -eq 0 ]; then
  echo "No video clips in $RAW_DIR — drop phase1.webm / phase2.webm / phase3.webm there first." >&2
  exit 1
fi

echo "· clips (${#clips[@]}):"
for c in "${clips[@]}"; do
  dur="$("$FFPROBE" -v error -show_entries format=duration -of csv=p=0 "$c" | cut -d. -f1)"
  printf '    %-60s %ss\n' "$c" "$dur"
done

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# Pass 1 — normalise every clip to identical parameters so concat -c copy is safe.
i=0
for c in "${clips[@]}"; do
  i=$((i + 1))
  out="$work/$(printf '%03d' "$i").mp4"
  has_audio="$("$FFPROBE" -v error -select_streams a -show_entries stream=index -of csv=p=0 "$c" | head -1)"
  echo "· normalising $(basename "$c") → 1920x1080 60fps H.264${has_audio:+ + AAC}"
  if [ -n "$has_audio" ]; then
    "$FFMPEG" -v error -y -i "$c" \
      -vf "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,fps=60,setsar=1" \
      -c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p -profile:v high -level 4.2 \
      -c:a aac -b:a 160k -ar 48000 -ac 2 -movflags +faststart "$out"
  else
    "$FFMPEG" -v error -y -i "$c" -f lavfi -i anullsrc=channel_layout=stereo:sample_rate=48000 \
      -vf "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,fps=60,setsar=1" \
      -c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p -profile:v high -level 4.2 \
      -c:a aac -b:a 160k -shortest -movflags +faststart "$out"
  fi
  echo "file '$out'" >> "$work/list.txt"
done

mkdir -p "$(dirname "$OUT")"
echo "· concatenating → $OUT"
"$FFMPEG" -v error -y -f concat -safe 0 -i "$work/list.txt" -c copy -movflags +faststart "$OUT"

echo
echo "✓ master written: $OUT"
"$FFPROBE" -v error -select_streams v:0 \
  -show_entries stream=codec_name,width,height,r_frame_rate,pix_fmt -show_entries format=duration,size \
  -of default=noprint_wrappers=1 "$OUT"
