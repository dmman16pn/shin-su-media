"""Hiệu ứng làm đẹp từng khung (đợt 1): màu toàn khung (nhóm A), da, sáng mắt, trắng răng, trang điểm.

Điểm mặt: MediaPipe Face Landmarker (Apache-2.0), 478 điểm. Thông số theo bin/lam-dep/thong-so.mjs (khoá thiếu = 0).
Mọi hiệu ứng theo người chỉ trộn trong mặt nạ vùng → ngoài mặt nạ giữ nguyên từng điểm ảnh.
"""
import cv2
import numpy as np
import mediapipe as mp
from mediapipe.tasks.python import vision, BaseOptions
from chung import LANDMARKER, do_mat

OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136,
        172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109]
MAT_T = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246]
MAT_P = [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398]
MAY_T = [70, 63, 105, 66, 107, 55, 65, 52, 53, 46]
MAY_P = [300, 293, 334, 296, 336, 285, 295, 282, 283, 276]
MOI_NGOAI = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185]
MOI_TRONG = [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191]
MI_T = [33, 246, 161, 160, 159, 158, 157, 173, 133]
MI_P = [263, 466, 388, 387, 386, 385, 384, 398, 362]
HAM = [234, 93, 132, 58, 172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397, 288, 361, 323, 454]
NHOM_A = ["do_sang", "vung_sang", "vung_toi", "tuong_phan", "nhiet_do", "sac_do", "bao_hoa", "cam_bao_hoa", "cam_do_sang", "sac_net", "do_ro"]
NHOM_NGUOI = ["min_da", "sang_da", "quang_tham", "khuyet_diem", "sang_mat", "trang_rang", "son", "ma_hong", "tao_khoi", "long_may", "mi_ke"]


def _g(ts, k):
    try:
        return float(ts.get(k, 0) or 0) / 100.0
    except (TypeError, ValueError):
        return 0.0


def khop_yunet(lm, row, nguong=0.25):  # đo video kho thật 02/12/2026: lệch bình thường ≤0,19 (p99), che miệng ~0,45
    """5 điểm YuNet (2 mắt, mũi, 2 khoé miệng) phải gần các điểm tương ứng của MediaPipe; lệch > nguong × bề rộng mặt
    = MediaPipe đang đoán bừa (tay che miệng, nghiêng gắt) → không dùng điểm khung đó (review 02/12/2026)."""
    y = np.float32(row[4:14]).reshape(5, 2)
    m = np.float32([lm[[33, 133]].mean(0), lm[[362, 263]].mean(0), lm[1], lm[61], lm[291]])
    w = float(row[2]) or 1.0
    d1 = np.linalg.norm(y - m, axis=1)
    d2 = np.linalg.norm(y - m[[1, 0, 2, 4, 3]], axis=1)  # thứ tự trái/phải có thể ngược
    return bool(min(d1.max(), d2.max()) / w <= nguong)


class MatTheoDoi:
    """Điểm mặt theo thời gian. Tìm mặt bằng YuNet (bắt được cả mặt nhỏ trong khung dọc lớn), cắt vùng quanh mặt rồi
    MediaPipe lấy 478 điểm (bộ dò sẵn của MediaPipe chỉ bắt mặt to — sự cố 02/12/2026: video kho 1080×1920 chỉ ra 16/117 khung).
    Làm mượt EMA từng mặt (khớp mặt khung trước theo tâm gần nhất)."""

    def __init__(self, so_mat=4, alpha=0.6):
        o = vision.FaceLandmarkerOptions(base_options=BaseOptions(model_asset_path=LANDMARKER), running_mode=vision.RunningMode.IMAGE,
                                         num_faces=1, min_face_detection_confidence=0.4, min_face_presence_confidence=0.4)
        self.lm = vision.FaceLandmarker.create_from_options(o)
        self.so_mat, self.alpha, self.truoc = so_mat, alpha, []

    def do(self, bgr, t_ms=0):
        H, W = bgr.shape[:2]
        ra = []
        for row in sorted(do_mat(bgr), key=lambda r: -r[2] * r[3])[:self.so_mat]:
            x, y, w, h = [float(v) for v in row[:4]]
            c = max(w, h) * 2.2
            x0, y0 = int(max(0, x + w / 2 - c / 2)), int(max(0, y + h / 2 - c / 2))
            x1, y1 = int(min(W, x + w / 2 + c / 2)), int(min(H, y + h / 2 + c / 2))
            crop = bgr[y0:y1, x0:x1]
            if crop.size == 0:
                continue
            k = min(1.0, 512.0 / max(crop.shape[:2]))
            nho = cv2.resize(crop, None, fx=k, fy=k, interpolation=cv2.INTER_AREA) if k < 1 else crop
            r = self.lm.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(cv2.cvtColor(nho, cv2.COLOR_BGR2RGB))))
            if not r.face_landmarks:
                continue
            ch, cw = nho.shape[:2]
            p = np.array([[q.x * cw / k + x0, q.y * ch / k + y0] for q in r.face_landmarks[0]], np.float32)
            if not khop_yunet(p, row):
                continue
            ra.append(p)
        out = []
        for p in ra:
            if self.truoc:
                cc = p.mean(0)
                j = int(np.argmin([np.linalg.norm(cc - q.mean(0)) for q in self.truoc]))
                if np.linalg.norm(cc - self.truoc[j].mean(0)) < 0.25 * (p[:, 0].max() - p[:, 0].min() + 1):
                    p = self.alpha * p + (1 - self.alpha) * self.truoc[j]
            out.append(p)
        self.truoc = out
        return out


