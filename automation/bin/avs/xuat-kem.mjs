#!/usr/bin/env node
// Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — scripts/publish_texts.mjs (gói đăng) + scripts/thumbs.mjs (ảnh bìa), viết lại cho Video Kit
// XUẤT KÈM sau khi dựng out.mp4:
//   (a) out.srt   — phụ đề từ captions.words của edit.json (giờ tuyệt đối trên video đã dựng, chia cụm theo captions.pages)
//   (b) cover.jpg — ảnh bìa 1080×1920: khung đẹp nhất trong 0–3s đầu (mặt to + nét + đủ sáng), không có thì quét cả video
//                   + cover.json (giây đã chọn, điểm, các ứng viên) làm bằng chứng
//   (c) --dang    — `claude -p --allowedTools Read` viết tiêu đề/caption/hashtag cho TikTok/Facebook/YouTube từ loi-thoai.txt → dang.json
// Lệnh: node bin/avs/xuat-kem.mjs <dự án | thư mục> [--dang] [--chi-hien] [--video out.mp4] [--out <thư mục>] [--khong-srt] [--khong-bia]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { ngatDong } from "./ngat-dong.mjs";
import { matTaiThoiDiem } from "./kiem-template.mjs";

const KIT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const W = 1080, H = 1920;

// ---------- (a) SRT ----------
export const srtTime = (t) => {
  const ms = Math.max(0, Math.round(t * 1000));
  const p = (n, w = 2) => String(n).padStart(w, "0");
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
};

/**
 * Cụm phụ đề từ edit.json → [{start, end, text}] (giây trên video đã dựng).
 * Cụm theo captions.pages (giống CaptionsBlock); thiếu pages thì tự ngắt bằng ngatDong. Hết cụm = đầu cụm sau hoặc chữ cuối + 0.6s (như màn hình).
 * o.chiHien: chỉ lấy chữ trong khoảng from/to của lớp phụ đề (mặc định lấy hết lời nói — phụ đề đóng cho nền tảng).
 */
export function cumPhuDe(rec, o = {}) {
  const dur = Number(rec?.duration) || Infinity;
  const out = [];
  for (const l of (rec?.layers ?? []).filter((x) => x.type === "captions" && x.enabled !== false && x.words?.length)) {
    const words = l.words;
    const pages = l.pages?.length && l.pages.reduce((a, b) => a + b, 0) === words.length ? l.pages : ngatDong(words, { target: l.wordsPerPage ?? 4, min: 2, max: 6, maxChars: 42 });
    let i = 0;
    // trang quá dài (vd lúc hook đang che phụ đề, người dựng gộp 1 trang 11 chữ) → chia nhỏ cho dễ đọc khi đăng
    const pgs = pages.flatMap((n) => {
      const pg = words.slice(i, (i += n));
      if (pg.length <= 8) return [pg];
      let j = 0;
      return ngatDong(pg, { target: 4, min: 2, max: 6, maxChars: 42 }).map((m) => pg.slice(j, (j += m)));
    });
    pgs.forEach((pg, k) => {
      const next = pgs[k + 1]?.[0]?.s;
      let start = pg[0].s, end = Math.min(next ?? Infinity, pg[pg.length - 1].e + 0.6, dur);
      if (o.chiHien) { start = Math.max(start, l.from ?? 0); end = Math.min(end, l.to ?? Infinity); }
      if (!(end - start > 0.04)) return;
      const text = pg.map((w) => w.w).join(" ").replace(/\s+([,.!?…:;])/g, "$1").trim();
      if (text) out.push({ start: Math.round(start * 1000) / 1000, end: Math.round(end * 1000) / 1000, text });
    });
  }
  out.sort((a, b) => a.start - b.start);
  for (let k = 0; k + 1 < out.length; k++) if (out[k].end > out[k + 1].start) out[k].end = out[k + 1].start; // không chồng giờ
  return out.filter((c) => c.end - c.start > 0.04);
}

