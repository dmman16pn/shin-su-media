"""Quét video → gom khuôn mặt theo người (track) → khớp với ảnh mẫu của các Đối tượng làm đẹp.

dùng: .venv/bin/python nhan_nguoi.py <video> <ra.json> [--mau mau.json] [--fps 3] [--thumbs <thư mục>] [--vf "<bộ lọc ffmpeg>"]
  mau.json: [{"id": "...", "anh": ["đường/dẫn.jpg", ...]}]
Ra: {"fps":3, "nguoi":[{"track":"t1","so_khung":N,"ti_le":0..1,"thumb":"t1.jpg","khop":{"id":..|null,"do_giong":..},"nhung":[128]}]}
"""
import argparse, json, os
import cv2
import numpy as np
from chung import doc_khung, do_mat, nhung_mat, nhung_anh, do_giong, iou, NGUONG_KHOP


def gom(mau_khung, fps):
    """mau_khung: [(t, [(row, emb, crop)])] → danh sách track {rows, embs, best_crop, best_area}."""
    tracks = []
    for t, mats in mau_khung:
        dung = set()
        for row, emb, crop in mats:
            best, bd = None, 0.0
            for i, tr in enumerate(tracks):
                if i in dung or t - tr["t_cuoi"] > 1.0:
                    continue
                d = max(iou(row, tr["row_cuoi"]), do_giong(emb, tr["embs"][-1]))
                if (iou(row, tr["row_cuoi"]) > 0.3 or do_giong(emb, tr["embs"][-1]) > 0.5) and d > bd:
                    best, bd = i, d
            if best is None:
                tracks.append({"embs": [], "t": [], "crop": None, "area": 0})
                best = len(tracks) - 1
            tr = tracks[best]
            dung.add(best)
            tr["embs"].append(emb); tr["t"].append(t); tr["t_cuoi"] = t; tr["row_cuoi"] = row
            a = row[2] * row[3]
            if a > tr["area"]:
                tr["area"], tr["crop"] = a, crop
    # gộp track cùng người (mất dấu rồi xuất hiện lại)
    gop = True
    while gop:
        gop = False
        for i in range(len(tracks)):
            for j in range(i + 1, len(tracks)):
                if do_giong(np.mean(tracks[i]["embs"], 0), np.mean(tracks[j]["embs"], 0)) > 0.6 and not set(tracks[i]["t"]) & set(tracks[j]["t"]):
                    a, b = tracks[i], tracks.pop(j)
                    a["embs"] += b["embs"]; a["t"] += b["t"]
                    if b["area"] > a["area"]:
                        a["area"], a["crop"] = b["area"], b["crop"]
                    gop = True
                    break
            if gop:
                break
    return [tr for tr in tracks if len(tr["embs"]) >= 3]


def quet(video, mau=None, fps=3, thumbs=None, vf=None):
    mau_khung, tong = [], 0
    for t, img in doc_khung(video, fps=fps, vf=vf):
        tong += 1
        mats = []
        H, W = img.shape[:2]
        for row in do_mat(img):
            x, y, w, h = [int(v) for v in row[:4]]
            m = int(max(w, h) * 0.8)
            crop = img[max(0, y - m):min(H, y + h + m), max(0, x - m):min(W, x + w + m)].copy()
            mats.append((row, nhung_mat(img, row), crop))
        mau_khung.append((t, mats))
    tracks = sorted(gom(mau_khung, fps), key=lambda tr: -len(tr["embs"]))
    mau_e = []
    for m in mau or []:
        es = [e for e in (nhung_anh(p) for p in m.get("anh", [])) if e is not None]
        if es:
            mau_e.append((m["id"], es))
    out = []
    for k, tr in enumerate(tracks, 1):
        e = np.mean(tr["embs"], 0)
        e = e / (np.linalg.norm(e) + 1e-9)
        khop = {"id": None, "do_giong": 0.0}
        for mid, es in mau_e:
            g = float(np.mean([do_giong(e, x) for x in es]))
            if g > khop["do_giong"]:
                khop = {"id": mid if g >= NGUONG_KHOP else None, "do_giong": round(g, 4)}
        if khop["id"] is None and khop["do_giong"] < NGUONG_KHOP:
            khop["id"] = None
        n = {"track": f"t{k}", "so_khung": len(tr["embs"]), "ti_le": round(len(set(tr["t"])) / max(1, tong), 4),
             "thumb": f"t{k}.jpg", "khop": khop, "nhung": [round(float(v), 6) for v in e]}
        if thumbs and tr["crop"] is not None:
            os.makedirs(thumbs, exist_ok=True)
            c = tr["crop"]
            s = 320 / max(c.shape[:2])
            cv2.imwrite(os.path.join(thumbs, n["thumb"]), cv2.resize(c, None, fx=s, fy=s, interpolation=cv2.INTER_AREA) if s < 1 else c)
        out.append(n)
    return {"fps": fps, "nguoi": out}


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("video"); ap.add_argument("ra")
    ap.add_argument("--mau"); ap.add_argument("--fps", type=float, default=3); ap.add_argument("--thumbs"); ap.add_argument("--vf")
    a = ap.parse_args()
    mau = json.load(open(a.mau)) if a.mau else None
    fps = int(a.fps) if a.fps == int(a.fps) else a.fps
    json.dump(quet(a.video, mau, fps, a.thumbs, a.vf), open(a.ra, "w"), ensure_ascii=False)