def _khung(lm, shape, le=0.18):
    h, w = shape[:2]
    x0, y0 = lm[:, 0].min(), lm[:, 1].min()
    x1, y1 = lm[:, 0].max(), lm[:, 1].max()
    m = le * max(x1 - x0, y1 - y0)
    return int(max(0, x0 - m)), int(max(0, y0 - m)), int(min(w, x1 + m)), int(min(h, y1 + m))


def mieng_mo(lm):
    return np.linalg.norm(lm[13] - lm[14]) / (np.linalg.norm(lm[10] - lm[152]) + 1e-6) > 0.012


def _vung_roi(lm, roi):
    x0, y0, x1, y1 = roi
    W, H = x1 - x0, y1 - y0
    p = (lm - [x0, y0]).astype(np.float32)
    fw = float(np.linalg.norm(p[234] - p[454]))
    ss = 16  # vẽ đa giác ở độ phân giải phụ điểm ảnh

    def poly(idx, fill=True, day=1):
        m = np.zeros((H, W), np.uint8)
        pts = np.round(p[idx] * ss).astype(np.int32).reshape(-1, 1, 2)
        if fill:
            cv2.fillPoly(m, [pts], 255, cv2.LINE_AA, shift=4)
        else:
            cv2.polylines(m, [pts], False, 255, max(1, int(day)), cv2.LINE_AA, shift=4)
        return m

    def mo(m, s):
        s = max(0.5, s)
        k = int(s * 3) * 2 + 1
        return cv2.GaussianBlur(m.astype(np.float32) / 255.0, (k, k), s)

    def tron(c, r):
        m = np.zeros((H, W), np.uint8)
        cv2.circle(m, (int(c[0]), int(c[1])), max(1, int(r)), 255, -1, cv2.LINE_AA)
        return m

    mat_bin = cv2.bitwise_or(poly(MAT_T), poly(MAT_P))
    may_bin = cv2.bitwise_or(poly(MAY_T), poly(MAY_P))
    moi_ngoai, moi_trong = poly(MOI_NGOAI), poly(MOI_TRONG)
    mui = cv2.bitwise_or(tron(p[98], fw * 0.035), tron(p[327], fw * 0.035))
    k = np.ones((3, 3), np.uint8)
    loai = cv2.dilate(cv2.bitwise_or(cv2.bitwise_or(mat_bin, may_bin), cv2.bitwise_or(moi_ngoai, mui)), k, iterations=max(1, int(fw * 0.03)))
    da = cv2.erode(poly(OVAL), k, iterations=max(1, int(fw * 0.02)))
    da = cv2.bitwise_and(da, cv2.bitwise_not(loai))
    v = {"da": mo(da, fw * 0.02)}
    v["mat"] = mo(mat_bin, fw * 0.006)
    v["moi"] = mo(cv2.bitwise_and(moi_ngoai, cv2.bitwise_not(moi_trong)) if not mieng_mo(lm) else cv2.subtract(moi_ngoai, moi_trong), fw * 0.006)
    v["long_may"] = mo(may_bin, fw * 0.006)
    if mieng_mo(lm):
        v["rang"] = mo(moi_trong, fw * 0.004)
    else:
        v["rang"] = np.zeros((H, W), np.float32)
    ma = cv2.bitwise_or(tron(p[205], fw * 0.11), tron(p[425], fw * 0.11))
    v["ma"] = mo(cv2.bitwise_and(ma, da), fw * 0.06)
    v["vien_ham"] = mo(cv2.bitwise_and(poly(HAM, False, fw * 0.07), poly(OVAL)), fw * 0.035)
    v["mi"] = mo(cv2.bitwise_or(poly(MI_T, False, max(1, fw * 0.012)), poly(MI_P, False, max(1, fw * 0.012))), fw * 0.004)
    duoi = np.zeros((H, W), np.uint8)
    for idx in (MAT_T, MAT_P):
        e = p[idx]
        c = e.mean(0)
        ew = e[:, 0].max() - e[:, 0].min()
        cv2.ellipse(duoi, (int(c[0]), int(c[1] + ew * 0.55)), (int(ew * 0.55), int(ew * 0.25)), 0, 0, 360, 255, -1, cv2.LINE_AA)
    v["quang"] = mo(cv2.bitwise_and(duoi, da), fw * 0.03)
    return v


