"""Lọc lời Whisper (mau_phan_tich.py): bỏ câu bịa, KHÔNG được bỏ sạch lời thật.
Sự cố 02/12/2026 clone-1796197462582: Whisper+VAD trả 153 chữ, không dấu câu → gộp 1 câu; 1 chữ dài 5,09s (nhạc nền)
→ bộ lọc bỏ cả câu = 0 chữ → không phụ đề → kế hoạch dựng bị chặn sau 35 phút. Chạy: .venv/bin/python test/test_loc_loi.py"""
import json, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from loc_loi import loc_loi, tu_transcript

D = os.path.dirname(__file__)
raw = tu_transcript(json.load(open(os.path.join(D, "loi-vad-dji-20261202.json"))))
assert len(raw) == 153, len(raw)
w = loc_loi(raw)
assert len(w) >= 140, f"lọc mất lời thật: còn {len(w)}/153"
assert max(x["e"] - x["s"] for x in w) <= 2.5
assert w[0]["s"] == raw[0]["s"] and w[-1]["e"] >= 39  # giữ đủ từ đầu tới cuối

# câu bịa "subscribe" vẫn bị bỏ, lời thật quanh nó giữ nguyên
that = [{"w": t, "s": i * 0.4, "e": i * 0.4 + 0.3} for i, t in enumerate("chị ơi giỏ quà này giá rẻ lắm nha bên em đang chạy chương trình cả tháng này luôn nha.".split())]
bia = [{"w": t, "s": 10 + i * 0.4, "e": 10 + i * 0.4 + 0.3} for i, t in enumerate("Hãy subscribe cho kênh Ghiền Mì Gõ.".split())]
k = loc_loi(that + bia)
assert [x["w"] for x in k] == [x["w"] for x in that], k

# câu "lời" kéo lê bất thường (3 chữ trải 12 giây) vẫn bị coi là bịa
le = [{"w": "ừm", "s": 20, "e": 24}, {"w": "à", "s": 24, "e": 28}, {"w": "ờ", "s": 28, "e": 32}]
assert loc_loi(that + le) == loc_loi(that)
print("PASS test_loc_loi")
