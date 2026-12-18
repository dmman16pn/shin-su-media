"""Lọc lời Whisper cho phụ đề: bỏ câu bịa (subscribe…, lời kéo lê trên nhạc), KHÔNG bỏ sạch lời thật.

Sự cố 02/12/2026 (clone-1796197462582): Whisper+VAD trả 153 chữ không dấu câu → cả bài thành 1 "câu"; 1 chữ dài 5,09s
→ luật cũ "câu có chữ >2,5s thì bỏ" xoá SẠCH lời → không phụ đề → kế hoạch dựng chặn sau 35 phút.
Nay: câu tối đa 14 chữ; chữ dài bất thường chỉ bị THU NGẮN (giữ chữ); câu bị bỏ khi lời kéo lê (trung bình >1,2s/chữ) hoặc là câu bịa.
"""
import re

JUNK = re.compile(r"(subscribe|đăng ký kênh|đăng kí kênh|ghiền mì gõ|like và share|cảm ơn các bạn đã (theo dõi|xem)|hẹn gặp lại các bạn|la la school|nhấn chuông|bấm chuông|kênh youtube)", re.I)
TOI_DA_CHU = 14
CHU_DAI = 2.5


def tu_transcript(j):
    """transcript JSON của whisper-cli (-ojf -ml 1) → [{w,s,e}]"""
    out = []
    for t in j.get("transcription", []):
        w = t["text"].strip()
        if not w or re.match(r"^[\[(].*[\])]$", w) or re.match(r"^[-♪.…,]+$", w):
            continue
        out.append({"w": w, "s": round(t["offsets"]["from"] / 1000, 2), "e": round(t["offsets"]["to"] / 1000, 2)})
    return out


def loc_loi(words):
    sents, cur = [], []
    for w in words:
        if cur and (w["s"] - cur[-1]["e"] > .6 or len(cur) >= TOI_DA_CHU):
            sents.append(cur); cur = []
        cur.append(w)
        if re.search(r"[.?!…]$", w["w"]):
            sents.append(cur); cur = []
    if cur:
        sents.append(cur)
    cau = lambda st: " ".join(x["w"] for x in st)
    junk = any(JUNK.search(cau(st)) for st in sents)
    keep = [st for st in sents if not JUNK.search(cau(st)) and (st[-1]["e"] - st[0]["s"]) / len(st) <= 1.2]
    out = [{**w, "e": round(w["s"] + 0.8, 2)} if w["e"] - w["s"] > CHU_DAI else dict(w) for st in keep for w in st]
    if junk and len(out) < 15:
        return []  # có câu bịa kiểu "Hãy subscribe…" mà lời còn lại rất ít → coi như không có lời
    return out
