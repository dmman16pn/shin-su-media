# Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — scripts/voice_clean.py
"""Làm sạch giọng nói offline (ffmpeg + numpy, không model): khử ồn có HỌC MẪU ỒN, giảm vang, khử xì, nén, sáng giọng, chuẩn âm lượng.

dùng: .venv/bin/python lam_sach_giong.py <vào: audio|video> <ra.wav> [--muc 1|2|3] [--ss GIÂY --t GIÂY] [--json '{"denoise":20}']
  --muc 1 nhẹ | 2 vừa | 3 mạnh (mặc định — rõ lời nhất khi chấm bằng whisper, xem README).   --ss/--t: chỉ xuất 1 đoạn để nghe thử (mẫu ồn vẫn học từ cả file).
  --lufs -14 : mức âm lượng đích (gốc -16 cho giọng; Video Kit đang dùng -14 cho mạng xã hội — mặc định -14).
Ra: WAV 48 kHz stereo (2 kênh giống nhau, LUFS đo trên stereo), cùng độ dài/thời điểm với đầu vào.
Chuỗi gốc: high-pass → afftdn học hồ sơ ồn từ 0,6 s YÊN NHẤT của cả file (chèn đoạn đó lên đầu, `sn start/stop`, rồi cắt bỏ
→ không lệch thời gian) → expander (kéo đuôi vang giữa các từ xuống) + cắt 300 Hz → de-esser → compressor → EQ 3,2 kHz
→ loudnorm 2 lượt (đo cả file rồi chỉnh tuyến tính — sửa lỗi bản gốc kéo ồn đầu file) → limiter. Ghi đè từng thông số: denoise (dB), gate (0..1), deess (0..1), comp (tỉ lệ), presence (dB), hp (Hz),
nf (sàn ồn dBFS — mặc định tự đo: ồn nền + 8), tn (1 = afftdn tự dò ồn liên tục; mặc định tắt vì đo thấy làm mất tác dụng khử).
"""
import argparse
import json
import os
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _chung  # noqa: E402

import numpy as np  # noqa: E402

PRESETS = {
    'nhe':  dict(hp=70, denoise=10, gate=0.0, deess=0.3, comp=2.0, presence=1.5),
    'vua':  dict(hp=80, denoise=18, gate=0.4, deess=0.5, comp=3.0, presence=2.5),
    'manh': dict(hp=100, denoise=28, gate=0.8, deess=0.7, comp=4.0, presence=3.5),
}
ALIAS = {'nhẹ': 'nhe', 'vừa': 'vua', 'mạnh': 'manh', 'light': 'nhe', 'medium': 'vua', 'strong': 'manh'}
KEYS = ('hp', 'denoise', 'gate', 'deess', 'comp', 'presence', 'lufs', 'nf', 'tn')


def settings(clean):
    """TL.audio.clean → full settings dict (preset + overrides), or None when off."""
    if not clean or clean.get('on') is False or clean.get('preset') in (None, '', 'off'):
        return None
    p = ALIAS.get(clean['preset'], clean['preset'])
    s = dict(PRESETS.get(p, PRESETS['vua']))
    s.update({k: float(clean[k]) for k in KEYS if clean.get(k) is not None})
    s['preset'] = p
    return s


def key(s, src):
    """Cache key: settings + source content (size/mtime are not enough — voice_clips.wav is rebuilt every mix)."""
    h = hashlib.sha1(json.dumps(s, sort_keys=True).encode())
    with open(src, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''):
            h.update(b)
    return h.hexdigest()[:16]


def quietest(src, win=0.6):
    """Start time (s) of the quietest `win` seconds that still has signal (room tone, not digital silence)."""
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', src, '-vn', '-ac', '1', '-ar', '16000', '-af', 'highpass=f=60', '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32)
    hop = 800  # 50 ms
    n = len(x) // hop
    if n < 4:
        return 0.0, len(x) / 16000
    rms = np.sqrt((x[:n * hop].reshape(n, hop) ** 2).mean(1) + 1e-12)
    k = max(1, int(win / 0.05))
    if n <= k:
        return 0.0, len(x) / 16000
    m = np.convolve(rms, np.ones(k) / k, 'valid')
    m[m < 1e-5] = np.inf  # skip pure digital silence (padding, muted clips)
    if not np.isfinite(m).any():
        return 0.0, len(x) / 16000
    return float(np.argmin(m) * 0.05), len(x) / 16000


