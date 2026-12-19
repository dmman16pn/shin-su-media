#!/bin/bash
# Optional, on-demand video dependencies. Never install accounts or private media.
set -euo pipefail
umask 077
case "${1:-}" in
  --check) check=1 ;;
  '') check=0 ;;
  *) echo 'Usage: bash scripts/setup-video.sh [--check]' >&2; exit 2 ;;
esac
fail() { echo "Video: $*" >&2; exit 1; }
[[ "$(uname -s)" == Darwin ]] || fail 'Bộ dựng hỗ trợ macOS.'
root="${SSM_DATA_DIR:-$HOME/Library/Application Support/Shin Su Media Local}"
[[ "$root" == /* && "$root" != / ]] || fail 'Cần thư mục dữ liệu riêng với đường dẫn tuyệt đối.'
dir="$root/film-tools"
[[ ! -L "$dir" && ! -L "$dir/venv" && ! -L "$dir/models" && ! -L "$dir/fonts" ]] || fail 'Không dùng thư mục công cụ dạng liên kết.'
if [[ "$(uname -m)" == arm64 ]]; then
  PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin
else
  PATH=/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin
fi
export PATH
require_tool() {
  if ! command -v "$1" >/dev/null; then
    [[ "$check" == 0 ]] || fail "Thiếu $1. Chạy npm run video."
    command -v brew >/dev/null || fail 'Cần Homebrew để cài các công cụ dựng.'
    brew install "$2"
    command -v "$1" >/dev/null || fail "Không tìm thấy $1 sau khi cài."
  fi
}
require_tool ffmpeg ffmpeg
require_tool ffprobe ffmpeg
require_tool whisper-cli whisper.cpp
require_tool yt-dlp yt-dlp
require_tool tesseract tesseract
if [[ "$check" == 0 ]]; then
  require_tool uv uv
  mkdir -p "$dir/models" "$dir/fonts"
  [[ -x "$dir/venv/bin/python" ]] || uv venv --python 3.12 "$dir/venv"
  uv pip install --python "$dir/venv/bin/python" --only-binary :all: \
    'numpy==1.26.4' 'opencv-contrib-python==4.11.0.86' 'pillow==11.3.0' 'mediapipe==0.10.21'
fi
[[ -x "$dir/venv/bin/python" ]] || fail 'Cần cài công cụ xử lý hình. Chạy npm run video.'
MPLCONFIGDIR="$dir/matplotlib" "$dir/venv/bin/python" -IBc 'import cv2, numpy, PIL, mediapipe' || fail 'Thiếu thư viện Python. Chạy npm run video.'
tmp=''
trap 'if [[ -n "$tmp" ]]; then rm -f -- "$tmp"; fi' EXIT
verify_file() {
  [[ -f "$1" && ! -L "$1" ]] && [[ "$(/usr/bin/shasum -a 256 < "$1" | /usr/bin/cut -d " " -f 1)" == "$2" ]]
}
asset() {
  local target="$dir/$1" hash="$2" url="$3"
  if verify_file "$target" "$hash"; then return; fi
  [[ "$check" == 0 ]] || fail "Thiếu hoặc sai SHA-256 của $1. Chạy npm run video."
  [[ ! -L "$target" && ! -d "$target" ]] || fail "Đường dẫn không hợp lệ $1."
  tmp=$(mktemp "$target.part.XXXXXXXX")
  echo "Đang tải $1"
  /usr/bin/curl --fail --silent --show-error --location --retry 2 --proto '=https' --proto-redir '=https' --connect-timeout 25 --max-time 1800 -o "$tmp" "$url"
  verify_file "$tmp" "$hash" || fail "Sai SHA-256 của $1. Chưa dùng tệp tải về."
  mv -f -- "$tmp" "$target"
  tmp=''
}
asset models/ggml-large-v3-turbo-q5_0.bin 394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2 \
  https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin
asset models/ggml-silero-v5.1.2.bin 29940d98d42b91fbd05ce489f3ecf7c72f0a42f027e4875919a28fb4c04ea2cf \
  https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin
asset models/face_landmarker.task 64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff \
  https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task
font=https://raw.githubusercontent.com/google/fonts/main/ofl/bevietnampro
asset fonts/OFL.txt 6b7f8f73609a25ea78c891e34cf37b06f8a676b7ea986e941e43b009110f2a85 "$font/OFL.txt"
asset fonts/BeVietnamPro-Black.ttf dd0ec461782da7f4a58698b431a67c455ced7c09deb9c40d7b47e61975d3ffdb "$font/BeVietnamPro-Black.ttf"
asset fonts/BeVietnamPro-Bold.ttf 7f738fe5c43c8872807b20e2d30d42163618de8a4daf7f48a939adac32c16847 "$font/BeVietnamPro-Bold.ttf"
echo "Đã kiểm tra công cụ dựng video và 6 tệp tài nguyên."
