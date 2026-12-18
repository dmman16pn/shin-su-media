// AI ĐẠO DIỄN cho chế độ clip + lồng voice: xem hình từng clip + đọc lời ->
//  1) bỏ câu nói vấp / nói lại / lặp (giữ lần nói trọn nhất), 2) sửa chữ Whisper nghe sai,
//  3) chọn ĐÚNG clip + đúng giây đẹp cho từng câu, 4) gợi ý tiêu đề món, tem giá, emoji, từ khoá tô màu, hook.
// Sau đó dựng "bộ edit chuyên nghiệp": chuyển động mỗi cảnh, chuyển cảnh + whoosh khi đổi món, tem giá + ka-ching + zoom giật,
// tiêu đề nhảy chữ + pop, sticker emoji, hook + impact, cắt cảnh theo nhịp nhạc.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { claudeBin, claudeEnv, editorOS } from "./hoc.mjs";

const r2 = (n) => Math.round(n * 100) / 100;
const fold = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const KIT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

// gọi Claude CLI kèm ảnh (stream-json). Trả { text, cost } hoặc null
export function claudeVision(content, system, { model, isUser = false, timeout = 360e3 } = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "vk-dd-"));
  try {
    const r = spawnSync(claudeBin(), ["-p", "--model", model, "--tools", "", "--strict-mcp-config", "--disable-slash-commands", "--setting-sources", "", "--no-session-persistence",
      "--system-prompt", system, "--input-format", "stream-json", "--output-format", "stream-json", "--verbose"],
      { input: JSON.stringify({ type: "user", message: { role: "user", content } }) + "\n", encoding: "utf8", env: claudeEnv(isUser), cwd: tmp, timeout, maxBuffer: 1 << 26 });
    let res = null;
    for (const l of String(r.stdout || "").split("\n")) { try { const j = JSON.parse(l); if (j.type === "result") res = j; } catch {} }
    if (!res || res.is_error || !res.result) return null;
    return { text: String(res.result), cost: res.total_cost_usd ?? null };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// mốc khung hình đưa AI xem: 3–6 khung/clip tuỳ độ dài
const frameTimes = (dur) => { const n = Math.max(3, Math.min(6, Math.round(dur / 2.5))); return Array.from({ length: n }, (_, i) => r2(Math.min(dur - 0.1, Math.max(0.05, ((i + 0.5) / n) * dur)))); };

function sheetFor(file, dur, out) {
  const at = frameTimes(dur);
  const ins = at.flatMap((t) => ["-ss", String(t), "-i", file]);
  const fl = at.map((_, i) => `[${i}:v]scale=-2:300,setsar=1[f${i}]`).join(";") + ";" + at.map((_, i) => `[f${i}]`).join("") + `hstack=${at.length}`;
  spawnSync("ffmpeg", ["-v", "error", "-y", ...ins, "-filter_complex", fl, "-frames:v", "1", "-q:v", "6", out]);
  return fs.existsSync(out) ? at : null;
}

// Rút gọn bộ luật "MASTER SYSTEM PROMPT – AI SHORT VIDEO EDITOR" chủ kênh đưa (27/10/2026)
const SYSTEM = `Bạn là Senior Short-form Video Editor + Retention Specialist + Sound Designer dựng TikTok/Reels bán hàng tiếng Việt. Mục tiêu: người xem nghĩ "sao video này cuốn vậy?", không phải "video này nhiều hiệu ứng".
Mọi quyết định tối ưu ATTENTION × RETENTION × CLARITY × EMOTION × TRUST × CONVERSION. Ưu tiên: Story > Hook > Clarity > Retention > Emotion > Proof > Audio > Visual > Motion > Effects. Mọi cut, chữ, âm thanh phải có lý do; cái gì bỏ được mà video vẫn hay hơn thì bỏ (rule of subtraction). Clean – modern – premium – intentional, không rẻ tiền, không spam sticker/hiệu ứng.
HOOK 0–3s: không chào hỏi/lan man; mở bằng kết quả, giá, con số, lời hứa giá trị, câu gây tò mò; tắt tiếng vẫn hấp dẫn nhờ hình + chữ. Được phép đưa câu mạnh nhất lên đầu (result first) nếu câu mở đầu yếu, miễn không sai ý.
REMOVE DEAD TIME: bỏ ờ/à/ừm, nói vấp, lặp chữ do vấp, nói sai rồi nói lại (giữ lần cuối/trọn nhất), câu dở dang, câu lặp ý.
B-ROLL: nói gì cho thấy nấy, đúng ngữ cảnh. PACING: nhanh → vừa → nhanh → cao trào → payoff; liệt kê nhiều món thì cắt nhanh, câu giá/reveal cho đủ thời gian đọc.
TEXT: chỉ nhấn giá, con số, lợi ích, CTA; không nhấn tất cả. TRANSITION: chủ yếu hard cut; chuyển cảnh đặc biệt chỉ khi đổi chương/nhóm món/reveal. SFX đúng khoảnh khắc lớn, nghe đã nhưng không mệt. CTA rõ, không kết cụt.
Làm 3 vòng trong đầu (Story → Retention → Polish), tự chấm theo thang 100 của HỆ ĐIỀU HÀNH EDITOR (Hook 10, Story 10, Retention 15, Pacing 10, Composition 10, Color & Lighting 10, Audio & Music 10, Text 5, Motion 5, Proof 5, Emotion 5, CTA 5); dưới 90 phải tự sửa kế hoạch rồi mới trả. Chỉ trả lời đúng 1 JSON hợp lệ, không giải thích.`;

function taskText(sents, products, nClips, hints = []) {
  const list = sents.map((s, i) => `S${i} [${s.start.toFixed(1)}–${s.end.toFixed(1)}s, dài ${(s.end - s.start).toFixed(1)}s]: ${s.text}`).join("\n");
  const prod = products?.length ? `\n\nBẢNG SẢN PHẨM CHỦ TIỆM NHẬP (tên + giá CHUẨN, ưu tiên dùng):\n${products.map((p) => `- ${p.name}${p.price ? ` | giá ${p.price}` : ""}`).join("\n")}` : "";
  const hint = hints.length ? `\n\nMÁY PHÁT HIỆN NGHI VẤP (chữ lặp liền nhau / chữ đệm) — xem kỹ, vấp thật thì PHẢI đưa vào drop:\n${hints.map((h) => `- S${h.s}: "${h.text}"`).join("\n")}` : "";
  return `LỜI THOẠI LỒNG TIẾNG (đánh số câu):\n${list}${prod}${hint}

Trả về JSON dạng:
{
 "clips": {"1": "mô tả ngắn clip 1 (≤ 8 chữ, nói rõ món/cảnh, ghi 'XẤU' nếu mờ nặng/quay sàn/không rõ gì; ghi 'RUNG' nếu rung tay nhưng còn dùng được (máy sẽ chống rung); ghi 'ĐẸP' nếu là khung hình rất bắt mắt)", "...": "..."},
 "drop": [{"s": 12, "why": "nói lại"}, {"s": 5, "text": "chữ vấp cần bỏ", "why": "vấp"}],
 "fix": {"0": "câu 0 viết lại đúng chính tả", "...": "..."},
 "teaser": null,
 "hook": "DÒNG 1 ≤ 4 CHỮ", "hook2": "DÒNG 2 ≤ 6 CHỮ",
 "hookShots": [[3, 1.2], [9, 0.5], [11, 2], [5, 0.3]],
 "music": "vui | soi-dong | nhe-nhang",
 "thieu": ["món được nói tới nhưng KHÔNG có clip nào quay món đó"],
 "khung": {"8": [1.35, 0.5, 0.62]},
 "plan": [{"s": 0, "shots": [[3, 1.2], [7, 0.5, 1.4, 0.5, 0.62]], "khop": true, "title": "", "price": "", "emoji": "", "hot": [], "cta": ""}],
 "cham": {"hook": 0, "story": 0, "retention": 0, "clarity": 0, "visual": 0, "audio": 0, "color": 0, "text": 0, "emotion": 0, "proof": 0, "cta": 0, "tong": 0},
 "ghichu": "1 câu: điểm yếu còn lại (vd thiếu clip món nào)"
}

QUY TẮC:
1. drop — tight edit, mục tiêu video ≤ 55 giây: bỏ thêm các câu không thêm thông tin (lời đệm "nói tóm lại", trấn an chung chung, lặp lại ý đã nói) nếu bỏ đi video vẫn trọn ý. Editor thật cắt sạch: chữ lặp do vấp ("ta nói gì gì gì gì, cái gì cũng có" → bỏ "gì gì gì gì," ; "cái cái bàn" → bỏ 1 "cái"), chữ đệm ờ/à/ừm, nói sai rồi nói lại (GIỮ LẦN NÓI CUỐI/trọn nhất, bỏ các lần trước), câu nói dở, câu lặp ý. Bỏ cả câu: {"s": số}. Bỏ vài chữ: {"s": số, "text": "đúng nguyên văn các chữ LIỀN NHAU trong câu"}. Không bỏ câu có nội dung riêng (giá, tên món, ưu đãi, kêu gọi).
2. fix — sửa chữ máy nghe sai cho đúng tiếng Việt, đúng ý người nói ("giá gẻ"→"giá rẻ", "ký thúc xá"→"ký túc xá", "xe lại"→"share lại"), không thêm ý. Câu đã bị bỏ vài chữ thì viết câu SAU KHI bỏ. Giữ số tiền như người nói.
3. teaser — nếu câu mở đầu yếu (chào hỏi, dẫn dắt, chưa có giá/kết quả): chọn 1 câu ngắn ≤ 4 giây đắt nhất (giá sốc, kết quả) để PHÁT TRƯỚC làm hook: {"s": số}; câu đó vẫn giữ ở vị trí cũ. Câu mở đầu đã mạnh (gọi đúng đối tượng + lời hứa) thì null.
4. hook/hook2 — dòng 1 rồi dòng 2 theo ĐÚNG THỨ TỰ lời nói; PHẢI khớp với câu được nghe trong 3 giây đầu (câu teaser nếu có, không thì câu đầu): không ghi con số/giá mà giọng chưa nói. Muốn hook có giá → chọn teaser là câu nói giá đó VÀ có clip đúng món. Chữ to giữa màn hình 3 giây đầu: cụ thể, có con số/giá/lợi ích/đối tượng, gây tò mò, đúng sự thật trong lời (vd "2K8 VÀO KTX?" / "SẮM ĐỦ ĐỒ CHỈ TỪ 69K"). Không chung chung kiểu "REVIEW TIỆM".
5. hookShots — 4–6 cảnh ĐẸP NHẤT, khác món nhau (món bắt mắt, cảnh đông khách) để cắt nhanh ~0,5 giây/cảnh trong lúc hook: [số clip, giây].
6. plan — có MỌI câu không bị bỏ cả câu, theo thứ tự. shots = [số clip, giây bắt đầu]:
   - Clip phải ĐÚNG thứ đang nói (nói bàn học → clip bàn học). Câu chung về tiệm → toàn cảnh kho, kệ đẹp, khách đông (proof).
   - Liệt kê nhiều món → mỗi món 1 shot đúng thứ tự nhắc (cắt nhanh). Câu quảng cáo thường0.8–1.4giây/shot, trần1.8–2giây nếu không cóhold có lýdo. Câu giá giữ món đủđọc nhưng đổi góc/cận đúngmón, khôngchènmónlạ.
   - Giây bắt đầu = lúc khung đẹp nhất (món rõ, tay đang cầm). Không dùng clip XẤU. Hạn chế lặp đoạn clip.
6b. REFRAME từng shot (bắt buộc xét): người xem cần nhìn vào đâu? Nếu chủ thể (món đang nói) nhỏ, ở xa, lệch, hoặc khung lộ mái nhà/trần/tường/sàn/vật thừa → thêm 3 số vào shot: [số clip, giây, zoom 1.1–1.8, tâm X 0–1, tâm Y 0–1] = phóng to quanh tâm chủ thể (X: 0 trái → 1 phải, Y: 0 trên → 1 dưới, đo trên khung hình lúc giây đó). Chủ thể đã to rõ thì để 2 số. Cảnh toàn kho/khách đông (proof) thì không zoom quá 1.2.
6c. khung — mặc định reframe cho từng clip quay rộng/lộ mái tôn, xà, trần, đèn, sàn trống: {"số clip": [zoom 1.2–1.6, tâm X, tâm Y]} (thường Y 0.55–0.7 để cắt bỏ phần mái phía trên). Áp cho mọi shot của clip đó không ghi zoom riêng.
6d. KHÔNG CÓ HÌNH MINH CHỨNG THÌ BỎ LỜI: câu nói về một món mà KHÔNG clip nào quay món đó (vd nói gương toàn thân nhưng không có clip gương) → đưa câu đó vào drop với why "không có hình minh chứng", kể cả câu nói tiếp về món đó ("cái này sinh viên nào cũng cần") VÀ câu dẫn bị treo nghĩa khi bỏ (vd bỏ "thì lại còn được tặng quà" thì phải bỏ luôn "khi mua đơn từ 199k trở lên"). Câu liệt kê nhiều món mà chỉ thiếu vài món thì chỉ bỏ đúng cụm chữ món thiếu nếu cắt gọn được, không thì giữ. khop — true nếu shot thấy đúng món đang nói (câu còn lại sau khi bỏ).
7. title — CHỈ ở câu bắt đầu 1 món/nhóm món mới: IN HOA ≤ 3 chữ. price — câu nói giá: "139K"; nghe không rõ số thì "". emoji — TỐI ĐA 3 câu cả video, chỉ khoảnh khắc cảm xúc/hài thật sự. hot — 0–1 cụm đắt nhất (giá, ưu đãi), đúng chữ trong câu SAU KHI sửa. cta — câu kêu gọi (lưu, share, tag, ghé tiệm): chữ CTA ≤ 5 chữ IN HOA (vd "LƯU LẠI ĐI SẮM ĐỒ"), câu khác "".
8. music — nhạc hợp không khí. thieu — món được nói mà không có clip (để chủ quay bổ sung); vẫn chọn clip gần nghĩa nhất.
9. cham — điểm sau khi đã tự sửa (tong ≥ 90 mới trả).
Có ${nClips} clip.`;
}

// máy dò chỗ nghi vấp: chữ lặp liền nhau, chữ đệm
const FILLER = new Set(["ờ", "ơ", "ừm", "ừ", "ậm", "uhm", "um", "hmm", "ờm", "ừa"]);
export function stutterHints(sents) {
  const out = [];
  sents.forEach((st, i) => {
    const ws = st.words.map((w) => fold(w.w));
    for (let j = 0; j < ws.length; j++) {
      if (FILLER.has(String(st.words[j].w).toLowerCase().replace(/[.,!?…]/g, ""))) out.push({ s: i, text: st.words[j].w });
      let k = j; while (k + 1 < ws.length && ws[k + 1] === ws[j] && ws[j]) k++;
      if (k > j) { out.push({ s: i, text: st.words.slice(j, k + 1).map((w) => w.w).join(" ") }); j = k; }
    }
  });
  return out;
}
// chữ đệm đứng riêng -> bỏ luôn (không cần hỏi AI)
export function fillerDrops(sents) {
  const out = [];
  sents.forEach((st, i) => st.words.forEach((w) => { if (FILLER.has(String(w.w).toLowerCase().replace(/[.,!?…]/g, "")) && st.words.length > 1) out.push({ s: i, text: w.w, why: "chữ đệm" }); }));
  return out;
}

// ---------- gọi AI ----------
export function askDirector({ dir, catalog, sents, products = [], clipDir, model, isUser = false, lessons = "", log = () => {} }) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "vk-ddimg-"));
  try {
    const content = [];
    catalog.forEach((c, i) => {
      const at = sheetFor(path.join(dir, clipDir, c.file), c.dur, path.join(tmp, `${i}.jpg`));
      if (!at) return;
      content.push({ type: "text", text: `Clip ${i + 1} (dài ${c.dur.toFixed(1)}s) — các khung trái→phải lúc ${at.map((x) => x + "s").join(", ")}:` },
        { type: "image", source: { type: "base64", media_type: "image/jpeg", data: fs.readFileSync(path.join(tmp, `${i}.jpg`)).toString("base64") } });
    });
    content.push({ type: "text", text: taskText(sents, products, catalog.length, stutterHints(sents)) });
    log(`🎬 AI đạo diễn xem ${catalog.length} clip + ${sents.length} câu thoại…`);
    const r = claudeVision(content, [SYSTEM, editorOS(), lessons].filter(Boolean).join("\n\n"), { model, isUser });
    if (!r) return null;
    const m = r.text.match(/\{[\s\S]*\}/);
    const plan = m ? JSON.parse(m[0]) : null;
    if (!plan || !Array.isArray(plan.plan)) return null;
    plan.cost = r.cost;
    if (plan.cham?.tong) log(`🎬 AI tự chấm kế hoạch: ${plan.cham.tong}/100${plan.ghichu ? ` — ${plan.ghichu}` : ""}`);
    return plan;
  } catch (e) { log(`⚠ AI đạo diễn lỗi: ${e.message}`); return null; }
  finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// ---------- 1) cắt câu vấp/nói lại khỏi voice ----------
