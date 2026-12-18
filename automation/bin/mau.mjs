#!/usr/bin/env node
// Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — scripts/style_lab.mjs (ý tưởng: phân tích offline → Claude đọc contact sheet → kiểm → sửa ≤ 2 vòng → cài),
// viết lại cho mô hình TUYẾN (presets/*.json) của Video Kit — KHÔNG dùng kiến trúc "pack JS" của AVS.
//
// 🧬 CLONE MẪU EDIT (12/11/2026): Sếp đưa 1 video đã edit (file hoặc link TikTok/Reels/YouTube) → máy học cách edit → tuyến mới presets/mau-<tên>.json
//   1. Đo video mẫu (tools/avs/mau_phan_tich.py): nhịp đổi hình, phụ đề (vị trí/cỡ/màu/hộp), hook, màu, nhạc/BPM/SFX, lời
//   2. Claude đọc contact sheet + số đo → tuyến + ghi chú style (docs/style-bible/mau-<tên>.md) + "seen"; kiểm schema, lỗi → Claude sửa (≤ 2 vòng)
//   3. Dựng THẬT tuyến lên 1 video thử (bản sao zz-) → đo lại bằng cùng bộ đo → ĐIỂM GIỐNG MẪU 0–100 từng chỉ số + QC + kiem-template;
//      < ngưỡng → gửi chênh lệch cho Claude chỉnh (≤ 2 vòng). CHỈ CÀI khi đạt. Ảnh so sánh compare.jpg (trên mẫu, dưới bản mình).
//   Vòng phản hồi: logs/clone-mau.jsonl (mỗi lần clone: nguồn, điểm từng vòng, kết cục) → lần clone sau nạp "kinh nghiệm" (chỉ số hay lệch);
//   hỏng 2 lần liền → Telegram Sếp. Video dựng bằng tuyến mẫu: vk render tự chấm giống mẫu vào .qc.json (lệnh `cham`).
// Lệnh:
//   node bin/mau.mjs clone <video|link> [--ten "…"] [--thu <video thử>] [--nguong 70] [--vong 2] [--id mau-x] [--owner <uid>] [--no-cai]
//   node bin/mau.mjs list [--json] [--owner <uid>] | xoa <id> | ap <id> <dự án> | cham <id> <video> [--words w.json] [--json]
//   (qua vk: node bin/vk.mjs mau …)   Tiến độ: dòng "• [nn%] …"; kết quả: mau/<id>/result.json
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { AI_MODEL, claudeBin, claudeArgs, claudeEnv, loadHoc, lessonsFor } from "./hoc.mjs";

export const KIT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
export const PRESETS = path.join(KIT, "presets");
export const MAU_DIR = process.env.VK_MAU_DIR ? path.resolve(process.env.VK_MAU_DIR) : path.join(KIT, "mau");
export const LOG_FILE = path.join(KIT, "logs/clone-mau.jsonl");
const STYLE_DIR = path.join(KIT, "docs/style-bible");
const THUMBS = path.join(KIT, "assets/preset-thumbs");
const AVS_PY = path.join(KIT, "tools/avs/.venv/bin/python");
const PHAN_TICH = path.join(KIT, "tools/avs/mau_phan_tich.py");
const VK = path.join(KIT, "bin/vk.mjs");
const PUBLIC = process.env.VK_PUBLIC === "1";
const PROJECTS = process.env.VK_PROJECTS ? path.resolve(process.env.VK_PROJECTS) : path.join(KIT, "projects");
export const NGUONG = 70;
export const VIDEO_THU = path.join(MAU_DIR, "_video-thu.mp4");
const W = 1080, H = 1920;

let PCT = 0;
const log = (msg, pct = null) => { if (pct != null) PCT = Math.max(PCT, Math.min(99, Math.round(pct))); console.log(`• [${PCT}%] ${msg}`); };
const r2 = (n) => Math.round(Number(n) * 100) / 100;
const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
export const slugOf = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D")
  .replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase().replace(/^.*$/s, (m) => { if (m.length <= 26) return m; const a = m.slice(0, 27); return a.lastIndexOf("-") > 8 ? a.slice(0, a.lastIndexOf("-")) : m.slice(0, 26); }).replace(/-+$/, "") || "mau"; // ≤ 26: "zz-mau-<tên>" phải ≤ 40 ký tự (vk new cắt tên dự án ở 40) và không đuôi "-" (lỗi 12/11: dự án thử lệch tên)
export class LoiDauVao extends Error {} // lỗi do đầu vào (file/link sai) — không tính là "clone hỏng" của máy

