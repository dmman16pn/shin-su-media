"""Vẽ bộ NHÃN DÁN dạng HÌNH (PNG trong suốt, KHÔNG CHỮ) cho sàn editor chuyên nghiệp — tự vẽ, không dùng hình có bản quyền.
Sếp 01/12/2026: nhãn dán có chữ thì trùng/rối với nhãn chữ + phụ đề → nhãn dán chỉ là HÌNH tạo cảm xúc (lửa, tim, sao, mũi tên…).
Chạy: python3 tools/ve-nhan-dan.py  → assets/stickers/*.png + assets/stickers/nhan-dan.json (từ khoá lời → hình)
"""
import json, math, os
from PIL import Image, ImageDraw, ImageFilter

KIT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUT = os.path.join(KIT, "assets", "stickers")
os.makedirs(OUT, exist_ok=True)
for f in os.listdir(OUT):  # xoá bộ cũ có chữ
    if f.endswith(".png"): os.remove(os.path.join(OUT, f))
S = 600

def finish(img, name):
    a = img.split()[3]
    outline = a.filter(ImageFilter.MaxFilter(23))
    base = Image.new("RGBA", img.size, (0, 0, 0, 0))
    sh = Image.new("RGBA", img.size, (0, 0, 0, 0)); sh.putalpha(outline.point(lambda v: int(v * 0.35)))
    base.alpha_composite(sh.filter(ImageFilter.GaussianBlur(14)), (0, 12))
    white = Image.new("RGBA", img.size, (255, 255, 255, 0)); white.putalpha(outline)
    base.alpha_composite(white); base.alpha_composite(img)
    base.save(os.path.join(OUT, name + ".png")); return name + ".png"

def new(): img = Image.new("RGBA", (S, S), (0, 0, 0, 0)); return img, ImageDraw.Draw(img)
def star_pts(cx, cy, r1, r2, n=5, rot=-math.pi / 2):
    return [(cx + (r1 if i % 2 == 0 else r2) * math.cos(rot + math.pi * i / n), cy + (r1 if i % 2 == 0 else r2) * math.sin(rot + math.pi * i / n)) for i in range(2 * n)]

def lua():
    img, d = new()
    for k, col in enumerate(["#FF3D2E", "#FF8A1F", "#FFD43B"]):
        s = 1 - k * 0.24; pts = []
        for i in range(80):
            t = i / 79 * 2 * math.pi
            x = S * 0.5 + S * 0.3 * s * math.cos(t) * (0.6 + 0.4 * (1 + math.sin(t)) / 2)
            y = S * 0.6 + S * 0.32 * s * math.sin(t)
            if math.sin(t) < 0: x = S * 0.5 + (x - S * 0.5) * (1 + math.sin(t) * 0.8); y -= S * 0.18 * s * (-math.sin(t)) ** 3
            pts.append((x, y))
        d.polygon(pts, fill=col)
    return finish(img, "lua")

def tim():
    img, d = new(); r = S * 0.2
    for c, o in [("#E64980", 0), ("#FF8FAB", 18)]:
        d.ellipse([S * .5 - 2 * r + o, S * .25 + o, S * .5 - o / 2, S * .25 + 2 * r - o / 2], fill=c)
        d.ellipse([S * .5 + o / 2, S * .25 + o, S * .5 + 2 * r - o, S * .25 + 2 * r - o / 2], fill=c)
        d.polygon([(S * .5 - 2 * r + 6 + o, S * .25 + r * 1.25), (S * .5 + 2 * r - 6 - o, S * .25 + r * 1.25), (S * .5, S * .86 - o * 1.6)], fill=c)
    d.ellipse([S * .3, S * .33, S * .38, S * .41], fill="#FFFFFFAA")
    return finish(img, "tim")

def sao():
    img, d = new()
    d.polygon(star_pts(S / 2, S / 2 + 10, S * .42, S * .18), fill="#F59F00")
    d.polygon(star_pts(S / 2, S / 2 + 4, S * .36, S * .15), fill="#FFD43B")
    return finish(img, "sao")

def lap_lanh():
    img, d = new()
    for cx, cy, r, c in [(S * .42, S * .5, S * .3, "#FFD43B"), (S * .76, S * .26, S * .14, "#FFF3BF"), (S * .74, S * .76, S * .11, "#FFE066")]:
        d.polygon(star_pts(cx, cy, r, r * .22, 4, 0), fill=c)
    return finish(img, "lap-lanh")