// trả các khoảng [a,b] (giây) cần cắt khỏi voice theo drop của AI
export function dropRanges(sents, words, drops = [], end) {
  const idx = new Map(words.map((w, i) => [w, i]));
  const cut = new Set();
  for (const d of drops ?? []) {
    const st = sents[Number(d?.s)];
    if (!st) continue;
    if (!d.text) { st.words.forEach((w) => cut.add(idx.get(w))); continue; }
    const want = fold(d.text).split(" ").filter(Boolean), ws = st.words.map((w) => fold(w.w));
    if (!want.length || want.length >= ws.length) continue;
    for (let i = 0; i + want.length <= ws.length; i++) {
      if (want.every((x, k) => ws[i + k] === x) && !cut.has(idx.get(st.words[i]))) { for (let k = 0; k < want.length; k++) cut.add(idx.get(st.words[i + k])); break; }
    }
  }
  const ranges = [];
  for (let i = 0; i < words.length; i++) {
    if (!cut.has(i)) continue;
    let j = i; while (j + 1 < words.length && cut.has(j + 1)) j++;
    // chỉ cắt quanh chữ bị bỏ (±0.15s), không lan vào khoảng máy chưa nghe ra chữ
    const a = Math.max(i ? (words[i - 1].e + words[i].s) / 2 : 0, words[i].s - 0.15);
    const b = Math.min(j + 1 < words.length ? (words[j].e + words[j + 1].s) / 2 : end, words[j].e + 0.15);
    if (b - a > 0.05) ranges.push([r2(a), r2(b)]);
    i = j;
  }
  return { ranges, cut };
}
// khoảng chết: lặng đầu voice, khe > 0,4s giữa 2 chữ (để lại 0,24s cho tự nhiên), lặng cuối > 0,6s
export function gapRanges(words, cut, end) {
  const kw = words.filter((_, i) => !cut.has(i)), out = [];
  if (!kw.length) return out;
  if (kw[0].s > 0.15) out.push([0, r2(kw[0].s - 0.08)]);
  for (let i = 1; i < kw.length; i++) { const a = kw[i - 1].e, b = kw[i].s; if (b - a > 0.4) out.push([r2(a + 0.12), r2(b - 0.12)]); }
  const last = kw[kw.length - 1].e;
  if (end - last > 0.6) out.push([r2(last + 0.45), r2(end)]);
  return out;
}
// gộp các khoảng cắt (sắp xếp, nối chỗ chồng nhau)
export function mergeRanges(list) {
  const r = [...list].filter(([a, b]) => b - a > 0.02).sort((x, y) => x[0] - y[0]), out = [];
  for (const [a, b] of r) { const l = out[out.length - 1]; if (l && a <= l[1] + 0.01) l[1] = Math.max(l[1], b); else out.push([a, b]); }
  return out;
}
// cắt các khoảng khỏi file voice (fade 10ms 2 đầu mối nối cho khỏi lụp bụp)
export function cutAudio(file, ranges, end) {
  if (!ranges.length) return end;
  const keep = [];
  let t = 0;
  for (const [a, b] of ranges) { if (a - t > 0.03) keep.push([t, a]); t = b; }
  if (end - t > 0.03) keep.push([t, end]);
  const parts = keep.map(([a, b], i) => `[0:a]atrim=start=${a}:end=${b},asetpts=PTS-STARTPTS,afade=t=in:d=0.01,afade=t=out:st=${r2(Math.max(0, b - a - 0.012))}:d=0.012[k${i}]`);
  parts.push(keep.map((_, i) => `[k${i}]`).join("") + `concat=n=${keep.length}:v=0:a=1[a]`);
  const tmp = file.replace(/(\.\w+)$/, ".cat$1");
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", file, "-filter_complex", parts.join(";"), "-map", "[a]", "-c:a", "aac", "-b:a", "256k", "-ac", "2", tmp]);
  if (r.status) throw new Error(String(r.stderr));
  fs.renameSync(tmp, file);
  return keep.reduce((s, [a, b]) => s + (b - a), 0);
}
// dời giờ chữ sau khi cắt
export const shiftTime = (ranges) => (t) => { let d = 0; for (const [a, b] of ranges) { if (t >= b) d += b - a; else if (t > a) return a - d; } return t - d; };