// ---------------- danh mục Video Kit (chỉ dùng thứ có thật) ----------------
export const KNOWN = [
  ...[...fs.readFileSync(path.join(KIT, "src/Video.tsx"), "utf8").match(/const REGISTRY[^{]*\{([\s\S]*?)\};/)[1].matchAll(/(\w+):\s*(?:B2?\.|HfBlock)/g)].map((m) => m[1]),
  ...[...(fs.readFileSync(path.join(KIT, "src/avs/index.ts"), "utf8").match(/const AVS_REGISTRY[^{]*\{([\s\S]*?)\};/)?.[1] ?? "").matchAll(/(\w+):\s*\w+Block/g)].map((m) => m[1]),
];
// khối cần file/ảnh riêng của người dùng hoặc che toàn màn → không cho tuyến mẫu tự bật (không có file thật)
const CAM = new Set(["image", "logo", "pip", "split", "blurFrame", "gif", "lottie", "product", "beforeAfter", "comment", "endCard", "bgSwap", "sticker", "popOut", "behindText", "magazine", "photoBeat", "splitPro", "beforeAfterSteps", "cursor"]);
export const CAPTION_STYLES = ["karaoke", "box", "word", "minimal", "neon", "pop", "bar", "gradient", "typewriter", "podcast"];
export const FONTS = ["Be Vietnam Pro", "Montserrat", "Oswald", "Nunito", "Lobster", "Dancing Script", "Pacifico"];
const TEXT_TOP = new Set(["hook", "chip", "kinetic", "title", "typewriter", "banner", "rank", "pin", "timer", "quote", "glowTitle", "checklist", "compare", "steps"]);
const TOKEN = /^\$(end|s(\d+)\.(start|end)|[\d.]+)([+-][\d.]+)?$/;
const lsFiles = (d, re) => { try { return fs.readdirSync(path.join(KIT, d)).filter((f) => re.test(f)).map((f) => `${d}/${f}`); } catch { return []; } };
export const SFX_FILES = lsFiles("assets/sfx", /\.(wav|mp3|m4a)$/);
export function musicList() {
  const out = [];
  const nj = readJson(path.join(KIT, "assets/music/nhac.json"), {});
  for (const f of lsFiles("assets/music", /\.(m4a|mp3)$/)) out.push({ src: f, bpm: nj[path.basename(f)]?.bpm ?? null, mood: nj[path.basename(f)]?.mood ?? (/nen-nhe/.test(f) ? "nền nhẹ, không nhịp rõ" : "") });
  for (const x of readJson(path.join(KIT, "thuvien/am-thanh/catalog.json"), {}).nhac ?? []) if (fs.existsSync(path.join(KIT, x.file))) out.push({ src: x.file, bpm: x.bpm ?? null, mood: `${x.nhomTen ?? ""} — ${x.dung ?? ""}`.slice(0, 90) });
  return out;
}
const fileOk = (src) => typeof src === "string" && !src.includes("..") && /^(assets|thuvien)\//.test(src) && fs.existsSync(path.join(KIT, src));

// ---------------- chạy tiến trình con (bắt được Dừng) ----------------
let CHILD = null;
function chay(cmd, args, { cwd = KIT, env = process.env, input = null, timeout = 20 * 60e3, onLine = null } = {}) {
  return new Promise((ok) => {
    if (DUNG) return ok({ code: 143, out: "", err: "Đã dừng" });
    const p = spawn(cmd, args, { cwd, env, stdio: ["pipe", "pipe", "pipe"], detached: true });
    CHILD = p;
    let out = "", err = "", buf = "";
    const tm = setTimeout(() => { try { process.kill(-p.pid, "SIGTERM"); } catch {} }, timeout);
    const feed = (d, isErr) => {
      const s = d.toString(); if (isErr) err += s; else out += s;
      if (out.length > 4e6) out = out.slice(-2e6); if (err.length > 4e6) err = err.slice(-2e6);
      if (onLine) { buf += s; const ls = buf.split(/[\r\n]+/); buf = ls.pop(); for (const l of ls) if (l.trim()) onLine(l.trim()); }
    };
    p.stdout.on("data", (d) => feed(d, false)); p.stderr.on("data", (d) => feed(d, true));
    p.on("error", (e) => { clearTimeout(tm); CHILD = null; ok({ code: -1, out, err: err + e.message }); });
    p.on("close", (code, sig) => { clearTimeout(tm); CHILD = null; ok({ code: code ?? (sig ? 143 : 1), out, err }); });
    if (input != null) p.stdin.end(input); else p.stdin.end();
  });
}
let DUNG = false;
// Dừng (nút ✖ / Ctrl-C): giết cả nhóm tiến trình con (vk → remotion → chrome), để luồng chính tự dọn (xoá tuyến thử, dự án zz-, ghi sổ "dung") rồi thoát
for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => { DUNG = true; try { if (CHILD) process.kill(-CHILD.pid, "SIGTERM"); } catch {} setTimeout(() => process.exit(143), 15e3).unref(); });

// ---------------- 1. lấy nguồn + đo ----------------
async function layNguon(src, work) {
  if (/^https?:\/\//i.test(src)) {
    const yt = ["/opt/homebrew/bin/yt-dlp", "/usr/local/bin/yt-dlp"].find((f) => fs.existsSync(f));
    if (!yt) throw new LoiDauVao("Máy chưa có yt-dlp nên chưa tải được link — tải video về rồi chọn file nhé");
    log(`Tải video mẫu từ link…`, 2);
    const r = await chay(yt, ["--no-playlist", "--max-filesize", "400M", "--socket-timeout", "20", "--retries", "2", "-f", "bv*[height<=1920][ext=mp4]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b", "--merge-output-format", "mp4", "-o", path.join(work, "nguon.%(ext)s"), src], { timeout: 4 * 60e3 });
    const f = fs.readdirSync(work).find((x) => /^nguon\.(mp4|mkv|webm|mov)$/.test(x));
    if (r.code !== 0 || !f) throw new LoiDauVao(`Không tải được link (link hỏng, riêng tư hoặc trang chặn tải). ${String(r.err).split("\n").filter((l) => /ERROR/.test(l)).slice(-1)[0]?.replace(/^ERROR:\s*/, "").slice(0, 160) ?? ""}`.trim());
    return path.join(work, f);
  }
  const f = path.resolve(src);
  if (!fs.existsSync(f) || !fs.statSync(f).isFile()) throw new LoiDauVao(`Không thấy file video: ${src}`);
  return f;
}
export async function phanTich(video, outDir, extra = [], [p0, p1] = [0, 100], nhan = "") {
  fs.mkdirSync(outDir, { recursive: true });
  const r = await chay(AVS_PY, [PHAN_TICH, video, outDir, ...extra], { timeout: 12 * 60e3, onLine: (l) => { const m = l.match(/^@@ ([\d.]+) (.*)$/); if (m) log(`${nhan}${m[2]}`, p0 + (p1 - p0) * Number(m[1])); } });
  const an = readJson(path.join(outDir, "analysis.json"));
  if (r.code !== 0 || !an) {
    const m = String(r.err + r.out).match(/LỖI: ([^\n]+)/);
    if (m) throw new LoiDauVao(m[1]);
    throw new Error(`Đo video lỗi: ${String(r.err).trim().split("\n").slice(-2).join(" ").slice(0, 300)}`);
  }
  return an;
}

// SRT → chữ có giờ (chia đều giờ trong mỗi câu) — cho video thử mặc định có phụ đề sẵn
export function srtWords(txt) {
  const out = [];
  for (const b of String(txt).replace(/\r/g, "").split(/\n\s*\n/)) {
    const m = b.match(/(\d+):(\d+):(\d+)[,.](\d+)\s*-->\s*(\d+):(\d+):(\d+)[,.](\d+)\s*\n([\s\S]+)/);
    if (!m) continue;
    const t = (h, mi, se, ms) => Number(h) * 3600 + Number(mi) * 60 + Number(se) + Number(ms) / 1000;
    const a = t(m[1], m[2], m[3], m[4]), z = t(m[5], m[6], m[7], m[8]), ws = m[9].trim().split(/\s+/).filter(Boolean);
    ws.forEach((w, i) => out.push({ w, s: r2(a + ((z - a) * i) / ws.length), e: r2(a + ((z - a) * (i + 1)) / ws.length) }));
  }
  return out;
}

// ---------------- 2. chấm độ giống mẫu ----------------
const hexRgb = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(h ?? "")); return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : null; };
function hsv([r, g, b]) { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0; if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return { h: (h * 60 + 360) % 360, s: mx ? d / mx : 0, v: mx / 255 }; }
export function mauGiong(a, b) {
  const x = hexRgb(a), y = hexRgb(b);
  if (!x && !y) return 1;
  if (!x || !y) return 0.35;
  const p = hsv(x), q = hsv(y);
  if (p.s < 0.18 || q.s < 0.18) return Math.max(0, 1 - Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) / 260) * (p.s < 0.18 && q.s < 0.18 ? 1 : 0.6);
  const dh = Math.min(Math.abs(p.h - q.h), 360 - Math.abs(p.h - q.h));
  return Math.max(0, 1 - dh / 70) * 0.8 + Math.max(0, 1 - Math.abs(p.v - q.v) / 0.6) * 0.2;
}
const tiLe = (a, b, soft) => { a = Math.max(0, Number(a) || 0); b = Math.max(0, Number(b) || 0); return (Math.min(a, b) + soft) / (Math.max(a, b) + soft); };
const gan = (d, full) => Math.max(0, 1 - Math.abs(Number(d) || 0) / full);
// màu nhấn của LỚP CHỮ (không phải màu cảnh quay): màu nhấn các dải chữ, dải hiện lâu nhất trước
const mauNhanChu = (an) => [...(an.text_zones ?? [])].filter((z) => z.accent_color).sort((a, b) => b.present - a.present)[0]?.accent_color ?? null;
/** So 2 bản phân tích (mẫu, bản mình) → { tong 0–100, muc: [{key, ten, mau, ban, diem, trongSo}] } */
// o.capY: tâm phụ đề tuyến ĐẶT (0–1, từ edit.json) — đo trên bản dựng lệch > 0,1 nghĩa là máy đã dời phụ đề để NÉ MẶT người trong video
// (luật chất lượng của Video Kit, do cảnh quay) → mục vị trí không chấm (trọng số 0, vẫn hiện). Tốc độ lời do người nói → chỉ hiện, không chấm.
export function chamDiem(ref, out, nen = null, o = {}) {
  const muc = [];
  const add = (key, ten, mau, ban, sim, trongSo, ghiChu = "") => muc.push({ key, ten, mau, ban, diem: Math.round(Math.max(0, Math.min(1, sim)) * 100), trongSo, ...(ghiChu ? { ghiChu } : {}) });
  add("nhip", "Nhịp đổi hình (cắt + zoom giật)/phút", ref.jump_rate_per_min, out.jump_rate_per_min, tiLe(ref.jump_rate_per_min, out.jump_rate_per_min, 6), 12);
  add("cat", "Cắt cảnh/phút", ref.cut_rate_per_min, out.cut_rate_per_min, tiLe(ref.cut_rate_per_min, out.cut_rate_per_min, 5), 5);
  const ca = ref.captions, cb = out.captions;
  if (ca && cb) {
    const neMat = o.capY != null && Math.abs(cb.yc - o.capY) > 0.1;
    add("pd_vitri", "Vị trí phụ đề (tâm, % chiều cao)", r2(ca.yc * 100), r2(cb.yc * 100), gan(ca.yc - cb.yc, 0.15), neMat ? 0 : 14, neMat ? `tuyến đặt ở ${Math.round(o.capY * 100)}% nhưng máy dời phụ đề để né mặt người trong video này — không chấm` : "");
    add("pd_co", "Cỡ chữ phụ đề (cao dải, %)", r2(ca.h * 100), r2(cb.h * 100), tiLe(ca.h, cb.h, 0.01), 6);
    add("pd_mau", "Màu chữ phụ đề", ca.text_color, cb.text_color, mauGiong(ca.text_color, cb.text_color), 5);
    add("pd_nhan", "Màu nhấn phụ đề", ca.accent_color, cb.accent_color, mauGiong(ca.accent_color, cb.accent_color), 5);
    add("pd_hop", "Hộp nền sau phụ đề", ca.box ? "có" : "không", cb.box ? "có" : "không", ca.box === cb.box ? 1 : 0, 5);
    add("pd_nhip", "Nhịp phụ đề đổi (lần/giây)", ca.change_per_s, cb.change_per_s, tiLe(ca.change_per_s, cb.change_per_s, 0.3), 6);
  } else add("pd_co_khong", "Có phụ đề", ca ? "có" : "không", cb ? "có" : "không", !ca === !cb ? 1 : 0, ca || cb ? 30 : 10);
  const ha = ref.hook ?? {}, hb = out.hook ?? {};
  add("hook", "Hook chữ 0–3s", ha.has_hook ? "có" : "không", hb.has_hook ? "có" : "không", (ha.has_hook === hb.has_hook ? 0.7 : 0) + 0.3 * gan((ha.top_text_first3s ?? 0) - (hb.top_text_first3s ?? 0), 0.15), 10);
  add("chu_tren", "Chữ phía trên (mật độ cả video)", ha.top_text_all, hb.top_text_all, tiLe(ha.top_text_all, hb.top_text_all, 0.03), 5);
  add("mau_nhan", "Màu nhấn lớp chữ", mauNhanChu(ref), mauNhanChu(out), mauGiong(mauNhanChu(ref), mauNhanChu(out)), 6);
  const la = ref.look ?? {}, lb = out.look ?? {};
  add("bao_hoa", "Độ bão hoà màu", la.saturation, lb.saturation, gan(la.saturation - lb.saturation, 0.15), 4);
  add("sang", "Độ sáng", la.brightness, lb.brightness, gan(la.brightness - lb.brightness, 0.2), 3);
  add("tuong_phan", "Độ tương phản", la.contrast, lb.contrast, gan(la.contrast - lb.contrast, 0.1), 2);
  const aa = ref.audio ?? {}, ab = out.audio ?? {};
  // video thử GỐC đã có sẵn nhạc/tiếng nền (vd video Flow) mà mẫu không có nhạc → mục nhạc do cảnh quay, không chấm (trọng số 0, vẫn hiện)
  const nenNhac = !!nen?.audio?.music_likely;
  add("nhac", "Nhạc nền", aa.music_likely ? "có" : "không", ab.music_likely ? "có" : "không", aa.music_likely === ab.music_likely ? 1 : 0, nenNhac ? 0 : 7, nenNhac ? "video thử gốc vốn có nhạc/tiếng nền — có/không nhạc không chấm được (vẫn chấm mức nhạc nếu mẫu có nhạc)" : "");
  if (aa.music_likely && ab.music_likely) add("muc_nhac", "Mức nhạc so giọng (dB)", aa.floor_rel_db, ab.floor_rel_db, gan((aa.floor_rel_db ?? 0) - (ab.floor_rel_db ?? 0), 12), 4);
  add("sfx", "Tiếng hiệu ứng (SFX)/phút", aa.sfx_per_min, ab.sfx_per_min, tiLe(aa.sfx_per_min, ab.sfx_per_min, 8), 4);
  add("toc_do", "Tốc độ lời (chữ/phút)", ref.transcript?.words_per_min, out.transcript?.words_per_min, tiLe(ref.transcript?.words_per_min, out.transcript?.words_per_min, 30), 0, "do người nói trong video — chỉ để xem, không chấm");
  const sw = muc.reduce((t, m) => t + m.trongSo, 0) || 1;
  return { tong: Math.round(muc.reduce((t, m) => t + m.diem * m.trongSo, 0) / sw), muc };
}

/** tâm dải phụ đề tuyến đặt (0–1) từ edit.json (top + nửa chiều cao 1 dòng) */
export function capYTu(ed) { const c = (ed?.layers ?? []).find((l) => l.type === "captions" && l.enabled !== false); return c ? r2(((c.top ?? 1130) + (c.size ?? 86) * 0.65) / 1920) : null; }

