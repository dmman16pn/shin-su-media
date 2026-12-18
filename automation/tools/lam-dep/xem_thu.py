"""Xem thử làm đẹp trên 1 khung: ảnh trước | sau ghép ngang.

dùng: .venv/bin/python xem_thu.py <ảnh vào> <thong_so.json> <ra.jpg>   (mọi mặt trong ảnh đều áp cùng bộ thông số)
"""
import json, sys
import cv2
import numpy as np
from hieu_ung import MatTheoDoi, ap_nguoi, ap_mau

if __name__ == "__main__":
    vao, ts_file, ra = sys.argv[1:4]
    img = cv2.imread(vao)
    if img is None:
        raise SystemExit("không đọc được ảnh")
    ts = json.load(open(ts_file))
    out = img
    for lm in MatTheoDoi().do(img, 0):
        out = ap_nguoi(out, lm, ts)
    out = ap_mau(out, ts)
    h = 960
    s = h / img.shape[0]
    nho = lambda a: cv2.resize(a, None, fx=s, fy=s, interpolation=cv2.INTER_AREA) if s < 1 else a
    cv2.imwrite(ra, np.hstack([nho(img), np.full((nho(img).shape[0], 8, 3), 255, np.uint8), nho(out)]), [cv2.IMWRITE_JPEG_QUALITY, 88])
