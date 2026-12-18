"""Làm đẹp cả video (bake) + đo kết quả.

dùng: .venv/bin/python lam_dep.py --vao <video> --ra <out.mp4> --cau-hinh <cfg.json> --bao-cao <report.json> [--vf "<bộ lọc ffmpeg, vd HDR→SDR>"]
  cfg.json: {"nguoi":[{"track":"t1","nhung":[128],"thong_so":{...}}], "mau":{...nhóm A...}}
  Mặt không khớp người nào trong cfg (cosine SFace < NGUONG_KHOP) → giữ nguyên. Tiếng: chép nguyên luồng (không mã hoá lại).
Báo cáo: {"so_khung","giay","nguoi":[{"track","ti_le_nhan","do_giong_truoc_sau","nhap_nhay","nhap_nhay_goc"}],
          "mau_san_pham":{"lech"},"am_thanh_khop"}
"""
import argparse, hashlib, json, subprocess, sys, time
import cv2
import numpy as np
from chung import kich_thuoc, do_mat, nhung_mat, do_giong, NGUONG_KHOP
from hieu_ung import MatTheoDoi, ap_nguoi, ap_mau, vung, _khung, NHOM_A

KIEM_MOI = 3  # nhận lại người mỗi N khung (giữa các lần: bám theo tâm mặt)


def chon_ty_le(r, avg):
    """Tốc độ khung để giải mã CFR: danh định (r_frame_rate) — nhưng nếu danh định > 1,25× trung bình (iPhone VFR báo 120/1)
    thì dùng trung bình để không nhân đôi số khung phải xử lý (review 02/12/2026). -fps_mode cfr giữ đúng thời gian, hình không lệch tiếng."""
    def f(s):
        a, _, b = str(s or "").partition("/")
        try:
            v = float(a) / float(b)
            return v if v > 0 else 0.0
        except (ValueError, ZeroDivisionError):
            return 0.0
    vr, va = f(r), f(avg)
    if vr and (not va or vr <= va * 1.25):
        return r, vr
    if va:
        return avg, va
    return "30/1", 30.0


def ty_le_khung(video):
    o = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=r_frame_rate,avg_frame_rate", "-of", "json", video],
                       capture_output=True, text=True).stdout
    try:
        s = json.loads(o)["streams"][0]
    except (ValueError, KeyError, IndexError):
        s = {}
    return chon_ty_le(s.get("r_frame_rate"), s.get("avg_frame_rate"))


def bam_tieng(video):
    co = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", video],
                        capture_output=True, text=True).stdout.strip()
    if not co:
        return None
    p = subprocess.run(["ffmpeg", "-v", "error", "-i", video, "-map", "0:a:0", "-c:a", "copy", "-f", "data", "-"], capture_output=True)
    return hashlib.sha256(p.stdout).hexdigest()


