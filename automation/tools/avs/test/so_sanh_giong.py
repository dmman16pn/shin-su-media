# Phép đo cho lam_sach_giong.py — so với chuỗi lọc hiện tại của Video Kit (file mới, không chuyển từ AI Video Studio).
"""Tạo 2 mẫu ồn từ giọng thật, chạy chuỗi Video Kit và lam_sach_giong --muc 1/2/3, đo:
  - ồn đoạn im (dBFS RMS ở các khoảng chỉ có ồn), SNR đo = RMS lúc nói − RMS lúc im (dB, càng cao càng sạch)
  - LUFS tích hợp (ebur128), True peak
  - méo giọng: khoảng cách phổ log (LSD, dB) giữa đoạn nói đã lọc và giọng sạch gốc (đã cân bằng mức) — thấp = giữ giọng tốt
dùng: .venv/bin/python test/so_sanh_giong.py [nguồn giọng] → in bảng + ghi test-out/giong/ket-qua.json
"""
import json
import os
import re
import subprocess
import sys

import numpy as np

AVS = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(AVS, "test-out", "giong")
os.makedirs(OUT, exist_ok=True)
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser("~/apps/shin-su-media/automation/vendor/ai-video-studio/sample/video-goc.mov")
VK = ("highpass=f=80,afftdn=nf=-30,equalizer=f=3000:t=q:w=1:g=2.5,acompressor=threshold=-20dB:ratio=3:attack=5:release=80,"
      "deesser=i=0.4,loudnorm=I=-14:TP=-1.5:LRA=7,alimiter=limit=0.89:level=false,aresample=48000")
SR = 48000
# khung: [im 2s][nói 0-10s][im 2s][nói 10-20s][im 2s]
IM = [(0, 2), (12, 14), (24, 26)]
NOI = [(2, 12), (14, 24)]


def ff(*a):
    subprocess.run(["ffmpeg", "-v", "error", "-y", *a], check=True)


def doc(p):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", p, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(np.float64)


def rms_db(x):
    return 20 * np.log10(np.sqrt(np.mean(x ** 2)) + 1e-12)


def lufs(p):
    e = subprocess.run(["ffmpeg", "-nostats", "-i", p, "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr
    i = re.findall(r"I:\s+(-?[\d.]+) LUFS", e)
    tp = re.findall(r"Peak:\s+(-?[\d.]+) dBFS", e)
    return float(i[-1]) if i else None, float(tp[-1]) if tp else None


def lsd(a, b, n=1024):
    def spec(x):
        k = len(x) // n
        X = np.abs(np.fft.rfft(x[:k * n].reshape(k, n) * np.hanning(n), axis=1)) ** 2
        return X, 10 * np.log10(X + 1e-10)
    m = min(len(a), len(b))
    a, b = a[:m] / (np.sqrt(np.mean(a[:m] ** 2)) + 1e-12), b[:m] / (np.sqrt(np.mean(b[:m] ** 2)) + 1e-12)
    Xa, la = spec(a)
    _, lb = spec(b)
    f = np.fft.rfftfreq(n, 1 / SR)
    band = (f > 100) & (f < 8000)
    loud = 10 * np.log10(Xa[:, band].sum(1) + 1e-10)
    use = loud > np.percentile(loud, 40)  # chỉ khung có tiếng nói
    return float(np.sqrt(((la[use][:, band] - lb[use][:, band]) ** 2).mean(1)).mean())


def main():
    sach = os.path.join(OUT, "sach.wav")
    # giọng sạch: 20 s đầu nguồn, chèn khoảng im
    ff("-i", SRC, "-t", "20", "-vn", "-ac", "1", "-ar", str(SR), os.path.join(OUT, "g.wav"))
    g = doc(os.path.join(OUT, "g.wav"))
    z = np.zeros(2 * SR)
    clean = np.concatenate([z, g[:10 * SR], z, g[10 * SR:20 * SR], z])
    import wave
    def ghi(p, x):
        with wave.open(p, "w") as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
            w.writeframes((np.clip(x, -1, 1) * 32767).astype("<i2").tobytes())
    ghi(sach, clean)
    dur = len(clean) / SR
    mau = {
        # A: quạt/máy lạnh = ồn hồng đều
        "A-on-hong": f"anoisesrc=color=pink:amplitude=0.25:seed=11:duration={dur}:sample_rate={SR}",
        # B: ồn nâu (xe ngoài đường) + rè điện 50 Hz + 150 Hz
        "B-on-nau-re": f"anoisesrc=color=brown:amplitude=0.5:seed=11:duration={dur}:sample_rate={SR},volume=1[n0];"
                       f"sine=f=50:duration={dur}:sample_rate={SR},volume=0.06[h1];sine=f=150:duration={dur}:sample_rate={SR},volume=0.03[h2];"
                       f"[n0][h1][h2]amix=inputs=3:normalize=0",
    }
    kq = {}
    for ten, src in mau.items():
        on = os.path.join(OUT, f"{ten}.wav")
        fc = f"{src}[n];[0:a][n]amix=inputs=2:normalize=0:duration=first[o]" if ";" not in src else f"{src}[n];[0:a][n]amix=inputs=2:normalize=0:duration=first[o]"
        ff("-i", sach, "-filter_complex", fc, "-map", "[o]", "-ar", str(SR), on)
        ra = {"goc-co-on": on}
        vk = os.path.join(OUT, f"{ten}.vk.wav")
        ff("-i", on, "-af", VK, vk)
        ra["video-kit"] = vk
        for m in "123":
            p = os.path.join(OUT, f"{ten}.muc{m}.wav")
            subprocess.run([sys.executable, os.path.join(AVS, "lam_sach_giong.py"), on, p, "--muc", m], check=True, capture_output=True)
            ra[f"avs-muc{m}"] = p
        kq[ten] = {}
        for nhan, p in ra.items():
            x = doc(p)
            im = np.concatenate([x[int(a * SR) + 2400:int(b * SR) - 2400] for a, b in IM])
            noi = np.concatenate([x[int(a * SR):int(b * SR)] for a, b in NOI])
            ref = np.concatenate([clean[int(a * SR):int(b * SR)] for a, b in NOI])
            I, tp = lufs(p)
            kq[ten][nhan] = {"on_doan_im_db": round(rms_db(im), 1), "snr_do_db": round(rms_db(noi) - rms_db(im), 1),
                             "lufs": I, "true_peak": tp, "meo_lsd_db": round(lsd(ref, noi), 2)}
    json.dump(kq, open(os.path.join(OUT, "ket-qua.json"), "w"), ensure_ascii=False, indent=1)
    for ten, rows in kq.items():
        print(f"\n== {ten}")
        print(f"{'':12} {'ồn im dB':>9} {'SNR dB':>7} {'LUFS':>6} {'TP':>6} {'méo LSD':>8}")
        for nhan, r in rows.items():
            print(f"{nhan:12} {r['on_doan_im_db']:>9} {r['snr_do_db']:>7} {r['lufs']:>6} {r['true_peak']:>6} {r['meo_lsd_db']:>8}")


if __name__ == "__main__":
    main()
