# Phần chung cho các công cụ Python chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — không có file gốc tương ứng.
"""Đường dẫn, ffprobe, nhật ký chạy + sổ bài học (vòng phản hồi) dùng chung cho tools/avs/*.py."""
import json
import os
import shutil
import subprocess
import sys
import time
import uuid

AVS = os.path.dirname(os.path.abspath(__file__))
MODELS = os.path.join(AVS, "models")
NHAT_KY = os.path.join(AVS, "nhat-ky.jsonl")          # bước 1+2: mỗi lượt chạy + số đo
SO_BAI_HOC = os.path.join(AVS, "hoc", "bai-hoc.json")  # bước 3: sổ bài học
os.environ.setdefault("U2NET_HOME", os.path.join(MODELS, "rembg"))  # rembg không tải về ~/.u2net
os.environ.setdefault("OMP_NUM_THREADS", "4")


def probe(path):
    """{w, h, fps, dur, audio} của 1 file media (ffprobe)."""
    r = json.loads(subprocess.run(["ffprobe", "-v", "error", "-show_entries",
                                   "stream=codec_type,width,height,r_frame_rate:format=duration", "-of", "json", path],
                                  capture_output=True, text=True, check=True).stdout)
    v = next((s for s in r.get("streams", []) if s.get("codec_type") == "video"), {})
    fr = v.get("r_frame_rate", "0/1").split("/")
    fps = float(fr[0]) / float(fr[1]) if len(fr) == 2 and float(fr[1]) else 0.0
    return {"w": v.get("width", 0), "h": v.get("height", 0), "fps": round(fps, 3),
            "dur": float(r.get("format", {}).get("duration", 0) or 0),
            "audio": any(s.get("codec_type") == "audio" for s in r.get("streams", []))}


def bai_hoc(cong_cu):
    """Bước 4: các bài đang bật của 1 công cụ (hoặc 'chung'). Mỗi bài có thể mang 'tham_so' = mặc định mới."""
    try:
        so = json.load(open(SO_BAI_HOC, encoding="utf-8"))
    except (OSError, ValueError):
        return []
    return [b for b in so.get("bai", []) if b.get("bat", True) and b.get("cong_cu") in (cong_cu, "chung")]


def ap_bai_hoc(cong_cu, args, mac_dinh):
    """Áp tham số từ bài học cho những đối số người dùng KHÔNG tự đặt (args.x == mac_dinh[x]). Trả về id các bài đã áp."""
    da_ap = []
    for b in bai_hoc(cong_cu):
        doi = False
        for k, v in (b.get("tham_so") or {}).items():
            if hasattr(args, k) and getattr(args, k) == mac_dinh.get(k):
                setattr(args, k, v)
                doi = True
        if doi or not b.get("tham_so"):
            da_ap.append(b["id"])
    if da_ap:
        print(f"[vòng học] {cong_cu}: đã áp {len(da_ap)} bài ({', '.join(da_ap)})", file=sys.stderr)
    return da_ap


class Luot:
    """Bước 1+5: ghi 1 dòng nhật ký cho lượt chạy (id, đầu vào, đầu ra, tham số, số đo, bài đã áp, thời gian)."""

    def __init__(self, cong_cu, vao, ra, tham_so=None, bai_da_ap=None):
        self.d = {"id": time.strftime("%Y%m%d-%H%M%S-") + uuid.uuid4().hex[:4], "cong_cu": cong_cu,
                  "luc": time.strftime("%Y-%m-%dT%H:%M:%S"), "vao": vao, "ra": ra,
                  "tham_so": tham_so or {}, "bai_da_ap": bai_da_ap or [], "do": {}}
        self.t0 = time.time()

    def xong(self, **do):
        self.d["giay"] = round(time.time() - self.t0, 2)
        self.d["do"].update(do)
        try:
            with open(NHAT_KY, "a", encoding="utf-8") as f:
                f.write(json.dumps(self.d, ensure_ascii=False) + "\n")
        except OSError:
            pass
        print(f"[nhật ký] lượt {self.d['id']} ({self.d['giay']}s) — chấm: python danh_gia.py {self.d['id']} dung|nham \"góp ý\"",
              file=sys.stderr)
        return self.d["id"]


def can(cmd):
    if not shutil.which(cmd):
        raise SystemExit(f"thiếu {cmd} trong PATH")