// ---------------- 3. kiểm + tự sửa tuyến ----------------
/** Kiểm tuyến sinh ra: chỉ khối/kiểu/font/file có thật, mốc giờ hợp lệ, vùng an toàn. → { loi: [], canhBao: [] } */
export function kiemTuyen(p) {
  const loi = [], cb = [];
  if (!p || typeof p !== "object" || Array.isArray(p)) return { loi: ["tuyến không phải object JSON"], canhBao: [] };
  if (!Array.isArray(p.layers) || !p.layers.length) loi.push("thiếu layers");
  const L = p.layers ?? [];
  if (L[0]?.type !== "$video") loi.push('lớp đầu tiên phải là {"type":"$video"}');
  if (L.filter((l) => l.type === "$video").length !== 1) loi.push("phải có đúng 1 lớp $video");
  if (L.filter((l) => l.type === "$captions").length > 1) loi.push("chỉ được 1 lớp $captions");
  const o = p.options ?? {};
  const num = (v, a, b, ten) => { if (v != null && !(typeof v === "number" && v >= a && v <= b)) loi.push(`${ten} = ${JSON.stringify(v)} ngoài khoảng ${a}–${b}`); };
  num(o.speed, 0.8, 1.5, "options.speed");
  num(o.zoomY, 0.1, 0.9, "options.zoomY");
  num(o.silenceDb, -60, -15, "options.silenceDb");
  num(o.minSilence, 0.15, 2, "options.minSilence");
  if (o.fit != null && !["auto", "cover", "blur"].includes(o.fit)) loi.push(`options.fit "${o.fit}" không có (auto|cover|blur)`);
  if (o.autoZoom != null && !(Array.isArray(o.autoZoom) && o.autoZoom.length <= 4 && o.autoZoom.every((x) => typeof x === "number" && x >= 1 && x <= 1.4))) loi.push("options.autoZoom phải là mảng ≤ 4 số trong 1–1.4");
  if (o.zoomStart != null && !(typeof o.zoomStart === "number" || TOKEN.test(String(o.zoomStart)))) loi.push(`options.zoomStart "${o.zoomStart}" sai mã giờ`);
  const c = o.captions ?? {};
  if (c.style != null && !CAPTION_STYLES.includes(c.style)) loi.push(`captions.style "${c.style}" không có (${CAPTION_STYLES.join("|")})`);
  if (c.font != null && !FONTS.includes(c.font)) loi.push(`captions.font "${c.font}" không có`);
  num(c.top, 200, 1700, "captions.top"); num(c.size, 40, 130, "captions.size"); num(c.wordsPerPage, 1, 9, "captions.wordsPerPage");
  for (const k of ["primary", "accent"]) if (p.theme?.[k] != null && !hexRgb(p.theme[k])) loi.push(`theme.${k} phải là mã màu #RRGGBB`);
  if (p.theme?.font != null && !FONTS.includes(p.theme.font)) loi.push(`theme.font "${p.theme.font}" không có`);
  const timeKeys = ["from", "to", "at"];
  L.forEach((l, i) => {
    const t = l?.type, at = `layer #${i} (${t})`;
    if (!t) return loi.push(`layer #${i} thiếu type`);
    if (t !== "$video" && t !== "$captions" && t !== "$products" && !KNOWN.includes(t)) return loi.push(`${at}: type không có trong Video Kit`);
    if (CAM.has(t) && l.enabled !== false) loi.push(`${at}: khối cần file/ảnh riêng — tuyến mẫu không được bật (đặt "enabled": false hoặc bỏ)`);
    for (const k of timeKeys) if (l[k] != null && !(typeof l[k] === "number" || TOKEN.test(String(l[k])))) loi.push(`${at}: ${k} "${l[k]}" sai mã giờ ($end, $s1.end, $2.5, số…)`);
    if (["sfx", "music", "audio"].includes(t) && l.src != null && !fileOk(l.src)) loi.push(`${at}: không có file âm thanh "${l.src}"`);
    if (["sfx"].includes(t) && l.src == null) loi.push(`${at}: thiếu src`);
    for (const k of ["font"]) if (l[k] != null && !FONTS.includes(l[k])) loi.push(`${at}: font "${l[k]}" không có`);
    if (t === "$captions" || t === "captions") { if (l.style != null && !CAPTION_STYLES.includes(l.style)) loi.push(`${at}: style "${l.style}" không có`); }
    const { note, ...body } = l; const txt = JSON.stringify(body);
    if (/@[a-z0-9_.]{3,}|https?:\/\/|www\.|\.(com|vn|net)\b/i.test(txt)) loi.push(`${at}: có @tên kênh/đường link — không chép tên/handle/watermark của video mẫu`);
    if (l.enabled !== false && txt.includes("✏️") && t !== "hook") cb.push(`${at}: còn chữ mẫu ✏️ mà đang bật (máy sẽ tự tắt lúc dựng)`);
    if (TEXT_TOP.has(t) && typeof l.top === "number" && l.top < 240) cb.push(`${at}: top ${l.top} < 240 (vùng an toàn) — sẽ tự dời`);
  });
  if (!loi.length && !L.some((l) => l.type === "$captions")) cb.push("không có $captions — video dựng ra sẽ không có phụ đề");
  return { loi, canhBao: cb };
}
/** Tự sửa lỗi vặt (kẹp số vào khoảng an toàn, bỏ tên/ID máy tự điền). Trả danh sách đã sửa. */
export function suaTuDong(p) {
  const fix = [];
  const kep = (obj, k, a, b, ten) => { if (typeof obj?.[k] === "number" && (obj[k] < a || obj[k] > b)) { const v = Math.min(b, Math.max(a, obj[k])); fix.push(`${ten} ${obj[k]}→${v}`); obj[k] = v; } };
  p.options ??= {};
  const o = p.options, c = (o.captions ??= {});
  kep(o, "speed", 0.85, 1.3, "tốc độ");
  kep(c, "size", 48, 120, "cỡ phụ đề");
  const maxTop = Math.round(1540 - (c.size ?? 86) * 1.3);
  kep(c, "top", 300, maxTop, "phụ đề top (vùng an toàn đáy 380px)");
  if (o.autoZoom) o.autoZoom = o.autoZoom.map((x) => Math.min(1.3, Math.max(1, Number(x) || 1)));
  for (const l of p.layers ?? []) {
    if (TEXT_TOP.has(l.type) && typeof l.top === "number" && l.top < 240) { fix.push(`${l.type} top ${l.top}→240 (vùng an toàn)`); l.top = 240; }
    if (l.type === "cta" && typeof l.left === "number" && l.left > 470) { fix.push(`cta left ${l.left}→470`); l.left = 470; }
    if (l.type === "$video") { kep(l, "brightness", 0.9, 1.08, "sáng"); kep(l, "contrast", 0.92, 1.18, "tương phản"); kep(l, "saturate", 0.75, 1.35, "bão hoà"); kep(l, "vignette", 0, 0.4, "viền tối"); if (l.look === "bright") { delete l.look; fix.push('bỏ look "bright" (dễ cháy sáng)'); } }
    if (["sfx"].includes(l.type)) kep(l, "volume", 0.1, 0.7, "âm lượng SFX");
    if (l.type === "music") { kep(l, "volume", 0.05, 0.8, "nhạc"); kep(l, "duck", 0.02, 0.5, "nhạc khi nói"); }
    if (CAM.has(l.type) && l.enabled !== false) { l.enabled = false; fix.push(`tắt khối ${l.type} (cần file riêng)`); }
    // emoji mặc định nổ/bay ở góc phải dưới (900,1500) → lấn cột nút like/share (kiem-template 12/11): đưa vào giữa
    if (l.type === "emoji" && l.enabled !== false) { if (!(typeof l.x === "number" && l.x <= 640)) { fix.push(`emoji x ${l.x ?? "mặc định"}→540`); l.x = 540; } if (!(typeof l.y === "number" && l.y >= 600 && l.y <= 1300)) { fix.push(`emoji y ${l.y ?? "mặc định"}→760`); l.y = 760; } }
  }
  return fix;
}

