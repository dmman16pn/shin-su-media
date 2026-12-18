# tools/avs — công cụ Python offline (chuyển từ AI Video Studio)

Nguồn thuật toán: AI Video Studio (MIT, © Nguyễn Tất Kiểm), bản chép ở `vendor/ai-video-studio/scripts/`. Mỗi file chuyển sang
đều có dòng ghi công ở đầu. Model: YuNet (MIT, OpenCV Zoo), u2net_human_seg (rembg, Apache-2.0).

## Cài đặt (đã làm sẵn trên Mac mini)
```
cd ~/apps/shin-su-media/automation/tools/avs
/opt/homebrew/bin/python3.13 -m venv .venv          # python3 mặc định là 3.15, chưa có bánh xe onnxruntime
.venv/bin/pip install -r requirements.txt            # numpy scipy pillow rembg onnxruntime opencv-headless pyobjc Vision/Quartz
```
- `.venv` ≈ 610 MB. `models/face_detection_yunet_2023mar.onnx` (227 KB, chép từ vendor).
- `models/rembg/models/u2net_human_seg/u2net_human_seg.onnx` **176 MB, tải 1 lần từ GitHub rembg** (chỉ dùng khi
  `--may rembg` hoặc dự phòng; mặc định sticker/tách người dùng Apple Vision có sẵn trong macOS, không cần model). `_chung.py` đặt `U2NET_HOME` vào đây, không ghi ra `~/.u2net`.
- Cần `ffmpeg`/`ffprobe` trong PATH. Không có bước nào gọi mạng khi chạy.

Mọi lệnh chạy bằng `.venv/bin/python <lệnh>.py …` trong thư mục này. Thử cả bộ: `bash test/chay-het.sh` (≈ 1,5 phút).

## 1. sticker.py — sticker cắt khuôn, NGƯỜI hoặc SẢN PHẨM (từ make_sticker.py)
```
.venv/bin/python sticker.py <ảnh|video> <ra.png> [--vien 18] [--nen "#FFE14D"|none] [--emoji ["✨,❤️,👍"]]
                            [--size 720] [--crop x,y,w,h] [--t GIÂY] [--may apple|rembg] [--khong-tach] [--model u2net_human_seg]
```
- Ra: PNG RGBA vuông `size×size` (mặc định 720), chủ thể ở ~78% dưới, viền trắng dày `--vien` px, bóng đổ mềm, đĩa màu sau lưng.
- Máy tách mặc định **apple** = Apple Vision `VNGenerateForegroundInstanceMaskRequest` (macOS 14+, giống "nhấc chủ thể" của app Ảnh):
  tách **mọi vật thể** — nồi, bình, chai mỹ phẩm, gói khăn giấy, tô chén… và cả người; lấy tất cả chủ thể nổi bật trong ảnh,
  mặt nạ mềm đúng độ phân giải ảnh. `--may rembg` = cách gốc (u2net_human_seg) **chỉ tách người** — thử trên ảnh bình nước thì ra
  trống (`test-out/sticker-sp/sp8-rembg-hong.png`); Vision không thấy chủ thể thì tự rơi về rembg.
- Ảnh đầu vào đã trong suốt (PNG có alpha) → tự giữ nguyên, không tách lại (sửa lỗi: ống nhỏ giọt đen của serum.png bị ăn mất).
- Video thì lấy khung ở `--t`. `--emoji` không giá trị = ✨❤️👍; vẽ offline bằng font Apple Color Emoji (bản gốc tải Fluent từ mạng).
- Thời gian (cả nạp Python): **0,9–1,5 s/ảnh với apple** (Vision ~0,2 s), 2–4 s với rembg.
- Đã thử 7 ảnh sản phẩm thật của Kho Sỉ (`~/Movies/poster-queue/*/sanpham.webp`: nồi điện + hộp, bình giữ nhiệt, 3 bình cầm tay,
  tô sứ, khăn giấy Emos, cuộn giấy AnAn) + serum.png + 2 ảnh người. Xem: `test-out/sticker-sp-xem.jpg`, mép phóng to
  `test-out/sticker-sp-mep.jpg` — mép sạch, không viền nền, viền trắng đều.
- Giới hạn: **bàn tay cầm sản phẩm bị lấy theo** (Vision coi tay + sản phẩm là 1 chủ thể) — muốn bỏ tay thì `--crop` trước, hoặc
  chụp sản phẩm đặt trên bàn. Sản phẩm chạm mép ảnh gốc thì sticker bị cắt phẳng ở cạnh đó. Lỗ rỗng của vật (lõi cuộn giấy) giữ
  nguyên nền thật bên trong. Ảnh có nhiều vật lặt vặt (hạt cà phê, dây điện) thì lấy cả.

