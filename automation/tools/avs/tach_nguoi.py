# Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — scripts/segment.py
"""Tách người khỏi nền cho từng khung video → ảnh RGBA (đổi nền, chữ chạy sau lưng người, "mega behind"…).

dùng: .venv/bin/python tach_nguoi.py <video> <thư mục ra> [--fps 15] [--w 540] [--from 0] [--to HẾT]
      [--may apple|rembg] [--chat-luong 0|1|2] [--model u2net_human_seg] [--cpu] [--giu-dom]
Ra: <thư mục>/00000.png, 00001.png… (khung k = thời điểm from + k/fps trong video nguồn, cỡ w × h giữ tỉ lệ nguồn)
    <thư mục>/meta.json {"fps","w","h","n","from","to","nguon","may","model","giay_xu_ly"}
Máy tách:
  apple (mặc định) — Apple Vision VNGeneratePersonSegmentationRequest (offline, có sẵn trong macOS, Neural Engine):
                     mặt nạ ~2000 px, mép tóc mịn, có làm mượt theo thời gian, ~0,05 s/khung.
  rembg            — y như bản gốc: rembg + u2net_human_seg (ONNX qua CoreML; --cpu ép CPU), mặt nạ 320 px phóng lên.
Khác bản gốc: đọc thẳng video (ffmpeg pipe, không cần thư mục khung jpg), thêm máy Apple Vision, bỏ mảng rời nhỏ nhận nhầm,
ghi PNG song song.
"""
import argparse
import json
import os
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _chung  # noqa: E402

import cv2  # noqa: E402
import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402

MAC_DINH = {"fps": 15.0, "w": 540, "may": "apple", "model": "u2net_human_seg"}


class MayApple:
    """Apple Vision VNGeneratePersonSegmentationRequest (macOS 12+, Neural Engine, offline, không cần model).
    Dùng VNSequenceRequestHandler để Vision tự làm mượt theo thời gian giữa các khung."""

    def __init__(self, chat_luong=0):
        import Quartz  # noqa: F401
        import Vision
        self.V = Vision
        self.seq = Vision.VNSequenceRequestHandler.alloc().init()
        self.req = Vision.VNGeneratePersonSegmentationRequest.alloc().initWithCompletionHandler_(None)
        self.req.setQualityLevel_(chat_luong)  # 0 = accurate, 1 = balanced, 2 = fast
        self.req.setOutputPixelFormat_(1278226488)  # kCVPixelFormatType_OneComponent8

    def __call__(self, rgb):
        import Quartz
        from Foundation import NSData
        h, w = rgb.shape[:2]
        rgba = np.dstack([rgb, np.full((h, w), 255, np.uint8)]).tobytes()
        ci = Quartz.CIImage.imageWithBitmapData_bytesPerRow_size_format_colorSpace_(
            NSData.dataWithBytes_length_(rgba, len(rgba)), w * 4, (w, h), Quartz.kCIFormatRGBA8,
            Quartz.CGColorSpaceCreateDeviceRGB())
        ok, err = self.seq.performRequests_onCIImage_error_([self.req], ci, None)
        if not ok or not self.req.results():
            return np.zeros((h, w), np.uint8)
        pb = self.req.results()[0].pixelBuffer()
        Quartz.CVPixelBufferLockBaseAddress(pb, 0)
        mw, mh, bpr = Quartz.CVPixelBufferGetWidth(pb), Quartz.CVPixelBufferGetHeight(pb), Quartz.CVPixelBufferGetBytesPerRow(pb)
        m = np.frombuffer(Quartz.CVPixelBufferGetBaseAddress(pb).as_buffer(mh * bpr), np.uint8).reshape(mh, bpr)[:, :mw].copy()
        Quartz.CVPixelBufferUnlockBaseAddress(pb, 0)
        return cv2.resize(m, (w, h), interpolation=cv2.INTER_AREA if mw > w else cv2.INTER_LINEAR)


class MayRembg:
    """Cách của bản gốc: rembg + u2net_human_seg (mặt nạ 320 px phóng lên)."""

    def __init__(self, model, cpu):
        from rembg import new_session
        prov = ["CPUExecutionProvider"] if cpu else ["CoreMLExecutionProvider", "CPUExecutionProvider"]
        self.s = new_session(model, providers=prov)

    def __call__(self, rgb):
        h, w = rgb.shape[:2]
        m = np.asarray(self.s.predict(Image.fromarray(rgb))[0].convert("L"))
        m = m if m.shape == (h, w) else cv2.resize(m, (w, h), interpolation=cv2.INTER_LINEAR)
        return cv2.GaussianBlur(m, (3, 3), 0)  # bớt bậc thang khi phóng


def bo_dom(m, toi_thieu=0.004):
    """Bỏ mảng rời nhỏ bị nhận nhầm là người (chao đèn, góc sofa): giữ mảng ≥ toi_thieu diện tích khung
    VÀ ≥ 15% mảng lớn nhất. Viền mềm quanh mảng bị bỏ cũng xoá theo."""
    n, lab, st, _ = cv2.connectedComponentsWithStats((m > 127).astype(np.uint8), 8)
    if n <= 2:
        return m
    dt = st[1:, cv2.CC_STAT_AREA]
    giu = np.zeros(n, bool)
    giu[1:] = (dt >= toi_thieu * m.size) & (dt >= 0.15 * dt.max())
    if giu[1:].all():
        return m
    vung_giu = cv2.dilate((giu[lab] & (lab > 0)).astype(np.uint8), None, iterations=3) > 0
    m = m.copy()
    m[~vung_giu] = 0
    return m