// ---------------- 4. Claude ----------------
// đọc JSON trong câu trả lời: thử mọi khối ```json, rồi tới khối {…} cân ngoặc dài nhất (Claude đôi khi viết thêm khối/ghi chú sau JSON)
export function docJson(raw) {
  const t = String(raw ?? "");
  const thu = [];
  for (const m of t.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)) thu.push(m[1]);
  for (let i = t.indexOf("{"); i >= 0 && thu.length < 40; i = t.indexOf("{", i + 1)) {
    let d = 0, str = false, esc = false;
    for (let k = i; k < t.length; k++) {
      const c = t[k];
      if (str) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') str = false; continue; }
      if (c === '"') str = true; else if (c === "{") d++; else if (c === "}" && --d === 0) { thu.push(t.slice(i, k + 1)); break; }
    }
    if (thu.length && t.indexOf("{", i + 1) > i + thu[thu.length - 1].length) i += thu[thu.length - 1].length - 1;
  }
  let loi = null;
  for (const c of thu.sort((a, b) => b.length - a.length)) {
    try { const j = JSON.parse(c.replace(/[“”]/g, '"').replace(/,\s*([}\]])/g, "$1")); if (j && typeof j === "object" && (j.preset || j.meta)) return j; } catch (e) { loi = e; }
  }
  throw new Error(`JSON lỗi cú pháp${loi ? ": " + loi.message : " (không thấy khối JSON)"}`);
}
async function goiClaude(system, prompt, cwd, isUser, lan = 0) {
  const args = claudeArgs(system, AI_MODEL);
  const ti = args.indexOf("--tools"); if (ti >= 0) args[ti + 1] = "Read";
  args.push("--allowedTools", "Read");
  const t = Date.now();
  const r = await chay(claudeBin(), args, { cwd, env: claudeEnv(isUser), input: prompt, timeout: 9 * 60e3 });
  let res = null; try { res = JSON.parse(r.out); } catch {}
  if (!res || res.is_error || !res.result) { const why = res?.result ?? (String(r.err || r.out).trim().slice(0, 200) || `mã ${r.code}`); throw new Error(`Claude không trả lời được (${why})`); }
  try { return { json: docJson(res.result), giay: Math.round((Date.now() - t) / 1000), cost: res.total_cost_usd ?? null }; }
  catch (e) {
    if (lan >= 1 || DUNG) throw e;
    log(`⚠ Claude trả ${e.message} — hỏi lại 1 lần`);
    const g = await goiClaude(system, `${prompt}\n\n## LƯU Ý: lần trước bạn trả JSON lỗi (${e.message}). Trả lại đúng 1 khối \`\`\`json hợp lệ, không chú thích, không dấu phẩy thừa, không thêm khối khác.`, cwd, isUser, lan + 1);
    return { ...g, cost: (g.cost ?? 0) + (res.total_cost_usd ?? 0) };
  }
}
const SYSTEM_TAO = `Bạn là editor video ngắn 9:16 chuyên GIẢI MÃ cách edit của 1 video mẫu rồi viết lại thành TUYẾN (preset JSON) cho bộ dựng VIDEO-KIT (Remotion, khung 1080×1920).
Bạn không xem được chuyển động — chỉ có contact sheet (lưới khung có giờ, ô đỏ CUT = điểm cắt) + ảnh dải chữ + số đo máy. BẮT BUỘC mở bằng Read MỌI file ảnh được liệt kê trước khi viết.
MỤC TIÊU: video MỚI của người dùng (người nói khác, cảnh khác) dựng bằng tuyến này phải trông GIỐNG CÁCH EDIT của mẫu: vị trí/cỡ/màu/kiểu phụ đề, số chữ mỗi trang, hook chữ đầu video có hay không, chữ phía trên, màu nhấn, nhịp đổi hình (zoom giật/cắt), nhạc nền + mức nhạc, SFX, độ sáng/bão hoà. Máy sẽ DỰNG THẬT rồi ĐO LẠI bằng cùng bộ đo để chấm độ giống.
LUẬT BẮT BUỘC:
1. Chỉ dùng type trong danh sách TYPE; captions.style, font, file sfx/nhạc chỉ lấy trong danh sách. Lớp đầu tiên {"type":"$video"}; phụ đề = 1 lớp {"type":"$captions"} (mẫu KHÔNG có phụ đề theo lời thì bỏ lớp này).
2. Không dùng khối cần file/ảnh riêng (image, logo, pip, product, comment, endCard, gif, lottie, split, sticker…) — nếu thật cần thì "enabled": false kèm note.
3. KHÔNG chép logo, tên kênh, @handle, watermark, link, tên sản phẩm/giá/nội dung riêng của video mẫu. Chữ hook/tiêu đề dùng mã tự điền theo lời video mới: "{{s1.short}}", "{{s1}}", "{{s2.upper}}"; mốc giờ: số, "$end", "$end-2", "$s1.end", "$s2.start+0.3".
4. Vùng an toàn Reels/TikTok: khối chữ phía trên top ≥ 240; phụ đề top ≤ 1540 − size×1.3; không lấn lề phải 140px; cta left ≤ 470.
5. Chất lượng: không cháy sáng/bệt màu — lớp $video chỉ chỉnh nhẹ: brightness 0.92–1.06, contrast 0.95–1.15, saturate 0.8–1.3, vignette ≤ 0.3, look (warm|cool|vivid|cinema|vintage|dim|bw) chỉ khi mẫu rõ ràng có màu đó. Video mẫu màu tự nhiên → đừng chỉnh màu.
6. Nhịp: options.autoZoom = các cỡ zoom luân phiên (1–1.3), máy đổi cỡ ở ĐẦU MỖI CÂU (luật chất lượng: không đổi khung giữa câu); cutSilence true = cắt khoảng lặng (jump cut); speed 0.9–1.2. Muốn nhịp đổi hình dày hơn: autoZoom chênh rõ (≥ 0.1, 3 cỡ), bật cutSilence, thêm lớp "transition"/"flash" ở "$s2.start", "$s3.start"… (mỗi cái kèm sfx whoosh) — tối đa 4 lớp. Mẫu tĩnh (ít đổi hình) → autoZoom [1,1.04] hoặc bỏ.
7. Nhạc: mẫu có nhạc nền → 1 lớp "music" (src trong danh sách, chọn BPM/mood gần mẫu; volume = mức khi không nói, duck = mức khi đang nói). Không có nhạc → không thêm music.
8. NỀN MÓNG để video dựng ra không bị cổng chất lượng chặn: mẫu có nhạc → đúng 1 lớp "music" liền from 0 to "$end" (không chia đoạn); không để khoảng chết; khối chữ đầu video có thể hiện từ 0 (máy tự dời khớp giọng). Máy tự đặt ngưỡng cổng khoảng im (mục "gate") — đừng viết.
9. Đổi số đo sang khung 1080×1920 theo "GỢI Ý SỐ" (máy tính sẵn từ số đo) trừ khi ảnh cho thấy rõ khác.
TRẢ LỜI: đúng 1 khối \`\`\`json:
{"meta":{"ten":"tên style ngắn tiếng Việt ≤ 40 ký tự (KHÔNG tên kênh/người)","mo_ta":"1–2 câu: hợp loại video nào","seen":["điều bạn thấy trong ảnh (≤ 8 ý, cụ thể: vị trí, màu, cỡ, nhịp)"]},
 "preset":{"description":"…","options":{…},"theme":{"primary":"#…","accent":"#…","avoidFaces":true},"layers":[…]},
 "notes":"markdown ≤ 1400 ký tự cho AI đạo diễn: phụ đề (kiểu, cỡ, vị trí, viết hoa, màu nhấn), hook, chữ nhấn, màu, nhịp zoom/cắt, nhạc/SFX — có số đo"}`;

function goiYSo(an) {
  const g = {};
  const c = an.captions;
  if (c) {
    const lines = c.h > 0.075 ? 2 : 1;
    g.captions_size = Math.round(Math.min(118, Math.max(54, (c.h * H) / (1.25 * lines) * 1.05)));
    g.captions_top = Math.round(c.y0 * H - 8);
    g.captions_style_goi_y = c.box ? "box (có hộp nền tối)" : "karaoke/pop/bar/word… (không hộp nền) — xem ảnh";
    g.captions_wordsPerPage_goi_y = c.change_per_s >= 1.6 ? "1–2 (đổi rất nhanh)" : c.change_per_s >= 0.8 ? "2–3" : "3–5";
  } else g.captions = "mẫu không thấy phụ đề theo lời";
  const j = an.jump_rate_per_min ?? 0;
  g.nhip = `${j}/phút đổi hình (gồm ${an.cut_rate_per_min ?? 0}/phút cắt cảnh) — ${j >= 30 ? "rất dày: autoZoom 3 cỡ chênh ≥ 0.12 + cutSilence + 2–4 transition/flash" : j >= 12 ? "vừa: autoZoom 2–3 cỡ chênh ~0.1" : "thưa: zoom nhẹ hoặc không"}`;
  const a = an.audio ?? {};
  if (a.music_likely) {
    const fr = a.floor_rel_db ?? -12;
    g.music = { bpm_mau: a.bpm ?? null, volume: r2(Math.min(0.7, Math.max(0.15, 0.4 + (fr + 10) * 0.03))), duck: r2(Math.min(0.35, Math.max(0.05, 0.12 + (fr + 10) * 0.012))), ghi_chu: "chuẩn đo: volume 0.4 + duck 0.12 → mức nhạc so giọng ≈ −9,5 dB; nhạc nhỏ hơn mẫu thì tăng, to hơn thì giảm" };
  } else g.music = "không có nhạc nền rõ";
  g.sfx = `${a.sfx_per_min ?? 0}/phút${(a.transients_on_cuts ?? []).length ? ` (${a.transients_on_cuts.length} cái trùng điểm đổi hình → sfx whoosh/pop đúng lúc đổi)` : ""}`;
  g.hook = an.hook?.has_hook ? "CÓ chữ to phía trên 0–3s (hook/kinetic/title)" : "không có hook chữ riêng 0–3s";
  const lk = an.look ?? {};
  g.mau = `sáng ${lk.brightness}, tương phản ${lk.contrast}, bão hoà ${lk.saturation} (video thường: sáng 0.45–0.55, bão hoà 0.2–0.3)`;
  return g;
}
const tomTatAn = (an) => ({
  thoi_luong: an.duration, khung: `${an.width}x${an.height} (${an.aspect})`, cat_canh: an.cuts?.slice(0, 40), cat_moi_phut: an.cut_rate_per_min, doi_hinh_moi_phut: an.jump_rate_per_min,
  canh_TB_giay: an.avg_shot_s, chuyen_dong: an.motion, look: an.look, mau_nhan_khung: (an.accents ?? []).slice(0, 4), bang_mau: (an.palette ?? []).slice(0, 5).map((p) => `${p.hex} ${Math.round(p.share * 100)}%`),
  vung_chu: an.text_zones, phu_de: an.captions, hook: an.hook, loi: { so_chu: an.transcript?.n_words, chu_moi_phut: an.transcript?.words_per_min, trich: String(an.transcript?.text ?? "").slice(0, 400) },
  ti_le_co_loi: an.speech_ratio, am_thanh: an.audio,
});
const VI_DU = ["meo", "kechuyen", "story"];
function promptTao(an, files, kinhNghiem, baiHoc) {
  const vd = VI_DU.map((n) => { const j = readJson(path.join(PRESETS, `${n}.json`)); return j ? `### ${n}.json\n\`\`\`json\n${JSON.stringify(j)}\n\`\`\`` : ""; }).join("\n");
  let guide = ""; try { guide = fs.readFileSync(path.join(KIT, "docs/CHATGPT.md"), "utf8"); } catch {}
  return `## ẢNH CẦN MỞ (Read) — trong thư mục hiện tại
${files.map((f) => `- ${f}`).join("\n")}

## SỐ ĐO VIDEO MẪU (máy đo, heuristic — y tính theo tỉ lệ chiều cao 0–1)
\`\`\`json
${JSON.stringify(tomTatAn(an), null, 1)}
\`\`\`

## GỢI Ý SỐ (đã đổi sang khung 1080×1920)
\`\`\`json
${JSON.stringify(goiYSo(an), null, 1)}
\`\`\`
${kinhNghiem ? `\n## KINH NGHIỆM TỪ CÁC LẦN CLONE TRƯỚC (máy đo được — làm đúng ngay từ đầu)\n${kinhNghiem}\n` : ""}${baiHoc ? `\n## BÀI HỌC CHUNG CỦA CHỦ KÊNH (áp cho mọi tuyến)\n${baiHoc}\n` : ""}
## TYPE CÓ THẬT
${KNOWN.join(", ")}
## captions.style: ${CAPTION_STYLES.join(" | ")}
## font: ${FONTS.join(" | ")}
## SFX: ${SFX_FILES.join(", ")}
## NHẠC (src · bpm · mood)
${musicList().map((m) => `- ${m.src} · ${m.bpm ?? "?"} · ${m.mood}`).join("\n")}

## VÍ DỤ TUYẾN CÓ SẴN (đúng schema — đừng chép, chỉ xem cách viết)
${vd}

## HƯỚNG DẪN SCHEMA CỦA VIDEO-KIT
${guide}

Giờ hãy mở ảnh, giải mã cách edit và trả về JSON như luật.`;
}
function promptSuaLoi(loi, prev) {
  return `## TUYẾN VỪA VIẾT BỊ LỖI KIỂM TRA — sửa hết rồi trả lại TOÀN BỘ JSON (meta, preset, notes) đúng định dạng
${loi.map((x) => `- ${x}`).join("\n")}

## Bản vừa viết
\`\`\`json
${JSON.stringify(prev)}
\`\`\``;
}
// chênh lệch → gợi ý cụ thể (máy tính) để Claude chỉnh đúng chỗ
function goiYChinh(ref, out, cham, preset) {
  const g = [];
  const o = preset.options ?? {}, c = o.captions ?? {};
  for (const m of [...cham.muc].sort((a, b) => (100 - b.diem) * b.trongSo - (100 - a.diem) * a.trongSo)) {
    if (m.diem >= 85) continue;
    if (m.key === "pd_vitri" && ref.captions && out.captions) g.push(`Phụ đề bản mình ở ${m.ban}% chiều cao, mẫu ${m.mau}% → chỉnh captions.top khoảng ${Math.round((ref.captions.yc - out.captions.yc) * H) > 0 ? "+" : ""}${Math.round((ref.captions.yc - out.captions.yc) * H)}px (hiện ${c.top ?? 1130}). Nếu cảnh có mặt người ở vùng đó, máy tự né mặt nên có thể bị dời.`);
    else if (m.key === "pd_co" && ref.captions && out.captions) g.push(`Dải phụ đề cao ${m.ban}% vs mẫu ${m.mau}% → captions.size ×${r2(ref.captions.h / Math.max(0.01, out.captions.h))} (hiện ${c.size ?? 86}) hoặc đổi wordsPerPage (nhiều chữ → 2 dòng → cao hơn).`);
    else if (m.key === "nhip") g.push(`Nhịp đổi hình bản mình ${m.ban}/phút vs mẫu ${m.mau}/phút → ${Number(m.ban) < Number(m.mau) ? `đổi hình dày hơn: autoZoom 3 cỡ chênh rõ ≥ 0.1, bật cutSilence, thêm transition/flash ở đầu câu ("$s2.start"…)` : "giảm đổi hình: autoZoom nhẹ [1,1.04] / bớt transition/flash"} (hiện autoZoom ${JSON.stringify(o.autoZoom ?? null)}, cutSilence ${o.cutSilence ?? true}).`);
    else if (m.key === "hook") g.push(`Hook chữ 0–3s: mẫu ${m.mau}, bản mình ${m.ban} → ${m.mau === "có" ? "thêm/bật khối hook hoặc kinetic chữ to 0–2.5s phía trên (top 240–420)" : "bỏ/tắt khối chữ to phía trên 0–3s"}.`);
    else if (m.key === "nhac") g.push(`Nhạc nền: mẫu ${m.mau}, bản mình ${m.ban} → ${m.mau === "có" ? "thêm lớp music (volume ~0.45, duck ~0.15)" : "bỏ lớp music"}.`);
    else if (m.key === "muc_nhac") g.push(`Mức nhạc so giọng bản mình ${m.ban} dB vs mẫu ${m.mau} dB → ${Number(m.ban) < Number(m.mau) ? "tăng" : "giảm"} music volume/duck.`);
    else if (m.key === "pd_hop") g.push(`Hộp nền phụ đề: mẫu ${m.mau}, bản mình ${m.ban} → ${m.mau === "có" ? 'captions.style "box"' : 'bỏ kiểu "box"/"typewriter"/"podcast"'}.`);
    else if (m.key === "pd_nhip") g.push(`Phụ đề đổi ${m.ban} lần/giây vs mẫu ${m.mau} → ${Number(m.ban) < Number(m.mau) ? "ít chữ mỗi trang hơn (wordsPerPage giảm) hoặc kiểu pop/word" : "nhiều chữ mỗi trang hơn"}.`);
    else if (["pd_mau", "pd_nhan", "mau_nhan"].includes(m.key)) g.push(`${m.ten}: mẫu ${m.mau}, bản mình ${m.ban} → chỉnh theme.primary/accent hoặc captions.color/activeColor cho gần màu mẫu.`);
    else if (m.key === "sfx") g.push(`SFX ${m.ban}/phút vs mẫu ${m.mau}/phút → ${Number(m.ban) < Number(m.mau) ? "thêm" : "bớt"} lớp sfx.`);
    else if (m.key === "chu_tren") g.push(`Chữ phía trên: mẫu ${m.mau}, bản mình ${m.ban} → ${Number(m.ban) < Number(m.mau) ? "thêm/kéo dài chip/title/kinetic phía trên" : "bớt chữ phía trên"}.`);
    else if (["bao_hoa", "sang", "tuong_phan"].includes(m.key)) g.push(`${m.ten}: mẫu ${m.mau}, bản mình ${m.ban} → chỉnh nhẹ $video saturate/brightness/contrast (trong khoảng an toàn) — phần lớn do cảnh quay khác nhau, đừng ép quá tay.`);
    else if (m.key === "toc_do") g.push(`Tốc độ lời ${m.ban} vs mẫu ${m.mau} chữ/phút → ${Number(m.ban) < Number(m.mau) ? "tăng speed / bật cutSilence" : "giảm speed"}.`);
  }
  return g.slice(0, 9);
}
function promptChinh(vong, cham, ref, out, preset, prevJson, qc) {
  return `## KẾT QUẢ DỰNG THỬ VÒNG ${vong}: ĐIỂM GIỐNG MẪU ${cham.tong}/100 (cần ≥ ${NGUONG})
Bảng chỉ số (mẫu ↔ bản mình, điểm 0–100, trọng số):
${cham.muc.map((m) => `- ${m.ten}: mẫu ${m.mau ?? "?"} · bản mình ${m.ban ?? "?"} → ${m.diem} (×${m.trongSo})`).join("\n")}
${qc?.length ? `\nQC hình báo: ${qc.join(" · ")}\n` : ""}
## GỢI Ý CHỈNH (máy tính từ chênh lệch)
${goiYChinh(ref, out, cham, preset).map((x) => `- ${x}`).join("\n") || "- (không có)"}

Mở lại compare.jpg (hàng trên = mẫu, hàng dưới = bản mình) nếu cần. Chỉnh tuyến cho GIỐNG MẪU hơn ở các chỉ số điểm thấp, giữ phần đã giống.
Trả lại TOÀN BỘ JSON (meta, preset, notes) đúng định dạng.

## Bản đang dùng
\`\`\`json
${JSON.stringify(prevJson)}
\`\`\``;
}

