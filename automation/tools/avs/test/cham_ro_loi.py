# Phép đo độ rõ lời cho lam_sach_giong.py bằng whisper (file mới của Video Kit, không chuyển từ AI Video Studio).
"""Chấm độ RÕ LỜI bằng máy (thay cho tai người): whisper-cli large-v3-turbo, tiếng Việt, tỉ lệ sai từ (WER) so với lời chuẩn.

Mỗi nguồn giọng sạch → chèn 3 khoảng lặng 2 s → trộn 3 loại ồn → chạy: bản ồn, chuỗi Video Kit hiện tại, lam_sach_giong --muc 1/2/3
→ whisper từng bản → WER so với bản chép của BẢN SẠCH (cùng whisper, cùng cách chuẩn hoá chữ).
dùng: .venv/bin/python test/cham_ro_loi.py [nguồn1 nguồn2 …]   → bảng + test-out/ro-loi/ket-qua.json
whisper chạy KHÔNG VAD (thử VAD silero: trên giọng có ồn/đã lọc nó cắt mất cả đoạn → whisper bịa "Hãy subscribe…", WER 100%
vô nghĩa); các câu "ma" quen thuộc của whisper được lọc bỏ trước khi tính WER.
"""
import json
import os
import re
import subprocess
import sys
import time
import unicodedata
import wave

import numpy as np

AVS = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(AVS, "test-out", "ro-loi")
os.makedirs(OUT, exist_ok=True)
MODEL = os.path.expanduser("~/.cache/whisper/ggml-large-v3-turbo-q5_0.bin")
VAD = os.path.expanduser("~/.cache/whisper/ggml-silero-v5.1.2.bin")
VK = ("highpass=f=80,afftdn=nf=-30,equalizer=f=3000:t=q:w=1:g=2.5,acompressor=threshold=-20dB:ratio=3:attack=5:release=80,"
      "deesser=i=0.4,loudnorm=I=-14:TP=-1.5:LRA=7,alimiter=limit=0.89:level=false,aresample=48000")
SR = 48000
NGUON = sys.argv[1:] or [os.path.expanduser("~/apps/shin-su-media/automation/vendor/ai-video-studio/sample/video-goc.mov"),
                         os.path.expanduser("~/Downloads/loi_thoai/test_my_pham_31_10.wav")]
MA = [r"hãy subscribe cho kênh[^.]*", r"để không bỏ lỡ những video hấp dẫn", r"cảm ơn các bạn đã theo dõi[^.]*",
      r"hẹn gặp lại các bạn[^.]*", r"subtitles? by[^.]*"]


def ff(*a):
    subprocess.run(["ffmpeg", "-v", "error", "-y", *a], check=True)


def doc(p):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", p, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(np.float64)


def ghi(p, x):
    with wave.open(p, "w") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype("<i2").tobytes())


def chep(p):
    t16 = p + ".16k.wav"
    ff("-i", p, "-ac", "1", "-ar", "16000", t16)
    cmd = ["whisper-cli", "-m", MODEL, "-l", "vi", "-f", t16, "-nt", "-np"]
    txt = subprocess.run(cmd, capture_output=True, text=True).stdout
    os.remove(t16)
    return txt.strip()


def chuan(s):
    s = unicodedata.normalize("NFC", s.lower())
    for m in MA:
        s = re.sub(m, " ", s)
    s = re.sub(r"[^\w\s]", " ", s)
    return s.split()


def wer(ref, hyp):
    r, h = chuan(ref), chuan(hyp)
    d = np.arange(len(h) + 1)
    for i in range(1, len(r) + 1):
        prev, d[0] = d.copy(), i
        for j in range(1, len(h) + 1):
            d[j] = min(prev[j] + 1, d[j - 1] + 1, prev[j - 1] + (r[i - 1] != h[j - 1]))
    return d[len(h)] / max(1, len(r)), len(r)


HAT = [11, 22, 33]  # hạt ồn cố định → chạy lại ra đúng số; 3 hạt vì whisper "sập" (chép rỗng/bịa) rất thất thường ở SNR thấp


