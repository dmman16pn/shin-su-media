# Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — scripts/beats.py
"""Dò nhịp nhạc: file nhạc (mp3/wav/m4a/mp4) → tempo, các phách, phách mạnh đầu ô nhịp.

dùng: .venv/bin/python nhip.py <file nhạc> <ra.json> [--start 0] [--dur GIÂY] [--bpm-min 60] [--bpm-max 190] [--bpm 128]
      [--levels] [--fps 30]
      .venv/bin/python nhip.py --test     # chạy trên nhạc thư viện có BPM biết trước (vendor + assets/music Video Kit)
Ra (giây tính từ --start):
  {"bpm":128.0, "beats":[0.23,0.70,…], "downbeats":[0.23,2.11,…], "dur":30.0}
  --levels thêm "levels":[0..1 mỗi khung], "fps":30 (độ to theo khung hình, cho thanh sóng nhạc).
Thuật toán gốc (numpy/scipy, không librosa): spectral flux 40 dải log → tempo bằng tự tương quan + ưu tiên quanh 120 BPM →
bắt phách quy hoạch động Ellis 2007 → phách mạnh = pha có nhiều năng lượng trống bass (<200 Hz) nhất.
"""
import json
import os
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _chung  # noqa: E402

import numpy as np  # noqa: E402
from scipy.ndimage import uniform_filter1d  # noqa: E402
from scipy.signal import get_window  # noqa: E402

SR, NFFT, HOP = 22050, 1024, 256


def load(path, start=0.0, dur=None):
    cmd = ["ffmpeg", "-v", "error", "-ss", str(start), "-i", path]
    if dur:
        cmd += ["-t", str(dur)]
    cmd += ["-ac", "1", "-ar", str(SR), "-f", "f32le", "-"]
    raw = subprocess.run(cmd, check=True, capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)


def stft_mag(y):
    if len(y) < NFFT:
        y = np.pad(y, (0, NFFT - len(y)))
    n = 1 + (len(y) - NFFT) // HOP
    idx = np.arange(NFFT)[None, :] + HOP * np.arange(n)[:, None]
    win = get_window("hann", NFFT)
    return np.abs(np.fft.rfft(y[idx] * win, axis=1))  # (frames, bins)


def band_matrix(nb=40, fmin=30.0, fmax=10000.0):
    freqs = np.fft.rfftfreq(NFFT, 1 / SR)
    edges = np.geomspace(fmin, fmax, nb + 2)
    M = np.zeros((nb, len(freqs)))
    for b in range(nb):
        lo, c, hi = edges[b], edges[b + 1], edges[b + 2]
        up = (freqs - lo) / (c - lo)
        dn = (hi - freqs) / (hi - c)
        M[b] = np.clip(np.minimum(up, dn), 0, None)
    return M, edges[1:-1]


def onset_strength(S):
    M, centres = band_matrix()
    B = np.log1p(100.0 * (S @ M.T))  # (frames, bands), log compression
    flux = np.maximum(0.0, np.diff(B, axis=0, prepend=B[:1]))
    env = flux.sum(axis=1)
    low = flux[:, centres < 200].sum(axis=1)
    fr = SR / HOP
    w = max(3, int(0.4 * fr))
    env = np.maximum(0.0, env - uniform_filter1d(env, w))
    low = np.maximum(0.0, low - uniform_filter1d(low, w))
    env /= (np.percentile(env, 99) + 1e-9)
    low /= (np.percentile(low, 99) + 1e-9)
    return env, low