def muc_on(src, q0, win=0.6):
    """RMS (dBFS) của đoạn yên nhất = mức ồn nền thật của file."""
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{q0:.3f}', '-t', f'{win:.3f}', '-i', src, '-vn', '-ac', '1', '-ar', '16000',
                          '-af', 'highpass=f=80', '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32)
    return float(20 * np.log10(np.sqrt(np.mean(x ** 2)) + 1e-9)) if len(x) else -60.0


def snr_uoc(src, q0, win=0.6):
    """SNR ước lượng (dB) = mức nói to (phân vị 95 RMS 50 ms) − mức ồn ở đoạn yên nhất."""
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', src, '-vn', '-ac', '1', '-ar', '16000', '-af', 'highpass=f=80', '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32)
    n = len(x) // 800
    if n < 4:
        return 99.0
    r = 20 * np.log10(np.sqrt((x[:n * 800].reshape(n, 800) ** 2).mean(1)) + 1e-9)
    return float(np.percentile(r, 95) - muc_on(src, q0, win))


def chain(s, chi_truoc=False):
    """chi_truoc=True: dừng trước loudnorm (để đo rồi chuẩn hoá 2 lượt)."""
    g = s['gate']
    f = [f"highpass=f={s['hp']:.0f}:poles=2", f"afftdn=nr={s['denoise']:.0f}:nf={s.get('nf', -50):.1f}" + (":tn=1" if s.get('tn') else "")]
    if g > 0:  # expander: pulls reverb tails / room down between words (approximation, not true de-reverb)
        f.append(f"agate=threshold={0.02 + 0.03 * g:.3f}:ratio={1.5 + 2.5 * g:.2f}:range={10 ** (-(6 + 12 * g) / 20):.3f}:attack=5:release={250 - 120 * g:.0f}:knee=4")
        f.append(f"equalizer=f=300:t=q:w=1.2:g={-1.5 - 2 * g:.1f}")
    if s['deess'] > 0:
        f.append(f"deesser=i={0.2 + 0.6 * s['deess']:.2f}:m=0.5:f=0.5")
    f.append(f"acompressor=threshold=-21dB:ratio={s['comp']:.1f}:attack=5:release=90:makeup=2")
    if s['presence']:
        f.append(f"equalizer=f=3200:t=q:w=1:g={s['presence']:.1f}")
    if chi_truoc:
        return ','.join(f)
    f += [f"loudnorm=I={s.get('lufs', -16):g}:TP=-1.5:LRA=7", "alimiter=limit=0.89:level=0", "aresample=48000"]
    return ','.join(f)


def loudnorm_2_luot(tmp, out, lufs):
    """Sửa lỗi bản gốc: loudnorm 1 lượt (động) đặt độ lợi theo 3 s đầu — file mở đầu bằng khoảng lặng thì ồn nền
    bị kéo lên ~+25 dB trong 2-3 s đầu (đo được ở test/so_sanh_giong.py). Ở đây đo cả file trước rồi chỉnh tuyến tính."""
    ln = f"loudnorm=I={lufs:g}:TP=-1.5:LRA=11"
    e = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', tmp, '-af', ln + ':print_format=json', '-f', 'null', '-'],
                       capture_output=True, text=True).stderr
    m = json.loads(e[e.rindex('{'):e.rindex('}') + 1])
    ln += (f":measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}"
           f":measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true")
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', tmp, '-af', ln + ',alimiter=limit=0.89:level=0,aresample=48000',
                    '-ar', '48000', out], check=True)


