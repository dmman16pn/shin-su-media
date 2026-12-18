# Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — scripts/multicam.py
"""Multicam tự cắt góc: ai đang nói theo thời gian, từ tiếng của 2–3 camera/mic quay cùng lúc.

dùng: .venv/bin/python multicam.py <cam1> <cam2> [cam3] <ra.json> [--min-shot 1.2] [--margin 4] [--hold 0.5]
      [--gate -14] [--smooth 0.3] [--step 0.1] [--offsets 0,-0.42] [--both] [--both-min 1.5] [--no-normalize]
Đầu vào: file bất kỳ ffmpeg đọc được (mp4/mov/wav/m4a), cùng mốc bắt đầu (lệch thì --offsets, giây, dương = track vào muộn).
Ra:
  {"doan":[{"from":0.0,"to":3.4,"cam":0},{"from":3.4,"to":7.9,"cam":1},…],   # cam = chỉ số đầu vào (0,1,2) hoặc "both"
   "duration":20.2,"cams":2,"step":0.1,
   "levels":[[0.02,0.61,…],[…]],          # mức nói 0..1 của từng track mỗi step (vẽ sóng âm)
   "stats":{"tracks":[{"speak_db","floor_db"}],"shots":N,"screen_time":[s,…],"inputs":[…],"offsets":[…]}}
Thuật toán gốc (giữ nguyên): RMS mỗi 0,1 s → chuẩn hoá theo mức nói riêng của từng mic (phân vị 95) → làm mượt 0,3 s →
chọn người nói có trễ: người mới phải to hơn ≥ margin dB trong ≥ hold s, mỗi đoạn ≥ min-shot s (chống đổi góc liên tục),
im lặng thì giữ góc cũ, --both: hai người nói chồng ≥ both-min s → đoạn "both".
Khác bản gốc: tính RMS bằng numpy (nhanh hơn ~50× với clip dài), xuất dạng đoạn {from,to,cam}, bỏ --apply timeline.
"""
import argparse
import json
import os
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _chung  # noqa: E402

import numpy as np  # noqa: E402

SR = 16000
MAC_DINH = {"step": 0.1, "margin": 4.0, "hold": 0.5, "min_shot": 1.2, "gate": -14.0, "smooth": 0.3}