def main():
    t0 = time.time()
    on_loai = {
        "A quạt (hồng, SNR~12)": "anoisesrc=color=pink:amplitude=0.25:seed={s}:duration={d}:sample_rate=48000",
        "A+ quạt to (SNR~6)": "anoisesrc=color=pink:amplitude=0.6:seed={s}:duration={d}:sample_rate=48000",
        "B xe+rè (SNR~6)": "anoisesrc=color=brown:amplitude=0.5:seed={s}:duration={d}:sample_rate=48000[n0];"
                           "sine=f=50:duration={d}:sample_rate=48000,volume=0.06[h1];sine=f=150:duration={d}:sample_rate=48000,volume=0.03[h2];"
                           "[n0][h1][h2]amix=inputs=3:normalize=0",
    }
    nhan = ["goc-co-on", "video-kit", "muc1", "muc2", "muc3"]
    ds = []  # mọi phép đo: (loại ồn, nguồn, hạt, nhãn, wer, số từ)
    kq = {}
    for si, src in enumerate(NGUON):
        g = doc(src)
        g = g[: int(min(len(g) / SR, 45) * SR)]
        h = len(g) // 2
        z = np.zeros(2 * SR)
        clean = np.concatenate([z, g[:h], z, g[h:], z])
        sach = os.path.join(OUT, f"n{si}-sach.wav")
        ghi(sach, clean)
        ref = chep(sach)
        d = len(clean) / SR
        kq[os.path.basename(src)] = {"loi_chuan": ref, "so_tu": len(chuan(ref)), "ket_qua": {}}
        for ten, mau in on_loai.items():
            for hat in HAT:
                on = os.path.join(OUT, f"n{si}-{ten.split()[0]}-h{hat}.wav")
                ff("-i", sach, "-filter_complex", mau.format(d=d, s=hat) + "[n];[0:a][n]amix=inputs=2:normalize=0:duration=first[o]",
                   "-map", "[o]", "-ar", str(SR), on)
                ra = {"goc-co-on": on, "video-kit": on[:-4] + ".vk.wav"}
                ff("-i", on, "-af", VK, ra["video-kit"])
                for m in "123":
                    ra[f"muc{m}"] = on[:-4] + f".muc{m}.wav"
                    subprocess.run([sys.executable, os.path.join(AVS, "lam_sach_giong.py"), on, ra[f"muc{m}"], "--muc", m],
                                   check=True, capture_output=True)
                dong = {}
                for n, p in ra.items():
                    hyp = chep(p)
                    w, nr = wer(ref, hyp)
                    dong[n] = {"wer": round(w, 3), "chep": hyp}
                    ds.append((ten, si, hat, n, w, nr))
                kq[os.path.basename(src)]["ket_qua"][f"{ten} h{hat}"] = dong
                print(f"{os.path.basename(src)[:14]:<14} {ten:<22} h{hat:<3} " + "  ".join(f"{n} {dong[n]['wer'] * 100:5.1f}%" for n in nhan), flush=True)
    # tổng hợp: WER trung vị, số lần "sập" (WER ≥ 90%: whisper chép rỗng/bịa), WER trung bình các lần KHÔNG sập
    tong = {}
    for ten in list(on_loai) + ["TẤT CẢ"]:
        tong[ten] = {}
        for n in nhan:
            v = [w for (t, _, _, nn, w, _) in ds if nn == n and (t == ten or ten == "TẤT CẢ")]
            ok = [w for w in v if w < .9]
            tong[ten][n] = {"trung_vi": round(float(np.median(v)), 3), "sap": f"{len(v) - len(ok)}/{len(v)}",
                            "tb_khong_sap": round(float(np.mean(ok)), 3) if ok else None}
    json.dump({"tung_nguon": kq, "tong_hop": tong, "hat": HAT, "giay": round(time.time() - t0)},
              open(os.path.join(OUT, "ket-qua.json"), "w"), ensure_ascii=False, indent=1)
    print("\nWER trung vị | số lần whisper sập | WER TB khi không sập")
    print(f"{'':24}" + "".join(f"{n:>22}" for n in nhan))
    for ten, r in tong.items():
        print(f"{ten:<24}" + "".join(f"{r[n]['trung_vi'] * 100:7.1f}% {r[n]['sap']:>5} {(r[n]['tb_khong_sap'] or 0) * 100:6.1f}%" for n in nhan))
    print(f"({round(time.time() - t0)} s)")


if __name__ == "__main__":
    main()