def estimate_tempo(env, bpm_min=60, bpm_max=190, prior=120.0):
    fr = SR / HOP
    x = env - env.mean()
    n = len(x)
    f = np.fft.rfft(x, 2 * n)
    ac = np.fft.irfft(f * np.conj(f))[:n]
    ac /= ac[0] + 1e-9
    lmin, lmax = int(fr * 60 / bpm_max), int(fr * 60 / bpm_min) + 1
    best, best_s = None, -1e9
    for L in range(max(2, lmin), min(lmax, n // 2 - 1)):
        s = ac[L] + 0.5 * ac[min(2 * L, n - 1)] + 0.25 * ac[min(4 * L, n - 1)]
        if L // 2 >= 2:
            s += 0.25 * ac[L // 2]
        bpm = 60 * fr / L
        s *= np.exp(-0.5 * (np.log2(bpm / prior) / 0.9) ** 2)
        if s > best_s:
            best, best_s = L, s
    L = best
    # parabolic refinement on the raw autocorrelation peak
    if 1 <= L < n - 1:
        a, b, c = ac[L - 1], ac[L], ac[L + 1]
        d = a - 2 * b + c
        off = 0.5 * (a - c) / d if abs(d) > 1e-12 else 0.0
        L = L + float(np.clip(off, -0.5, 0.5))
    return 60 * fr / L


def track_beats(env, bpm, tight=100.0):
    fr = SR / HOP
    P = 60 * fr / bpm
    n = len(env)
    loc = env - env.std() * 0.0
    score = loc.copy()
    back = -np.ones(n, dtype=int)
    lo, hi = int(round(P / 2)), int(round(2 * P))
    for t in range(n):
        p0, p1 = t - hi, t - lo
        if p1 < 0:
            continue
        ps = np.arange(max(0, p0), p1 + 1)
        pen = -tight * np.log((t - ps) / P) ** 2
        cand = score[ps] + pen
        k = int(np.argmax(cand))
        if cand[k] > 0:
            score[t] = loc[t] + cand[k]
            back[t] = ps[k]
    # end on the best-scoring frame in the last beat period
    tail = np.arange(max(0, n - int(P) - 1), n)
    t = int(tail[np.argmax(score[tail])])
    beats = []
    while t >= 0:
        beats.append(t)
        t = back[t]
    beats = np.array(beats[::-1])
    # extend backwards / forwards on the grid when tracking started late or stopped early
    first = beats[0] if len(beats) else 0
    pre = []
    t = first - P
    while t >= 0:
        pre.append(t)
        t -= P
    beats = np.concatenate([np.array(pre[::-1]), beats]) if pre else beats.astype(float)
    return beats / fr


def downbeat_phase(beats, low, env, per_bar=4):
    fr = SR / HOP
    idx = np.clip(np.round(beats * fr).astype(int), 0, len(low) - 1)
    strength = low[idx] * 2 + env[idx]
    best = max(range(per_bar), key=lambda ph: strength[ph::per_bar].mean() if len(strength[ph::per_bar]) else -1)
    return beats[best::per_bar]


def levels(y, fps=30):
    hop = SR / fps
    n = int(len(y) / hop)
    out = np.zeros(n)
    for i in range(n):
        seg = y[int(i * hop): int((i + 1) * hop)]
        out[i] = np.sqrt(np.mean(seg ** 2)) if len(seg) else 0
    # stretch between the quiet floor (5th pct) and loud peaks (98th pct) so bars actually move
    lo, hi = np.percentile(out, 5), np.percentile(out, 98) + 1e-9
    return np.clip((out - lo * .8) / (hi - lo * .8), 0, 1) ** 0.8


def analyse(path, start=0.0, dur=None, bpm_min=60, bpm_max=190, bpm=None, fps=30):
    y = load(path, start, dur)
    S = stft_mag(y)
    env, low = onset_strength(S)
    tempo = bpm or estimate_tempo(env, bpm_min, bpm_max)
    beats = track_beats(env, tempo)
    total = len(y) / SR
    beats = beats[(beats >= 0) & (beats < total - 0.05)]
    # report the tempo of the tracked grid (least-squares slope of beat time vs index: sub-frame accurate)
    if len(beats) > 4 and not bpm:
        tempo = 60.0 / float(np.polyfit(np.arange(len(beats)), beats, 1)[0])
    down = downbeat_phase(beats, low, env)
    r = lambda a: [round(float(v), 3) for v in a]
    return {"bpm": round(float(tempo), 1), "beats": r(beats), "downbeats": r(down),
            "levels": [round(float(v), 3) for v in levels(y, fps)], "fps": fps, "dur": round(total, 3)}


def self_test():
    kit = os.path.dirname(os.path.dirname(_chung.AVS))
    bo = []
    vroot = os.path.join(kit, "vendor", "ai-video-studio", "assets", "music")
    for e in json.load(open(os.path.join(vroot, "catalog.json"))):
        bo.append((os.path.join(vroot, e["file"]), e.get("bpm")))
    kroot = os.path.join(kit, "assets", "music")
    for f, e in json.load(open(os.path.join(kroot, "nhac.json"))).items():
        bo.append((os.path.join(kroot, f), e.get("bpm")))
    ok = dung = 0
    for p, known in bo:
        r = analyse(p, 0, 40)
        ratio = r["bpm"] / known if known else 0
        good = known and min(abs(ratio - 1), abs(ratio - 2), abs(ratio - .5)) < .03
        ok += bool(good)
        dung += bool(known and abs(ratio - 1) < .03)
        print(f"{os.path.basename(p):<22} biết {known:>5}  đo {r['bpm']:>6}  phách {len(r['beats']):>3}  "
              f"{'ĐÚNG' if abs(ratio - 1) < .03 else ('gấp/nửa' if good else 'SAI')}")
    print(f"{dung}/{len(bo)} đúng ±3%, {ok}/{len(bo)} kể cả gấp đôi/nửa")


def main(argv):
    if "--test" in argv:
        return self_test()
    if len(argv) < 2 or argv[0].startswith("-"):
        print(__doc__)
        return
    opt = lambda k, d=None: argv[argv.index(k) + 1] if k in argv else d
    src, out = argv[0], argv[1]
    tham = {"start": float(opt("--start", 0)), "dur": float(opt("--dur")) if opt("--dur") else None,
            "bpm_min": float(opt("--bpm-min", 60)), "bpm_max": float(opt("--bpm-max", 190)),
            "bpm": float(opt("--bpm")) if opt("--bpm") else None, "fps": int(opt("--fps", 30))}
    da_ap = [b["id"] for b in _chung.bai_hoc("nhip")]
    luot = _chung.Luot("nhip", src, out, tham, da_ap)
    r = analyse(src, **tham)
    if "--levels" not in argv:
        r.pop("levels"), r.pop("fps")
    os.makedirs(os.path.dirname(os.path.abspath(out)) or ".", exist_ok=True)
    json.dump(r, open(out, "w"))
    # số đo: độ đều khoảng cách phách (lệch chuẩn / chu kỳ) — cao = bắt phách chập chờn
    d = np.diff(r["beats"]) if len(r["beats"]) > 2 else np.array([1.0])
    luot.xong(bpm=r["bpm"], beats=len(r["beats"]), do_lech_phach=round(float(d.std() / max(d.mean(), 1e-6)), 3))
    print(f"bpm {r['bpm']}  phách {len(r['beats'])}  phách mạnh {len(r['downbeats'])}  -> {out}")


if __name__ == "__main__":
    main(sys.argv[1:])