def vung(lm, shape):
    """Mặt nạ vùng (0..1) cỡ toàn khung."""
    roi = _khung(lm, shape)
    x0, y0, x1, y1 = roi
    out = {}
    for k, m in _vung_roi(lm, roi).items():
        f = np.zeros(shape[:2], np.float32)
        f[y0:y1, x0:x1] = m
        out[k] = f
    return out


def _hex_bgr(h):
    h = str(h or "#B5545C").lstrip("#")
    return np.array([int(h[4:6], 16), int(h[2:4], 16), int(h[0:2], 16)], np.float32)


def _tron(a, b, m):
    m = m[..., None]
    return a * (1 - m) + b * m


def ap_nguoi(bgr, lm, ts):
    if all(_g(ts, k) == 0 for k in NHOM_NGUOI):
        return bgr.copy()
    roi = _khung(lm, bgr.shape)
    x0, y0, x1, y1 = roi
    v = _vung_roi(lm, roi)
    src = bgr[y0:y1, x0:x1]
    f = src.astype(np.float32)
    fw = float(np.linalg.norm(lm[234] - lm[454]))
    s = _g(ts, "min_da")
    if s:
        r = max(2, int(fw * 0.035))
        mn = cv2.ximgproc.guidedFilter(src, src, r, (0.12 * 255) ** 2 * (0.3 + s)).astype(np.float32)
        f = _tron(f, mn, v["da"] * min(1.0, 0.35 + s))
    s = _g(ts, "khuyet_diem")
    if s:
        k = max(3, int(fw * 0.02) | 1)
        med = cv2.medianBlur(np.clip(f, 0, 255).astype(np.uint8), k).astype(np.float32)
        toi = np.clip((med - f).mean(2) / 25.0, 0, 1)  # chấm sẫm hơn nền da
        f = _tron(f, med, v["da"] * toi * s)
    lab = cv2.cvtColor(np.clip(f, 0, 255).astype(np.uint8), cv2.COLOR_BGR2LAB).astype(np.float32)
    doi = False
    for k, m, d in (("sang_da", v["da"], 22), ("quang_tham", v["quang"], 18), ("sang_mat", v["mat"], 22)):
        s = _g(ts, k)
        if s:
            lab[..., 0] += m * s * d * (1 - lab[..., 0] / 300.0)
            doi = True
    s = _g(ts, "trang_rang")
    if s and mieng_mo(lm):
        sang = np.clip((lab[..., 0] - 90) / 60.0, 0, 1)
        m = v["rang"] * sang * s
        lab[..., 1] = lab[..., 1] - (lab[..., 1] - 128) * m * 0.8
        lab[..., 2] = lab[..., 2] - (lab[..., 2] - 128) * m * 0.9
        lab[..., 0] += m * 12
        doi = True
    s = _g(ts, "son")
    if s:
        t = cv2.cvtColor(np.uint8([[_hex_bgr(ts.get("son_mau"))]]), cv2.COLOR_BGR2LAB)[0, 0].astype(np.float32)
        m = v["moi"] * min(1.0, s * 1.4)
        lab[..., 1] += (t[1] - lab[..., 1]) * m
        lab[..., 2] += (t[2] - lab[..., 2]) * m
        lab[..., 0] += (t[0] - lab[..., 0]) * m * 0.3
        doi = True
    s = _g(ts, "ma_hong")
    if s:
        t = cv2.cvtColor(np.uint8([[_hex_bgr(ts.get("son_mau")) * 0.6 + 255 * 0.4]]), cv2.COLOR_BGR2LAB)[0, 0].astype(np.float32)
        m = v["ma"] * s * 0.6
        lab[..., 1] += (t[1] - lab[..., 1]) * m
        lab[..., 2] += (t[2] - lab[..., 2]) * m
        doi = True
    for k, m, d in (("tao_khoi", v["vien_ham"], 0.18), ("long_may", v["long_may"], 0.3), ("mi_ke", v["mi"], 0.55)):
        s = _g(ts, k)
        if s:
            lab[..., 0] *= 1 - m * s * d
            doi = True
    if doi:
        f = cv2.cvtColor(np.clip(lab, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR).astype(np.float32)
        hop = np.max(np.stack(list(v.values())), 0)
        f = _tron(src.astype(np.float32), f, (hop > 0).astype(np.float32))  # ngoài mặt nạ giữ nguyên tuyệt đối
    out = bgr.copy()
    out[y0:y1, x0:x1] = np.clip(np.round(f), 0, 255).astype(np.uint8)
    return out


def ap_mau(bgr, ts):
    """Nhóm A trên cả khung. Tất cả = 0 → trả nguyên bản."""
    if all(_g(ts, k) == 0 for k in NHOM_A):
        return bgr.copy()
    x = bgr.astype(np.float32) / 255.0
    b, hl, sh, c = _g(ts, "do_sang"), _g(ts, "vung_sang"), _g(ts, "vung_toi"), _g(ts, "tuong_phan")
    if b or hl or sh or c:
        t = np.linspace(0, 1, 256, dtype=np.float32)
        y = t + b * 0.12
        y = y + hl * 0.3 * np.clip((t - 0.5) / 0.5, 0, 1) ** 2
        y = y + sh * 0.3 * np.clip((0.5 - t) / 0.5, 0, 1) ** 2
        y = (y - 0.5) * (1 + c * 0.5) + 0.5
        lut = np.clip(np.round(y * 255), 0, 255).astype(np.uint8)
        x = cv2.LUT(np.clip(np.round(x * 255), 0, 255).astype(np.uint8), lut).astype(np.float32) / 255.0
    tmp, tint = _g(ts, "nhiet_do"), _g(ts, "sac_do")
    if tmp or tint:
        x[..., 2] *= 1 + tmp * 0.15
        x[..., 0] *= 1 - tmp * 0.15
        x[..., 1] *= 1 - tint * 0.1
    sat, cs, cv = _g(ts, "bao_hoa"), _g(ts, "cam_bao_hoa"), _g(ts, "cam_do_sang")
    if sat or cs or cv:
        hsv = cv2.cvtColor(np.clip(x, 0, 1), cv2.COLOR_BGR2HSV)  # float: H 0..360
        hsv[..., 1] *= 1 + sat
        if cs or cv:
            hdeg = hsv[..., 0]
            w = np.clip(1 - np.abs(hdeg - 35) / 20.0, 0, 1)  # cam ≈ 20–50° (10–25 thang OpenCV 8-bit)
            hsv[..., 1] *= 1 + cs * w
            hsv[..., 2] *= 1 + cv * 0.25 * w
        hsv[..., 1] = np.clip(hsv[..., 1], 0, 1)
        x = cv2.cvtColor(hsv, cv2.COLOR_HSV2BGR)
    sn, cl = _g(ts, "sac_net"), _g(ts, "do_ro")
    if sn:
        x = x + (x - cv2.GaussianBlur(x, (0, 0), 1.0)) * sn * 1.2
    if cl:
        x = x + (x - cv2.GaussianBlur(x, (0, 0), 8.0)) * cl * 0.5
    return np.clip(np.round(x * 255), 0, 255).astype(np.uint8)
