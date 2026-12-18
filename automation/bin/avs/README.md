# bin/avs — mô-đun chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm)

Node ESM, không thêm npm. Chỉ file mới; **chưa nối vào `bin/vk.mjs`** — người điều phối nối theo mục "Cách nối" dưới mỗi mô-đun.
Test: `node --test bin/avs/test/*.test.mjs` (≈ 2 s; Node 26 không nhận đối số thư mục `bin/avs/test/`). Thêm `VK_TEST_DUNG=1` để chạy cả phép dựng thật của kiem-template (~20 s).

| Mô-đun | Việc | # |
|---|---|---|
| `ngat-dong.mjs` | ngắt trang phụ đề không cắt đôi từ ghép | #11 |
| `kiem-template.mjs` | dựng mọi tuyến trên 1 dự án thật, đo lỗi bằng ảnh | #13 |
| `xuat-kem.mjs` | out.srt + cover.jpg + (tuỳ chọn) dang.json | #17 |
| `thong-bao.mjs` | báo trên Mac (Notification Center) | #18 |
| `hoc-chinh-tay.mjs` | học từ chỉnh sửa tay → đề xuất bài học | #16 |
| `style-notes.mjs` + `docs/style-bible/` | ghi chú style cho prompt AI đạo diễn | #14 |

---

## 1. ngat-dong.mjs (#11) — từ `scripts/captions.py`
- `ngatDong(words, {min=3, max=6, target, maxChars, maxDur=1.6, hardGap=0.6, compounds, compoundCost=9}) → number[]`
  — `words = [{w,s,e}]`; trả **đúng định dạng `captions.pages`** (số chữ mỗi trang, tổng = `words.length`, CaptionsBlock cắt `words.slice`).
  Quy hoạch động cho cả đoạn: ngắt cứng ở dấu `.!?…` và khoảng lặng > 0,6 s (như `sentences()`), ngắt mềm ưu tiên dấu phẩy/chữ hoa/từ mở mệnh đề,
  phạt nặng cắt giữa từ ghép (`COMPOUNDS` = danh sách gốc + bổ sung gia đình/bán hàng), phạt trang kết bằng hư từ, `maxChars` là trần cứng.
- `pagesForSmart(sents, per, maxChars) → number[]` — **thay thẳng `pagesFor`** (cùng đầu vào/đầu ra).
- `doNgat(words, pages, {maxChars}) → {catTuGhep, ketHuTu, le1Chu, quaDai, viDu…}` — đo chất lượng.

**Cách nối** (`bin/vk.mjs`): `import { pagesForSmart } from "./avs/ngat-dong.mjs";` rồi ở 5 chỗ đang gọi `pagesFor(` — buildRecipe (`$captions`, ~dòng 615),
applyLessons (~1351), `append` (~1767), `srt` (~1807), `relisten` (~1833) — đổi thành `pagesForSmart(` (giữ nguyên đối số).
Gặp từ ghép bị cắt thì thêm vào `COMPOUNDS_THEM`.

**Kết quả test** (lời thật 28 dự án, 1166 chữ): cắt đôi từ ghép **8 → 0**, trang kết bằng hư từ 8 → 3, trang lẻ 1 chữ 74 → 45, không trang nào vượt maxChars.
3 dự án bị cắt nhiều nhất: family-mf-0032 3 → 0 ("dễ | thương" ×3), family-mf-0036 2 → 0, family-mf-0021 1 → 0 ("điện | thoại").

## 2. kiem-template.mjs (#13)
```
node bin/avs/kiem-template.mjs [--du-an family-mf-0046] [--tuyen meo,family] [--nhanh] [--giu] [--out <dir>]
```
- Chép dự án (APFS clone `cp -c`) vào thư mục tạm → `VK_PROJECTS=<tạm> node bin/vk.mjs tuyen <bản sao> <tuyến>` → `vk still` tại 8 thời điểm (`--nhanh`: 3)
  hai lần: bản đủ lớp và bản **chỉ lớp video** → "nét mới" = lớp chữ/đồ hoạ (lớp làm tối, lightLeak, chuyển cảnh mờ không bị tính là chữ).