// ---------- 2) sửa chữ theo câu AI viết lại ----------
export function applyFix(sent, text) {
  const toks = String(text ?? "").trim().split(/\s+/).filter(Boolean);
  const ws = sent.words;
  if (!toks.length || !ws.length) return;
  if (toks.length === ws.length) { toks.forEach((t, i) => { if (t !== ws[i].w) { ws[i].w = t; ws[i].fixed = true; } }); return; }
  // số chữ khác: chia lại thời gian theo độ dài chữ
  const a = ws[0].s, b = ws[ws.length - 1].e, tot = toks.reduce((s, t) => s + t.length + 1, 0);
  let t = a;
  const out = toks.map((w) => { const d = ((w.length + 1) / tot) * (b - a); const o = { w, s: r2(t), e: r2(t + d), fixed: true }; t += d; return o; });
  ws.splice(0, ws.length, ...out);
}

// ---------- 3) xếp cảnh theo kế hoạch ----------
// hook kéo tới hết câu đầu nếu câu ngắn (≤ 4,2s), không thì 3,2s
export const hookEndOf = (sents, teaser) => r2(teaser ? sents[0].end + 0.12 : Math.max(1.8, (sents[0]?.end ?? 3) <= 4.2 ? sents[0]?.end ?? 3 : 3.2));
// nhạc: đặt điểm "drop" (trống vào ở ô nhịp thứ 3 của bản nhạc) đúng lúc hết hook
export function musicSync(music, hookEnd) {
  if (!music?.bpm) return { start: 0, beat: null, phase: 0 };
  const beat = 60 / music.bpm, start = r2(Math.max(0, 8 * beat - hookEnd));
  return { start, beat, phase: (((-start) % beat) + beat) % beat };
}

