# Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — scripts/make_sticker.py
"""Sticker cắt khuôn từ ảnh/khung hình: tách chủ thể, viền trắng dày, đĩa màu phía sau, (tuỳ chọn) emoji 3D quanh — PNG trong suốt.

dùng: .venv/bin/python sticker.py <ảnh|video> <ra.png> [--vien 18] [--nen "#FFE14D"|none] [--emoji ["✨,❤️,👍"]]
      [--size 720] [--crop x,y,w,h] [--t 3.2] [--khong-tach] [--may apple|rembg] [--model u2net_human_seg]
  --may    : apple (mặc định) = Apple Vision VNGenerateForegroundInstanceMaskRequest, "nhấc chủ thể" MỌI vật thể (sản phẩm:
             nồi, chai, gói bánh… và cả người), macOS 14+; rembg = cách gốc u2net_human_seg, CHỈ người (dự phòng).
  --t      : đầu vào là video thì lấy khung ở giây t (mặc định 0).
  --emoji  : không giá trị = "✨,❤️,👍"; emoji vẽ OFFLINE bằng font Apple Color Emoji của macOS (bản gốc tải Fluent từ mạng).
  --khong-tach : ảnh đã trong suốt sẵn.
Khác bản gốc: viền mặc định 18 (gốc 14), đĩa vàng #FFE14D, mép alpha được làm mượt trước khi nở viền (đỡ răng cưa),
nhận cả video, emoji offline, tách được sản phẩm (Apple Vision).
"""
import argparse
import os
import subprocess
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _chung  # noqa: E402

from PIL import Image, ImageDraw, ImageFilter, ImageFont  # noqa: E402

EMOJI_FONT = "/System/Library/Fonts/Apple Color Emoji.ttc"
MAC_DINH = {"vien": 18, "nen": "#FFE14D", "size": 720, "may": "apple", "model": "u2net_human_seg"}


def ve_emoji(ch, px):
    """1 emoji màu thành ảnh RGBA cạnh px (Apple Color Emoji chỉ có cỡ bitmap 160 → vẽ 160 rồi thu)."""
    try:
        f = ImageFont.truetype(EMOJI_FONT, 160)
    except OSError:
        return None
    im = Image.new("RGBA", (220, 220), (0, 0, 0, 0))
    ImageDraw.Draw(im).text((110, 110), ch, font=f, embedded_color=True, anchor="mm")
    bb = im.getbbox()
    if not bb:
        return None
    im = im.crop(bb)
    k = px / max(im.size)
    return im.resize((max(1, int(im.width * k)), max(1, int(im.height * k))), Image.LANCZOS)


def mo_anh(src, t):
    ext = os.path.splitext(src)[1].lower()
    if ext in (".mp4", ".mov", ".m4v", ".mkv", ".webm"):
        tmp = os.path.join(tempfile.mkdtemp(prefix="sticker_"), "k.png")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(t), "-i", src, "-frames:v", "1", tmp], check=True)
        return Image.open(tmp).convert("RGBA")
    return Image.open(src).convert("RGBA")