- Phát hiện: lỗi dựng (vk tuyen/still lỗi), khung đen/trống/cháy, chữ ngoài vùng an toàn (top 220, đáy 380, trái 30; lề phải 140 chỉ tính trong dải cột nút y 640–1740),
  chữ đè mặt (faces.json + zoom lớp video). Lấn > 30 px = lỗi, ít hơn = cảnh báo. Điểm = 100 − 25 (lỗi dựng) − 8×lỗi − 2×cảnh báo.
- Ra: `logs/kiem-template/<ngày>/report.json` (+ `report-HHMM.json`), `<tuyến>.jpg` (khung ghép ngang: vạch vàng = vùng an toàn, xanh = mặt, đỏ = lỗi, cam = cảnh báo),
  `logs/kiem-template/lich-su.jsonl` (mỗi lần × mỗi tuyến 1 dòng điểm — xem tuyến tốt lên/xấu đi).
- Hàm thuần (test được): `chonThoiDiem`, `timKhoiPhu`, `kiemVungAnToan`, `matTaiThoiDiem`, `kiemDeMat`, `kiemKhungDen`, `chamDiem`; chạy: `kiemTemplate(o)`, `kiemMotTuyen(o)`.

**Cách nối**: không cần nối vào luồng dựng. Chạy tay sau khi sửa `presets/*.json` / `src/blocks*.tsx`, hoặc cron đêm `node bin/avs/kiem-template.mjs --nhanh`
→ tuyến điểm < 90 thì `baoLoi()` (thong-bao.mjs) / báo Sếp. Không đụng dự án gốc, không reload pm2.

**Kết quả chạy thật**: xem mục "Kết quả kiểm" cuối file.

## 3. xuat-kem.mjs (#17)
```
node bin/avs/xuat-kem.mjs <dự án> [--dang] [--chi-hien] [--video out.mp4] [--out dir] [--khong-srt] [--khong-bia]
```
- `cumPhuDe(rec, {chiHien}) → [{start,end,text}]`, `taoSrt(cues)` → **out.srt**: giờ tuyệt đối trên video đã dựng (chính là `words.s/e` của edit.json),
  cụm theo `captions.pages` (trang > 8 chữ tự chia lại), hết cụm = đầu cụm sau hoặc chữ cuối + 0,6 s (như màn hình). Mặc định lấy hết lời; `--chi-hien` chỉ trong `from/to` lớp phụ đề.
- `chonKhungBia(video, {faces, rec})` → **cover.jpg** 1080×1920 (q 2): chấm 5 khung/s trong 0,15–3 s: 50 % độ nét (phương sai Laplacian) + 40 % mặt to nhất
  (phần còn trong khung, zoom tính theo lớp video) + 10 % số mặt, tối/cháy ×0,6; điểm < 0,45 thì quét cả video. Bằng chứng: **cover.json** (giây, điểm, mọi ứng viên).
- `taoDang(dir)` (`--dang`) → **dang.json** `{at, project, tuyen, cost, platforms:{tiktok,facebook,youtube:{title,caption,hashtags,first_comment}}}`:
  `claude -p --allowedTools Read` (model `VK_DANG_MODEL` hoặc `AI_MODEL` của hoc.mjs, env `claudeEnv`), đầu vào loi-thoai.txt + chữ trên màn hình; cấm bịa giá/số liệu/cam kết.
- `xuatKem(dir, o) → {srt, soCum, cover, bia, dang, canhBao[]}` — cảnh báo nếu out.mp4 dài khác edit.json > 0,35 s (edit.json sửa sau khi dựng → giờ SRT có thể lệch).

**Cách nối** (`bin/vk.mjs`, hàm `render`, ngay trước dòng `if (!o.draft && !PUBLIC && CONFIG.drive?.enabled …) upload(name);` ~dòng 1137 — tức là chỉ khi đã đạt review):
`const { xuatKem } = await import("./avs/xuat-kem.mjs"); const k = await xuatKem(dir, { dang: !!o.dang }); k.canhBao.forEach((x) => log("⚠ " + x));`
(`render` đang là hàm đồng bộ → hoặc gọi qua `spawnSync(process.execPath, ["bin/avs/xuat-kem.mjs", dir, ...(o.dang ? ["--dang"] : [])])`).
Muốn đẩy kèm lên Drive thì `upload()` thêm `out.srt`, `cover.jpg`, `dang.json`.