export function planScenes({ plan, sents, keptIdx, catalog, end, beats = null, phase = 0, hookEnd = 0 }) {
  const n = catalog.length;
  const bad = new Set(Object.entries(plan.clips ?? {}).filter(([, d]) => /XẤU|XAU/i.test(String(d))).map(([k]) => Number(k) - 1));
  const usedUntil = new Map();
  const byS = new Map((plan.plan ?? []).map((p) => [Number(p.s), p]));
  const scenes = [];
  // [clip, giây, zoom?, tâmX?, tâmY?] — zoom/tâm để reframe vào chủ thể
  const toPick = (x) => { const a = Array.isArray(x) ? x : [x?.clip, x?.at, x?.zoom, x?.cx, x?.cy]; const z = Number(a[2]); return { c: Number(a[0]) - 1, at: Number(a[1]) || 0, ...(z > 1.02 ? { z: Math.min(1.9, z), cx: Math.min(1, Math.max(0, Number(a[3] ?? 0.5))), cy: Math.min(1, Math.max(0, Number(a[4] ?? 0.5))) } : {}) }; };
  const khung = plan.khung ?? {};
  const rung = new Set(Object.entries(plan.clips ?? {}).filter(([, d]) => /RUNG/i.test(String(d))).map(([k]) => Number(k) - 1));
  const frame = (x) => ({ ...frame0(x), ...(rung.has(x.c) ? { stab: true } : {}) });
  const frame0 = (x) => {
    if (x.z) return { zoom: r2(x.z), cx: r2(x.cx), cy: r2(x.cy) };
    const k = khung[x.c + 1] ?? khung[String(x.c + 1)];
    return Array.isArray(k) && Number(k[0]) > 1.02 ? { zoom: r2(Math.min(1.9, Number(k[0]))), cx: r2(Number(k[1] ?? 0.5)), cy: r2(Number(k[2] ?? 0.6)) } : {};
  };
  const snap = (t, lo, hi, min = 0.7) => {
    if (!beats) return t;
    const b = phase + Math.round((t - phase) / beats) * beats;
    return Math.abs(b - t) <= 0.18 && b - lo >= min && hi - b >= min ? b : t;
  };
  // hook: cắt nhanh các cảnh đẹp nhất (~0,5s/cảnh, theo nhịp)
  // có teaser: hình phải đúng món câu teaser đang nói (cắt nhanh nhiều khoảnh khắc của clip món đó); không teaser: các cảnh đẹp nhất
  const tShots = sents[0]?.teaser ? (byS.get(keptIdx[0])?.shots ?? []).map(toPick).filter((x) => x.c >= 0 && x.c < n && !bad.has(x.c)) : [];
  let hs = (plan.hookShots ?? []).map(toPick).filter((x) => x.c >= 0 && x.c < n && !bad.has(x.c));
  if (tShots.length) {
    const want = Math.max(3, Math.floor(hookEnd / 0.6));
    hs = Array.from({ length: want }, (_, j) => { const b = tShots[j % tShots.length], c = catalog[b.c]; return { ...b, c: b.c, at: (b.at + Math.floor(j / tShots.length) * 1.3) % Math.max(0.5, c.dur - 0.6) }; });
  }
  let floor = 0;
  if (hookEnd > 1 && hs.length >= 2) {
    const m = Math.max(2, Math.min(hs.length, Math.floor(hookEnd / 0.42)));
    let t = 0;
    hs.slice(0, m).forEach((x, j) => {
      const c = catalog[x.c];
      const at = Math.max(0, Math.min(x.at, c.dur - 0.5));
      const e = j === m - 1 ? hookEnd : snap(t + hookEnd / m, t, hookEnd, 0.3);
      scenes.push({ from: r2(t), to: r2(e), clip: c.file, ss: r2(at), ...frame(x), product: "HOOK", line: plan.hook ?? "", s: keptIdx[0], hook: true });
      usedUntil.set(x.c, at + (e - t));
      t = e;
    });
    floor = hookEnd;
  }
  keptIdx.forEach((si, k) => {
    const st = sents[k];
    const from = Math.max(floor, k ? st.start : 0), to = sents[k + 1]?.start ?? end;
    const len = to - from;
    if (len <= 0.05 || (floor && from === floor && len < 0.5)) return; // mẩu thừa sau hook: cảnh kế nối vào
    const p = byS.get(si) ?? {};
    let picks = (Array.isArray(p.shots) ? p.shots : []).map(toPick).filter((x) => x.c >= 0 && x.c < n && !bad.has(x.c));
    if (!picks.length) throw new Error(`Câu ${si}: chưa có cảnh đúng nội dung; cần bổ sung/duyệt nguồn, không tự lấy clip không liên quan để đủ nhịp`);
    const motivatedHold=p.hold===true&&typeof p.hold_reason==='string'&&p.hold_reason.trim();
    const pool=picks.map(x=>({...x})),shortest=Math.min(...pool.map(x=>catalog[x.c].dur));
    const cadence=Math.min(1.2,Math.max(.6,shortest-.02));
    const want=motivatedHold?1:Math.max(1,Math.ceil(len/cadence));
    picks=picks.slice(0,Math.min(picks.length,want));
    // Expand only already selected semantic sources. Reuse is disclosed; never rotate random catalog clips.
    while(picks.length<want){const j=picks.length,base=pool[j%pool.length],c=catalog[base.c],at=base.at+Math.floor(j/pool.length)*(len/want);picks.push({...base,at:at+len/want<=c.dur?at:Math.max(0,base.at),source_reused:at+len/want>c.dur});}
    // độ dài mỗi shot: chia đều, clip ngắn thì nhận ít hơn, phần dư dồn cho clip còn dài
    const seg = len / picks.length;
    picks.forEach((x) => {
      const c = catalog[x.c];
      x.at = Math.max(0, Math.min(x.at, c.dur - Math.min(seg,c.dur)));
      const u = usedUntil.get(x.c) ?? 0;
      if (x.at < u && c.dur - u >= seg) x.at = u; // tránh lặp đúng đoạn đã dùng
      x.avail = c.dur - x.at;
      x.d = Math.min(seg, x.avail);
    });
    let left = len - picks.reduce((s, x) => s + x.d, 0);
    for (const x of picks) { if (left <= 0.01) break; const more = Math.min(left, x.avail - x.d); if (more > 0) { x.d += more; left -= more; } }
    if (left > 0.01) picks[picks.length - 1].d += left; // clip quá ngắn: khung cuối giữ lại
    let t = from;
    picks.forEach((x, j) => {
      const e = j === picks.length - 1 ? to : snap(t + x.d, t, to);
      scenes.push({ from: r2(t), to: r2(e), clip: catalog[x.c].file, ss: r2(x.at), ...frame(x), ...(p.khop === false && (p.title || p.price) ? { card: true } : {}), product: p.title || null, line: st.text.slice(0, 90), s: si, ...(motivatedHold?{motivated_hold:true,hold_reason:p.hold_reason}:{}), ...(x.d>x.avail+.01?{pace_warning:"Source shorter than hold; last frame held — needs more matched footage"}:x.source_reused?{pace_warning:"Selected semantic source reused; not a new angle"}:{}) });
      usedUntil.set(x.c, x.at + (e - t));
      t = e;
    });
  });
  // nối liền, phủ kín; cảnh vụn < 0,35s (ngoài hook) gộp vào cảnh trước
  scenes.forEach((s, i) => { if (i) s.from = scenes[i - 1].to; });
  if (scenes.length) { scenes[0].from = 0; scenes[scenes.length - 1].to = r2(end); }
  const out = [];
  for (const s of scenes) { const l = out[out.length - 1]; if (l && !s.hook && s.to - s.from < 0.35) l.to = s.to; else out.push(s); }
  return out.filter((s) => s.to - s.from > 0.04);
}