export const taoSrt = (cues) => cues.map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.text}\n`).join("\n");

// ---------- (b) ảnh bìa ----------
/** Độ nét = phương sai Laplacian trên ảnh xám. */
export function doNet(gray, w, h) {
  let s = 0, s2 = 0, n = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, v = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - w] - gray[i + w];
    s += v; s2 += v * v; n++;
  }
  const m = s / n;
  return s2 / n - m * m;
}
export function doSang(gray) { let s = 0; for (let i = 0; i < gray.length; i += 4) s += gray[i]; return s / Math.ceil(gray.length / 4); }

/** Điểm 1 khung: 50% nét (so với khung nét nhất) + 40% mặt (mặt to nhất ≥ 6% khung = đủ) + 10% số mặt; tối/cháy thì ×0.6. */
export function diemKhung({ net, sang, mats }, netMax) {
  // diện tích mặt CÒN TRONG khung (mặt bị zoom đẩy ra ngoài mép không tính)
  const vis = (m) => Math.max(0, Math.min(W, m.x + m.w) - Math.max(0, m.x)) * Math.max(0, Math.min(H, m.y + m.h) - Math.max(0, m.y));
  const big = Math.max(0, ...mats.map(vis)) / (W * H);
  const fa = Math.min(1, big / 0.06), nf = Math.min(1, mats.filter((m) => vis(m) > 0).length / 3);
  let d = 0.5 * (netMax ? net / netMax : 0) + 0.4 * fa + 0.1 * nf;
  if (sang < 50 || sang > 215) d *= 0.6;
  return Math.round(d * 1000) / 1000;
}

function framesGray(video, from, len, fps, w = 180, h = 320) {
  const buf = execFileSync("ffmpeg", ["-v", "error", "-ss", String(from), "-t", String(len), "-i", video, "-vf", `fps=${fps},scale=${w}:${h},format=gray`, "-f", "rawvideo", "-"], { maxBuffer: 1 << 28 });
  const n = Math.floor(buf.length / (w * h));
  return Array.from({ length: n }, (_, i) => ({ t: Math.round((from + (i + 0.5) / fps) * 100) / 100, gray: buf.subarray(i * w * h, (i + 1) * w * h), w, h }));
}
const probeDur = (f) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString().trim()) || 0;

/** Chọn khung bìa. Trả {t, diem, nguon:"0-3s"|"ca-video", ungVien:[{t,net,sang,soMat,diem}]} */
export function chonKhungBia(video, { faces = null, rec = null, dauGiay = 3, nguong = 0.45 } = {}) {
  const dur = probeDur(video);
  const cham = (fr) => {
    const c = fr.map((f) => ({ t: f.t, net: Math.round(doNet(f.gray, f.w, f.h)), sang: Math.round(doSang(f.gray)), mats: matTaiThoiDiem(faces, f.t, rec) }));
    const mx = Math.max(1, ...c.map((x) => x.net));
    return c.map((x) => ({ t: x.t, net: x.net, sang: x.sang, soMat: x.mats.length, diem: diemKhung(x, mx) }));
  };
  // bỏ 0.15s đầu (khung chớp/chuyển cảnh)
  let uv = cham(framesGray(video, 0.15, Math.min(dauGiay, Math.max(0.3, dur - 0.2)), 5)), nguon = "0-3s";
  let best = uv.reduce((a, b) => (b.diem > a.diem ? b : a), uv[0]);
  if (!best || best.diem < nguong) {
    const all = cham(framesGray(video, 0, dur, Math.min(2, 40 / Math.max(1, dur))));
    const b2 = all.reduce((a, b) => (b.diem > a.diem ? b : a), all[0]);
    if (b2 && (!best || b2.diem > best.diem)) { best = b2; uv = all; nguon = "ca-video"; }
  }
  if (!best) throw new Error("Không đọc được khung hình nào từ " + video);
  return { t: best.t, diem: best.diem, nguon, ungVien: uv };
}

export function xuatBia(video, t, outJpg) {
  execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", String(t), "-i", video, "-frames:v", "1", "-vf", `scale=${W}:${H}:flags=lanczos,format=yuvj420p`, "-q:v", "2", outJpg]);
  return outJpg;
}

// ---------- (c) gói đăng ----------
export const NEN_TANG = {
  tiktok: "TikTok: caption ngắn có hook ≤ 150 ký tự, 3–6 hashtag.",
  facebook: "Facebook Reels: caption 2–4 câu có lời kêu gọi bình luận/chia sẻ, 3–5 hashtag.",
  youtube: "YouTube Shorts: title ≤ 90 ký tự có #Shorts; caption là mô tả 2–4 câu; 3–5 hashtag.",
};
export function chuTrenManHinh(rec) {
  const ks = ["line1", "line2", "text", "title", "label", "question", "value", "name"];
  return [...new Set((rec?.layers ?? []).filter((l) => l.enabled !== false && l.type !== "captions").flatMap((l) => ks.map((k) => l[k]).filter((x) => typeof x === "string" && x.trim())))].slice(0, 20);
}
export function promptDang({ loiThoai, rec, nenTang = Object.keys(NEN_TANG), ghiChu = "" }) {
  return `Bạn là chuyên gia social media Việt Nam. Viết nội dung đăng 1 video ngắn dọc 9:16 dài ${rec?.duration ?? "?"}s (tuyến "${rec?.tuyen ?? ""}").