**Kết quả test** family-mf-0046: 17 cụm SRT đủ 49/49 chữ, cụm đầu đúng giờ chữ đầu (0,29 s); bìa t = 2,65 s điểm 0,86 (trong 0–3 s), 1080×1920;
`--dang` thật: 9 s, 0,069 USD, đủ 3 nền tảng, không bịa giá.

## 4. thong-bao.mjs (#18) — từ `scripts/notify.mjs`
- `thongBao(title, msg, {loi, sound}) → Promise<boolean>`, `baoXong(...)`, `baoLoi(...)` — osascript `display notification`, timeout 5 s, **không bao giờ throw/reject**.
  Tắt: `VK_NO_NOTIFY=1`. CLI: `node bin/avs/thong-bao.mjs "<tiêu đề>" "<nội dung>" [--loi] [--im]`.

**Cách nối**: cuối `render()` sau khi dựng/đạt review: `baoXong(name, \`${(fs.statSync(out).size/1e6).toFixed(1)} MB\`)`;
nhánh "CHƯA ĐẠT review" và `die()` trong lệnh `new`/`render`: `baoLoi(name, lý do)`. (Là Promise — không cần await.)

## 5. hoc-chinh-tay.mjs (#16) — từ `scripts/profile.mjs` "Học từ chỉnh sửa"
- `soSanhEdit(truoc, sau) → [{kieu, lop, truong, truoc, sau, huong, msg}]` — kiểu: `doi_co`, `doi_vi_tri`, `doi_thoi_gian`, `tat_lop`/`xoa_lop`/`bat_lop`/`them_lop`,
  `doi_nhac`, `doi_am_luong`, `doi_mau`, `doi_zoom`, `sua_chu` (hook/tiêu đề/CTA…), `sua_chu_phu_de` (cặp chữ sai→đúng), `doi_tu_khoa`, `doi_ngat_trang`, `doi_kieu`, `doi_theme`, `doi_thoi_luong`.
  Bỏ qua khoá máy tự ghi (`gate*`, `matSang`, `chongChay`, `prep`…), lệch nhỏ (< 4 px, < 0,15 s).
- `chonBanGoc(dir)` — ưu tiên `.edit.may-dung.json` → `.edit.prev.json` khác `.edit.truoc-bai-hoc.json` (= người lưu qua UI, nguồn `nguoi_luu_ui`) → `.edit.truoc-bai-hoc.json` (nguồn `ai_ap_bai_hoc`).
- `ghiChinhTay(dir, {hocDir})` → nối 1 dòng `{at, project, tuyen, nguon, banGoc, hash, thay_doi}` vào `hoc/chinh-tay.jsonl` (trùng hash thì bỏ; đọc thì lấy bản mới nhất mỗi dự án).
- `deXuatBaiHoc(docChinhTay(hocDir), {nguong=3, caMay=false, toiDa=10}) → [{text, tuyen, kieu, chuKy, so_du_an, bang_chung:[dự án…]}]`
  — cùng kiểu thay đổi ở ≥ 3 dự án khác nhau (theo tuyến; `"*"` nếu trải ≥ 2 tuyến). **Mặc định chỉ tính bản ghi chắc chắn là người sửa.** KHÔNG ghi `bai-hoc.json`.
- CLI: `node bin/avs/hoc-chinh-tay.mjs ghi <dự án…|--tat-ca>` · `node bin/avs/hoc-chinh-tay.mjs de-xuat [--ca-may]`.

**Cách nối**:
1. `vk.mjs` lệnh `new`, ngay sau `applyLessons(dir, recipe)` (~dòng 1670): `fs.copyFileSync(path.join(dir,"edit.json"), path.join(dir,".edit.may-dung.json"))`
   → mốc "máy giao" chuẩn (hiện 28/28 dự án có `.edit.prev.json` = `.edit.truoc-bai-hoc.json` nên chưa tách được AI tự sửa với người sửa).
