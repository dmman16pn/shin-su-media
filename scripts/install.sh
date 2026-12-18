#!/bin/bash
# One entry point for Codex and for people installing the complete Mac app.
set -eu
cd "$(dirname "$0")/.."
bash scripts/local.sh setup
bash scripts/local.sh video || {
  echo 'Ứng dụng cơ bản đang chạy. Kiểm tra kết nối và chạy lại bash scripts/local.sh video trước khi dựng phim.' >&2
  exit 1
}
bash scripts/local.sh doctor