// ---------- 4) bộ edit: tiết chế, có chủ đích ----------
// chuyển động nhẹ: đẩy vào chậm là chính, thỉnh thoảng kéo ra (không zoom ra/vào liên tục gây chóng mặt)
const MOTION = [
  { scale: 1.0, scaleEnd: 1.045, x: 0.5, y: 0.45 },
  { scale: 1.0, scaleEnd: 1.045, x: 0.5, y: 0.5 },
  { scale: 1.06, scaleEnd: 1.02, x: 0.5, y: 0.5 },
];
export function proLayers({ plan, scenes, sents, keptIdx, words, end, hookEnd = 3, sfx = "assets/sfx", talking = null }) {
  const layers = [], zooms = [], punches = [];
  const byS = new Map((plan?.plan ?? []).map((p) => [Number(p.s), p]));
  const S = (f) => `${sfx}/${f}`;
  const add = (l) => layers.push({ auto: "daodien", ...l });
  // chữ tiêu đề/CTA hiện đúng lúc giọng nói tới từ khoá của nó (không hiện ở đầu câu khi từ đó chưa được nói)
  const anchor = (st, text) => {
    const toks = fold(text).split(" ").filter((x) => x.length >= 2);
    const w = st.words.find((x) => toks.includes(fold(x.w)));
    return r2(w ? Math.max(st.start, w.s - 0.05) : st.start);
  };

  // cỡ chữ vừa 1 dòng (không rớt chữ lẻ xuống dòng)
  const fit = (text, max) => Math.min(max, Math.floor(940 / (Math.max(4, String(text).length) * 0.7)));
  // HOOK: chữ to giữa màn hình + cảnh cắt nhanh; riser dâng lên rồi impact + chớp sáng đúng lúc nhạc vào
  if (plan?.hook) {
    // chữ hook hiện lúc giọng nói tới từ khoá đầu tiên của hook (không chạy trước thoại)
    const hf = sents[0] ? Math.min(anchor(sents[0], `${plan.hook} ${plan.hook2 ?? ""}`), Math.max(0, hookEnd - 1.2)) : 0;
    const d2 = plan.hook2 && sents[0] ? r2(Math.max(0.2, anchor(sents[0], plan.hook2) - hf)) : 0.2;
    add({ type: "hook", note: "Hook 3 giây đầu (AI đạo diễn viết) — mỗi dòng hiện lúc nói tới", from: hf, to: hookEnd, delay2: d2, line1: String(plan.hook).toUpperCase(), line2: String(plan.hook2 ?? "").toUpperCase(), top: 360, size: 112, dim: true });
    // impact rơi đúng lúc dòng nhấn của hook hiện (nếu dòng 2 hiện muộn), không thì lúc hết hook; riser dâng tới đúng điểm đó
    const hit = d2 >= 0.6 && hf + d2 < hookEnd - 0.3 ? r2(hf + d2) : r2(Math.max(0, hookEnd - 0.03));
    if (hit > 1.8) add({ type: "sfx", at: r2(Math.max(0.2, hit - 1.6)), src: S("riser.wav"), volume: 0.28 });
    add({ type: "sfx", at: hit, src: S("impact.wav"), volume: 0.5 });
    add({ type: "transition", at: hookEnd, kind: "flash", dur: 0.3 });
  }
  let ti = 0, prevTitle = null;
  scenes.forEach((sc, i) => {
    if (sc.hook) { zooms.push({ from: sc.from, to: sc.to, scale: 1.1, scaleEnd: 1.0, x: 0.5, y: 0.5 }); return; } // cảnh hook: giật vào rồi lùi nhẹ
    const p = byS.get(sc.s) ?? {};
    if (talking) { /* người nói: khung tính theo cụm ý ở dưới (chỉ đổi khi HẾT CÂU) */ }
    else zooms.push({ from: sc.from, to: sc.to, ...MOTION[i % MOTION.length] });
    const firstOfSent = !i || scenes[i - 1].s !== sc.s || scenes[i - 1].hook;
    // chuyển cảnh đặc biệt CHỈ khi sang nhóm món mới; còn lại hard cut
    if (!talking && i && firstOfSent && p.title && p.title !== prevTitle && sc.from > hookEnd + 0.5) {
      add({ type: "transition", at: sc.from, kind: ti++ % 2 ? "flash" : "zoom", dur: 0.3 });
      add({ type: "sfx", at: r2(Math.max(0, sc.from - 0.2)), src: S("whoosh.wav"), volume: 0.32 });
    }
    if (firstOfSent && p.title) prevTitle = p.title;
  });
  let lastTitleEnd = hookEnd, emojis = 0;
  keptIdx.forEach((si, k) => {
    const p = byS.get(si); const st = sents[k];
    if (!p || !st) return;
    const inHook = st.start < hookEnd - 0.2;
    if (p.khop === false && (p.title || p.price) && !inHook) {
      // không có hình đúng món: THẺ CHỮ giữa màn hình trên nền mờ, không gắn tem giá lên món khác
      const to = r2(Math.min(end, Math.max(st.end, st.start + 2)));
      const w = st.words.find((x) => /\d/.test(x.w)) ?? st.words[0];
      add({ type: "kinetic", note: "Thẻ chữ (không có clip đúng món)", text: String(p.title || "").toUpperCase(), from: r2(st.start), to, top: 640, size: fit(p.title || "", 120), stagger: 0.08 });
      add({ type: "sfx", at: r2(st.start + 0.02), src: S("pop.wav"), volume: 0.3 });
      if (p.price && /^\d[\d.,]*\s*(K|NGÀN|NGHÌN|Đ|TR|TRIỆU)?$/i.test(String(p.price).trim())) {
        add({ type: "priceTag", note: "Giá trên thẻ chữ", text: String(p.price).toUpperCase(), sub: "CHỈ", shape: "burst", x: 390, y: 900, size: 300, rotate: -6, from: r2(Math.max(st.start, w.s - 0.05)), to });
        add({ type: "sfx", at: r2(Math.max(st.start, w.s - 0.05)), src: S("cash.wav"), volume: 0.42 });
      }
      lastTitleEnd = to;
      return;
    }
    if (p.title && !inHook && st.start >= lastTitleEnd) {
      const at = anchor(st, p.title), to = r2(Math.min(end, at + 1.8));
      add({ type: "kinetic", note: "Tên món (AI) — hiện lúc nói tới", text: String(p.title).toUpperCase(), from: at, to, top: 250, size: fit(p.title, 108), stagger: 0.08 });
      add({ type: "sfx", at: r2(at + 0.02), src: S("pop.wav"), volume: 0.3 });
      lastTitleEnd = to;
    }
    if (p.price && /^\d[\d.,]*\s*(K|NGÀN|NGHÌN|Đ|TR|TRIỆU)?$/i.test(String(p.price).trim())) { // giá phải rõ số ("6XK" thì bỏ)
      const w = st.words.find((x) => /\d/.test(x.w)) ?? st.words[0];
      // tem giá tắt trước món kế
      let nk = k + 1;
      while (nk < sents.length && !(byS.get(keptIdx[nk])?.title || byS.get(keptIdx[nk])?.price)) nk++;
      const nx = sents[nk]?.start ?? end;
      const at = r2(Math.max(0, w.s - 0.05)), to = r2(Math.min(end, at + 2.6, Math.max(at + 0.9, nx - 0.05)));
      add({ type: "priceTag", note: "Tem giá (AI)", text: String(p.price).toUpperCase(), sub: "CHỈ", shape: "burst", x: 690, y: at < hookEnd ? 980 : 430, size: 300, rotate: 8, from: at, to });
      add({ type: "sfx", at, src: S("cash.wav"), volume: 0.42 });
      // nhấn giá: 1 cú đẩy mượt vào rồi mượt về (video người nói: cú nhấn đã tính theo cụm ý, không thêm ở đây)
      if (at >= hookEnd && !talking) punches.push({ from: at, to: r2(Math.min(end, at + 1.3)), scale: 1.12, scaleEnd: 1.12, base: 1, ease: 0.18, x: 0.5, y: 0.5 });
    }
    if (p.emoji && emojis < 3 && !inHook) {
      emojis++;
      const at = r2(st.start + Math.min(0.6, (st.end - st.start) / 3));
      add({ type: "emoji", emojis: String(p.emoji), mode: "float", count: 5, size: 100, x: 880, y: 1480, from: at, to: r2(Math.min(end, at + 2.2)), seed: k + 1 });
    }
    if (p.cta) {
      const at = anchor(st, p.cta), to = r2(Math.min(end, Math.max(st.end + 0.4, at + 2.2)));
      add({ type: "kinetic", note: "Kêu gọi (AI) — hiện lúc nói tới", text: String(p.cta).toUpperCase(), from: at, to, top: 700, size: fit(p.cta, 92), stagger: 0.07 });
      add({ type: "sfx", at: r2(at + 0.02), src: S("ding.wav"), volume: 0.3 });
    }
    // tô màu đúng 1 cụm đắt nhất trong phụ đề
    for (const h of (p.hot ?? []).slice(0, 1)) {
      const want = fold(h).split(" ").filter(Boolean);
      const ws = st.words;
      for (let i = 0; i + want.length <= ws.length; i++) if (want.every((x, j) => fold(ws[i + j].w) === x)) { for (let j = 0; j < want.length; j++) ws[i + j].k = true; break; }
    }
  });
  if (talking) {
    // LUẬT ZOOM (góp ý chủ kênh 27/10: zoom giữa câu + nhảy tâm = giật, khó chịu):
    // 1) chỉ đổi cỡ khung ở chỗ HẾT CÂU (dấu chấm/hỏi hoặc ngắt hơi), mỗi khung ≥ 3 giây; khung đứng yên, cùng tâm mặt
    // 2) nhấn mạnh = đẩy mượt (0,22s) vào đúng chữ nhấn rồi mượt về, không nhảy
    const faces = (talking.faces ?? []).filter((x) => x.faces?.length).map((x) => ({ t: x.t, b: x.faces[0] }));
    const fw = faces.length ? faces.reduce((t, f) => t + (f.b[2] - f.b[0]), 0) / faces.length / 1080 : 0;
    const base = fw ? Math.max(1, Math.min(1.4, 0.33 / fw)) : 1;
    const med = (a) => { const s2 = [...a].sort((x, y) => x - y); return s2.length ? s2[Math.floor(s2.length / 2)] : 0.5; };
    const fx = faces.length ? r2(med(faces.map((f) => (f.b[0] + f.b[2]) / 2 / 1080))) : talking.focus?.x ?? 0.5;
    const fy = faces.length ? r2(med(faces.map((f) => (f.b[1] + f.b[3]) / 2 / 1920))) : talking.focus?.y ?? 0.4;
    const ends = sents.map((st, k) => ({ t: sents[k + 1] ? r2((st.end + sents[k + 1].start) / 2) : end, hard: /[.!?…]$/.test(st.words[st.words.length - 1]?.w ?? "") || (sents[k + 1] ? sents[k + 1].start - st.end >= 0.3 : true) }));
    let from = 0, lv = 0;
    const groups = [];
    for (const e of ends) { if (e.t - from >= 3 && (e.hard || e.t - from >= 6)) { groups.push([from, e.t]); from = e.t; } }
    if (end - from > 0.05) { if (groups.length && end - from < 2) groups[groups.length - 1][1] = end; else groups.push([from, end]); }
    const tz = [];
    for (const [a, b] of groups) { const sc = r2(base * (a < hookEnd - 0.05 && scenes[0]?.teaser ? 1.12 : lv++ % 2 ? 1.08 : 1.0)); tz.push({ from: r2(a), to: r2(b), scale: sc, scaleEnd: sc, x: fx, y: fy }); }
    const at = (t) => tz.find((z) => t >= z.from && t < z.to) ?? tz[tz.length - 1];
    keptIdx.forEach((si, k) => {
      const p = byS.get(si), st = sents[k];
      if (!p?.nhan || !st || !tz.length) return;
      const key = p.title || (p.hot ?? [])[0] || p.price || "";
      const t0 = key ? anchor(st, key) : st.start;
      const g = at(t0), t1 = r2(Math.min(st.end + 0.15, t0 + 1.5, g.to));
      if (t1 - t0 < 0.6) return;
      punches.push({ from: r2(t0), to: t1, scale: r2(g.scale * 1.12), scaleEnd: r2(g.scale * 1.12), base: g.scale, ease: 0.22, x: fx, y: fy });
    });
    zooms.push(...tz);
  }
  // cú nhấn giá (B-roll): đẩy mượt, không giật
  for (const z of punches) if (z.base == null && z.to - z.from <= 1.6) { z.base = 1; z.ease = 0.18; }
  const hide = layers.filter((l) => l.type === "kinetic").map((l) => [l.from, l.to]);
  return { layers, zooms: [...punches, ...zooms], hide };
}

// câu teaser phát trước: [đoạn câu đó] + 0,2s lặng + cả voice. Trả số giây thêm vào đầu
export function prependTeaser(file, st, total) {
  const a = r2(Math.max(0, st.start - 0.04)), b = r2(Math.min(total, st.end + 0.08));
  const tmp = file.replace(/(\.\w+)$/, ".tz$1");
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", file, "-filter_complex",
    `[0:a]atrim=start=${a}:end=${b},asetpts=PTS-STARTPTS,afade=t=in:d=0.01,afade=t=out:st=${r2(b - a - 0.04)}:d=0.04,apad=pad_dur=0.2[t];[0:a]asetpts=PTS-STARTPTS[m];[t][m]concat=n=2:v=0:a=1[a]`,
    "-map", "[a]", "-c:a", "aac", "-b:a", "256k", "-ac", "2", tmp]);
  if (r.status) throw new Error(String(r.stderr));
  fs.renameSync(tmp, file);
  return { shift: r2(b - a + 0.2), a };
}