2. `ui/server.mjs` sau `PUT edit` (và/hoặc đầu `render()`): `ghiChinhTay(d)`.
3. Học đêm (`bin/hoc.mjs`): `deXuatBaiHoc(docChinhTay(HOC_DIR))` → đưa từng đề xuất qua `mergeLearn` (gộp trùng, giới hạn `MAX_THEO_TUYEN`, sao lưu sổ) với `from: bang_chung`.

**Kết quả test thật** (28 dự án): 28 bản ghi, TB 19 thay đổi/dự án, nguồn đều `ai_ap_bai_hoc` → đề xuất chỉ-người = 0 (đúng);
tính cả AI = 10 đề xuất (vd hook.size ≈ 72, cta.top 640 → 284, tắt emoji payoff, thêm từ khoá nổi phụ đề) — chính là các bài học AI đang áp lại mỗi video.

## 6. style-notes.mjs + docs/style-bible/ (#14)
- `docs/style-bible/hype-cam.md`, `bubble.md`, `slate.md` (+ `README.md`): tóm tắt tiếng Việt, số đo đã đổi sang 1080×1920 (cỡ chữ, vị trí, màu, nhịp, chuyển động, SFX, LUFS).
- `styleNotes(ten|null) → string ≤ 1500` — đọc mục "## Tóm tắt cho AI đạo diễn" của file style (hype-cam 1150, bubble 1182, slate 1096 ký tự); `null` → danh sách style; tên lạ → `""`.
  Dài quá thì rút gọn theo câu và ghi rõ "(rút gọn…)", không cắt âm thầm. `STYLES`, `listStyles()`.

**Cách nối**: `bin/daodien.mjs` `askDirector` / `askTalkingDirector` đang ghép `[SYSTEM, editorOS(), lessons]` → thêm `styleNotes(preset.options?.style ?? null)`
(hoặc truyền từ `vk.mjs` ~dòng 1448/1530/1890 cùng chỗ `lessons:`). Muốn dùng: thêm `"style": "hype-cam"` vào `options` của tuyến.

## Vòng phản hồi
- kiem-template: **Làm** dựng mọi tuyến → **Đo** điểm/lỗi bằng ảnh → **Lưu** `lich-su.jsonl` + contact sheet → **Nạp**: sửa tuyến điểm thấp, lần sau so điểm → **Bằng chứng** report + ảnh khoanh lỗi.
- hoc-chinh-tay: **Làm** máy dựng (`.edit.may-dung.json`) → **Đo** người sửa gì (`chinh-tay.jsonl`) → **Lưu** đề xuất ≥ 3 lần → **Nạp** qua `mergeLearn` vào `hoc/bai-hoc.json` → **Bằng chứng** `bang_chung` + `.bai-hoc-da-ap.json`.
- xuat-kem: `cover.json` lưu điểm từng ứng viên; `dang.json` lưu cost — chưa có số liệu view nên chưa học (cần nối số liệu đăng thật).

## Kết quả kiểm (10/11/2026, dự án mẫu family-mf-0046 — không có family-mf-0011-1080 trên máy)
Chạy đủ **26/26 tuyến**, 8 khung/tuyến, ~65 s/tuyến (`--nhanh` ~20 s): **0 lỗi dựng**, điểm TB 92, 5 tuyến có lỗi.
- `story` 10 điểm (11 lỗi), `tintuc` 26 điểm (9 lỗi): phụ đề kiểu `box` — nền đen của phụ đề trải tới x ≈ 1020–1035, lấn cột nút like/share
  (y ≈ 1250); tintuc thêm chip/khối ở y = 150 (< 220).
- `reviewcuahang` 92: hook y = 180. `baocao` 92: khối 0,3 s tới x = 990 trong dải cột nút. `flashsale` 92: hạt emoji ở đáy 15,3 s (giờ đã hạ thành cảnh báo vì khối nhỏ).
- Cảnh báo nhẹ: hook top 210 < 220 ở meo/nauan/podcast/podcastclip/tiktoknhanh/giaithich (vk render tự dời lên 240 khi dựng thật, nên chỉ là cảnh báo).
- Ảnh: `logs/kiem-template/2026-11-10/<tuyến>.jpg`, số liệu `report.json`.
