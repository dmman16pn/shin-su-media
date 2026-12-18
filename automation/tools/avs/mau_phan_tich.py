# Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — scripts/style_analyze.py (viết lại + thêm số đo cho 🧬 Clone mẫu edit của Video Kit)
"""PHÂN TÍCH 1 VIDEO ĐÃ EDIT (offline, numpy) → analysis.json + contact sheet — dùng cho 🧬 Clone mẫu edit.

dùng:
  .venv/bin/python mau_phan_tich.py <video> <thư mục ra> [--words words.json] [--no-transcribe] [--sheets 3] [--nhanh]
  .venv/bin/python mau_phan_tich.py --so-sanh <video mẫu> <video mình> <ra.jpg> [--n 6]
Ra (thư mục):
  analysis.json   thời lượng/tỉ lệ khung · điểm cắt + nhịp đổi hình (cắt + zoom giật) · chuyển động · bảng màu, sáng/tương phản/bão hoà ·
                  vùng chữ (phụ đề dưới / chữ trên) + vị trí, cao, màu chữ, có hộp nền · hook chữ 0–3s · nhịp phụ đề đổi ·
                  lời nói (whisper-cli của Video Kit) · nhạc nền + mức nhạc so giọng + BPM (nhip.py) · SFX + trùng điểm cắt
  sheet_N.jpg     contact sheet (lưới khung có giờ, ô đỏ CUT) — cho Claude xem
  text_zones.jpg  dải vùng chữ cắt ra từ nhiều khung
  words.json      lời (nếu tự nghe)
Tiến độ: dòng "@@ <0..1> <bước>" trên stdout. Mọi số là heuristic (đo bằng cạnh sắc / mức âm) — cùng 1 bộ đo cho mẫu và bản mình nên so được.
"""
import json
import os
import re
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
WHISPER = os.path.expanduser("~/.cache/whisper/ggml-large-v3-turbo-q5_0.bin")
VAD = os.path.expanduser("~/.cache/whisper/ggml-silero-v5.1.2.bin")
say = lambda p, s: print(f"@@ {p:.2f} {s}", flush=True)
r2 = lambda v: None if v is None else round(float(v), 3)
hexc = lambda c: "#%02X%02X%02X" % tuple(int(v) for v in np.clip(c, 0, 255))


def font(n):
    for f in ("/System/Library/Fonts/Supplemental/Arial Bold.ttf", "/System/Library/Fonts/Helvetica.ttc"):
        try: return ImageFont.truetype(f, n)
        except Exception: pass
    return ImageFont.load_default()


def probe(f):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height,r_frame_rate:stream_tags=rotate:stream_side_data=rotation",
                        "-of", "json", f], capture_output=True, text=True)
    if r.returncode != 0: raise SystemExit("LỖI: không đọc được file (không phải video?)")
    j = json.loads(r.stdout or "{}")
    v = next((s for s in j.get("streams", []) if s.get("codec_type") == "video"), None)
    if not v or not v.get("width"): raise SystemExit("LỖI: file không có hình (không phải video)")
    n, d = (v.get("r_frame_rate") or "30/1").split("/")
    w, h = int(v["width"]), int(v["height"])
    rot = abs(int(float((v.get("tags") or {}).get("rotate", 0) or next((x.get("rotation", 0) for x in v.get("side_data_list", []) if "rotation" in x), 0) or 0)))
    if rot in (90, 270): w, h = h, w
    dur = float(j.get("format", {}).get("duration") or 0)
    return dur, w, h, float(n) / max(1, float(d)), any(s.get("codec_type") == "audio" for s in j["streams"])


def frames_at(src, ts, width):
    out = []
    for t in ts:
        r = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{t:.3f}", "-i", src, "-frames:v", "1", "-vf", f"scale={width}:-2", "-f", "image2pipe", "-vcodec", "png", "-"], capture_output=True)
        try:
            import io
            out.append(Image.open(io.BytesIO(r.stdout)).convert("RGB"))
        except Exception:
            out.append(None)
    return out