## 2. tach_nguoi.py — tách người từng khung (từ segment.py)
```
.venv/bin/python tach_nguoi.py <video> <thư mục ra> [--fps 15] [--w 540] [--from s] [--to s]
                               [--may apple|rembg] [--chat-luong 0|1|2] [--model u2net_human_seg] [--cpu] [--giu-dom]
```
- Ra: `<thư mục>/00000.png, 00001.png …` RGBA `w × h` (giữ tỉ lệ nguồn, 1080×1920 → 540×960); **khung k = giây `from + k/fps`**.
  `meta.json`: `{"fps":15,"w":540,"h":960,"n":150,"from":2,"to":12,"nguon":"/…/main.mp4","may":"apple","model":"vision-q0","giay_xu_ly":13.5}`
- Máy tách mặc định **apple** = Apple Vision `VNGeneratePersonSegmentationRequest` (có sẵn trong macOS, Neural Engine, không tải gì,
  qua `VNSequenceRequestHandler` nên có làm mượt theo thời gian). Mặt nạ ~2000 px → mép tóc mịn, không răng cưa.
  `--may rembg` = đúng cách của bản gốc (u2net_human_seg 320 px phóng lên, mép mềm hơn/nhòe hơn, chậm hơn).
- Bỏ mảng rời nhỏ nhận nhầm (chao đèn…) trừ khi `--giu-dom`.
- **Thời gian đo trên Mac mini M4, 10 s video 1080×1920 (family-mf-0015 2–12 s):**

| cấu hình | thời gian | ghi chú |
|---|---|---|
| apple, 15 fps, w 540 (mặc định) | **13–20 s** | lần đầu chạy chậm hơn (nạp Vision) |
| apple, 30 fps, w 540 | 16 s | 300 khung |
| apple, 15 fps, w 1080 | 13 s | 415 MB PNG |
| rembg + CoreML, 15 fps, w 540 | 30 s (+12 s nạp model) | |
| rembg CPU (--cpu) | 82 s | |

  Đều dưới ngưỡng 3 phút/10 s. Dung lượng ~0,8 MB/khung ở 540×960 (≈125 MB cho 10 s @15 fps) — xoá sau khi render.
- Đã xem: `test-out/tach-xem.jpg` (nền xanh), `test-out/tach-mep.jpg` (phóng mép tóc), `test-out/vision-mep.jpg`.
  Số đo 10 s: 0 khung trống, độ nháy diện tích 0,005 (rất ổn định).
- Giới hạn: Vision coi **đồ sát người** (tay vịn sofa, ghế sau lưng) là người ở vài khung; điện thoại trên bàn không bị lấy.
  Không phân biệt từng người (một mặt nạ cho tất cả). Chỉ chạy trên macOS 12+ (máy khác tự quay về rembg).
- Nối Video Kit: render khối dùng `src("<thư mục>/" + String(k).padStart(5,"0") + ".png")` với `k = floor((tAbs - from) * fps)`.

## 3. man_hinh.py — zoom/pan tự động cho video quay màn hình (từ screen_focus.py)
```
.venv/bin/python man_hinh.py <video|thư mục khung> <ra.json> [--fps 30] [--zoom-max 1.8] [--min-dwell 0.45] [--idle 1.6]
                             [--lead 0.15] [--thresh 14] [--offset 0] [--day-du]
```
- Ra (x, y chuẩn hoá **0..1 theo khung nguồn**, t giây):
  `{"w":800,"h":500,"fps":30,"dur":2.0,"keys":[{"t":0,"zoom":1,"x":0.5,"y":0.5},{"t":0.4,"zoom":1.8,"x":0.305,"y":0.242},…],
    "clicks":[{"t":0.2,"x":0.255,"y":0.224}],"cursor":[{"t":0,"x":…,"y":…}],"activity":[{"t0","t1","box":[x0,y0,x1,y1],"big"}]}`
  `keys[i]` = camera phải TỚI khung đó lúc `t` (bản gốc ease ~0,8 s kết thúc tại t). zoom 1 = toàn màn hình.