// nhạc theo không khí AI chọn
export function pickMusic(mood) {
  let idx = {};
  try { idx = JSON.parse(fs.readFileSync(path.join(KIT, "assets/music/nhac.json"), "utf8")); } catch {}
  const want = { vui: "vui-ve-120.m4a", "soi-dong": "soi-dong-124.m4a", "nhe-nhang": "nhe-nhang-92.m4a" }[String(mood ?? "").trim()] ?? "vui-ve-120.m4a";
  const file = idx[want] ? want : Object.keys(idx)[0];
  return file ? { src: `assets/music/${file}`, bpm: idx[file].bpm } : null;
}

// ---------- 5) CỔNG REVIEW trước khi xuất ----------
// Vòng 1 (máy, tự sửa): chữ khớp thoại, khoảng chết, nhạc nghe thấy, cảnh vụn. Trả danh sách việc đã sửa / còn lỗi.
const TEXT_TYPES = new Set(["kinetic", "priceTag", "lowerThird", "title", "banner", "text", "chip"]);
// LUẬT ZOOM cho MỌI video (góp ý 27/10: zoom giữa câu, nhảy tâm = giật): khung chỉ đổi ở chỗ hết câu / điểm cắt cảnh;
// cú phóng ngắn để nhấn = đẩy mượt rồi về; video 1 cảnh (người nói) giữ cùng 1 tâm. Trả danh sách việc đã sửa.
export function normalizeZooms(rec, words) {
  const v = rec.layers.find((l) => l.type === "video" && l.src === "main.mp4");
  if (!v?.zooms?.length || !words.length || (v.edit_energy_generated && rec.edit_energy?.materialized)) return [];
  const fixed = [], dur = rec.duration;
  const cuts = (rec.scenes ?? []).map((x) => x.from);
  const ends = [0, dur];
  // hết câu / hết ý: dấu chấm-hỏi, dấu phẩy có ngắt hơi, hoặc ngắt hơi rõ
  for (let i = 0; i + 1 < words.length; i++) { const w = words[i], n = words[i + 1], gap = n.s - w.e; if ((/[.!?…]$/.test(w.w) && gap >= 0.05) || /[,;:]$/.test(w.w) || gap >= 0.3) ends.push(r2((w.e + n.s) / 2)); }
  const ok = (t) => cuts.some((c) => Math.abs(c - t) < 0.1) || ends.some((e) => Math.abs(e - t) <= 0.25);
  const nearest = (t) => { const c = [...ends, ...cuts].filter((e) => Math.abs(e - t) <= 1.5).sort((a, b) => Math.abs(a - t) - Math.abs(b - t)); return c.length ? c[0] : null; };
  const P = v.zooms.filter((z) => z.ease && z.base != null);
  let B = v.zooms.filter((z) => !(z.ease && z.base != null)).sort((a, b) => a.from - b.from);
  const single = !(rec.scenes ?? []).length;
  if (single && B.length) {
    // 1 cảnh liên tục: 1 tâm duy nhất (trung vị) — đổi tâm liên tục là nhảy hình
    const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
    const mx = med(B.map((z) => z.x ?? 0.5)), my = med(B.map((z) => z.y ?? 0.5));
    if (B.some((z) => Math.abs((z.x ?? 0.5) - mx) > 0.03 || Math.abs((z.y ?? 0.5) - my) > 0.03)) fixed.push(`zoom nhảy tâm ${B.length} lần → giữ 1 tâm (${mx}, ${my})`);
    for (const z of B) { z.x = mx; z.y = my; }
    // đoạn phóng ngắn (≤ 1,6s) giữa câu -> cú nhấn đẩy mượt
    const keep = [];
    for (const z of B) {
      const prev = keep[keep.length - 1];
      if (prev && z.to - z.from <= 1.6 && z.scale > prev.scale + 0.03 && !ok(z.from)) {
        P.push({ ...z, base: prev.scale, ease: 0.2, scaleEnd: z.scale }); prev.to = z.to; fixed.push(`zoom giật ${z.from}s → đẩy mượt`); continue;
      }
      keep.push({ ...z });
    }
    B = keep;
  }
  // ranh giới đổi khung phải rơi vào chỗ hết câu / cắt cảnh: dời tới chỗ gần nhất, không có thì gộp
  for (let i = 1; i < B.length; i++) {
    const t = B[i].from;
    if (ok(t)) continue;
    const nt = nearest(t);
    if (nt != null && nt - B[i - 1].from >= 1 && B[i].to - nt >= 1) { B[i - 1].to = nt; B[i].from = nt; fixed.push(`đổi khung giữa câu ${t}s → ${nt}s (hết câu)`); }
    else { B[i - 1].to = B[i].to; B.splice(i, 1); i--; fixed.push(`đổi khung giữa câu ${t}s → bỏ (gộp khung)`); }
  }
  // đoạn khung quá ngắn (< 1,2s) ngoài cắt cảnh -> gộp
  for (let i = 1; i < B.length; i++) if (B[i].to - B[i].from < 1.2 && !cuts.some((c) => Math.abs(c - B[i].from) < 0.1)) { B[i - 1].to = B[i].to; B.splice(i, 1); i--; fixed.push("khung quá ngắn → gộp"); }
  // video 1 cảnh: khung đứng quá lâu (> 7s) thì đổi cỡ ở chỗ hết ý gần giữa (luân phiên ×1.08), mỗi khung ≥ 3s
  if (single) {
    for (let i = 0; i < B.length; i++) {
      const z = B[i];
      if (z.to - z.from <= 7) continue;
      const mid = z.from + Math.min(5, (z.to - z.from) / 2);
      const c = ends.filter((e) => e - z.from >= 3 && z.to - e >= 3).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid))[0];
      if (c == null) continue;
      const sc = r2(z.scale * (i % 2 ? 1 / 1.08 : 1.08));
      B.splice(i + 1, 0, { ...z, from: c, scale: sc, scaleEnd: sc });
      z.to = c; z.scaleEnd = z.scale;
      fixed.push(`khung đứng lâu → đổi cỡ ở chỗ hết ý ${c}s`);
    }
    for (const z of B) z.scaleEnd = z.scale; // khung đứng yên
  }
  // cú nhấn khớp khung nền đang chạy: đẩy từ đúng cỡ khung đó, không vắt qua chỗ đổi khung
  for (let k = P.length - 1; k >= 0; k--) {
    const z = P[k], f = B.find((b) => z.from >= b.from && z.from < b.to);
    if (!f) continue;
    z.base = f.scale; z.x = f.x ?? z.x; z.y = f.y ?? z.y;
    z.to = r2(Math.min(z.to, f.to));
    if (z.scale < f.scale * 1.06) z.scale = z.scaleEnd = r2(f.scale * 1.1);
    if (z.to - z.from < 0.5) P.splice(k, 1);
  }
  v.zooms = [...P, ...B];
  return fixed;
}