// ---------------- 5. vòng phản hồi: sổ clone, kinh nghiệm, báo Sếp ----------------
export function docLog() {
  try { return fs.readFileSync(LOG_FILE, "utf8").split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); } catch { return []; }
}
function ghiLog(e) { fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true }); fs.appendFileSync(LOG_FILE, JSON.stringify(e) + "\n"); }
/** Kinh nghiệm từ ≤ 12 lần clone thật gần nhất: chỉ số hay lệch nhất (điểm TB vòng đầu) → nạp vào prompt lần sau. */
export function kinhNghiem(entries = docLog()) {
  const ds = entries.filter((e) => !e.thu && Array.isArray(e.vong) && e.vong[0]?.muc).slice(-12);
  if (ds.length < 1) return "";
  const by = {};
  for (const e of ds) for (const m of e.vong[0].muc) (by[m.key] ??= { ten: m.ten, d: [] }).d.push(m.diem);
  const yeu = Object.values(by).map((x) => ({ ten: x.ten, tb: Math.round(x.d.reduce((a, b) => a + b, 0) / x.d.length), n: x.d.length })).filter((x) => x.tb < 75).sort((a, b) => a.tb - b.tb).slice(0, 5);
  if (!yeu.length) return "";
  return yeu.map((x) => `- Vòng 1 các lần trước hay lệch "${x.ten}" (điểm TB ${x.tb}/100 qua ${x.n} lần) — bám sát GỢI Ý SỐ cho mục này.`).join("\n");
}
/** Clone hỏng LIỀN (lỗi máy hoặc chưa đạt; lỗi đầu vào / tự dừng / chạy thử không tính): báo Sếp ở lần hỏng thứ 2, 4, 6… liên tiếp. */
export function canBao(entries = docLog()) {
  const ds = entries.filter((e) => !e.thu && !["dau-vao-sai", "dung"].includes(e.ketCuc));
  let k = 0;
  for (let i = ds.length - 1; i >= 0 && ["loi", "chua-dat"].includes(ds[i].ketCuc); i--) k++;
  return k >= 2 && k % 2 === 0;
}
function baoSep(e) {
  if (process.env.VK_MAU_KHONG_BAO === "1") return log("(chế độ thử: không gửi Telegram)");
  const tg = path.join(os.homedir(), "apps/bot-noi-bo/scripts/tieu-my-gui-telegram.js");
  if (!fs.existsSync(tg)) return;
  const tf = path.join(KIT, "logs/clone-mau-canh-bao.txt");
  fs.writeFileSync(tf, [...docLog().slice(-5), e].map((x) => JSON.stringify(x)).join("\n") + "\n");
  spawn(process.execPath, [tg, tf, "--chu-thich", `⚠️ Video Kit 🧬 Clone mẫu edit hỏng 2 lần liền (lần cuối: ${e.id} — ${e.ketCuc}${e.loi ? ": " + String(e.loi).slice(0, 160) : ` điểm ${e.diem}`}). File kèm = 6 lần clone gần nhất.`], { detached: true, stdio: "ignore" }).unref();
  log("📨 Đã báo Sếp qua Telegram (clone hỏng 2 lần liền)");
}