- Thời gian: 0,2–0,4 s cho 2 s quay 800×500 (decode ffmpeg là chính; ~1 phút quay 1080p ≈ 10–20 s).
- Kiểm: `test-out/man-hinh-xem.jpg` — click đúng ô "Tên chiến dịch", zoom vào form, mở modal thì zoom ra.
- Giới hạn: key zoom 1 có thể có x≠0,5 (giữ như gốc) — khối render phải kẹp khung trong biên. Click chỉ là ĐOÁN từ thay đổi
  hình (không có dữ liệu chuột thật); video có hoạt ảnh/clip chạy liên tục sẽ bị coi là "hoạt động".

## 4. multicam.py — tự cắt góc theo người đang nói (từ multicam.py)
```
.venv/bin/python multicam.py <cam1> <cam2> [cam3] <ra.json> [--min-shot 1.2] [--margin 4] [--hold 0.5] [--gate -14]
                             [--smooth 0.3] [--offsets 0,-0.42] [--both] [--both-min 1.5] [--no-normalize]
```
- Ra: `{"doan":[{"from":0.0,"to":5.7,"cam":0},{"from":5.7,"to":10.7,"cam":1},…],"duration":30.0,"cams":2,"step":0.1,
  "levels":[[…],[…]],"stats":{"tracks":[{"speak_db","floor_db"}],"shots":6,"screen_time":[14.7,15.3],…}}`
  `cam` = chỉ số đầu vào (0..2) hoặc `"both"` (khi `--both`). `levels` 0..1 mỗi 0,1 s để vẽ sóng.
- Chống đổi góc liên tục: mỗi đoạn ≥ `--min-shot` (1,2 s), người mới phải to hơn ≥ 4 dB trong ≥ 0,5 s, im lặng giữ góc.
- Thời gian: 0,1 s cho 2 track × 30 s (RMS bằng numpy; bản gốc pure-Python).
- Test (không có clip multicam thật → tạo từ giọng mẫu): 2 cam đổi người mỗi 5 s → cắt ở 5,7/10,7/15,0/20,4/25,1 s
  (đúng người, cắt vào đầu câu đầu tiên của người mới); 3 cam đổi mỗi 0,7 s → 16 đoạn, đoạn ngắn nhất đúng 1,2 s.
- Giới hạn: cần mỗi camera thu tiếng riêng (mic gần người đó). Một mic chung cho cả phòng thì không phân biệt được ai nói.
  Các file phải cùng mốc bắt đầu (lệch thì đo tay rồi `--offsets`).

## 5. lam_sach_giong.py — làm sạch giọng offline (từ voice_clean.py)
```
.venv/bin/python lam_sach_giong.py <vào: audio|video> <ra.wav> [--muc 1|2|3] [--lufs -14] [--ss s --t s] [--json '{"denoise":20}']
```
- Ra: WAV 48 kHz stereo, cùng độ dài/thời điểm với đầu vào, -14 LUFS (đo trên stereo), true peak ≤ -1,5 dBTP.
- **Mặc định `--muc 3`** (chốt 10/11 theo phép chấm rõ lời bằng whisper bên dưới). Thời gian ~2–3 s cho 30 s âm thanh.
- **Đã sửa 3 lỗi của bản gốc** (phát hiện khi đo):
  1. `afftdn nf=-50` cố định → trên ffmpeg 8.1 bộ khử ồn gần như không làm gì với ồn thật (-20..-40 dBFS). Nay tự đo mức ồn ở
     0,6 s yên nhất rồi đặt `nf = ồn + 8 dB` (ffmpeg chỉ cho tới -20). `tn=1` bỏ mặc định (đo thấy làm mất tác dụng khử).
  2. `loudnorm` 1 lượt đặt độ lợi theo 3 s đầu → file mở đầu bằng khoảng lặng bị kéo ồn nền lên ~+25 dB ở 2–3 s đầu.
     Nay chuẩn hoá 2 lượt (đo cả file rồi chỉnh tuyến tính). Bản gốc còn ra -13 LUFS thay vì -16 vì đo mono rồi nhân đôi kênh.
  3. Ồn to sát giọng (SNR ~6 dB) mà khử sâu (18–28 dB) thì gọt mất cả giọng — whisper chép ra rỗng/bịa. Nay giới hạn mức khử
     = SNR ước lượng − 6 dB (tối thiểu 6). Ghi đè `--json '{"denoise":N}'` thì bỏ giới hạn này.