def tach_apple(im):
    """Apple Vision VNGenerateForegroundInstanceMaskRequest (macOS 14+, "nhấc chủ thể" như app Ảnh): mọi vật thể —
    nồi, chai, gói bánh, người… Lấy TẤT CẢ chủ thể nổi bật, mặt nạ mềm đúng độ phân giải ảnh. None nếu không thấy gì."""
    import numpy as np
    import Quartz
    import Vision
    from Foundation import NSURL
    tmp = os.path.join(tempfile.mkdtemp(prefix="sticker_"), "vao.png")
    nen = Image.new("RGBA", im.size, (255, 255, 255, 255))
    nen.alpha_composite(im)
    nen.convert("RGB").save(tmp)
    h = Vision.VNImageRequestHandler.alloc().initWithURL_options_(NSURL.fileURLWithPath_(tmp), None)
    req = Vision.VNGenerateForegroundInstanceMaskRequest.alloc().init()
    ok, err = h.performRequests_error_([req], None)
    if not ok or not req.results():
        return None
    o = req.results()[0]
    pb, err = o.generateScaledMaskForImageForInstances_fromRequestHandler_error_(o.allInstances(), h, None)
    if pb is None:
        return None
    Quartz.CVPixelBufferLockBaseAddress(pb, 0)
    w, hh, bpr = Quartz.CVPixelBufferGetWidth(pb), Quartz.CVPixelBufferGetHeight(pb), Quartz.CVPixelBufferGetBytesPerRow(pb)
    m = np.frombuffer(Quartz.CVPixelBufferGetBaseAddress(pb).as_buffer(hh * bpr), np.float32).reshape(hh, bpr // 4)[:, :w].copy()
    Quartz.CVPixelBufferUnlockBaseAddress(pb, 0)
    a = Image.fromarray((np.clip(m, 0, 1) * 255 + .5).astype(np.uint8))
    if a.size != im.size:
        a = a.resize(im.size, Image.LANCZOS)
    out = im.copy()
    out.putalpha(a)
    return out


def tach(im, model):
    from rembg import new_session, remove
    out = remove(im, session=new_session(model), post_process_mask=True)
    # mép mềm hơn: mask rembg ở 320 px phóng lên → bậc thang; blur nhẹ + kéo lại độ cứng
    a = out.split()[3].filter(ImageFilter.GaussianBlur(1.0)).point(lambda v: 0 if v < 16 else (255 if v > 240 else v))
    out.putalpha(a)
    return out


def lam(a):
    im = mo_anh(a.src, a.t)
    if a.crop:
        x, y, w, h = (int(v) for v in a.crop.split(","))
        im = im.crop((x, y, x + w, y + h))
    a.may_dung = "khong-tach"
    if not a.khong_tach and im.getextrema()[3][0] < 250:
        print("ảnh đã có nền trong suốt → giữ nguyên, không tách lại", file=sys.stderr)
        a.khong_tach = True
    if not a.khong_tach:
        cut = None
        if a.may == "apple":
            try:
                cut = tach_apple(im)
                a.may_dung = "apple"
            except Exception as e:  # macOS < 14 / thiếu pyobjc → rembg
                print(f"không dùng được Apple Vision ({e}) → rembg", file=sys.stderr)
            if cut is None or cut.getbbox() is None:
                print("Apple Vision không thấy chủ thể → thử rembg (chỉ tách người)", file=sys.stderr)
                cut = None
        if cut is None:
            cut = tach(im, a.model)
            a.may_dung = "rembg"
        im = cut
    bb = im.getbbox()
    if not bb:
        raise SystemExit("không tách được chủ thể (ảnh trống sau khi tách)")
    im = im.crop(bb)

    S, V = a.size, a.vien
    # chừa chỗ cho viền + bóng: chủ thể vào ~78% dưới khung, căn giữa (như sticker tham chiếu)
    k = min((S * .78 - V) / im.height, (S * .82 - 2 * V) / im.width)
    im = im.resize((max(1, int(im.width * k)), max(1, int(im.height * k))), Image.LANCZOS)
    canvas = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ox, oy = (S - im.width) // 2, S - im.height - max(int(S * .04), V + 6)

    art = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    if a.nen and a.nen != "none":
        d = ImageDraw.Draw(art)
        r = int(S * .4)
        d.ellipse((S // 2 - r, int(S * .52) - r, S // 2 + r, int(S * .52) + r), fill=a.nen)
    art.alpha_composite(im, (ox, oy))

    n_emoji = 0
    if a.emoji:
        spots = [(.80, .22), (.86, .45), (.16, .24), (.78, .70), (.12, .55)]
        for i, ch in enumerate([c.strip() for c in a.emoji.split(",") if c.strip()][:len(spots)]):
            em = ve_emoji(ch, int(S * .2))
            if em is None:
                continue
            em = em.rotate((-12, 10, 8, -6, 14)[i], expand=True, resample=Image.BICUBIC)
            x, y = spots[i]
            art.alpha_composite(em, (int(S * x - em.width / 2), int(S * y - em.height / 2)))
            n_emoji += 1

    # viền trắng cắt khuôn = alpha nở ra (MaxFilter), rồi bóng đổ mềm — giữ thuật toán gốc
    alpha = art.split()[3]
    ol = alpha.filter(ImageFilter.MaxFilter(V * 2 + 1)).filter(ImageFilter.GaussianBlur(1.2)).point(lambda v: 255 if v > 90 else 0)
    ol = ol.filter(ImageFilter.GaussianBlur(0.8))  # khử răng cưa mép viền
    shadow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    shadow.putalpha(ol.filter(ImageFilter.GaussianBlur(10)).point(lambda v: int(v * .35)))
    white = Image.new("RGBA", (S, S), (255, 255, 255, 0))
    white.putalpha(ol)
    canvas.alpha_composite(shadow, (0, 8))
    canvas.alpha_composite(white)
    canvas.alpha_composite(art)
    os.makedirs(os.path.dirname(os.path.abspath(a.out)) or ".", exist_ok=True)
    canvas.save(a.out)
    return {"w": S, "h": S, "emoji": n_emoji, "chu_the_px": [im.width, im.height], "may": a.may_dung}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("src")
    ap.add_argument("out")
    ap.add_argument("--vien", type=int, default=MAC_DINH["vien"], help="độ dày viền trắng (px, theo khung --size)")
    ap.add_argument("--nen", default=MAC_DINH["nen"], help='màu đĩa sau lưng ("none" = bỏ)')
    ap.add_argument("--emoji", nargs="?", const="✨,❤️,👍", default="")
    ap.add_argument("--size", type=int, default=MAC_DINH["size"])
    ap.add_argument("--crop", default="")
    ap.add_argument("--t", type=float, default=0.0)
    ap.add_argument("--khong-tach", action="store_true")
    ap.add_argument("--may", choices=["apple", "rembg"], default=MAC_DINH["may"],
                    help="apple = Vision nhấc chủ thể (mọi vật thể, mặc định); rembg = cách gốc, chỉ người")
    ap.add_argument("--model", default=MAC_DINH["model"], help="rembg: tên model")
    a = ap.parse_args()
    ap_ = _chung.ap_bai_hoc("sticker", a, MAC_DINH)
    luot = _chung.Luot("sticker", a.src, a.out, {k: getattr(a, k) for k in ("vien", "nen", "emoji", "size", "may", "model")}, ap_)
    r = lam(a)
    luot.xong(**r)
    print(f"sticker {r['w']}x{r['h']} -> {a.out}")


if __name__ == "__main__":
    main()