def clean(src, out, s, ss=None, t=None):
    q0, total = quietest(src)
    qd = min(0.6, total)
    if 'nf' not in s:
        # Sửa bản gốc: nf=-50 cố định làm afftdn gần như không khử ồn với ồn thật (-20..-40 dBFS) trên ffmpeg 8 —
        # đặt sàn ồn = mức ồn đo được + 8 dB (đo ở test/so_sanh_giong.py: ồn đoạn im giảm thêm 12-16 dB, giọng giữ nguyên).
        s['nf'] = round(min(-20.0, max(-80.0, muc_on(src, q0, qd) + 8)), 1)
    if not s.get('khoa_denoise'):
        # Ồn to sát giọng (SNR thấp) mà khử sâu thì afftdn gọt mất cả giọng — whisper chép ra rỗng/bịa (đo ở test/cham_ro_loi.py).
        # Giới hạn mức khử = SNR ước lượng − 6 dB (tối thiểu 6 dB).
        snr = snr_uoc(src, q0, qd)
        s['snr_uoc'] = round(snr, 1)
        s['denoise'] = float(min(s['denoise'], max(6.0, round(snr - 6))))
    seg = ['-ss', f'{ss:.3f}'] + (['-t', f'{t:.3f}'] if t else []) if ss is not None else []
    # input 0: quiet slice (noise profile), input 1: the material to clean
    fc = (f"[0:a]aformat=sample_rates=48000:channel_layouts=mono,asetpts=PTS-STARTPTS[q];"
          f"[1:a]aformat=sample_rates=48000:channel_layouts=mono,asetpts=PTS-STARTPTS[m];"
          f"[q][m]concat=n=2:v=0:a=1,asendcmd=c='0.0 afftdn sn start;{qd - 0.02:.3f} afftdn sn stop',{chain(s, True)},"
          f"atrim=start={qd:.3f},asetpts=PTS-STARTPTS,pan=stereo|c0=c0|c1=c0[o]")
    os.makedirs(os.path.dirname(os.path.abspath(out)) or '.', exist_ok=True)
    tmp = out + '.tam.wav'
    try:
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{q0:.3f}', '-t', f'{qd:.3f}', '-i', src, *seg, '-i', src,
                        '-filter_complex', fc, '-map', '[o]', '-ar', '48000', '-c:a', 'pcm_f32le', tmp], check=True)
        loudnorm_2_luot(tmp, out, s.get('lufs', -16))
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)
    return out


MUC = {"1": "nhe", "2": "vua", "3": "manh"}
MAC_DINH = {"muc": "3", "lufs": -14.0}  # chốt 10/11 theo test/cham_ro_loi.py (whisper WER)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("src")
    ap.add_argument("out")
    ap.add_argument("--muc", default=MAC_DINH["muc"], choices=["1", "2", "3"])
    ap.add_argument("--lufs", type=float, default=MAC_DINH["lufs"])
    ap.add_argument("--json", default="{}")
    ap.add_argument("--ss", type=float)
    ap.add_argument("--t", type=float)
    a = ap.parse_args()
    da_ap = _chung.ap_bai_hoc("lam_sach_giong", a, MAC_DINH)
    ghi_de = json.loads(a.json)
    s = settings({"preset": MUC[str(a.muc)], "lufs": a.lufs, **ghi_de})
    if "denoise" in ghi_de:
        s["khoa_denoise"] = True
    luot = _chung.Luot("lam_sach_giong", a.src, a.out, s, da_ap)
    clean(a.src, a.out, s, a.ss, a.t)
    do = {"nf_tu_do": s.get("nf"), "snr_uoc": s.get("snr_uoc"), "denoise_dung": s.get("denoise")}
    if a.ss is None:  # số đo tự động: ồn nền trước/sau ở đúng đoạn yên nhất (dB) — giảm càng nhiều càng sạch
        q0, _ = quietest(a.src)
        do["on_truoc_db"] = round(muc_on(a.src, q0), 1)
        do["on_sau_db"] = round(muc_on(a.out, q0), 1)
    luot.xong(**do)
    print("sạch ->", a.out, json.dumps(s))


if __name__ == "__main__":
    main()