// ---------------- 6. dựng thử ----------------
const OPT_NEW = ["speed", "cutSilence", "silenceDb", "minSilence", "fit", "giuMau", "tightSrt", "transcribe", "lang"];
async function vk(args, [p0, p1], nhan, env = {}) {
  let last = ""; const lines = [];
  const r = await chay(process.execPath, [VK, ...args], { env: { ...process.env, VK_NO_NOTIFY: "1", VK_MAU_KHONG_CHAM: "1", ...env }, timeout: 15 * 60e3, onLine: (l) => {
    const m = l.match(/Rendered (\d+)\/(\d+)/);
    if (m) { const k = Number(m[1]) / Number(m[2]); if (Number(m[1]) % 60 === 0) log(`${nhan}: dựng khung ${m[1]}/${m[2]}`, p0 + (p1 - p0) * (0.3 + 0.6 * k)); return; }
    if (l.startsWith("•")) { last = l.slice(1).trim(); lines.push(last); if (!/^Encoded|Stitching/.test(last)) log(`${nhan}: ${last.slice(0, 140)}`); }
    else if (l.startsWith("✖")) last = l;
  } });
  return { ...r, last, lines };
}
// DỰNG THỬ = ĐƯỜNG DÙNG THẬT (12/11/2026, người điều phối: thử bằng --no-daodien/--no-tu-sua thì cổng "khoảng im" bị bỏ qua → tuyến đạt khi thử
// nhưng bị chặn khi Sếp dùng): vk new có AI đạo diễn + sổ bài học + SRT (nếu có) → vk render có cổng đo âm thanh thật (tự sửa) + QC.
// Chỉ bỏ AI review chấm nội dung (--no-review) cho đỡ 3–5 phút mỗi vòng; test tests/clone-mau.mjs chạy cả review trên video Family thật.
async function thuDung(id, video, work, vong) {
  const name = `zz-${id}`;
  const dir = path.join(PROJECTS, name);
  const a = 30 + vong * 20;
  const srt = video.replace(/\.[^.]+$/, ".srt"); // video thử kèm phụ đề chuẩn (giọng bé Flow — Whisper nghe kém), như thợ Family
  const r = await vk(["new", video, "--tuyen", id, "--name", name, "--force", "--no-render", ...(fs.existsSync(srt) ? ["--srt", srt] : [])], [a, a + 8], `Vòng ${vong} · tạo dự án thử (AI đạo diễn)`);
  if (r.code !== 0) throw new Error(`Tạo dự án thử lỗi: ${r.last || String(r.err).slice(-300)}`);
  const ed = readJson(path.join(dir, "edit.json"), {});
  const words = (ed.layers ?? []).find((l) => l.type === "captions")?.words ?? [];
  fs.rmSync(path.join(dir, "out.mp4"), { force: true });
  const rr = await vk(["render", name, "--no-drive", "--no-review"], [a + 8, a + 16], `Vòng ${vong} · dựng thử`);
  const out = path.join(dir, "out.mp4");
  const chan = rr.lines.filter((l) => /⛔ (Lỗi chặn xuất|Lỗi hình chặn xuất)/.test(l)).map((l) => l.replace(/^.*⛔\s*/, ""));
  if (!fs.existsSync(out)) {
    if (chan.length) return { dir, name, out: null, qc: { block: chan }, words: null, coLoi: words.length, chan };
    throw new Error(`Dựng thử lỗi: ${rr.last || String(rr.err).split("\n").filter(Boolean).slice(-3).join(" ").slice(0, 300)}`);
  }
  const qc = readJson(path.join(dir, ".qc.json"), {});
  const wf = path.join(work, `vong-${vong}`, "words.json");
  fs.mkdirSync(path.dirname(wf), { recursive: true });
  const ed2 = readJson(path.join(dir, "edit.json"), {});
  fs.writeFileSync(wf, JSON.stringify(((ed2.layers ?? []).find((l) => l.type === "captions")?.words ?? words).map(({ w, s, e }) => ({ w, s, e }))));
  return { dir, name, out, qc, words: wf, coLoi: words.length, chan: [] };
}

// ---------------- 7. cài / liệt kê / xoá ----------------
export const presetPath = (id) => path.join(PRESETS, `${id}.json`);
export function listMau(owner = null) {
  const out = [];
  for (const f of fs.existsSync(PRESETS) ? fs.readdirSync(PRESETS) : []) {
    if (!/^mau-[a-z0-9-]+\.json$/.test(f)) continue;
    const j = readJson(path.join(PRESETS, f)); if (!j?.mau) continue;
    const id = f.replace(/\.json$/, "");
    if (owner && j.mau.owner && j.mau.owner !== owner) continue;
    out.push({ id, ten: j.mau.ten, mo_ta: j.description, diem: j.mau.diem, trangThai: j.mau.trangThai, at: j.mau.at, owner: j.mau.owner ?? null, nguon: j.mau.nguon, seen: j.mau.seen ?? [] });
  }
  // lần clone chưa đạt (không cài tuyến) vẫn hiện để xem lý do / xoá
  for (const d of fs.existsSync(MAU_DIR) ? fs.readdirSync(MAU_DIR) : []) {
    if (!/^mau-[a-z0-9-]+$/.test(d) || out.some((x) => x.id === d)) continue;
    const r = readJson(path.join(MAU_DIR, d, "result.json")); if (!r) continue;
    if (owner && r.owner && r.owner !== owner) continue;
    out.push({ id: d, ten: r.ten ?? d, mo_ta: r.mo_ta ?? "", diem: r.diem ?? null, trangThai: r.ketCuc, at: r.at, owner: r.owner ?? null, nguon: r.nguon, loi: r.loi ?? null, seen: r.seen ?? [] });
  }
  return out.sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
}
export function xoaMau(id) {
  if (!/^mau-[a-z0-9-]{1,60}$/.test(id)) throw new Error("id mẫu không hợp lệ");
  const xs = [presetPath(id), path.join(STYLE_DIR, `${id}.md`), path.join(THUMBS, `${id}.jpg`), path.join(MAU_DIR, id), path.join(PROJECTS, `zz-${id}`)];
  let n = 0; for (const f of xs) if (fs.existsSync(f)) { fs.rmSync(f, { recursive: true, force: true }); n++; }
  return n;
}
function idMoi(ten, want) {
  if (want) { if (!/^mau-[a-z0-9]+(-[a-z0-9]+)*$/.test(want) || want.length > 34) throw new LoiDauVao("--id phải dạng mau-<chữ-thường-không-dấu>"); return want; }
  const base = `mau-${slugOf(ten)}`;
  let id = base, k = 2;
  while (fs.existsSync(presetPath(id)) || fs.existsSync(path.join(MAU_DIR, id))) id = `${base}-${k++}`;
  return id;
}