# ======================= so sánh: hàng trên mẫu, hàng dưới bản mình =======================
def so_sanh(a, b, outf, n=6):
    da, db_ = probe(a)[0], probe(b)[0]
    rel = [0.03] + list(np.linspace(0.18, 0.92, n - 1))
    tw = 216
    fa = frames_at(a, [max(0.1, min(da - 0.1, x * da)) for x in rel], tw)
    fb = frames_at(b, [max(0.1, min(db_ - 0.1, x * db_)) for x in rel], tw)
    th = max([im.size[1] for im in fa + fb if im] or [384])
    lab, pad = 34, 6
    W = n * (tw + pad) + pad + 120
    H = 2 * (th + lab + pad) + pad
    sh = Image.new("RGB", (W, H), (24, 24, 28))
    d = ImageDraw.Draw(sh)
    ft = font(24)
    for row, (fr, name, dd) in enumerate([(fa, "MẪU", da), (fb, "BẢN MÌNH", db_)]):
        y = pad + row * (th + lab + pad)
        d.text((8, y + lab + th // 2 - 12), name, fill=(255, 210, 63) if row == 0 else (120, 220, 140), font=ft)
        for i, im in enumerate(fr):
            x = 120 + pad + i * (tw + pad)
            d.text((x + 4, y + 4), f"{rel[i] * dd:.1f}s", fill=(255, 255, 255), font=font(20))
            if im: sh.paste(im.resize((tw, th)), (x, y + lab))
    sh.save(outf, quality=85)
    print(json.dumps({"ok": True, "file": outf}))


# ======================= phân tích =======================
def phan_tich(SRC, OUT, args):
    opt = lambda k, d=None: args[args.index(k) + 1] if k in args else d
    os.makedirs(os.path.join(OUT, "keyframes"), exist_ok=True)
    say(.02, "Đọc thông tin video")
    DUR, W, H, FPS, HAS_AUDIO = probe(SRC)
    if DUR < 3 and "--clip-court" not in args: raise SystemExit(f"LỖI: video quá ngắn ({DUR:.1f} giây) — cần ít nhất 3 giây để học cách edit")
    if DUR > 600: raise SystemExit(f"LỖI: video dài {DUR / 60:.0f} phút — mẫu edit chỉ nhận tối đa 10 phút (cắt 1 đoạn đặc trưng 15–90 giây)")
    VERT = H > W

    # ---------- khung nhỏ 4 fps ----------
    say(.05, "Trích khung hình nhỏ để phân tích")
    AW, AH = (144, 256) if VERT else (256, 144)
    afps = 4 if DUR <= 240 else max(.5, 960 / DUR)
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", SRC, "-vf", f"fps={afps},scale={AW}:{AH}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
    F = np.frombuffer(raw, np.uint8)
    F = F[: len(F) // (AH * AW * 3) * (AH * AW * 3)].reshape(-1, AH, AW, 3)
    if len(F) < 4: raise SystemExit("LỖI: không giải mã được hình của video")

    # ---------- điểm cắt + nhịp đổi hình (ffmpeg scene score từng khung) ----------
    say(.12, "Dò điểm cắt cảnh + zoom giật")
    log = subprocess.run(["ffmpeg", "-hide_banner", "-i", SRC, "-an", "-vf", "scale=160:-2,select='gte(scene,0)',metadata=print:key=lavfi.scene_score", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    pts = [float(x) for x in re.findall(r"pts_time:([\d.]+)", log)]
    sc = [float(x) for x in re.findall(r"lavfi\.scene_score=([\d.]+)", log)]
    n = min(len(pts), len(sc))
    pts, sc = np.array(pts[:n]), np.array(sc[:n])
    def peaks(thr, gap=.25):
        out = []
        for i in range(n):
            if sc[i] >= thr and pts[i] > .15 and pts[i] < DUR - .15 and (i == 0 or sc[i] >= sc[i - 1]) and (i == n - 1 or sc[i] >= sc[i + 1]):
                if not out or pts[i] - out[-1] > gap: out.append(round(float(pts[i]), 2))
        return out
    cuts = peaks(.30)
    medsc = float(np.median(sc)) if n else 0
    jumps = peaks(max(.07, medsc * 6))  # cắt + zoom giật (punch-in) + chuyển cảnh nhanh
    shots = np.diff([0, *cuts, DUR])
    diff = np.abs(np.diff(F.astype(np.int16), axis=0)).mean(axis=(1, 2, 3)) if len(F) > 1 else np.zeros(1)
    motion = float(np.median(diff))

    # ---------- khung chính (270 px) mỗi ~1 s + tại điểm cắt ----------
    say(.2, "Lưu khung hình chính")
    KW = 270 if VERT else 480
    step = 1.0 if DUR <= 120 else DUR / 120
    if "--nhanh" in args: step = max(step, DUR / 24)
    times = sorted({*(round(float(x), 2) for x in np.arange(.3, DUR - .1, step)), *(round(min(DUR - .05, c + .12), 2) for c in cuts[:60])})
    kdir = os.path.join(OUT, "keyframes")
    for f in os.listdir(kdir): os.remove(os.path.join(kdir, f))
    kf = []
    for i, t in enumerate(times):
        fn = os.path.join(kdir, f"{i:03d}_{t:06.2f}.jpg")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(t), "-i", SRC, "-frames:v", "1", "-vf", f"scale={KW}:-2", "-q:v", "4", fn], check=False)
        if os.path.exists(fn): kf.append((t, fn, any(abs(t - c - .12) < .02 for c in cuts)))
        if i % 10 == 0: say(.2 + .2 * i / max(1, len(times)), f"Lưu khung hình chính {i + 1}/{len(times)}")
    if not kf: raise SystemExit("LỖI: không lấy được khung hình nào")

    # ---------- contact sheet ----------
    say(.42, "Ghép contact sheet")
    NS = int(opt("--sheets", 3))
    cols, rows = (4, 3) if VERT else (3, 4)
    per = cols * rows
    cutk = [k for k in kf if k[2]]
    pick = list(cutk)
    rest = [k for k in kf if not k[2]]
    need = max(0, min(NS * per, len(kf)) - len(pick))
    if need and rest: pick += [rest[int(i)] for i in np.linspace(0, len(rest) - 1, min(need, len(rest)))]
    if len(pick) > NS * per: pick = [pick[int(i)] for i in np.linspace(0, len(pick) - 1, NS * per)]
    pick = sorted({k[1]: k for k in pick}.values())
    ft = font(22)
    sheets = []
    nsheet = max(1, -(-len(pick) // per))
    chunk = -(-len(pick) // nsheet)
    for si in range(nsheet):
        part = pick[si * chunk:(si + 1) * chunk]
        if not part: break
        ims = [Image.open(k[1]).convert("RGB") for k in part]
        tw, th = ims[0].size
        lab = 30
        sh = Image.new("RGB", (cols * tw + (cols + 1) * 6, rows * (th + lab) + (rows + 1) * 6), (24, 24, 28))
        d = ImageDraw.Draw(sh)
        for j, (k, im) in enumerate(zip(part, ims)):
            x, y = 6 + (j % cols) * (tw + 6), 6 + (j // cols) * (th + lab + 6)
            sh.paste(im.resize((tw, th)), (x, y + lab))
            d.text((x + 4, y + 3), f"{int(k[0] // 60)}:{k[0] % 60:05.2f}", fill=(255, 255, 255), font=ft)
            if k[2]: d.rectangle([x + tw - 62, y + 2, x + tw - 2, y + lab - 3], fill=(220, 40, 60)); d.text((x + tw - 56, y + 3), "CUT", fill=(255, 255, 255), font=ft)
        fn = f"sheet_{si + 1}.jpg"
        sh.save(os.path.join(OUT, fn), quality=82)
        sheets.append({"file": fn, "from": part[0][0], "to": part[-1][0], "frames": len(part)})

    # ---------- bảng màu ----------
    say(.5, "Tìm bảng màu chủ đạo")
    rng = np.random.default_rng(1)
    px = F[:, ::2, ::2].reshape(-1, 3).astype(np.float32)
    px = px[rng.choice(len(px), min(60000, len(px)), replace=False)]

    def kmeans(X, k, it=18):
        C = X[rng.choice(len(X), k, replace=False)]
        for _ in range(it):
            lab = np.argmin(((X[:, None] - C[None]) ** 2).sum(-1), 1)
            C = np.array([X[lab == i].mean(0) if (lab == i).any() else C[i] for i in range(k)])
        return C, np.bincount(lab, minlength=k) / len(X)

    def sat(c): mx, mn = max(c), min(c); return 0 if mx == 0 else (mx - mn) / mx
    C, share = kmeans(px, 8)
    palette = sorted([{"hex": hexc(c), "share": r2(s), "lum": r2((.2126 * c[0] + .7152 * c[1] + .0722 * c[2]) / 255), "sat": r2(sat(c))} for c, s in zip(C, share)], key=lambda x: -x["share"])
    hs = px[(px.max(1) - px.min(1)) / np.maximum(px.max(1), 1) > .45]
    hs = hs[hs.max(1) > 80]
    accents = []
    if len(hs) > 200:
        C2, s2 = kmeans(hs, 4)
        accents = sorted([{"hex": hexc(c), "share_of_frame": r2(s * len(hs) / len(px))} for c, s in zip(C2, s2)], key=lambda x: -x["share_of_frame"])
    lum = F.mean(axis=3)
    look = {"brightness": r2(lum.mean() / 255), "contrast": r2(lum.std() / 255),
            "saturation": r2(np.mean((F.max(3).astype(float) - F.min(3)) / np.maximum(F.max(3), 1)))}

    # ---------- vùng chữ: hàng dày nét sắc tương phản mạnh (chữ viền/hộp nền), ổn định theo thời gian ----------
    say(.56, "Dò vùng chữ / phụ đề / hook")
    KH = int(KW * H / W) // 2 * 2
    KF = np.stack([np.asarray(Image.open(k[1]).convert("RGB").resize((KW, KH))) for k in kf])
    KT = np.array([k[0] for k in kf])
    g = KF.mean(axis=3).astype(np.float32)
    dx = np.abs(np.diff(g, axis=2))
    hi = np.maximum(g[:, :, 1:], g[:, :, :-1])
    lo = np.minimum(g[:, :, 1:], g[:, :, :-1])
    ed = ((dx > 70) & (hi > 175) & (lo < 110)).mean(axis=2)  # (khung, hàng): tỉ lệ nét "chữ" (sáng gắt cạnh tối)
    prof = ed.mean(0)
    med = float(np.median(prof)); mad = float(np.median(np.abs(prof - med))) + 2e-4
    z = (prof - med) / mad
    thr_row = med + 4 * mad + .004
    pres = (ed > thr_row)  # (khung, hàng)
    zones, y = [], 0
    while y < KH:
        if z[y] >= 4 and pres[:, y].mean() > .06:
            y0 = y
            while y0 > 0 and z[y0 - 1] >= 1.5: y0 -= 1
            while y < KH and z[y] >= 1.5: y += 1
            if y - y0 >= KH * .012: zones.append([y0, min(y, y0 + int(KH * .2))])
        y += 1
    merged = []
    for zz in zones:
        if merged and zz[0] - merged[-1][1] < KH * .02: merged[-1][1] = zz[1]
        else: merged.append(zz)
    text_zones = []
    for y0, y1 in merged:
        band = KF[:, y0:y1].astype(np.float32)
        sel = pres[:, y0:y1].mean(1) > .15
        if not sel.any(): continue
        cols_ = band[sel].reshape(-1, 3)
        gg = cols_.mean(1)
        bright = cols_[gg > 175]
        textc = hexc(np.median(bright, 0)) if len(bright) > 50 else None
        # màu nhấn CỦA CHỮ: sắc độ có nhiều trong dải chữ hơn hẳn phần hình ngay trên/dưới dải (cùng khung) — không lấy màu cảnh (cây, áo…)
        def huebins(X):
            X = X.astype(np.float32); mx = X.max(1); mn = X.min(1); sat_ = (mx - mn) / np.maximum(mx, 1)
            m = (sat_ > .45) & (mx > 120)
            Y = X[m]; mxx = mx[m]; d = np.maximum(mxx - Y.min(1), 1)
            r, g_, b = Y[:, 0], Y[:, 1], Y[:, 2]
            h = np.where(mxx == r, ((g_ - b) / d) % 6, np.where(mxx == g_, (b - r) / d + 2, (r - g_) / d + 4)) * 60
            return Y, (h // 15).astype(int) % 24, len(X)
        mm = max(2, int((y1 - y0) * .8))
        bgpx = np.concatenate([KF[sel, max(0, y0 - mm):y0].reshape(-1, 3), KF[sel, y1:min(KH, y1 + mm)].reshape(-1, 3)])
        Yb, hb, nb = huebins(cols_)
        Yo, ho, no = huebins(bgpx) if len(bgpx) else (np.zeros((0, 3)), np.zeros(0, int), 1)
        fb = np.bincount(hb, minlength=24) / max(1, nb); fo = np.bincount(ho, minlength=24) / max(1, no)
        fb = fb + np.roll(fb, 1) * .5 + np.roll(fb, -1) * .5; fo = fo + np.roll(fo, 1) * .5 + np.roll(fo, -1) * .5
        sc_ = fb - 1.5 * fo
        k = int(np.argmax(sc_))
        hlc = None
        if sc_[k] > .006 and fb[k] > .01:
            pick = Yb[(hb == k) | (hb == (k + 1) % 24) | (hb == (k - 1) % 24)]
            if len(pick) > 30: hlc = hexc(np.median(pick, 0))
        dark = float((gg < 50).mean())
        # hộp nền sau chữ: nền dải (bỏ nét chữ sáng) tối hơn hẳn phần hình ngay trên/dưới dải, cùng các khung đó
        m = max(2, int((y1 - y0) * .6))
        out_ = np.concatenate([KF[sel, max(0, y0 - m):y0].reshape(-1, 3), KF[sel, y1:min(KH, y1 + m)].reshape(-1, 3)]).astype(np.float32).mean(1)
        bgl = float(np.median(gg[gg < 160])) if (gg < 160).any() else float(np.median(gg))
        box_ratio = bgl / max(1.0, float(np.median(out_))) if len(out_) else 1.0
        xs = ((np.abs(np.diff(band.mean(axis=3), axis=2)) > 70)[sel]).mean(axis=(0, 1))
        xi = np.where(xs > xs.max() * .25)[0] if xs.max() > 0 else np.array([0, KW - 1])
        # hộp nền phủ liền cả dải (giữa các chữ cũng tối) ≠ chữ viền đen (giữa các chữ vẫn là hình gốc)
        xa, xb = int(max(0, (xi.min() / KW + .03)) * KW), int(min(1, xi.max() / KW - .03) * KW)
        sur = float(np.median(out_)) if len(out_) else 128.0
        mid = band[sel, int((y1 - y0) * .2):max(int((y1 - y0) * .2) + 1, int((y1 - y0) * .8)), xa:max(xa + 1, xb)].mean(axis=3)
        dark_cover = float(((mid < sur * .62) | (mid > 175)).mean()) if mid.size else 0.0
        text_zones.append({"y0": r2(y0 / KH), "y1": r2(y1 / KH), "yc": r2((y0 + y1) / 2 / KH), "h": r2((y1 - y0) / KH), "x0": r2(xi.min() / KW), "x1": r2(xi.max() / KW),
                           "strength": r2(z[y0:y1].max()), "present": r2(sel.mean()), "text_color": textc, "accent_color": hlc, "dark_share": r2(dark), "box_ratio": r2(box_ratio), "dark_cover": r2(dark_cover),
                           "role": "chữ trên (tiêu đề/hook)" if (y0 + y1) / 2 / KH < .4 else "phụ đề dưới" if (y0 + y1) / 2 / KH > .55 else "chữ giữa"})
    # nhịp đổi chữ của 1 dải (lần/giây): khác biệt dải giữa 2 khung 4fps liên tiếp, lớn hơn hẳn chuyển động chung của hình
    body = np.abs(np.diff(F.astype(np.int16).mean(axis=3), axis=0)).mean(axis=(1, 2))
    def change_rate(q):
        a0 = int(q["y0"] * AH); a1 = max(a0 + 2, int(q["y1"] * AH))
        bd = F[:, a0:a1].astype(np.int16).mean(axis=3)
        dd = np.abs(np.diff(bd, axis=0)).mean(axis=(1, 2))
        return float((dd > np.maximum(6, body * 2.2)).sum() / DUR)
    for q in text_zones: q["change_per_s"] = r2(change_rate(q))
    text_zones = sorted(text_zones, key=lambda q: -q["strength"] * q["present"])[:5]
    # phụ đề = dải chữ hiện lâu VÀ đổi chữ liên tục (theo lời); tiêu đề/hook đứng yên. Không có dải nào đổi → dải hiện lâu nhất ở nửa dưới
    cap = None
    # video ít lời (vd Family: bé nói vài câu, nhiều khoảng im) thì phụ đề hiện ít khung → hạ ngưỡng theo độ phủ lời (biết khi có --words)
    minp = .2
    try:
        _w = json.load(open(opt("--words"))) if opt("--words") and os.path.exists(opt("--words")) else None
        if _w: minp = max(.08, min(.2, sum(max(0, x["e"] - x["s"]) for x in _w) / max(DUR, 1) * .6))
    except Exception: pass
    cand = [t for t in text_zones if t["present"] >= minp and t["change_per_s"] >= .25 and t["yc"] >= .2]
    if cand: cap = max(cand, key=lambda q: q["present"] * min(q["change_per_s"], 2) * min(q["strength"], 40) * (1.3 if q["yc"] > .5 else 1))
    else:
        cand = [t for t in text_zones if t["yc"] >= .45 and t["present"] >= .25]
        if cand: cap = max(cand, key=lambda q: q["present"] * min(q["strength"], 40))
    if cap: cap["role"] = "phụ đề"
    # hook: chữ ở phần trên (8–45% chiều cao) trong 0–3s so với phần còn lại (không tính dải phụ đề)
    top_rows = np.zeros(KH, bool); top_rows[int(KH * .08):int(KH * .45)] = True
    if cap: top_rows[max(0, int((cap["y0"] - .01) * KH)):int((cap["y1"] + .01) * KH)] = False
    top_frac = pres[:, top_rows].mean(1) if top_rows.any() else np.zeros(len(KT))
    first = KT < 3.0
    hook_first = float(top_frac[first].mean()) if first.any() else 0.0
    hook_rest = float(top_frac[~first].mean()) if (~first).any() else 0.0
    has_hook = bool(hook_first > .03 and hook_first > hook_rest * 1.6 + .008)
    top_text_all = float(top_frac.mean())
    cap_rate = cap["change_per_s"] if cap else None
    crop_file = None
    if text_zones:
        tz = sorted(text_zones[:3], key=lambda q: q["y0"])
        sel_t = [kf[int(i)] for i in np.linspace(0, len(kf) - 1, min(8, len(kf)))]
        strips = []
        for t, fn, _ in sel_t:
            im = Image.open(fn).convert("RGB"); w, h = im.size
            for q in tz:
                a, b = max(0, int((q["y0"] - .02) * h)), min(h, int((q["y1"] + .02) * h))
                if b > a: strips.append(im.crop((0, a, w, b)).resize((w * 2, (b - a) * 2)))
        if strips:
            tw2 = max(s.size[0] for s in strips)
            sh = Image.new("RGB", (tw2, sum(s.size[1] + 4 for s in strips)), (24, 24, 28))
            yy = 0
            for s in strips: sh.paste(s, (0, yy)); yy += s.size[1] + 4
            if sh.size[1] > 3000: sh = sh.resize((int(tw2 * 3000 / sh.size[1]), 3000))
            crop_file = "text_zones.jpg"; sh.save(os.path.join(OUT, crop_file), quality=85)

    # ---------- lời nói ----------
    words = []
    wf_in = opt("--words")
    if wf_in and os.path.exists(wf_in):
        try: words = [w for w in json.load(open(wf_in)) if "s" in w and "e" in w]
        except Exception: words = []
    elif HAS_AUDIO and "--no-transcribe" not in args and os.path.exists(WHISPER):
        say(.6, "Nghe lời nói (whisper)")
        wav = os.path.join(OUT, ".a16.wav")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", SRC, "-ac", "1", "-ar", "16000", wav], check=False)
        a = ["whisper-cli", "-m", WHISPER, "-f", wav, "-l", opt("--lang", "vi"), "-ojf", "-of", os.path.join(OUT, ".transcript"), "-ml", "1", "-sow", "-np", "-mc", "0", "-sns"]
        def nghe(dung_vad):
            out = []
            subprocess.run(a + (["--vad", "-vm", VAD] if dung_vad else []), capture_output=True, timeout=600)
            try:
                for t in json.load(open(os.path.join(OUT, ".transcript.json")))["transcription"]:
                    w = t["text"].strip()
                    if not w or re.match(r"^[\[(].*[\])]$", w) or re.match(r"^[-♪.…,]+$", w): continue
                    out.append({"w": w, "s": round(t["offsets"]["from"] / 1000, 2), "e": round(t["offsets"]["to"] / 1000, 2)})
            except Exception: pass
            return out
        from loc_loi import loc_loi
        raw = nghe(os.path.exists(VAD))
        words = loc_loi(raw)
        # VAD bỏ sót lời dưới nhạc (02/12: 39s chỉ 8s đầu) HOẶC lọc làm mất lời (02/12: 153 → 0 chữ) → nghe lại không VAD, lấy bản nhiều lời hơn
        # → LUÔN nghe thêm 1 lượt không VAD (rẻ, ~5s/40s) rồi lấy bản nhiều lời hơn; VAD còn làm mất câu hook đầu (02/12: thiếu "Khi mẹ em bán giỏ quà…")
        # video chỉ có nhạc (VAD ra 0 chữ): bản không VAD phải ≥15 chữ thật mới tính, tránh phụ đề bịa
        if os.path.exists(VAD):
            w2 = loc_loi(nghe(False))
            if len(w2) > len(words) * 1.1 and (words or len(w2) >= 15): say(.62, f"Nghe lại không VAD: {len(words)} → {len(w2)} chữ"); words = w2
        for f in (wav, os.path.join(OUT, ".transcript.json")):
            if os.path.exists(f): os.remove(f)
        json.dump(words, open(os.path.join(OUT, "words.json"), "w"), ensure_ascii=False)

    # ---------- âm thanh ----------
    say(.85, "Phân tích âm thanh (nhạc, nhịp, SFX)")
    audio = {"has_audio": HAS_AUDIO}
    segs, speech = [], 0.0
    for w in words:
        if segs and w["s"] - segs[-1][1] < .6: segs[-1][1] = max(segs[-1][1], w["e"])
        else: segs.append([w["s"], w["e"]])
    speech = sum(b - a for a, b in segs)
    if HAS_AUDIO:
        SR = 22050
        a = np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", SRC, "-ac", "1", "-ar", str(SR), "-f", "s16le", "-"], capture_output=True).stdout, np.int16).astype(np.float32) / 32768
        hop, nf = 512, 2048
        nfr = max(1, (len(a) - nf) // hop)
        win = np.hanning(nf).astype(np.float32)
        rms = np.array([np.sqrt(np.mean(a[i * hop:i * hop + nf] ** 2) + 1e-10) for i in range(nfr)])
        db = 20 * np.log10(rms)
        tt = np.arange(nfr) * hop / SR
        spec = np.abs(np.fft.rfft(np.stack([a[i * hop:i * hop + nf] * win for i in range(nfr)]), axis=1)) if nfr > 2 else np.zeros((1, nf // 2 + 1))
        lg = np.log1p(spec * 10)
        flux = np.concatenate([[0], np.maximum(0, np.diff(lg, axis=0)).sum(1)])
        hf = np.concatenate([[0], np.maximum(0, np.diff(lg[:, spec.shape[1] // 6:], axis=0)).sum(1)])
        insp = np.zeros(nfr, bool)
        for s0, s1 in segs: insp[(tt >= s0) & (tt <= s1)] = True
        gap = ~insp & (tt > .3) & (tt < DUR - .3)
        silent = float(np.percentile(db, 95)) < -55
        sp_db = float(np.median(db[insp])) if insp.any() else float(np.percentile(db, 80))
        gap_db = float(np.median(db[gap])) if gap.sum() > 10 else None
        # nền dưới giọng: phổ ngoài dải giọng (<120 Hz bass + >5 kHz) lúc có lời so lúc nghỉ — nhạc nền liên tục
        env = flux - np.convolve(flux, np.ones(20) / 20, "same"); env = np.maximum(env, 0)
        ac = np.correlate(env - env.mean(), env - env.mean(), "full")[len(env) - 1:]
        lo_, hi_ = int(.3 * SR / hop), int(1.0 * SR / hop)
        period = float(ac[lo_:hi_].max() / ac[0]) if ac[0] > 0 and hi_ < len(ac) else 0
        rel = None if gap_db is None else gap_db - sp_db
        # mức "sàn" 10% thấp nhất so mức giọng: có nhạc liên tục thì sàn cao
        floor_rel = float(np.percentile(db[(tt > .3) & (tt < DUR - .3)], 10) - sp_db) if nfr > 20 else None
        ms = (0 if rel is None else np.clip((rel + 32) / 16, 0, 1)) * .45 + np.clip((period - .1) / .3, 0, 1) * .25 + (0 if floor_rel is None else np.clip((floor_rel + 40) / 18, 0, 1)) * .30
        if not words: ms = max(ms, np.clip((period - .1) / .3, 0, 1))
        # lời phủ gần hết video (không có khe để nghe nhạc): sàn âm luôn cao (≥ −22 dB so giọng) = có nền nhạc liên tục; giọng trơn sàn ≈ −36…−41 dB
        if rel is None and floor_rel is not None: ms = max(ms, float(np.clip((floor_rel + 30) / 12, 0, 1)))
        if silent: ms = 0.0
        bpm = None
        if ms > .4:
            try:
                bj = os.path.join(OUT, ".nhip.json")
                r = subprocess.run([sys.executable, os.path.join(HERE, "nhip.py"), SRC, bj], capture_output=True, text=True, timeout=180)
                if r.returncode == 0: bpm = json.load(open(bj)).get("bpm"); os.remove(bj)
            except Exception: pass
        medh = np.median(hf); madh = np.median(np.abs(hf - medh)) + 1e-6
        cand_ = [i for i in range(1, nfr - 1) if hf[i] > medh + 9 * madh and hf[i] >= hf[i - 1] and hf[i] >= hf[i + 1] and db[i] > sp_db - 12]
        cand_ = sorted(cand_, key=lambda i: -hf[i])
        tr = []
        for i in cand_:
            if all(abs(tt[i] - x) > .25 for x in tr): tr.append(float(tt[i]))
            if len(tr) >= 40: break
        tr.sort()
        near = [round(x, 2) for x in tr if any(abs(x - c) < .2 for c in jumps)]
        audio.update({"silent": silent, "speech_db": r2(sp_db), "gap_db": r2(gap_db), "music_rel_db": r2(rel), "floor_rel_db": r2(floor_rel), "pulse": r2(period),
                      "music_score": r2(ms), "music_likely": bool(ms > .45), "bpm": bpm, "transients": [round(x, 2) for x in tr],
                      "sfx_per_min": r2(len(tr) / DUR * 60), "transients_on_cuts": near, "loudness_db": r2(np.percentile(db, 95))})

    an = {
        "src": os.path.basename(SRC), "duration": r2(DUR), "width": W, "height": H, "fps": r2(FPS), "aspect": "9:16" if VERT and abs(W / H - .5625) < .06 else "16:9" if W / H > 1.5 else f"{W}:{H}",
        "cuts": cuts, "n_cuts": len(cuts), "cut_rate_per_min": r2(len(cuts) / DUR * 60), "jumps": jumps, "jump_rate_per_min": r2(len(jumps) / DUR * 60),
        "avg_shot_s": r2(shots.mean()), "min_shot_s": r2(shots.min()), "max_shot_s": r2(shots.max()), "motion": r2(motion),
        "look": look, "palette": palette, "accents": accents, "text_zones": text_zones,
        "captions": None if not cap else {"yc": cap["yc"], "y0": cap["y0"], "y1": cap["y1"], "h": cap["h"], "x0": cap["x0"], "x1": cap["x1"], "present": cap["present"],
                                          "text_color": cap["text_color"], "accent_color": cap["accent_color"], "box": bool(cap["dark_cover"] > .8 and cap["box_ratio"] < .55), "box_ratio": cap["box_ratio"], "dark_cover": cap["dark_cover"], "dark_share": cap["dark_share"], "change_per_s": cap_rate},
        "hook": {"has_hook": has_hook, "top_text_first3s": r2(hook_first), "top_text_rest": r2(hook_rest), "top_text_all": r2(top_text_all)},
        "transcript": {"n_words": len(words), "text": " ".join(w["w"] for w in words)[:3000], "words_per_min": r2(len(words) / DUR * 60) if words else 0},
        "speech_ratio": r2(speech / DUR) if DUR else 0, "audio": audio,
        "speech_onset": r2(segs[0][0]) if segs else None, "speech_gap_max": r2(max([b[0] - a[1] for a, b in zip(segs, segs[1:])] or [0])) if segs else None,
        "sheets": sheets, "text_zones_image": crop_file, "keyframes": len(kf),
        "notes": "Số đo heuristic (numpy). Xem contact sheet để thấy cách edit thật.",
    }
    json.dump(an, open(os.path.join(OUT, "analysis.json"), "w"), ensure_ascii=False, indent=1)
    say(1, f"Xong: {len(cuts)} cắt cảnh, {len(jumps)} lần đổi hình, {len(sheets)} contact sheet, {len(words)} từ")


if __name__ == "__main__":
    A = sys.argv[1:]
    if A and A[0] == "--so-sanh":
        if len(A) < 4: print(__doc__); sys.exit(2)
        so_sanh(A[1], A[2], A[3], int(A[A.index("--n") + 1]) if "--n" in A else 6)
        sys.exit(0)
    pos = [a for i, a in enumerate(A) if not a.startswith("--") and not (i and A[i - 1] in ("--words", "--lang", "--sheets"))]
    if len(pos) < 2: print(__doc__); sys.exit(2)
    if not os.path.exists(pos[0]): raise SystemExit("LỖI: không thấy file " + pos[0])
    phan_tich(os.path.abspath(pos[0]), os.path.abspath(pos[1]), A)