def mui_ten():
    img, d = new()
    d.rounded_rectangle([S * .36, S * .08, S * .64, S * .55], radius=40, fill="#F03E3E")
    d.polygon([(S * .14, S * .5), (S * .86, S * .5), (S * .5, S * .92)], fill="#F03E3E")
    d.rounded_rectangle([S * .42, S * .14, S * .5, S * .45], radius=20, fill="#FF8787")
    return finish(img, "mui-ten")

def set_():
    img, d = new()
    d.polygon([(S * .58, S * .05), (S * .2, S * .55), (S * .46, S * .55), (S * .36, S * .95), (S * .82, S * .4), (S * .54, S * .4), (S * .7, S * .05)], fill="#FAB005")
    d.polygon([(S * .58, S * .1), (S * .3, S * .5), (S * .44, S * .5)], fill="#FFE066")
    return finish(img, "set")

def gio_hang():
    img, d = new()
    d.line([(S * .1, S * .2), (S * .24, S * .2), (S * .34, S * .64), (S * .8, S * .64)], fill="#1C7ED6", width=34, joint="curve")
    d.polygon([(S * .26, S * .28), (S * .88, S * .28), (S * .8, S * .56), (S * .33, S * .56)], fill="#4DABF7")
    for x in (S * .4, S * .74): d.ellipse([x - 38, S * .72, x + 38, S * .72 + 76], fill="#1C7ED6")
    return finish(img, "gio-hang")

def thung():
    img, d = new()
    for (x, y, w, c) in [(S * .12, S * .52, S * .38, "#D9480F"), (S * .5, S * .52, S * .38, "#E8590C"), (S * .3, S * .14, S * .4, "#F76707")]:
        d.rounded_rectangle([x, y, x + w, y + S * .36], radius=16, fill=c)
        d.rectangle([x + w * .42, y, x + w * .58, y + S * .36], fill="#FFD8A8")
    return finish(img, "thung")

def hop_qua():
    img, d = new()
    d.rounded_rectangle([S * .14, S * .4, S * .86, S * .9], radius=24, fill="#E64980")
    d.rounded_rectangle([S * .1, S * .3, S * .9, S * .44], radius=18, fill="#F06595")
    d.rectangle([S * .45, S * .3, S * .55, S * .9], fill="#FFD43B")
    d.ellipse([S * .26, S * .12, S * .5, S * .32], outline="#FFD43B", width=26); d.ellipse([S * .5, S * .12, S * .74, S * .32], outline="#FFD43B", width=26)
    return finish(img, "hop-qua")

F = {"lua": lua(), "tim": tim(), "sao": sao(), "lap-lanh": lap_lanh(), "mui-ten": mui_ten(), "set": set_(), "gio-hang": gio_hang(), "thung": thung(), "hop-qua": hop_qua()}
TOPIC = [
    {"kw": "mới về|về thêm|hàng mới|vừa về|khám phá", "file": F["lap-lanh"]},
    {"kw": "nồi chiên|siêu to|hot|bán chạy|cháy", "file": F["lua"]},
    {"kw": "số lượng|rất nhiều|khủng|kho|full|đầy", "file": F["thung"]},
    {"kw": "giá sỉ|lấy sỉ|rẻ|giảm|khuyến mãi|sale|giá", "file": F["gio-hang"]},
    {"kw": "chất lượng|công ty|chính hãng|xịn|tốt", "file": F["sao"]},
    {"kw": "bình luận|để lại|inbox|nhắn|bên dưới", "file": F["mui-ten"]},
    {"kw": "đẹp|xinh|thích|mê|yêu", "file": F["tim"]},
    {"kw": "nhanh tay|ngay|liền|gấp", "file": F["set"]},
    {"kw": "quà|tết|biếu|tặng", "file": F["hop-qua"]},
]
json.dump({"kieu": "hình, không chữ", "nhan": TOPIC}, open(os.path.join(OUT, "nhan-dan.json"), "w"), ensure_ascii=False, indent=1)
print("Đã vẽ", len(F), "nhãn dán hình (không chữ) →", OUT)