// ---------------- 8. CLONE ----------------
export async function clone(src, o = {}) {
  const t0 = Date.now();
  const nguong = Number(o.nguong ?? NGUONG), soVong = Math.min(3, Math.max(0, Number(o.vong ?? 2)));
  const tmpId = o.id ?? null;
  let id = tmpId ?? `mau-tam-${crypto.randomBytes(3).toString("hex")}`;
  let work = path.join(MAU_DIR, id);
  fs.rmSync(work, { recursive: true, force: true });
  fs.mkdirSync(work, { recursive: true });
  const e = { at: t0, id, nguon: String(src).slice(0, 300), owner: o.owner ?? null, thu: !!process.env.VK_MAU_TEST, vong: [], ketCuc: "loi" };
  let res = null;
  try {
    log(`🧬 Bắt đầu clone mẫu edit: ${path.basename(String(src)).slice(0, 80)}`, 1);
    const video = await layNguon(src, work);
    // video thử: của người dùng (--thu) hoặc video thử mặc định
    const thu = path.resolve(o.thu ?? VIDEO_THU);
    if (!fs.existsSync(thu)) throw new LoiDauVao(`Không thấy video thử ${thu}`);
    const ref = await phanTich(video, path.join(work, "mau"), [], [3, 18], "Đo video mẫu: ");
    if (!ref.transcript?.n_words || ref.transcript.n_words < 4 || (ref.speech_ratio ?? 0) < 0.1)
      throw new LoiDauVao("Video mẫu không có lời nói rõ — Video Kit dựng theo lời (phụ đề, hook, nhịp cắt theo câu) nên cần mẫu có người nói. Chọn video mẫu có thoại.");
    if (ref.audio?.silent) throw new LoiDauVao("Video mẫu không có tiếng — chọn video có thoại");
    GATE_MAU = gateTu(ref);
    log(`Mẫu: ${ref.duration}s · ${ref.jump_rate_per_min}/phút đổi hình · phụ đề ${ref.captions ? `${Math.round(ref.captions.yc * 100)}% chiều cao${ref.captions.box ? ", có hộp" : ""}` : "không thấy"} · hook ${ref.hook?.has_hook ? "có" : "không"} · nhạc ${ref.audio?.music_likely ? `có${ref.audio.bpm ? " " + Math.round(ref.audio.bpm) + " BPM" : ""}` : "không"}`, 19);
    // bản xem mẫu 540p (giữ để xem lại, nguồn tải lên có thể bị dọn)
    spawnSync("ffmpeg", ["-v", "error", "-y", "-i", video, "-t", "90", "-vf", "scale=540:-2", "-c:v", "libx264", "-crf", "28", "-preset", "veryfast", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", path.join(work, "mau.mp4")]);
    for (const f of fs.readdirSync(path.join(work, "mau"))) if (/^(sheet_\d+|text_zones)\.jpg$/.test(f)) fs.copyFileSync(path.join(work, "mau", f), path.join(work, f));
    const files = fs.readdirSync(work).filter((f) => /^(sheet_\d+|text_zones)\.jpg$/.test(f)).sort();
    const isUser = PUBLIC;
    const hocDir = process.env.VK_HOC ? path.resolve(process.env.VK_HOC) : PUBLIC ? null : path.join(KIT, "hoc");
    const baiHoc = hocDir ? lessonsFor(loadHoc(hocDir), "*").map((l) => `- ${l.text}`).slice(0, 12).join("\n") : "";
    const kn = kinhNghiem();
    if (kn) log(`📚 Nạp kinh nghiệm ${kn.split("\n").length} điều từ các lần clone trước`);
    log("Claude đang xem contact sheet + số đo để viết tuyến…", 20);
    let g = await goiClaude(SYSTEM_TAO, promptTao(ref, files, kn, baiHoc), work, isUser);
    let cost = g.cost ?? 0;
    e.claudeGiay = [g.giay];
    // kiểm schema → Claude sửa (≤ 2 vòng)
    const kiem = async (gj) => {
      for (let k = 0; ; k++) {
        const p = gj.json?.preset;
        const fx = p && typeof p === "object" ? suaTuDong(p) : [];
        if (fx.length) log(`🔧 Tự sửa: ${fx.join(" · ").slice(0, 200)}`);
        const kq = kiemTuyen(p);
        if (!kq.loi.length) return gj;
        if (k >= 2) throw new Error(`Tuyến Claude viết vẫn lỗi sau 2 lần sửa: ${kq.loi.slice(0, 4).join("; ")}`);
        log(`⚠ Tuyến lỗi ${kq.loi.length} chỗ (${kq.loi[0].slice(0, 80)}) — gửi Claude sửa (${k + 1}/2)`);
        gj = await goiClaude(SYSTEM_TAO, promptSuaLoi(kq.loi, gj.json), work, isUser); cost += gj.cost ?? 0; e.claudeGiay.push(gj.giay);
      }
    };
    g = await kiem(g);
    const meta = g.json.meta ?? {};
    const ten = String(o.ten || meta.ten || "Mẫu edit").replace(/@\S+/g, "").trim().slice(0, 40);
    if (!tmpId) { // đổi thư mục tạm → id theo tên
      const nid = idMoi(ten, null);
      fs.renameSync(work, path.join(MAU_DIR, nid)); id = nid; work = path.join(MAU_DIR, id); e.id = id;
    }
    log(`Tên tuyến: ${id} — "${ten}"`, 28);
    let best = null, cur = g.json;
    // số đo video thử GỐC (chưa edit): biết phần nào là của cảnh quay (vd video thử có sẵn nhạc) để không chấm oan
    const srtThu = thu.replace(/\.[^.]+$/, ".srt"), wThu = path.join(work, "video-thu-words.json");
    if (fs.existsSync(srtThu)) fs.writeFileSync(wThu, JSON.stringify(srtWords(fs.readFileSync(srtThu, "utf8"))));
    const nen = await phanTich(thu, path.join(work, "video-thu"), [...(fs.existsSync(srtThu) ? ["--words", wThu] : []), "--sheets", "1", "--nhanh"], [28, 30], "Đo video thử gốc: ").catch(() => null);
    const kiemKT = async () => {
      if (o.kiemTemplate === false) return null;
      log("Kiểm vùng an toàn / chữ đè mặt (kiem-template)…");
      try {
        const { kiemTemplate } = await import(pathToFileURL(path.join(KIT, "bin/avs/kiem-template.mjs")).href);
        const rep = kiemTemplate({ tuyen: [id], nhanh: true, out: path.join(work, "kiem-template"), lichSu: false, log: () => {} });
        const k0 = rep.ketQua[0];
        const loi = (k0?.khung ?? []).flatMap((k) => (k.issues ?? []).filter((i) => i.muc === "loi").map((i) => `${k.t}s: ${i.msg}`));
        const kt = { soLoi: k0?.soLoi ?? 1, soCanhBao: k0?.soCanhBao ?? 0, diem: k0?.diem ?? 0, loiDung: k0?.loiDung ?? null, loi: loi.slice(0, 6) };
        log(`kiem-template: ${kt.soLoi} lỗi · ${kt.soCanhBao} cảnh báo · điểm ${kt.diem}${loi.length ? " — " + loi.slice(0, 2).join("; ") : ""}`);
        return kt;
      } catch (err) { log(`⚠ kiem-template không chạy được: ${err.message}`); return { soLoi: 0, soCanhBao: 0, diem: null, loiDung: null, boQua: String(err.message).slice(0, 200) }; }
    };
    const datHet = (b) => b.tong >= nguong && !b.qcBlock.length && (!b.kt || (!b.kt.soLoi && !b.kt.loiDung));
    const hang = (b) => b.tong - (b.qcBlock.length ? 30 : 0) - (b.kt && (b.kt.soLoi || b.kt.loiDung) ? 20 : 0);
    let kt = null;
    for (let v = 1; v <= soVong + 1 && !DUNG; v++) {
      const preset = viTuyen(id, ten, cur, { trangThai: "dang-thu", owner: o.owner, nguon: e.nguon });
      fs.writeFileSync(presetPath(id), JSON.stringify(preset, null, 2));
      fs.mkdirSync(path.join(work, `vong-${v}`), { recursive: true });
      // kiểm vùng an toàn / chữ đè mặt TRƯỚC khi dựng (rẻ, ~30s): lỗi → Claude chỉ sửa chỗ đó (≤ 2 lần/vòng) → mọi bản dựng thử đều sạch vùng an toàn
      let vkt = await kiemKT();
      for (let k = 0; vkt && (vkt.soLoi || vkt.loiDung) && k < 2 && !DUNG; k++) {
        const loiKT = [...(vkt.loi ?? []), ...(vkt.loiDung ? [String(vkt.loiDung).slice(0, 300)] : [])].map((x) => `kiem-template (dựng thử trên video khác): ${x} — dời/thu nhỏ/tắt đúng khối gây lỗi (chữ/emoji/cta không lấn lề phải 140px trong dải y 640–1740, không đè mặt người, không lên trên 240px); GIỮ NGUYÊN mọi phần khác`);
        log(`⚠ Vùng an toàn chưa đạt (${vkt.soLoi} lỗi) — Claude sửa đúng chỗ (${k + 1}/2)`);
        let gk = await goiClaude(SYSTEM_TAO, promptSuaLoi(loiKT, cur), work, isUser); cost += gk.cost ?? 0; e.claudeGiay.push(gk.giay);
        gk = await kiem(gk); cur = gk.json;
        fs.writeFileSync(presetPath(id), JSON.stringify(viTuyen(id, ten, cur, { trangThai: "dang-thu", owner: o.owner, nguon: e.nguon }), null, 2));
        vkt = await kiemKT();
      }
      const presetV = viTuyen(id, ten, cur, { trangThai: "dang-thu", owner: o.owner, nguon: e.nguon });
      fs.writeFileSync(path.join(work, `vong-${v}`, "tuyen.json"), JSON.stringify(cur, null, 1));
      fs.mkdirSync(STYLE_DIR, { recursive: true }); // ghi chú style cho AI đạo diễn đọc ngay lúc dựng thử (options.style = id)
      fs.writeFileSync(path.join(STYLE_DIR, `${id}.md`), `# ${ten} (${id}) — đang thử\n\n## Tóm tắt cho AI đạo diễn\n${String(cur.notes ?? "").slice(0, 2000)}\n`);
      const td = await thuDung(id, thu, work, v);
      if (!td.out) {
        const rv0 = { vong: v, tong: 0, muc: [], qc: { block: td.chan }, kiemTemplate: vkt };
        e.vong.push(rv0); fs.writeFileSync(path.join(work, `vong-${v}`, "diem.json"), JSON.stringify(rv0, null, 1));
        log(`⛔ Vòng ${v}: bản thử bị CHẶN XUẤT trên đường dùng thật: ${td.chan.join("; ").slice(0, 200)}`, 40 + v * 18);
        if (v > soVong) break;
        let g3 = await goiClaude(SYSTEM_TAO, promptSuaLoi(td.chan.map((x) => `vk render chặn xuất (đường dùng thật, AI đạo diễn bật): ${x} — tuyến phải dựng ra được: không để khoảng chết (bật cutSilence nếu mẫu cắt nhanh), chữ không hiện trước giọng, nhạc nền liền suốt video (1 lớp music from 0 to "$end")`), cur), work, isUser);
        cost += g3.cost ?? 0; e.claudeGiay.push(g3.giay); g3 = await kiem(g3); cur = g3.json;
        continue;
      }
      if (!td.coLoi && (presetV.layers ?? []).some((l) => l.type === "$captions")) throw new LoiDauVao("Video thử không có lời nói (máy không nghe được chữ nào) — chọn video thử có người nói rõ");
      const outAn = await phanTich(td.out, path.join(work, `vong-${v}`, "do"), ["--words", td.words, "--sheets", "1", "--nhanh"], [40 + v * 18 - 4, 40 + v * 18], `Vòng ${v} · đo bản dựng: `);
      const cham = chamDiem(ref, outAn, nen, { capY: capYTu(readJson(path.join(td.dir, "edit.json"))) });
      const qcBlock = td.qc?.block ?? [];
      spawnSync(AVS_PY, [PHAN_TICH, "--so-sanh", video, td.out, path.join(work, `vong-${v}`, "compare.jpg")]);
      fs.copyFileSync(path.join(work, `vong-${v}`, "compare.jpg"), path.join(work, "compare.jpg"));
      log(`📏 Vòng ${v}: giống mẫu ${cham.tong}/100${qcBlock.length ? ` · QC chặn: ${qcBlock.join("; ").slice(0, 120)}` : " · QC hình ổn"} — yếu nhất: ${[...cham.muc].filter((m) => m.trongSo).sort((a, b) => a.diem - b.diem).slice(0, 3).map((m) => `${m.ten} ${m.diem}`).join(", ")}`, 40 + v * 18);
      const rv = { vong: v, tong: cham.tong, muc: cham.muc, qc: { block: qcBlock, bad: td.qc?.bad ?? [], burn: td.qc?.burn ?? null, yavg: td.qc?.yavg ?? null, sat: td.qc?.sat ?? null }, kiemTemplate: vkt };
      e.vong.push(rv);
      fs.writeFileSync(path.join(work, `vong-${v}`, "diem.json"), JSON.stringify(rv, null, 1));
      const cand = { v, tong: cham.tong, cham, json: cur, qcBlock, outAn, td, kt: vkt };
      if (!best || (datHet(cand) && !datHet(best)) || (datHet(cand) === datHet(best) && hang(cand) > hang(best))) {
        best = cand;
        fs.copyFileSync(td.out, path.join(work, ".best.mp4"));
        fs.copyFileSync(path.join(work, `vong-${v}`, "compare.jpg"), path.join(work, ".best-compare.jpg"));
      }
      if (datHet(cand)) break;
      if (v > soVong) break;
      const ktLoi = vkt && (vkt.soLoi || vkt.loiDung) ? [...(vkt.loi ?? []), ...(vkt.loiDung ? [vkt.loiDung.slice(0, 200)] : [])] : [];
      log(`Chưa đạt (${cham.tong < nguong ? `${cham.tong} < ${nguong}` : qcBlock.length ? "QC chặn" : `kiem-template ${vkt?.soLoi} lỗi`}) — gửi chênh lệch cho Claude chỉnh (vòng ${v + 1})`);
      let g2 = await goiClaude(SYSTEM_TAO, promptChinh(v, cham, ref, outAn, cur.preset, cur, [...qcBlock, ...ktLoi.map((x) => `vùng an toàn/chữ đè mặt (kiem-template): ${x} — dời/thu nhỏ/tắt khối đó (emoji/cta/chữ không lấn lề phải 140px, không đè mặt, không lên trên 240px)`)]), work, isUser);
      cost += g2.cost ?? 0; e.claudeGiay.push(g2.giay);
      g2 = await kiem(g2);
      cur = g2.json;
    }
    if (DUNG) throw new Error("Đã dừng");
    if (!best) throw new Error(`Mọi vòng dựng thử đều bị chặn xuất trên đường dùng thật: ${e.vong.flatMap((x) => x.qc?.block ?? []).slice(0, 3).join("; ")}`);
    const preset = viTuyen(id, ten, best.json, { trangThai: "dang-thu", owner: o.owner, nguon: e.nguon });
    fs.writeFileSync(presetPath(id), JSON.stringify(preset, null, 2));
    kt = best.kt;
    const dat = datHet({ ...best, kt });
    // ---- lưu kết quả ----
    fs.renameSync(path.join(work, ".best.mp4"), path.join(work, "ban-thu-goc.mp4"));
    spawnSync("ffmpeg", ["-v", "error", "-y", "-i", path.join(work, "ban-thu-goc.mp4"), "-vf", "scale=540:-2", "-c:v", "libx264", "-crf", "27", "-preset", "veryfast", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", path.join(work, "ban-thu.mp4")]);
    fs.rmSync(path.join(work, "ban-thu-goc.mp4"), { force: true });
    fs.renameSync(path.join(work, ".best-compare.jpg"), path.join(work, "compare.jpg"));
    const notes = String(best.json.notes ?? "").slice(0, 2000);
    res = { id, ten, mo_ta: String(meta.mo_ta ?? "").slice(0, 300), seen: (Array.isArray(meta.seen) ? meta.seen : []).map(String).slice(0, 10), nguon: e.nguon, owner: o.owner ?? null, at: Date.now(),
      diem: best.tong, vongTot: best.v, nguong, muc: best.cham.muc, qc: best.qcBlock, kiemTemplate: kt, vong: e.vong.map((x) => ({ vong: x.vong, tong: x.tong, qcBlock: x.qc.block })),
      giay: Math.round((Date.now() - t0) / 1000), cost: r2(cost), ketCuc: dat ? "dat" : "chua-dat", videoThu: thu === VIDEO_THU ? "mặc định" : path.basename(thu) };
    if (dat && o.cai !== false) {
      const final = viTuyen(id, ten, best.json, { trangThai: "dat", owner: o.owner, nguon: e.nguon, diem: best.tong, seen: res.seen });
      fs.writeFileSync(presetPath(id), JSON.stringify(final, null, 2));
      fs.mkdirSync(STYLE_DIR, { recursive: true });
      fs.writeFileSync(path.join(STYLE_DIR, `${id}.md`), `<!-- 🧬 Clone mẫu edit ${new Date().toISOString().slice(0, 10)} — học từ video mẫu (không chép logo/tên kênh). Ý tưởng: AI Video Studio (MIT, © Nguyễn Tất Kiểm) -->\n# ${ten} (${id})\n\n${res.mo_ta}\n\n## Điều thấy trong video mẫu\n${res.seen.map((s) => `- ${s}`).join("\n")}\n\n## Độ giống mẫu khi dựng thử: ${best.tong}/100\n${best.cham.muc.map((m) => `- ${m.ten}: mẫu ${m.mau} · bản dựng ${m.ban} → ${m.diem}`).join("\n")}\n\n## Tóm tắt cho AI đạo diễn\n${notes}\n`);
      // ảnh đại diện trong danh sách tuyến: khung giữa bản dựng thử
      fs.mkdirSync(THUMBS, { recursive: true });
      spawnSync("ffmpeg", ["-v", "error", "-y", "-ss", String(Math.max(0.5, (best.outAn.duration ?? 6) * 0.35)), "-i", path.join(work, "ban-thu.mp4"), "-frames:v", "1", "-vf", "scale=360:640:force_original_aspect_ratio=increase,crop=360:640", "-q:v", "4", path.join(THUMBS, `${id}.jpg`)]);
      log(`✅ ĐẠT ${best.tong}/100 (vòng ${best.v}) — đã cài tuyến "${id}". Dùng: Tạo mới → chọn template 🧬 ${ten}`, 99);
    } else {
      fs.rmSync(presetPath(id), { force: true }); fs.rmSync(path.join(STYLE_DIR, `${id}.md`), { force: true });
      res.lyDo = best.tong < nguong ? `điểm giống mẫu ${best.tong} < ${nguong}` : best.qcBlock.length ? `QC chặn: ${best.qcBlock.join("; ")}` : kt?.loiDung ? `kiem-template: ${kt.loiDung}` : kt?.soLoi ? `kiem-template ${kt.soLoi} lỗi vùng an toàn/chữ đè mặt` : "không cài (--no-cai)";
      if (o.cai === false && dat) res.ketCuc = "dat";
      log(`${dat ? "✅ Đạt (không cài vì --no-cai)" : `⛔ CHƯA ĐẠT — không cài tuyến: ${res.lyDo}`}`, 99);
    }
    fs.writeFileSync(path.join(work, "result.json"), JSON.stringify(res, null, 1));
    fs.writeFileSync(path.join(work, "tuyen-tot-nhat.json"), JSON.stringify(best.json, null, 1));
    if (o.giuDuAn !== true) fs.rmSync(path.join(PROJECTS, `zz-${id}`), { recursive: true, force: true });
    Object.assign(e, { id, ketCuc: res.ketCuc, diem: res.diem, giay: res.giay, cost: res.cost, kiemTemplate: kt, lyDo: res.lyDo ?? null });
  } catch (err) {
    const dauVao = err instanceof LoiDauVao;
    e.ketCuc = DUNG ? "dung" : dauVao ? "dau-vao-sai" : "loi"; e.loi = String(err.message).slice(0, 400); e.giay = Math.round((Date.now() - t0) / 1000);
    res = { id, ketCuc: e.ketCuc, loi: e.loi, nguon: e.nguon, owner: o.owner ?? null, at: Date.now(), vong: e.vong.map((x) => ({ vong: x.vong, tong: x.tong })) };
    try { if (fs.existsSync(work)) fs.writeFileSync(path.join(work, "result.json"), JSON.stringify(res, null, 1)); } catch {}
    if (fs.existsSync(presetPath(id)) && readJson(presetPath(id))?.mau?.trangThai !== "dat") { fs.rmSync(presetPath(id), { force: true }); fs.rmSync(path.join(STYLE_DIR, `${id}.md`), { force: true }); }
    fs.rmSync(path.join(PROJECTS, `zz-${id}`), { recursive: true, force: true });
    if (dauVao || /^mau-tam-/.test(id)) fs.rmSync(work, { recursive: true, force: true }); // đầu vào sai: không giữ rác
  }
  if (canBao([...docLog(), e])) { e.daBao = true; baoSep(e); }
  ghiLog(e);
  return res;
}
/** preset JSON của Claude → tuyến Video Kit đầy đủ (tên, nhóm, style notes, nhãn mẫu) */
// NỀN MÓNG chất lượng (12/11/2026, người điều phối kiểm đường thật: tuyến mẫu bị cổng "khoảng im" chặn xuất trên video Family thật):
// tuyến mẫu kế thừa ngưỡng cổng như tuyến family/flow-family (lời từ SRT: mở đầu ≤ 0,9s, khe ≤ 2,5s, đo khe theo phụ đề chuẩn);
// lời Whisper: khe cho phép = khe dài nhất của chính video mẫu + 0,6s (0,8–1,5s) → mẫu có nhịp im thì bản mình cũng được im như vậy.
let GATE_MAU = null;
export function gateTu(an) { const g = Number(an?.speech_gap_max) || 0; return { onset: 0.9, im: r2(Math.min(1.5, Math.max(0.8, g + 0.6))), imSrt: 2.5, theoPhuDe: true }; }
function viTuyen(id, ten, j, mau) {
  const p = JSON.parse(JSON.stringify(j?.preset ?? {}));
  p.gate = { ...(GATE_MAU ?? gateTu(null)), ...(p.gate ?? {}) };
  const out = { name: id, group: "Mẫu của tôi", emoji: "🧬", description: `🧬 ${ten}: ${String(p.description ?? j?.meta?.mo_ta ?? "").replace(/^🧬[^:]*:\s*/, "").slice(0, 400)}`,
    options: { ...(p.options ?? {}), style: id }, gate: p.gate, theme: { avoidFaces: true, ...(p.theme ?? {}) }, layers: p.layers ?? [], mau: { ten, ...mau, at: Date.now() } };
  return out;
}

// ---------------- CLI ----------------
function parseArgs(argv) {
  const pos = [], o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) { const k = a.slice(2); if (k.startsWith("no-")) o[k.slice(3)] = false; else if (argv[i + 1] != null && !argv[i + 1].startsWith("--")) o[k] = argv[++i]; else o[k] = true; }
    else pos.push(a);
  }
  return { pos, o };
}
if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(path.resolve(process.argv[1]))).href) {
  const { pos, o } = parseArgs(process.argv.slice(2));
  let cmd = pos[0];
  // `vk mau <video>` = clone
  if (cmd && !["clone", "list", "xoa", "ap", "cham", "kiem"].includes(cmd)) { pos.unshift("clone"); cmd = "clone"; }
  try {
    if (cmd === "clone") {
      if (!pos[1]) throw new Error('Cách dùng: vk mau <video|link> [--ten "…"] [--thu <video thử>]');
      const r = await clone(pos[1], { ten: o.ten, thu: o.thu, nguong: o.nguong, vong: o.vong, id: o.id, owner: o.owner, cai: o.cai, kiemTemplate: o["kiem-template"], giuDuAn: o["giu-du-an"] });
      console.log(`\nKẾT QUẢ: ${JSON.stringify({ id: r.id, ketCuc: r.ketCuc, diem: r.diem ?? null, loi: r.loi ?? r.lyDo ?? null })}`);
      process.exit(r.ketCuc === "dat" ? 0 : r.ketCuc === "chua-dat" ? 3 : 1);
    } else if (cmd === "list") {
      const l = listMau(o.owner ?? null);
      if (o.json) console.log(JSON.stringify(l));
      else for (const x of l) console.log(`${x.id.padEnd(28)} ${String(x.trangThai).padEnd(10)} ${String(x.diem ?? "—").padStart(3)}  ${x.ten ?? ""}`);
    } else if (cmd === "xoa") {
      console.log(`Đã xoá ${xoaMau(pos[1])} mục của ${pos[1]}`);
    } else if (cmd === "ap") {
      if (!pos[1] || !pos[2]) throw new Error("Cách dùng: vk mau ap <id> <dự án>");
      if (!fs.existsSync(presetPath(pos[1]))) throw new Error(`Không có tuyến ${pos[1]}`);
      const r = spawnSync(process.execPath, [VK, "tuyen", pos[2], pos[1]], { stdio: "inherit" });
      process.exit(r.status ?? 1);
    } else if (cmd === "cham") {
      // chấm giống mẫu cho 1 video bất kỳ (vk render gọi cho video dựng bằng tuyến mẫu)
      const ref = readJson(path.join(MAU_DIR, pos[1] ?? "", "mau", "analysis.json"));
      if (!ref) throw new Error(`Không có số đo mẫu của ${pos[1]}`);
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "vk-cham-"));
      try {
        const an = await phanTich(pos[2], tmp, [...(o.words ? ["--words", o.words] : []), "--sheets", "1", "--nhanh"], [0, 100], "Đo: ");
        const c = chamDiem(ref, an, null, { capY: o["cap-y"] != null ? Number(o["cap-y"]) : o.edit ? capYTu(readJson(o.edit)) : null });
        if (o.json) console.log("JSON:" + JSON.stringify({ tong: c.tong, muc: c.muc.map(({ key, diem, mau, ban, trongSo, ghiChu }) => ({ key, diem, mau, ban, trongSo, ...(ghiChu ? { ghiChu } : {}) })) }));
        else { console.log(`Giống mẫu ${pos[1]}: ${c.tong}/100`); for (const m of c.muc) console.log(`  ${String(m.diem).padStart(3)}  ${m.ten}: mẫu ${m.mau} · video ${m.ban}`); }
      } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
    } else if (cmd === "kiem") {
      const p = readJson(pos[1]);
      const fx = suaTuDong(p), k = kiemTuyen(p);
      console.log(JSON.stringify({ tuSua: fx, ...k }, null, 1));
      process.exit(k.loi.length ? 1 : 0);
    }
  } catch (err) { console.error("✖ " + err.message); process.exit(1); }
}
