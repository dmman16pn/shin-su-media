#!/bin/bash
# macOS ships Bash 3.2. The Mac's own user runs everything, never root.
set -eu
umask 077
cd "$(dirname "$0")/.."
action=${1:-setup}
case "$action" in
  setup|start|doctor|video|update|stop|uninstall) ;;
  *) echo 'Dùng bash scripts/local.sh [setup|start|doctor|video|update|stop|uninstall]' >&2; exit 2 ;;
esac
if [ "$(uname -s)" != Darwin ]; then echo 'Bản cài này cần macOS.' >&2; exit 1; fi
if [ "$(id -u)" -eq 0 ]; then echo 'Hãy chạy với tài khoản thường, không dùng sudo.' >&2; exit 1; fi
if [ -e automation/.media-internal ] || [ -e automation/config.json ] || [ "${SSM_INTERNAL:-}" = 1 ];then
  echo 'Thư mục triển khai nội bộ. Hãy clone sang thư mục riêng để cài bản cá nhân.' >&2; exit 1
fi
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
need_brew() {
  if ! command -v brew >/dev/null; then
    echo "Cần Homebrew để cài $1. Xem https://brew.sh/ rồi chạy lại setup." >&2; exit 1
  fi
  if [ "$action" != setup ]; then
    echo "Thiếu $1. Chạy bash scripts/local.sh setup." >&2; exit 1
  fi
  brew install "$1"
}
node_ok() {
  command -v npm >/dev/null && node -e 'const [major,minor]=process.versions.node.split(".").map(Number);process.exit(major>22 || (major===22 && minor>=12)?0:1)' >/dev/null 2>&1
}
if ! node_ok; then
  if ! command -v brew >/dev/null || [ ! -x "$(brew --prefix)/opt/node@22/bin/node" ];then need_brew node@22; fi
  export PATH="$(brew --prefix)/opt/node@22/bin:$PATH"
  node_ok || { echo 'Cần Node.js 22.12 trở lên và npm.' >&2; exit 1; }
fi
if [ -z "${SSM_PG_BIN:-}" ];then
  if command -v brew >/dev/null; then SSM_PG_BIN="$(brew --prefix)/opt/postgresql@16/bin"
  else SSM_PG_BIN=/opt/homebrew/opt/postgresql@16/bin; fi
  if [ ! -x "$SSM_PG_BIN/pg_ctl" ];then need_brew postgresql@16; fi
fi
export SSM_PG_BIN SSM_LOCAL=1
export SSM_DATA_DIR="${SSM_DATA_DIR:-$HOME/Library/Application Support/Shin Su Media Local}"
unset SSM_INTERNAL
if [ "$action" = update ]; then
  code=0
  node scripts/local.mjs update || code=$?
  if [ "$code" = 42 ]; then
    if [ -d "$SSM_DATA_DIR/film-tools" ]; then exec bash scripts/install.sh; fi
    exec bash scripts/local.sh setup
  fi
  exit "$code"
fi
exec node scripts/local.mjs "$action"