### Chấm độ RÕ LỜI bằng whisper (thay cho tai người) — `test/cham_ro_loi.py`, ~8 phút
whisper-cli large-v3-turbo-q5_0, `-l vi`, KHÔNG VAD (VAD silero cắt mất cả đoạn giọng có ồn → kết quả vô nghĩa).
2 nguồn giọng (`sample/video-goc.mov` 30 s giọng thật; `~/Downloads/loi_thoai/test_my_pham_31_10.wav` 45 s giọng đọc có nhạc nền)
× 3 loại ồn × 3 hạt ồn cố định = 18 bản cho mỗi chuỗi. Lời chuẩn = whisper chép bản SẠCH trước khi trộn ồn. "Sập" = WER ≥ 90%
(whisper không nhận ra tiếng nói, chép rỗng hoặc bịa "Hãy subscribe…"):

| loại ồn | bản ồn (không lọc) | chuỗi Video Kit hiện tại | muc1 | muc2 | muc3 |
|---|---|---|---|---|---|
| A quạt, SNR ~12 dB — WER TB | 5,0% | 5,6% | 5,2% | 4,8% | 4,9% |
| A+ quạt to, SNR ~6 dB — WER TB khi không sập / số lần sập | 25,9% / 0 | 22,4% / 1 | 26,5% / 1 | 34,1% / 2 | 25,6% / **0** |
| B xe + rè điện, SNR ~6 dB — WER TB / sập | 24,3% / 0 | 26,9% / 0 | 21,6% / 0 | 21,7% / 0 | 21,9% / 0 |
| **TẤT CẢ 18 bản — WER TB khi không sập / số lần sập** | 18,4% / 0 | 18,1% / 1 | **17,2%** / 1 | 18,5% / 2 | **17,5% / 0** |

Đọc kết quả: chênh WER giữa các mức chỉ ~1 điểm (trong sai số của whisper) — **khử ồn không làm lời rõ hơn đáng kể với máy**,
lợi ích chính là đoạn nghỉ sạch (dễ nghe). Khác biệt thật là **độ an toàn**: muc2 làm whisper "sập" 2/18 lần, muc1 và chuỗi
Video Kit 1/18, **muc3 0/18** với WER ngang tốt nhất và đoạn nghỉ sạch nhất → chọn **muc3 làm mặc định**.
(Trước khi thêm giới hạn mức khử ở mục 3, muc2/muc3 làm whisper sập ở hầu hết các bản ồn to — chính phép chấm này phát hiện ra lỗi.)

### Đo SNR/ồn đoạn lặng — `test/so_sanh_giong.py` (hạt ồn cố định, số đo sau cả 3 chỗ sửa)
| mẫu | chuỗi | ồn đoạn lặng dBFS | SNR đo dB | LUFS | méo LSD |
|---|---|---|---|---|---|
| A ồn hồng | trước xử lý | -26,3 | 11,7 | -14,8 | 29,3 |
| | Video Kit hiện tại | -19,8 | **5,9** | -15,0 | 25,8 |
| | muc1 / muc2 / muc3 | -29,4 / -39,4 / -40,2 | 15,7 / 25,6 / **26,3** | -13,9 | 25,9 / 24,8 / 25,2 |
| B ồn nâu + rè 50/150 Hz | trước xử lý | -19,9 | 6,2 | -15,2 | 27,9 |
| | Video Kit hiện tại | -14,8 | **1,4** | -14,2 | 23,7 |
| | muc1 / muc2 / muc3 | -18,0 / -17,1 / -17,4 | 5,1 / 4,0 / 4,4 | -14,0 | 26,8 / 27,8 / 28,4 |

Chuỗi Video Kit hiện tại không khử được ồn, còn kéo ồn lúc nghỉ lên (SNR tụt 11,7 → 5,9 và 6,2 → 1,4). muc3 sạch hơn Video Kit
14–20 dB ở ồn vừa (A), 3 dB ở ồn rất to (B — mức khử bị giới hạn để không gọt giọng). File đã sạch (`video-goc.mov`) → nf tự
đặt -67,5, SNR ước lượng 67 dB, gần như không đụng giọng. **Đề xuất Video Kit gọi `lam_sach_giong.py` (mặc định muc3) thay chuỗi cũ.**
- Giới hạn: whisper chỉ thay tai người một phần — mức 3 có gate/de-esser mạnh, có thể nghe hơi "khô"; nếu Sếp nghe thấy ù/nước
  thì dùng `--muc 1` (WER ngang, ít xử lý nhất). Không khử được tiếng người nói nền hay nhạc nền (nhạc nền bị coi là ồn).
  File nghe thử: `test-out/ro-loi/n0-*-h11.*.wav`.