def chay(vao, ra, cfg, vf=None):
    t0 = time.time()
    w, h, _ = kich_thuoc(vao)
    rate, fps = ty_le_khung(vao)
    nguoi = cfg.get("nguoi") or []
    mau = cfg.get("mau") or {}
    # giữ đúng dải màu của nguồn (iPhone hay quay full range; ép về TV range làm tối ~3 mức). Sau bộ lọc HDR→SDR luôn là TV range.
    rg = "tv" if vf else (subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=color_range", "-of", "csv=p=0", vao],
                                         capture_output=True, text=True).stdout.strip() == "pc" and "pc" or "tv")
    loc = ",".join([x for x in [(vf or "").strip(", "), "scale=flags=accurate_rnd+full_chroma_int,format=bgr24"] if x])
    dec = subprocess.Popen(["ffmpeg", "-v", "error", "-i", vao, "-an", "-vf", loc, "-fps_mode", "cfr", "-r", rate, "-f", "rawvideo", "-"], stdout=subprocess.PIPE)
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{w}x{h}", "-r", rate, "-i", "-", "-i", vao,
                            "-map", "0:v", "-map", "1:a?", "-vf", f"scale=out_color_matrix=bt709:out_range={rg}:flags=accurate_rnd+full_chroma_int,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range={rg}", "-c:v", "libx264", "-crf", "15", "-preset", "medium",
                            "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-c:a", "copy", "-movflags", "+faststart", ra],
                           stdin=subprocess.PIPE)
    mt = MatTheoDoi() if nguoi else None
    # tiến độ cho app (% + thời gian còn lại): tổng khung ước tính = thời lượng × tốc độ khung
    try:
        dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", vao], capture_output=True, text=True).stdout or 0)
    except ValueError:
        dur = 0.0
    tong = max(1, int(round(dur * fps)))
    bao = lambda k: print(f"TIEN_DO {min(k, tong)} {tong}", file=sys.stderr, flush=True)
    bao(0)
    do = {n["track"]: {"mau_so": 0, "nhan": 0, "giong": [], "L_goc": [], "L_sau": []} for n in nguoi}
    lech, gan_truoc, n = [], [], 0
    co_mau = any(float(mau.get(k, 0) or 0) for k in NHOM_A)
    try:
        while True:
            b = dec.stdout.read(w * h * 3)
            if len(b) < w * h * 3:
                break
            img = np.frombuffer(b, np.uint8).reshape(h, w, 3).copy()
            out = img
            if nguoi:
                lms = mt.do(img, int(n * 1000 / fps))
                gan = [None] * len(lms)
                # bám theo khung trước
                for i, lm in enumerate(lms):
                    c = lm.mean(0)
                    best = min(gan_truoc, key=lambda x: np.linalg.norm(c - x[0]), default=None)
                    if best is not None and np.linalg.norm(c - best[0]) < 0.25 * (lm[:, 0].max() - lm[:, 0].min() + 1):
                        gan[i] = best[1]
                kiem = n % KIEM_MOI == 0 or any(g is None for g in gan)
                rows = do_mat(img) if kiem else []
                if kiem:
                    gan = [None] * len(lms)
                    dung = set()
                    for row in rows:
                        e = nhung_mat(img, row)
                        cx, cy = row[0] + row[2] / 2, row[1] + row[3] / 2
                        i = next((i for i, lm in enumerate(lms) if lm[:, 0].min() <= cx <= lm[:, 0].max() and lm[:, 1].min() <= cy <= lm[:, 1].max()), None)
                        diem = sorted(((do_giong(e, p["nhung"]), p) for p in nguoi), key=lambda x: -x[0])
                        for g, p in diem:
                            if g >= 0.25:
                                do[p["track"]]["mau_so"] += 1
                            if g >= NGUONG_KHOP and p["track"] not in dung and i is not None:
                                gan[i] = p
                                dung.add(p["track"])
                                do[p["track"]]["nhan"] += 1
                                break
                for i, lm in enumerate(lms):
                    if gan[i] is not None:
                        out = ap_nguoi(out, lm, gan[i]["thong_so"])
                if kiem:  # đo: giữ danh tính + nháy da
                    for row in rows:
                        cx, cy = row[0] + row[2] / 2, row[1] + row[3] / 2
                        i = next((i for i, lm in enumerate(lms) if gan[i] is not None and lm[:, 0].min() <= cx <= lm[:, 0].max() and lm[:, 1].min() <= cy <= lm[:, 1].max()), None)
                        if i is not None:
                            do[gan[i]["track"]]["giong"].append(do_giong(nhung_mat(img, row), nhung_mat(out, row)))
                for i, lm in enumerate(lms):
                    if gan[i] is not None:
                        x0, y0, x1, y1 = _khung(lm, img.shape, 0.0)
                        m = vung(lm, img.shape)["da"][y0:y1, x0:x1] > 0.5
                        if m.any():
                            L0 = cv2.cvtColor(img[y0:y1, x0:x1], cv2.COLOR_BGR2LAB)[..., 0][m].mean()
                            L1 = cv2.cvtColor(out[y0:y1, x0:x1], cv2.COLOR_BGR2LAB)[..., 0][m].mean()
                            do[gan[i]["track"]]["L_goc"].append(float(L0)); do[gan[i]["track"]]["L_sau"].append(float(L1))
                gan_truoc = [(lm.mean(0), gan[i]) for i, lm in enumerate(lms) if gan[i] is not None]
                if kiem and any(g is not None for g in gan):  # lan màu sang sản phẩm: ngoài mặt người
                    nen = np.ones((h, w), bool)
                    for lm in lms:
                        x0, y0, x1, y1 = _khung(lm, img.shape)
                        nen[y0:y1, x0:x1] = False
                    if nen.any():
                        a = cv2.cvtColor(ap_mau(out, mau) if co_mau else out, cv2.COLOR_BGR2LAB).astype(np.float32)
                        b2 = cv2.cvtColor(ap_mau(img, mau) if co_mau else img, cv2.COLOR_BGR2LAB).astype(np.float32)
                        lech.append(float(np.linalg.norm(a[nen] - b2[nen], axis=1).mean()))
            if co_mau:
                out = ap_mau(out, mau)
            enc.stdin.write(out.tobytes())
            n += 1
            if n % 30 == 0:
                bao(n)
    finally:
        dec.stdout.close(); dec.wait()
        enc.stdin.close(); enc.wait()
    if enc.returncode:
        raise SystemExit("mã hoá video lỗi")
    tong = n or tong
    bao(n)
    nhay = lambda xs: float(np.std(np.diff(xs))) if len(xs) > 2 else 0.0
    ra_nguoi = []
    for p in nguoi:
        d = do[p["track"]]
        ra_nguoi.append({"track": p["track"], "ti_le_nhan": round(d["nhan"] / d["mau_so"], 4) if d["mau_so"] else 0.0,
                         "do_giong_truoc_sau": round(min(d["giong"]), 4) if d["giong"] else 1.0,
                         "nhap_nhay": round(nhay(d["L_sau"]), 4), "nhap_nhay_goc": round(nhay(d["L_goc"]), 4)})
    a0, a1 = bam_tieng(vao), bam_tieng(ra)
    return {"so_khung": n, "giay": round(time.time() - t0, 2), "nguoi": ra_nguoi,
            "mau_san_pham": {"lech": round(float(np.mean(lech)), 4) if lech else 0.0}, "am_thanh_khop": a0 == a1}


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--vao", required=True); ap.add_argument("--ra", required=True)
    ap.add_argument("--cau-hinh", required=True); ap.add_argument("--bao-cao", required=True); ap.add_argument("--vf")
    a = ap.parse_args()
    bc = chay(a.vao, a.ra, json.load(open(a.cau_hinh)), a.vf)
    json.dump(bc, open(a.bao_cao, "w"), ensure_ascii=False)
