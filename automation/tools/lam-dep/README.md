# Làm đẹp nhân vật (công cụ Python)

Thiết kế: `docs/superpowers/specs/2026-12-02-lam-dep-nhan-vat-design.md`.

**Cài đặt:** `tools/lam-dep/cai-dat.sh`. Lệnh này tạo venv Python 3.12 và tải 2 mô hình về `models/` (không đưa lên git).
- MediaPipe Face Landmarker: giấy phép Apache-2.0.
- OpenCV Zoo SFace: giấy phép Apache-2.0.
- YuNet: dùng chung file ở `tools/avs/models`.

**Các công cụ:**
- `nhan_nguoi.py <video> <ra.json> [--mau mau.json] [--fps 3] [--thumbs dir] [--vf filter]`: gom mặt theo người, khớp với ảnh mẫu.
- `lam_dep.py`: làm đẹp từng khung hình và đo kết quả (xem đầu file).

**Chạy thử:** `tools/lam-dep/.venv/bin/python -m pytest tools/lam-dep/tests -q`