## 6. nhip.py — dò nhịp nhạc (từ beats.py)
```
.venv/bin/python nhip.py <file nhạc> <ra.json> [--start 0] [--dur s] [--bpm-min 60] [--bpm-max 190] [--bpm 128] [--levels] [--fps 30]
.venv/bin/python nhip.py --test
```
- Ra: `{"bpm":124.0,"beats":[0.209,0.697,…],"downbeats":[0.209,2.148,…],"dur":95.3}` (giây tính từ --start);
  `--levels` thêm `"levels":[0..1 mỗi khung],"fps":30`.
- Thời gian: ~0,2 s/bài (40 s nhạc ≈ 0,25 s).
- `--test` trên 33 bài có BPM biết trước (30 bài vendor + 3 bài `assets/music` của Video Kit): **28/33 đúng ±3%, 32/33 kể cả
  gấp đôi/nửa** (3 bài Video Kit đúng cả 3). Kết quả: `test-out/nhip-test.txt`.
- Giới hạn: nhạc chậm < 80 BPM hay bị ra gấp đôi (sad 70→140, cinematic 80→160), trap 140 ra 70; nhạc nền ambient không trống
  sai (60→85). Biết BPM thì truyền `--bpm`. Phách mạnh giả định nhịp 4/4.

## 7. bam_mat.py — bám mặt (từ face_track.py)
```
.venv/bin/python bam_mat.py <video|thư mục khung> <ra.json> [--fps 5] [--src-fps 30] [--from s] [--to s] [--tau 0.45]
```
- Ra: `{"w":674,"h":1198,"fps":5,"found":1.0,"cuts":[6.0],"keys":[{"t":0.0,"ox":48.2,"oy":31.5,"fs":14.1},…]}`
  **ox/oy = tâm mặt theo % khung nguồn (0..100)**, fs = chiều cao mặt %. Ở chỗ cắt cảnh có thêm key `t-0,001` giữ khung cũ
  (nhảy thẳng, không lia). Khác `faces.json` của Video Kit (hộp pixel 1080×1920 từng khung, tất cả mặt): đây là 1 đường camera đã làm mượt.
- Thời gian: 30 s video ≈ 2,5 s (5 mẫu/s, YuNet ONNX CPU).
- Test: video-goc.mov 100% thấy mặt; family-mf-0015 100%; clip ghép 2 cảnh → bắt đúng cắt ở 6,0 s. Ảnh: `test-out/bam-mat-xem.jpg`.
- Giới hạn: nhiều người thì bám **mặt to nhất** (không phải người đang nói — kết hợp multicam/lời thoại nếu cần). Mặt quay nghiêng
  quá/che khuất thì YuNet mất → nội suy/giữ.

## Vòng phản hồi (bắt buộc theo luật máy)
- **Làm:** mỗi lượt 1 dòng `nhat-ky.jsonl` (id, công cụ, đầu vào/ra, tham số, bài đã áp, thời gian).
- **Đo:** số đo tự động mỗi lượt (khung trống/độ nháy mặt nạ, % thấy mặt, độ lệch phách, số đoạn, ồn nền trước/sau…) + người chấm
  `danh_gia.py <id|cuoi> dung|nham "góp ý"` (id in ra cuối mỗi lệnh).
- **Lưu bài:** `danh_gia.py hoc` → `hoc/bai-hoc.json` (id, nguồn, ngày, bật/tắt, số lần). Chỉ học từ lượt "nham"; góp ý chứa
  `--tham-so giá-trị` (vd "viền mỏng --vien 24") thành mặc định mới. Gộp trùng, ≤30 bài/công cụ, sao lưu sổ, chặn xoá >½.
  Xem/sửa: `danh_gia.py so`, `danh_gia.py tat|bat <id bài>`.
- **Nạp:** mỗi công cụ đọc bài đang bật khi chạy, áp tham số cho đối số người dùng không tự đặt, in `[vòng học] … đã áp N bài`.
- **Bằng chứng:** `danh_gia.py tinh-trang` (lượt gần đây, bài đã áp, lần học cuối). 2 lượt liền số đo xấu → `hoc/canh-bao.json`
  (người điều phối nên đọc file này và báo Sếp khi nối vào vk).

## File
`_chung.py` (đường dẫn, probe, nhật ký, bài học) · 7 công cụ · `danh_gia.py` · `test/chay-het.sh` · `test/so_sanh_giong.py` · `test/cham_ro_loi.py` ·
`requirements.txt` · `models/` · `test-out/` (kết quả thử, xoá được).