// segs: các đoạn có GIỌNG THẬT đo bằng âm thanh (VAD + độ to), không dùng giờ của Whisper
export function reviewGate(rec, segs = []) {
  const fixed = [], bad = [], block = [];
  const words = rec.layers.find((l) => l.type === "captions")?.words ?? [];
  const zf = normalizeZooms(rec, words);
  if (zf.length) fixed.push(`zoom: ${zf.length} chỗ (${zf.slice(0, 4).join("; ")}${zf.length > 4 ? "…" : ""})`);
  const starts = words.map((w) => w.s);
  if (segs.length) {
    // ngưỡng riêng theo dự án (03/11/2026, tuyến family: video diễn gia đình có nhịp im để phản ứng/biểu cảm — mặc định giữ 0.4s/0.8s)
    const G_ONSET = rec.gateOnset ?? 0.4, G_IM = rec.gateIm ?? 0.8;
    // rec.gateTheoPhuDe (03/11/2026, tuyến family): VAD không nghe ra giọng bi bô của bé (MF-0009: câu đầu 0,28s bị coi là im tới 1,98s).
    // Phụ đề lấy từ lời chuẩn đã khớp giọng thật (loi_srt.py) -> dùng giờ phụ đề làm đoạn có tiếng, gộp chữ cách nhau < 0,35s.
    if (rec.gateTheoPhuDe && words.length) {
      const g = [];
      for (const w of words) { const L = g[g.length - 1]; if (L && w.s - L[1] < 0.35) L[1] = Math.max(L[1], w.e); else g.push([w.s, w.e]); }
      segs = g;
    }
    const onset = segs[0][0];
    if (onset > G_ONSET) block.push(`giọng thật bắt đầu ở ${onset.toFixed(2)}s — đầu video có khoảng chết`);
    for (let i = 1; i < segs.length; i++) if (segs[i][0] - segs[i - 1][1] > G_IM) block.push(`im ${(segs[i][0] - segs[i - 1][1]).toFixed(1)}s lúc ${segs[i - 1][1].toFixed(1)}s`);
    // chữ (kể cả hook) không được hiện trước giọng thật; chữ hiện giữa khoảng im -> dời tới lúc giọng vào lại
    for (const l of rec.layers) {
      if (!(TEXT_TYPES.has(l.type) || l.type === "hook") || l.enabled === false || typeof l.from !== "number") continue;
      const inSpeech = segs.some(([a, b]) => l.from >= a - 0.15 && l.from <= b);
      if (inSpeech) continue;
      const nx = segs.find(([a]) => a > l.from - 0.15);
      if (!nx) continue;
      const len = (l.to ?? l.from + 2) - l.from;
      fixed.push(`${l.type} "${String(l.text ?? l.line1 ?? "").slice(0, 20)}" hiện lúc ${l.from.toFixed(2)}s khi chưa có giọng → dời tới ${nx[0].toFixed(2)}s`);
      l.from = r2(nx[0]); if (typeof l.to === "number") l.to = r2(Math.min(rec.duration, l.from + len));
    }
    // MỌI template: lớp chữ có từ khoá trùng lời nói -> hiện đúng lúc giọng nói ra từ đó (không chạy trước thoại)
    const capW = words.filter((w) => segs.some(([a, b]) => w.s >= a - 0.3 && w.s <= b + 0.3));
    for (const l of rec.layers) {
      if (!(TEXT_TYPES.has(l.type) || ["quote", "note", "typewriter", "hook"].includes(l.type)) || l.enabled === false || typeof l.from !== "number" || l.auto === "daodien" || l.ghim) continue;   // l.ghim: hook ghim giờ (tuyến family 03/11 — hook chữ "loa" bị dời tới lúc ba nói "loa" 1,6s)
      const txt = String(l.text ?? `${l.line1 ?? ""} ${l.line2 ?? ""}`);
      const toks = fold(txt).split(" ").filter((x) => x.length >= 3);
      if (!toks.length) continue;
      const hit = capW.find((w) => w.s >= l.from - 1 && w.s <= l.from + 4 && toks.includes(fold(w.w)));
      if (hit && hit.s - 0.15 > l.from) {
        const len = (l.to ?? l.from + 2) - l.from, at = r2(hit.s - 0.05);
        fixed.push(`${l.type} "${txt.trim().slice(0, 24)}" hiện lúc ${l.from.toFixed(2)}s, trước khi nói "${hit.w}" (${hit.s.toFixed(2)}s) → dời khớp lời`);
        l.from = at; if (typeof l.to === "number") l.to = r2(Math.min(rec.duration, Math.max(at + 1, at + len)));
      }
    }
    const first = rec.layers.find((l) => (TEXT_TYPES.has(l.type) || l.type === "hook") && l.enabled !== false && typeof l.from === "number" && l.from < onset - 0.15);
    if (first) block.push(`chữ "${first.text ?? first.line1}" vẫn hiện trước giọng`);
  }
  if (words.length && words[0].s > 0.4) bad.push(`lời bắt đầu muộn (${words[0].s.toFixed(1)}s) — đầu video có khoảng chết`);
  for (let i = 1; i < words.length; i++) if (words[i].s - words[i - 1].e > 0.8) bad.push(`khoảng lặng ${(words[i].s - words[i - 1].e).toFixed(1)}s lúc ${words[i - 1].e.toFixed(1)}s`);
  // chữ trên màn hình phải xuất hiện cùng lúc lời nói tới -> kéo về chữ gần nhất
  for (const l of rec.layers) {
    if (!TEXT_TYPES.has(l.type) || l.enabled === false || typeof l.from !== "number" || !starts.length || l.from < 0.3) continue;
    const near = starts.reduce((b, s) => (Math.abs(s - l.from) < Math.abs(b - l.from) ? s : b), starts[0]);
    if (l.from < near - 0.25 || l.from - near > 0.8) {
      const len = (l.to ?? l.from + 2) - l.from;
      fixed.push(`${l.type} "${String(l.text ?? l.name ?? "").slice(0, 20)}" ${l.from.toFixed(1)}s → ${near.toFixed(1)}s (khớp thoại)`);
      l.from = r2(Math.max(0, near - 0.05)); if (typeof l.to === "number") l.to = r2(Math.min(rec.duration, l.from + len));
    }
  }
  // nhạc nền: phải có và nghe thấy dưới giọng
  const mus = rec.layers.find((l) => l.type === "music" && l.enabled !== false);
  if (!mus) bad.push("không có nhạc nền");
  else if ((mus.duck ?? 0.04) < 0.1 || (mus.volume ?? 0.15) < 0.4) /* 06/11/2026: hạ nhạc sâu (duck 0.1–0.2 ≈ -14…-20 dB dưới giọng) là chuẩn editor, review MF-0011 đòi -18…-20 dB */ { fixed.push(`nhạc nền quá nhỏ (volume ${mus.volume}, duck ${mus.duck}) → 0.6 / 0.28`); mus.volume = 0.6; mus.duck = 0.28; }
  // cảnh vụn < 0,3s ngoài hook
  for (const s of rec.scenes ?? []) if (!s.hook && s.to - s.from < 0.3) bad.push(`cảnh vụn ${(s.to - s.from).toFixed(2)}s lúc ${s.from}s`);
  return { fixed, bad, block, segs };
}

// Vòng 2 (AI xem video đã dựng như người lướt TikTok, đối chiếu sổ bài học): chấm 100 điểm, liệt kê lỗi theo giây
export function aiReview({ file, rec, segs = [], lessons = "", model, isUser = false, log = () => {} }) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "vk-rv-"));
  try {
    const dur = rec.duration, step = dur > 50 ? 1.5 : 1;
    const ts = []; for (let t = 0.2; t < dur - 0.1; t += step) ts.push(r2(t));
    const content = [];
    for (let i = 0; i < ts.length; i += 6) {
      const grp = ts.slice(i, i + 6), out = path.join(tmp, `${i}.jpg`);
      const ins = grp.flatMap((t) => ["-ss", String(t), "-i", file]);
      spawnSync("ffmpeg", ["-v", "error", "-y", ...ins, "-filter_complex", grp.map((_, k) => `[${k}:v]scale=200:-2[f${k}]`).join(";") + ";" + grp.map((_, k) => `[f${k}]`).join("") + `hstack=${grp.length}`, "-frames:v", "1", "-q:v", "6", out]);
      if (!fs.existsSync(out)) continue;
      content.push({ type: "text", text: `Khung lúc ${grp.map((t) => t + "s").join(", ")} (trái→phải):` }, { type: "image", source: { type: "base64", media_type: "image/jpeg", data: fs.readFileSync(out).toString("base64") } });
    }
    const words = rec.layers.find((l) => l.type === "captions")?.words ?? [];
    const speech = [];
    for (const w of words) { const l = speech[speech.length - 1]; if (l && w.s - l.e < 0.5) { l.e = w.e; l.t += " " + w.w; } else speech.push({ s: w.s, e: w.e, t: w.w }); }
    const tl = rec.layers.filter((l) => l.enabled !== false && !["captions", "video", "progress"].includes(l.type)).map((l) => {
      const at = l.at ?? l.from ?? 0; return `${Number(at).toFixed(2)}s ${l.type}${l.text || l.line1 ? ` "${l.text ?? `${l.line1} / ${l.line2 ?? ""}`}"` : ""}${l.src ? ` ${path.basename(l.src)}` : ""}${l.type === "music" ? ` vol ${l.volume} duck ${l.duck}` : ""}`; }).join("\n");
    content.push({ type: "text", text: `GIỌNG THẬT ĐO BẰNG ÂM THANH (đúng giờ, tin cái này hơn giờ chữ): ${segs.map(([a, b]) => `${a.toFixed(2)}–${b.toFixed(2)}s`).join(", ") || "(không đo)"}\n\nTHOẠI theo chữ máy nghe (giờ có thể lệch):\n${speech.map((x) => `${x.s.toFixed(1)}–${x.e.toFixed(1)}: ${x.t}`).join("\n")}\n\nLỚP CHỮ/ÂM THANH:\n${tl}\n\nVideo dài ${dur}s, 1080x1920. Hãy review 2 vòng như editor trưởng trước khi cho xuất:
1) KỸ THUẬT: thoại có liền mạch không, chữ có xuất hiện đúng lúc lời nói tới không (không chạy trước thoại), có khoảng chết/đoạn im vô lý không (nhất là 0–5s), khung có bị crop sai/chủ thể quá nhỏ/lộ mái, tường, vật thừa không, màu có tối/ám/nhạt/không đồng nhất không, có nhạc nền + SFX hợp lý không.
2) NGƯỜI LƯỚT TIKTOK: 3 giây đầu có cuốn không, đoạn nào muốn lướt, cái gì gây mất tập trung, chủ thể đủ lớn chưa, có giống editor chuyên nghiệp chưa.
Làm đủ QC theo HỆ ĐIỀU HÀNH EDITOR (timeline 0–3s/0–5s, từng shot, âm thanh, chữ, người xem lướt ở giây nào, Senior Editor thấy lỗi gì). Đối chiếu TỪNG bài trong sổ bài học; chỉ ghi vào bai_hoc_vi_pham khi THẤY RÕ trong video này (lỗi cũ tái diễn = dừng xuất). Lỗi do footage gốc (chữ in sẵn, thiếu cảnh) ghi loai "nguon". Chỉ trả 1 JSON: {"cham": {"hook":0-10,"story":0-10,"retention":0-15,"pacing":0-10,"composition":0-10,"color_lighting":0-10,"audio_music":0-10,"text_graphics":0-5,"motion_effects":0-5,"proof_clarity":0-5,"emotion":0-5,"cta":0-5}, "tong": 0-100, "lui_o_giay": "giây người xem dễ lướt đi nhất (hoặc null)", "loi": [{"t": giây, "loai": "dong-bo|khoang-chet|crop|mau|am-thanh|hook|nhip|nguon|khac", "mo_ta": "…", "sua": "…"}], "bai_hoc_vi_pham": ["chép NGUYÊN VĂN câu bài học bị vi phạm"], "ket_luan": "1 câu"}` });
    log(`🔎 AI review video đã dựng (${ts.length} khung)…`);
    const r = claudeVision(content, [`Bạn là editor trưởng duyệt video ngắn TikTok/Reels tiếng Việt trước khi xuất. Khắt khe, cụ thể theo giây, không khen chung chung. Chỉ chấm điểm thật — dưới 90 không xuất, 90–94 review lại, ≥ 95 professional-ready.`, editorOS(), lessons].filter(Boolean).join("\n\n"), { model, isUser });
    if (!r) return null;
    const j = JSON.parse(r.text.match(/\{[\s\S]*\}/)?.[0] ?? "null");
    if (j) j.cost = r.cost;
    return j;
  } catch (e) { log(`⚠ AI review lỗi: ${e.message}`); return null; }
  finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// ---------- 6) AI ĐẠO DIỄN CHO VIDEO CÓ THOẠI (người nói trước camera) ----------