Chữ trên màn hình: ${chuTrenManHinh(rec).join(" | ") || "(không có)"}
${ghiChu ? "Yêu cầu thêm: " + ghiChu + "\n" : ""}Lời thoại (có mốc giây):
${String(loiThoai || "").slice(0, 8000) || "(không có lời — dựa vào chữ trên màn hình)"}

Yêu cầu: tiếng Việt có dấu, tự nhiên, đúng văn phong từng nền tảng; KHÔNG bịa số liệu, giá, cam kết, công dụng không có trong lời thoại; không dùng từ tuyệt đối hoá ("nhất", "100%", "duy nhất") nếu lời thoại không nói.
${nenTang.map((k) => "- " + NEN_TANG[k]).join("\n")}
first_comment = bình luận ghim đầu tiên (câu hỏi gợi tương tác).
Chỉ trả về JSON đúng dạng, không giải thích:
{${nenTang.map((k) => `"${k}":{"title":"","caption":"","hashtags":["#..."],"first_comment":""}`).join(",")}}`;
}
export const tachJSON = (s) => { const a = String(s).indexOf("{"), b = String(s).lastIndexOf("}"); if (a < 0 || b < a) throw new Error("AI không trả về JSON"); return JSON.parse(String(s).slice(a, b + 1)); };

/** Gọi claude -p (stdin = prompt). run(bin,args,opts) để test thay được. Trả {data, cost}. */
export async function goiClaude(prompt, { model, run = spawnSync, timeout = 240e3 } = {}) {
  const { claudeBin, claudeEnv, AI_MODEL } = await import("../hoc.mjs");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "vk-dang-"));
  try {
    const args = ["-p", "--model", model ?? process.env.VK_DANG_MODEL ?? AI_MODEL, "--allowedTools", "Read", "--strict-mcp-config", "--setting-sources", "", "--no-session-persistence", "--output-format", "json"];
    const r = run(claudeBin(), args, { input: prompt, encoding: "utf8", env: claudeEnv(process.env.VK_PUBLIC === "1"), cwd: tmp, timeout, maxBuffer: 1 << 26 });
    let j; try { j = JSON.parse(r.stdout); } catch { throw new Error(`claude -p không trả JSON (mã ${r.status}): ${String(r.stderr || r.stdout || r.error?.message || "").slice(-300)}`); }
    if (j.is_error) throw new Error("Claude báo lỗi: " + String(j.result).slice(0, 300));
    return { data: tachJSON(j.result), cost: j.total_cost_usd ?? null };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

export async function taoDang(dir, { rec, nenTang, ghiChu, run, model } = {}) {
  rec ??= JSON.parse(fs.readFileSync(path.join(dir, "edit.json"), "utf8"));
  const lt = fs.existsSync(path.join(dir, "loi-thoai.txt")) ? fs.readFileSync(path.join(dir, "loi-thoai.txt"), "utf8") : cumPhuDe(rec).map((c) => `[${c.start.toFixed(1)}] ${c.text}`).join("\n");
  const plats = (nenTang ?? Object.keys(NEN_TANG)).filter((k) => NEN_TANG[k]);
  const { data, cost } = await goiClaude(promptDang({ loiThoai: lt, rec, nenTang: plats, ghiChu }), { run, model });
  const doc = { at: new Date().toISOString(), project: path.basename(dir), tuyen: rec.tuyen ?? "", cost, platforms: {} };
  for (const k of plats) if (data[k]) {
    const d = { ...data[k] };
    d.hashtags = [...new Set((d.hashtags ?? []).map((h) => "#" + String(h).replace(/^#+/, "").replace(/\s+/g, "")).filter((h) => h.length > 1))];
    doc.platforms[k] = d;
  }
  if (!Object.keys(doc.platforms).length) throw new Error("AI trả JSON nhưng không có nền tảng nào");
  return doc;
}

// ---------- gộp ----------
/** Xuất kèm cho 1 dự án. o: {video, out, srt, bia, dang, chiHien, run} → {srt, cover, dang, canhBao[]} (đường dẫn file đã ghi) */
export async function xuatKem(dir, o = {}) {
  const rec = JSON.parse(fs.readFileSync(path.join(dir, "edit.json"), "utf8"));
  const video = path.resolve(dir, o.video ?? "out.mp4");
  const out = o.out ?? dir;
  fs.mkdirSync(out, { recursive: true });
  const kq = { canhBao: [] };
  if (fs.existsSync(video)) {
    const d = probeDur(video);
    if (Math.abs(d - rec.duration) > 0.35) kq.canhBao.push(`video dài ${d.toFixed(2)}s ≠ edit.json ${rec.duration}s — edit.json đã sửa sau khi dựng? Giờ phụ đề có thể lệch.`);
  } else kq.canhBao.push(`chưa có ${path.basename(video)} — chỉ xuất được phụ đề`);
  if (o.srt !== false) {
    const cues = cumPhuDe(rec, { chiHien: o.chiHien });
    if (cues.length) { kq.srt = path.join(out, path.basename(video).replace(/\.mp4$/i, "") + ".srt"); fs.writeFileSync(kq.srt, taoSrt(cues)); kq.soCum = cues.length; }
    else kq.canhBao.push("không có phụ đề (captions.words trống)");
  }
  if (o.bia !== false && fs.existsSync(video)) {
    let faces = null; try { faces = JSON.parse(fs.readFileSync(path.join(dir, "faces.json"), "utf8")); } catch {}
    const k = chonKhungBia(video, { faces, rec });
    kq.cover = xuatBia(video, k.t, path.join(out, "cover.jpg"));
    fs.writeFileSync(path.join(out, "cover.json"), JSON.stringify({ at: new Date().toISOString(), video: path.basename(video), ...k }, null, 1));
    kq.bia = { t: k.t, diem: k.diem, nguon: k.nguon };
  }
  if (o.dang) {
    try {
      const doc = await taoDang(dir, { rec, run: o.run, model: o.model, ghiChu: o.ghiChu });
      kq.dang = path.join(out, "dang.json");
      fs.writeFileSync(kq.dang, JSON.stringify(doc, null, 1));
    } catch (e) { kq.canhBao.push("gói đăng lỗi: " + e.message); }
  }
  return kq;
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(path.resolve(process.argv[1]))).href) {
  const a = process.argv.slice(2), opt = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined; };
  const name = a.find((x, i) => !x.startsWith("--") && !(i > 0 && ["--video", "--out", "--ghi-chu"].includes(a[i - 1])));
  if (!name) { console.error("Cách dùng: node bin/avs/xuat-kem.mjs <dự án> [--dang] [--chi-hien] [--video out.mp4] [--out dir] [--khong-srt] [--khong-bia]"); process.exit(2); }
  const PROJECTS = process.env.VK_PROJECTS ? path.resolve(process.env.VK_PROJECTS) : path.join(KIT, "projects");
  const dir = fs.existsSync(path.join(name, "edit.json")) ? path.resolve(name) : path.join(PROJECTS, name);
  xuatKem(dir, { video: opt("--video"), out: opt("--out"), dang: a.includes("--dang"), chiHien: a.includes("--chi-hien"), srt: !a.includes("--khong-srt"), bia: !a.includes("--khong-bia"), ghiChu: opt("--ghi-chu") })
    .then((k) => { console.log(JSON.stringify(k, null, 1)); })
    .catch((e) => { console.error("✖ " + e.message); process.exit(1); });
}
