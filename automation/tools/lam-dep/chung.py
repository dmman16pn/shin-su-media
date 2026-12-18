"""Phần dùng chung của công cụ làm đẹp nhân vật: đọc khung qua ffmpeg, dò mặt YuNet, đặc trưng mặt SFace (OpenCV Zoo, Apache-2.0), gom track."""
import json, os, subprocess
import cv2
import numpy as np

GOC = os.path.dirname(os.path.abspath(__file__))
KIT = os.path.abspath(os.path.join(GOC, "..", ".."))
MODELS = os.path.join(GOC, "models")
YUNET = os.path.join(KIT, "tools", "avs", "models", "face_detection_yunet_2023mar.onnx")
SFACE = os.path.join(MODELS, "face_recognition_sface_2021dec.onnx")
LANDMARKER = os.path.join(MODELS, "face_landmarker.task")
NGUONG_KHOP = 0.363  # cosine SFace mặc định của OpenCV cho "cùng người"
NGUONG_DIEM = 0.7


def kich_thuoc(video):
    """(w, h, fps) sau khi ffmpeg tự xoay theo metadata."""
    j = json.loads(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                                   "stream=width,height,r_frame_rate:stream_side_data=rotation:stream_tags=rotate",
                                   "-of", "json", video], capture_output=True, text=True, check=True).stdout)
    s = j["streams"][0]
    w, h = int(s["width"]), int(s["height"])
    rot = 0
    for sd in s.get("side_data_list", []) or []:
        if "rotation" in sd:
            rot = int(sd["rotation"])
    rot = rot or int((s.get("tags") or {}).get("rotate", 0))
    if abs(rot) % 180 == 90:
        w, h = h, w
    a, b = s.get("r_frame_rate", "30/1").split("/")
    return w, h, (float(a) / float(b) if float(b) else 30.0)


def doc_khung(video, fps=None, vf=None):
    """Sinh (t, ảnh BGR) theo thứ tự; fps=None = mọi khung."""
    w, h, f0 = kich_thuoc(video)
    loc = [x for x in [(vf or "").strip(", ") or None, f"fps={fps}" if fps else None, "scale=flags=accurate_rnd+full_chroma_int,format=bgr24"] if x]
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-i", video, "-an", "-vf", ",".join(loc), "-f", "rawvideo", "-"],
                         stdout=subprocess.PIPE)
    n, buoc = 0, 1.0 / (fps or f0)
    try:
        while True:
            b = p.stdout.read(w * h * 3)
            if len(b) < w * h * 3:
                break
            yield n * buoc, np.frombuffer(b, np.uint8).reshape(h, w, 3).copy()
            n += 1
    finally:
        p.stdout.close()
        p.wait()


_det, _rec = {}, None


def do_mat(bgr):
    """Danh sách hàng YuNet [x,y,w,h, 10 điểm, điểm tin cậy] (đã lọc)."""
    h, w = bgr.shape[:2]
    d = _det.get((w, h))
    if d is None:
        d = _det[(w, h)] = cv2.FaceDetectorYN.create(YUNET, "", (w, h), NGUONG_DIEM)
    _, f = d.detect(bgr)
    if f is None:
        return []
    return [r for r in f if r[2] >= 40 and r[3] >= 40]


def nhung_mat(bgr, row):
    """Đặc trưng 128 chiều (đã chuẩn hoá L2) của 1 mặt."""
    global _rec
    if _rec is None:
        _rec = cv2.FaceRecognizerSF.create(SFACE, "")
    e = _rec.feature(_rec.alignCrop(bgr, row)).flatten().astype(np.float32)
    return e / (np.linalg.norm(e) + 1e-9)


def do_giong(a, b):
    a, b = np.asarray(a, np.float32), np.asarray(b, np.float32)
    return float(np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-9))


def iou(a, b):
    ax, ay, aw, ah = a[:4]
    bx, by, bw, bh = b[:4]
    ix, iy = max(0, min(ax + aw, bx + bw) - max(ax, bx)), max(0, min(ay + ah, by + bh) - max(ay, by))
    u = aw * ah + bw * bh - ix * iy
    return ix * iy / u if u else 0.0


def nhung_anh(path):
    """Đặc trưng mặt lớn nhất trong 1 ảnh mẫu (None nếu không thấy mặt)."""
    img = cv2.imread(path)
    if img is None:
        return None
    f = do_mat(img)
    if not f:
        return None
    return nhung_mat(img, max(f, key=lambda r: r[2] * r[3]))