function talkingTask(sents, products, hints) {
  const list = sents.map((s, i) => `S${i} [${s.start.toFixed(1)}–${s.end.toFixed(1)}s, dài ${(s.end - s.start).toFixed(1)}s]: ${s.text}`).join("\n");
  const prod = products?.length ? `\n\nBẢNG SẢN PHẨM (tên + giá chuẩn):\n${products.map((p) => `- ${p.name}${p.price ? ` | ${p.price}` : ""}`).join("\n")}` : "";
  const hint = hints.length ? `\n\nMÁY PHÁT HIỆN NGHI VẤP:\n${hints.map((h) => `- S${h.s}: "${h.text}"`).join("\n")}` : "";
  return `Video NGƯỜI NÓI TRƯỚC CAMERA (ảnh trên là vài khung của video). LỜI THOẠI (đã cắt lặng, đánh số câu):\n${list}${prod}${hint}

Trả về JSON:
{
 "drop": [{"s": 3, "why": "nói lại"}, {"s": 5, "text": "chữ vấp", "why": "vấp"}],
 "fix": {"0": "câu 0 viết đúng chính tả"},
 "teaser": {"s": 7} hoặc null,
 "hook": "DÒNG 1 ≤ 4 CHỮ", "hook2": "DÒNG 2 ≤ 6 CHỮ",
 "music": "vui | soi-dong | nhe-nhang",
 "rung": false,
 "plan": [{"s": 0, "nhan": false, "title": "", "price": "", "emoji": "", "hot": [], "cta": ""}],
 "cham": {"hook": 0, "story": 0, "retention": 0, "clarity": 0, "visual": 0, "audio": 0, "color": 0, "text": 0, "emotion": 0, "proof": 0, "cta": 0, "tong": 0},
 "ghichu": "1 câu điểm yếu còn lại"
}
QUY TẮC:
1. drop — tight edit: chữ lặp do vấp, ờ/à/ừm, nói sai rồi nói lại (giữ lần cuối/trọn), câu dở, câu lặp ý, lời dẫn lan man không thêm thông tin. Không bỏ câu mang ý chính/payoff/CTA. Bỏ câu nào thì xét câu dẫn bị treo nghĩa, bỏ luôn.
2. fix — chỉ sửa chữ máy nghe sai, giữ cách nói.
3. teaser — CỤM ĐẮT NHẤT (punchline/kết quả/con số/câu đúc kết) dài 1,5–4 giây, PHÁT TRƯỚC ở 0s làm hook: {"s": số câu, "text": "đúng nguyên văn CỤM chữ liền nhau đắt nhất trong câu, bỏ phần dẫn như 'trong nhà buôn bán'"}. Câu gốc vẫn ở chỗ cũ nên chỉ lấy cụm, không lấy cả câu (đỡ cảm giác lặp). Chỉ null khi câu mở đầu đã là câu mạnh nhất.
3b. Video gốc có thể ĐÃ CÓ CHỮ IN SẴN trong hình (xem kỹ các khung): câu nào lúc đó đã có chữ in sẵn (bất kỳ nội dung) thì title "" và cta "" — tuyệt đối không đặt chữ trùng/chồng lên chữ in sẵn. Ghi vào ghichu nếu video gốc có chữ in sẵn.
4. hook/hook2 — chữ to 3 giây đầu: KHỚP với câu teaser (hoặc câu đầu), theo đúng thứ tự lời, cụ thể, gây tò mò, không bịa con số.
5. plan — mọi câu không bị bỏ cả câu, theo thứ tự:
   - nhan: true ở câu then chốt cần nhấn (punch-in phóng to mặt) — khoảng 1/4 số câu, không liên tiếp.
   - title: CHỮ NHẤN ý chính ≤ 4 chữ IN HOA ở câu mở ý mới/câu đắt (tối đa 1 lần mỗi ~5 giây), lấy ĐÚNG chữ trong câu để hiện đúng lúc nói; còn lại "".
   - price: câu nói giá/con số tiền rõ ràng ("139K"), không rõ thì "". emoji: tối đa 3 cả video. hot: 0–1 cụm đắt nhất trong câu (đúng chữ sau khi sửa). cta: câu kêu gọi (follow, lưu, comment, share) → chữ CTA ≤ 5 chữ IN HOA.
6. Không thêm hiệu ứng che mặt người nói. Chữ nhấn ngắn, sạch, có chủ đích.
6b. rung — true nếu các khung cho thấy máy cầm tay lắc/rung rõ (selfie đi bộ, tay run) để máy chống rung; quay chân máy thì false.
7. cham — điểm sau khi tự sửa (tong ≥ 90 mới trả).`;
}
export function askTalkingDirector({ file, sents, products = [], model, isUser = false, lessons = "", log = () => {} }) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "vk-ddt-"));
  try {
    const dur = Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" }).stdout) || 10;
    // khung dày (~2s/khung) để AI thấy cả chữ in sẵn trong video gốc
    const n = Math.max(6, Math.min(30, Math.round(dur / 2)));
    const at = Array.from({ length: n }, (_, i) => r2(((i + 0.5) / n) * dur));
    const content = [];
    for (let g = 0; g < at.length; g += 6) {
      const grp = at.slice(g, g + 6), out = path.join(tmp, `s${g}.jpg`);
      spawnSync("ffmpeg", ["-v", "error", "-y", ...grp.flatMap((t) => ["-ss", String(t), "-i", file]), "-filter_complex", grp.map((_, i) => `[${i}:v]scale=-2:360,setsar=1[f${i}]`).join(";") + ";" + grp.map((_, i) => `[f${i}]`).join("") + `hstack=${grp.length}`, "-frames:v", "1", "-q:v", "6", out]);
      if (fs.existsSync(out)) content.push({ type: "text", text: `Khung video lúc ${grp.join("s, ")}s (trái→phải):` }, { type: "image", source: { type: "base64", media_type: "image/jpeg", data: fs.readFileSync(out).toString("base64") } });
    }
    content.push({ type: "text", text: talkingTask(sents, products, stutterHints(sents)) });
    log(`🎬 AI đạo diễn (video có thoại) đọc ${sents.length} câu…`);
    const r = claudeVision(content, [SYSTEM, editorOS(), lessons].filter(Boolean).join("\n\n"), { model, isUser });
    if (!r) return null;
    const plan = JSON.parse(r.text.match(/\{[\s\S]*\}/)?.[0] ?? "null");
    if (!plan || !Array.isArray(plan.plan)) return null;
    plan.cost = r.cost;
    if (plan.cham?.tong) log(`🎬 AI tự chấm kế hoạch: ${plan.cham.tong}/100${plan.ghichu ? ` — ${plan.ghichu}` : ""}`);
    return plan;
  } catch (e) { log(`⚠ AI đạo diễn lỗi: ${e.message}`); return null; }
  finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
