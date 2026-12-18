#!/bin/zsh
# Chuyển remote rclone "gdrive" sang client_id Google RIÊNG (client_id dùng chung của rclone sẽ bị Google khoá trong 2026).
# Cách lấy client_id/secret: docs/DRIVE-CLIENT-ID.md. Chạy trên chính Mac mini (cần mở trình duyệt đăng nhập Google 1 lần).
set -e
if [[ -z "$1" || -z "$2" ]]; then echo "Cách dùng: tools/drive-client-id.sh <client_id> <client_secret>"; exit 1; fi
CONF=$(rclone config file | tail -1)
cp "$CONF" "$CONF.bak-$(date +%Y%m%d-%H%M)"
echo "• Đã sao lưu cấu hình: $CONF.bak-…"
rclone config update gdrive client_id "$1" client_secret "$2" --non-interactive >/dev/null
echo "• Mở trình duyệt để cấp quyền lại cho Drive (đăng nhập đúng tài khoản Google đang chứa thư mục video)…"
rclone config reconnect gdrive:
FOLDER=$(python3 -c "import json;print(json.load(open('$(dirname $0)/../config.json'))['drive']['folderId'])")
if rclone lsf gdrive: --drive-root-folder-id="$FOLDER" --max-depth 1 >/dev/null; then echo "✅ Drive đã dùng client_id riêng — thư mục video đọc được."; else echo "✖ Chưa đọc được thư mục video — khôi phục: cp \"$CONF.bak-…\" \"$CONF\""; exit 1; fi