def doc_khung(src, fps, w, t0, t1):
    pr = _chung.probe(src)
    W, H = pr["w"], pr["h"]
    w = min(w, W) // 2 * 2
    h = int(round(H * w / W)) // 2 * 2
    cmd = ["ffmpeg", "-v", "error", "-ss", f"{t0:.3f}", "-t", f"{t1 - t0:.3f}", "-i", src]
    cmd +=["-vf", f"fps={fps}:start_time=0,scale={w}:{h}:flags=area", "-an", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE)
    sz = w * h * 3
    while True:
        b = p.stdout.read(sz)
        if len(b) < sz:
            break
        yield w, h, np.frombuffer(b, np.uint8).reshape(h, w, 3)
    p.wait()


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("src")
    ap.add_argument("out")
    ap.add_argument("--fps", type=float, default=MAC_DINH["fps"])
    ap.add_argument("--w", type=int, default=MAC_DINH["w"])
    ap.add_argument("--from", dest="t0", type=float, default=0.0)
    ap.add_argument("--to", dest="t1", type=float)
    ap.add_argument("--may", choices=["apple", "rembg"], default=MAC_DINH["may"])
    ap.add_argument("--chat-luong", type=int, choices=[0, 1, 2], default=0, help="apple: 0 kỹ, 1 vừa, 2 nhanh")
    ap.add_argument("--model", default=MAC_DINH["model"], help="rembg: tên model")
    ap.add_argument("--cpu", action="store_true", help="rembg: không dùng CoreML")
    ap.add_argument("--giu-dom", action="store_true", help="không bỏ mảng rời nhỏ")
    a = ap.parse_args()
    da_ap = _chung.ap_bai_hoc("tach_nguoi", a, MAC_DINH)
    pr = _chung.probe(a.src)
    t1 = min(a.t1, pr["dur"]) if a.t1 is not None else pr["dur"]
    luot = _chung.Luot("tach_nguoi", a.src, a.out, {"fps": a.fps, "w": a.w, "from": a.t0, "to": t1, "may": a.may,
                                                    "model": a.model if a.may == "rembg" else f"vision-q{a.chat_luong}"}, da_ap)
    may = None
    if a.may == "apple":
        try:
            may = MayApple(a.chat_luong)
        except Exception as e:  # máy không có Vision/pyobjc → quay về cách gốc
            print(f"không dùng được Apple Vision ({e}) → rembg", file=sys.stderr)
            a.may = "rembg"
    if may is None:
        may = MayRembg(a.model, a.cpu)
    os.makedirs(a.out, exist_ok=True)
    for f in os.listdir(a.out):  # xoá khung cũ của lần trước (tránh lẫn khi n ít hơn)
        if f.endswith(".png"):
            os.remove(os.path.join(a.out, f))

    t_start = time.time()
    pool = ThreadPoolExecutor(4)
    futs, n, w, h, phu = [], 0, 0, 0, []

    def ghi(path, rgba):
        cv2.imwrite(path, cv2.cvtColor(rgba, cv2.COLOR_RGBA2BGRA), [cv2.IMWRITE_PNG_COMPRESSION, 3])

    for w, h, rgb in doc_khung(a.src, a.fps, a.w, a.t0, t1):
        al = may(rgb)
        if not a.giu_dom:
            al = bo_dom(al)
        phu.append(float((al > 127).mean()))
        futs.append(pool.submit(ghi, os.path.join(a.out, f"{n:05d}.png"), np.dstack([rgb, al])))
        n += 1
        if n % 60 == 0:
            print(f"  {n} khung ({time.time() - t_start:.0f}s)", file=sys.stderr, flush=True)
    for f in futs:
        f.result()
    pool.shutdown()
    giay = round(time.time() - t_start, 1)
    meta = {"fps": a.fps, "w": w, "h": h, "n": n, "from": round(a.t0, 3), "to": round(t1, 3),
            "nguon": os.path.abspath(a.src), "may": a.may,
            "model": a.model if a.may == "rembg" else f"vision-q{a.chat_luong}", "giay_xu_ly": giay}
    json.dump(meta, open(os.path.join(a.out, "meta.json"), "w"), ensure_ascii=False, indent=1)
    # số đo tự động: số khung trống (không thấy người) + độ nhảy diện tích người giữa 2 khung (mặt nạ nháy)
    phu = np.array(phu) if phu else np.zeros(1)
    nhay = float(np.abs(np.diff(phu)).mean()) if len(phu) > 1 else 0.0
    luot.xong(n=n, giay_xu_ly=giay, giay_moi_khung=round(giay / max(1, n), 3),
              khung_trong=int((phu < .005).sum()), dien_tich_tb=round(float(phu.mean()), 3), nhay_mat_na=round(nhay, 4))
    print(f"{n} khung {w}x{h} @ {a.fps} fps ({a.may}) trong {giay}s -> {a.out}")


if __name__ == "__main__":
    main()