def decode(path, offset):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-vn", "-ac", "1", "-ar", str(SR), "-f", "s16le", "-"],
                         check=True, capture_output=True).stdout
    a = np.frombuffer(raw[: len(raw) // 2 * 2], "<i2").astype(np.float64)
    pad = int(round(offset * SR))
    if pad > 0:
        a = np.concatenate([np.zeros(pad), a])
    elif pad < 0:
        a = a[-pad:]
    return a


def rms_db(a, step):
    n = int(SR * step)
    k = int(np.ceil(len(a) / n))
    if k == 0:
        return []
    x = np.zeros(k * n)
    x[:len(a)] = a
    cnt = np.full(k, n, float)
    cnt[-1] = len(a) - (k - 1) * n
    s = (x.reshape(k, n) ** 2).sum(1) / cnt
    return list(10 * np.log10(s / (32768.0 ** 2) + 1e-12))


def pct(v, q):
    s = sorted(v)
    return s[min(len(s) - 1, max(0, int(q * (len(s) - 1))))] if s else -90.0


def smooth(v, w):
    if w <= 1:
        return v[:]
    h = w // 2
    out = []
    for i in range(len(v)):
        seg = v[max(0, i - h): i + h + 1]
        out.append(sum(seg) / len(seg))
    return out


def decide(db, step, margin, hold, min_shot, gate, both, both_min):
    n, T = len(db), len(db[0])
    hold_n, min_n, both_n = max(1, round(hold / step)), max(1, round(min_shot / step)), max(1, round(both_min / step))
    # Start on whoever is loudest during the first second of speech.
    first = next((k for k in range(T) if max(d[k] for d in db) > gate), 0)
    win = range(first, min(T, first + round(1 / step)))
    cur = max(range(n), key=lambda i: sum(db[i][k] for k in win))
    cuts, shot_start, cand, cand_n, both_run = [{"t": 0.0, "cam": cur}], 0, None, 0, 0
    for k in range(T):
        lv = [d[k] for d in db]
        loud = max(range(n), key=lambda i: lv[i])
        talking = [i for i in range(n) if lv[i] > gate]
        if both and len(talking) >= 2 and abs(lv[talking[0]] - lv[talking[1]]) < margin:
            both_run += 1
        else:
            both_run = 0
        want = cur
        if both and both_run >= both_n:
            want = "both"
        elif lv[loud] > gate and (cur == "both" or (loud != cur and lv[loud] - lv[cur] >= margin)):
            want = loud
        if want != cur:
            cand_n = cand_n + 1 if want == cand else 1
            cand = want
            if cand_n >= hold_n and k - shot_start >= min_n:
                t = round(max(0.0, (k - cand_n + 1) * step), 2)  # cut where the new speaker started
                if t - cuts[-1]["t"] < min_shot:
                    t = round(cuts[-1]["t"] + min_shot, 2)
                cuts.append({"t": t, "cam": want})
                cur, shot_start, cand, cand_n = want, round(t / step), None, 0
        else:
            cand, cand_n = None, 0
    # merge accidental duplicates
    out = []
    for c in cuts:
        if not out or out[-1]["cam"] != c["cam"]:
            out.append(c)
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("files", nargs="+", help="2-3 file camera/mic rồi tới file JSON ra")
    ap.add_argument("--step", type=float, default=MAC_DINH["step"])
    ap.add_argument("--margin", type=float, default=MAC_DINH["margin"])
    ap.add_argument("--hold", type=float, default=MAC_DINH["hold"])
    ap.add_argument("--min-shot", type=float, default=MAC_DINH["min_shot"])
    ap.add_argument("--gate", type=float, default=MAC_DINH["gate"])
    ap.add_argument("--smooth", type=float, default=MAC_DINH["smooth"])
    ap.add_argument("--offsets", default="")
    ap.add_argument("--both", action="store_true")
    ap.add_argument("--both-min", type=float, default=1.5)
    ap.add_argument("--no-normalize", action="store_true")
    a = ap.parse_args()
    if len(a.files) < 3 or not a.files[-1].lower().endswith(".json"):
        ap.error("cần 2-3 file đầu vào và 1 file .json ra ở cuối")
    inputs, out = a.files[:-1], a.files[-1]
    if not 2 <= len(inputs) <= 3:
        ap.error("cần 2 hoặc 3 đầu vào")
    da_ap = _chung.ap_bai_hoc("multicam", a, MAC_DINH)
    luot = _chung.Luot("multicam", inputs, out, {k: getattr(a, k) for k in MAC_DINH}, da_ap)
    offs = [float(x) for x in a.offsets.split(",")] if a.offsets else []
    offs += [0.0] * (len(inputs) - len(offs))
    raw = [rms_db(decode(p, o), a.step) for p, o in zip(inputs, offs)]
    T = max(len(r) for r in raw)
    raw = [r + [-90.0] * (T - len(r)) for r in raw]
    w = max(1, round(a.smooth / a.step))
    db, levels, stats = [], [], []
    for r in raw:
        ref = pct(r, 0.95)  # mức "đang nói to" của mic này
        floor = pct(r, 0.10)
        norm = r if a.no_normalize else [x - ref for x in r]
        db.append(smooth(norm, w))
        levels.append([round(min(1.0, max(0.0, (x - ref + 40) / 40)), 2) for x in r])
        stats.append({"speak_db": round(ref, 1), "floor_db": round(floor, 1)})
    gate = a.gate if not a.no_normalize else max(s["floor_db"] for s in stats) + 8
    cuts = decide(db, a.step, a.margin, a.hold, a.min_shot, gate, a.both, a.both_min)
    dur = round(T * a.step, 2)
    doan, talk = [], [0.0] * len(inputs)
    for i, c in enumerate(cuts):
        end = cuts[i + 1]["t"] if i + 1 < len(cuts) else dur
        doan.append({"from": round(c["t"], 2), "to": round(end, 2), "cam": c["cam"]})
        if isinstance(c["cam"], int):
            talk[c["cam"]] += end - c["t"]
    res = {"doan": doan, "duration": dur, "cams": len(inputs), "step": a.step, "levels": levels,
           "stats": {"tracks": stats, "shots": len(doan), "screen_time": [round(x, 1) for x in talk],
                     "inputs": inputs, "offsets": offs}}
    os.makedirs(os.path.dirname(os.path.abspath(out)) or ".", exist_ok=True)
    open(out, "w", encoding="utf-8").write(json.dumps(res, ensure_ascii=False, separators=(",", ":")))
    ngan = min((d["to"] - d["from"] for d in doan[:-1]), default=dur)
    luot.xong(shots=len(doan), screen_time=res["stats"]["screen_time"], doan_ngan_nhat=round(ngan, 2), duration=dur)
    print(f"{len(doan)} đoạn, thời lượng mỗi cam {res['stats']['screen_time']} s, đoạn ngắn nhất {ngan:.2f}s -> {out}")


if __name__ == "__main__":
    main()
