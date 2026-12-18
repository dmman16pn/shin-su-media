<!-- Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — references/pack-*.md, engine/packs/*.js -->
# Khối hiệu ứng AVS cho Video Kit (`src/avs/`)

Ý tưởng/thiết kế chuyển từ AI Video Studio (`vendor/ai-video-studio`, MIT). Chỉ là file mới, chưa nối vào `src/Video.tsx`.

## Nối vào Video Kit (người điều phối làm)
```ts
import { AVS_REGISTRY, AVS_NEED_ZOOM } from "./avs";
const REGISTRY = { ...REGISTRY_CŨ, ...AVS_REGISTRY };
// trong useMemo của Video: khối AVS_NEED_ZOOM[type] cần biết video chính để người tách nền khớp đúng chỗ:
//   { ...l, __zooms: l.zooms ?? mv?.zooms ?? [], videoFrom: l.videoFrom ?? mv?.from ?? 0, videoStart: l.videoStart ?? mv?.start ?? 0 }
```
Mẫu hoàn chỉnh: `src/avs/VideoAvs.tsx` (bản sao Video.tsx + khối mới).

## Test
```bash
cd ~/apps/shin-su-media/automation
npx tsc --noEmit -p .
npx remotion still  src/avs/test-index.ts AvsTest out.png --frame 90 --props=projects/zz-avs-blocks/edit.json --public-dir=projects/zz-avs-blocks
npx remotion render src/avs/test-index.ts AvsTest out.mp4 --props=projects/zz-avs-blocks/edit.json --public-dir=projects/zz-avs-blocks --scale=0.5
```
`edit.json` (dọc, đủ khối), `edit2.json` (biến thể: popOut phone/circle, splitPro stack/pip/focus, bgSwap chroma, behindText sharp…), `edit3.json` (ngang 1920×1080).

## Ảnh tách người (cutout) — dùng chung cho behindText / popOut / bgSwap / magazine
Thư mục trong dự án, ảnh `00000.png, 00001.png…` RGBA **cùng tỉ lệ với video** (có thể nhỏ hơn, vd 540×960 — tự phủ cover).
Props chung: `cutout` (thư mục), `cutFps` (ảnh/giây, mặc định 30), `cutFrom` (giây timeline ứng với 00000.png), `cutCount` (tổng số ảnh — nên có),
`sharp` (true = dùng cutout làm MẶT NẠ cho chính `main.mp4` → người nét như video gốc; mặc định vẽ ảnh cutout), `cutExt`, `cutDigits`.
Cutout 10 fps đủ cho người ngồi yên; người cử động nhanh nên 30 fps (đỡ lệch viền).

## Bảng type → component → props
Thời gian trong props (`beats`, `clicks.t`, `keys.t`, `times`) là **giây tuyệt đối trên timeline**. Vị trí px theo khung thiết kế 1080×1920 (tự co theo khung thật).

| type | component (file) | props chính |
|---|---|---|
| `sticker` | StickerBlock (Sticker.tsx) | `src` PNG trong suốt, `x,y` (TÂM, px), `w` (420), `rot` (-6), `anim` pop\|drop\|spin, `outline` (10, viền trắng), `shadow`, `wiggle` (1), `float` (true), `delay` |
| `behindText` | BehindTextBlock (BehindText.tsx) | `text` (tự ngắt dòng cho chữ to nhất, `\n` ép dòng), cutout…, `style` solid\|gradient\|outline, `color`, `color2`, `size` (340 tối đa), `top` (số px; bỏ trống = tự đặt theo mặt: đầu che ~1/4 dưới chữ), `dimBg`, `stagger` |
| `popOut` | PopOutBlock (PopOut.tsx) | cutout…, `frame` card\|phone\|circle, `title`, `sub`, `scale` (.8), `cardTop` (bỏ trống = mép trên đi ngang mặt), `cardW`, `cardH`, `bg` (CSS; mặc định video mờ), `video` ("main.mp4"), `keepFull` |
| `bgSwap` | BgSwapBlock (BgSwap.tsx) | cutout… HOẶC `chroma` "#00FF00"/"#0000FF" + `src` video phông xanh + `srcStart`, `keyStrength` (2.4), `despill`; `bg` ảnh\|video\|CSS\|ocean\|sunset\|purple\|pink\|mint\|studio, `blurBg`, `dimBg`, `kb` (.08), `personScale`, `personX/Y`, `outline`, `rim`, `shadow`, `fadeIn` |
| `cursor` | CursorBlock (Cursor.tsx) | `clicks:[{t,x,y}]`, `keys:[{t,x,y,dur}]` (0..1; bỏ trống = tới click sớm `lead` .35 s), `area:{x,y,w,h}` px nếu màn hình chỉ chiếm 1 phần khung, `size` (2.6), `style` mac\|dot, `color`, `ring` (64), `hideIdle` |
| `photoBeat` | PhotoBeatBlock (PhotoBeat.tsx) | `photos[]`, `beats[]` (hoặc `bpm`), `title` (`*từ*` tô màu) → intro 4 phách, `sub`, `tag`, `introBeats` (4), `style` slide\|collage\|mix, `every` (1), `trans` mix\|zoom\|slide\|flash\|glitch, `labels[]`, `words[]` (chữ theo phách), `counter`, `progress`, `accent` |
| `beforeAfterSteps` | BeforeAfterStepsBlock (BeforeAfterSteps.tsx) | `steps:[{src,label?,start?}]` (ảnh/video), `mode` wipe\|slide, `frame` full\|card, `title` (card), `times[]` (n−1 mốc đổi bước), `trans` (.6), `sparkles`, `color/color2` |
| `topTitle` | TopTitleBlock (TopN.tsx) | `count` (5), `title`, `sub`, `kicker` ("TOP"), `color` |
| `topItem` | TopItemBlock (TopN.tsx) | `rank`, `name`, `reason` (`*từ*`), `image` hoặc `emoji`, `price`, `score`, `max`, `kicker`, `hold` (1.15), `corner` tl\|tr, `noNumber`, `color` (mặc định màu theo hạng) |
| `qa` | QaBlock (Qa.tsx) | `q` (`\|từ\|` tô hồng), `a` chuỗi hoặc mảng (`*từ*` gạch dạ vàng), `label`, `answerLabel`, `num`, `total`, `cps` (30), `answerAt`, `stagger`, `top`, `variant` card\|full |
| `newsTicker` | NewsTickerBlock (NewsTicker.tsx) | `items[]`, `label` ("TIN NÓNG"), `channel` ("TIN TỨC 24H" → ô "TT"+"24H"), `logo`, `speed` (160 px/s), `bottom`, `h`, `breaking` (dải TIN NÓNG trên + dòng tin), `breakingSub`, `breakingTop`, `live` ("TRỰC TIẾP"/false), `clock` ("20:15:00", chạy theo t) |
| `magazine` | MagazineBlock (Magazine.tsx) | `masthead`, `issue`, `headlines[]` ("Tít\|dòng phụ"), `cover` (`*từ*`), `coverSub`, `price`, `barcode`, `color`, `ink`, `frame`, `tint`, cutout… (người đứng trước tên tạp chí) |
| `cinemaBars` | CinemaBarsBlock (CinemaBars.tsx) | `kicker` ("CHƯƠNG I"), `title`, `sub`, `titleAt` (.3), `titleDur` (2.6), `place`, `time`, `ratio` (2.35 ngang), `top/bottom` (dọc 225/435), `intro`, `outro`, `grain`, `vignette`, `grade` teal\|warm\|bw\|none, `wash` |
| `glowTitle` | GlowTitleBlock (GlowTitle.tsx) | `big`, `small`, `layout` right\|below (tự chọn), `top`, `size`, `smallSize`, `color`, `color2`, `halo`, `flare`, `align` |
| `neonTitle` | NeonTitleBlock (GlowTitle.tsx) | `text` (`\n`, `*từ*` màu 2), `top`, `size`, `color/glow`, `color2/glow2`, `typeOn`, `typeDur`, `flicker`, `bg` |
| `splitPro` | SplitProBlock (SplitPro.tsx) | `mode` stack\|side\|pip\|compare\|focus, `b` (ảnh/video/màu), `a` ("main.mp4" = người nói), `labelA`, `labelB`, `ratio`, `speakerPos` bottom\|top\|left\|right, `corner`, `pipSize`, `shape` round\|circle, `keys:[{t,v}]` (focus), `vs`, `color`, `colorA/B`, `audio` a\|b\|none, `startA/B`, `gap`, `keep`, `filterA/B` |

## Ví dụ JSON
```json
{"type":"sticker","from":3,"to":6,"src":"serum.png","x":860,"y":1250,"w":360,"anim":"drop"}
{"type":"behindText","from":2.6,"to":5.2,"text":"GIA ĐÌNH","style":"gradient","cutout":"cutouts/main","cutFps":10,"cutFrom":0,"cutCount":157,"sharp":true}
{"type":"popOut","from":0,"to":2.6,"frame":"card","title":"BÉ DÂU CHỌN AI?","cutout":"cutouts/main","cutFps":10,"cutFrom":0,"cutCount":157}
{"type":"bgSwap","from":5,"to":8,"bg":"gs_bg_city.jpg","blurBg":6,"cutout":"cutouts/main","cutFps":10,"cutFrom":0,"cutCount":157}
{"type":"bgSwap","from":0,"to":5,"chroma":"#00FF00","src":"green.mp4","bg":"sunset"}
{"type":"cursor","from":0,"to":4,"clicks":[{"t":0.8,"x":0.3,"y":0.5},{"t":2.0,"x":0.7,"y":0.62}]}
{"type":"photoBeat","from":0,"to":6,"photos":["a.jpg","b.jpg","c.jpg"],"beats":[0,0.47,0.94,1.41,1.88,2.35],"title":"Nhà *mơ ước*","style":"mix","labels":["Phòng ngủ","Bếp"]}
{"type":"beforeAfterSteps","from":0,"to":4,"steps":[{"src":"truoc.jpg"},{"src":"b2.jpg"},{"src":"sau.jpg","label":"SAU 30 NGÀY"}],"mode":"wipe","frame":"card","title":"Cải tạo phòng khách"}
{"type":"topTitle","from":0,"to":2.5,"count":5,"title":"Điểm đến Việt Nam"}
{"type":"topItem","from":2.5,"to":6,"rank":3,"name":"Phố cổ Hội An","reason":"Đèn lồng *lung linh*","image":"hoian.jpg","score":9.1,"price":"Từ 1,2 triệu"}
{"type":"qa","from":0,"to":4,"q":"Vì sao bé |thích| bố hơn mẹ?","a":["Bố hay chơi *trò chơi*","Mẹ hay bắt ngủ trưa"],"num":3,"total":10}
{"type":"newsTicker","from":0,"to":5,"items":["Tin 1","Tin 2"],"channel":"TIN TỨC 24H","breaking":"Bé Dâu chọn bố","clock":"20:15:00"}
{"type":"magazine","from":0,"to":3,"masthead":"FAMILY","issue":"Số 11 · 11/2026","headlines":["Bé Dâu|lém lỉnh nhất nhà"],"cover":"Nhà là nơi *hạnh phúc*","cutout":"cutouts/main","cutFps":10,"cutCount":157}
{"type":"cinemaBars","from":0,"to":4,"kicker":"CHƯƠNG I","title":"Ngày bình yên","place":"Long Xuyên","time":"Chủ nhật, 10:24"}
{"type":"glowTitle","from":0,"to":3,"big":"ChatGPT","small":"làm video 5 phút"}
{"type":"neonTitle","from":0,"to":3,"text":"SALE *50%*\nhôm nay thôi"}
{"type":"splitPro","from":0,"to":4,"mode":"compare","b":"kitchen.jpg","labelA":"Ở nhà","labelB":"Bếp mới"}
```

## So với khối cũ
- `beforeAfterSteps` vs `beforeAfter`: nhiều bước (không chỉ 2), gạt chéo có vạch sáng / trượt đẩy, thanh tiến trình bước, chip TRƯỚC/SAU, loé + lấp lánh khi lộ kết quả, dạng thẻ có tiêu đề.
- `splitPro` vs `split`: người nói thu nhỏ từ toàn khung vào ô rồi phóng ngược (nối liền), giữ mặt trong ô theo faces.json, đường chia phát sáng, chip kính mờ, VS, pip góc tròn/elip, focus đổi tỉ lệ theo `keys`. `split` cũ vẫn giữ cho 2 clip độc lập.

## Giới hạn đã biết
- Chưa có Playfair/Anton/Inter: dùng Georgia/Didot (serif, sẵn trong macOS) và Oswald (số). Emoji màu tuỳ font máy render.
- `chroma` trong Remotion là khoá tuyến tính (feColorMatrix) — tốt với phông xanh đều màu; viền tóc/ám xanh khó → tách bằng ffmpeg `chromakey,despill` ra PNG rồi dùng như cutout (lệnh ở đầu BgSwap.tsx).
- Mặt (faces.json) theo khung gốc, chưa tính zoom video; vị trí tự động có thể lệch khi video phóng mạnh.
