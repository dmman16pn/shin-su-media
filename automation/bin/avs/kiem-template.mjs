#!/usr/bin/env node
// Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — ý tưởng scripts/fx_audit.mjs + scripts/ai_qc.mjs (soát khung hình từng template), viết lại cho Video Kit
// KIỂM TEMPLATE: dựng MỌI tuyến (presets/*.json) trên 1 dự án thật (bản sao trong thư mục tạm, không đụng dự án gốc),
// chụp khung bằng `vk still`, rồi đo bằng ảnh:
//   • lỗi dựng (vk tuyen / vk still báo lỗi)          • khung đen / khung trống (bệt)
//   • chữ ra ngoài vùng an toàn (top 220, phải 140, đáy 380 trên khung 1080×1920)
//   • chữ đè mặt (faces.json, có tính zoom của lớp video)
// Cách đo chữ: chụp 2 lần cùng thời điểm — bản đủ lớp và bản CHỈ lớp video — khác nhau ở đâu thì đó là lớp chữ/đồ hoạ.
// Ra: logs/kiem-template/<ngày>/report-<giờ>.json (+ report.json bản mới nhất) + <tuyến>.jpg (ảnh tổng hợp có khoanh lỗi)
//     logs/kiem-template/lich-su.jsonl (mỗi lần chạy mỗi tuyến 1 dòng: số lỗi — để xem template tốt lên hay xấu đi)
// Lệnh: node bin/avs/kiem-template.mjs [--du-an family-mf-0046] [--tuyen meo,family] [--nhanh] [--giu] [--out <thư mục>]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync, execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export const KIT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
export const W = 1080, H = 1920;
// Vùng an toàn Reels/TikTok (docs/TICH-HOP-AVS.md): chữ không lên trên 220px, không quá lề phải 140px, đáy chừa ~380px
// Lề phải chỉ tính trong dải cột nút like/bình luận/chia sẻ của TikTok/Reels (y 640–1740); hook/tiêu đề phía trên được tràn ngang.
export const SAFE = { top: 220, right: 140, bottom: 380, left: 30, rightBand: [640, 1740] };
const VK = path.join(KIT, "bin/vk.mjs");

// ---------- hàm thuần (test được không cần dựng) ----------

/** Chọn thời điểm chụp theo thời lượng. nhanh: 3 khung; thường: ≤ 8 khung (hook, giữa, cuối). */
export function chonThoiDiem(dur, nhanh = false) {
  const d = Math.max(0.5, Number(dur) || 0);
  const r = (x) => Math.round(Math.min(Math.max(0, x), d - 0.2) * 10) / 10;
  if (nhanh) return [...new Set([r(Math.min(1, d / 4)), r(d / 2), r(d - 0.6)])];
  const ts = [r(0.3), r(1.5)];
  const n = 6, a = 3, b = d - 0.5;
  if (b > a) for (let i = 0; i < n; i++) ts.push(r(a + ((b - a) * i) / (n - 1)));
  return [...new Set(ts)].sort((x, y) => x - y);
}

/** Độ sáng trung bình + độ lệch chuẩn (luma) của 1 khung trong ảnh RGB ghép ngang. */
export function lumaStats(rgb, imgW, x0, fw, fh) {
  let s = 0, s2 = 0, n = 0;
  for (let y = 0; y < fh; y += 2) for (let x = x0; x < x0 + fw; x += 2) {
    const i = (y * imgW + x) * 3, l = 0.2126 * rgb[i] + 0.7152 * rgb[i + 1] + 0.0722 * rgb[i + 2];
    s += l; s2 += l * l; n++;
  }
  const m = s / n;
  return { mean: Math.round(m), std: Math.round(Math.sqrt(Math.max(0, s2 / n - m * m))) };
}

/**
 * Tìm các khối lớp phủ (chữ/đồ hoạ) = chỗ ảnh đủ lớp có NÉT MỚI so với ảnh chỉ-video. Trả khối theo toạ độ 1080×1920.
 * Chỉ tính "nét mới" (cạnh chữ/viền khối) chứ không tính độ chênh màu: lớp làm tối nền (gradient sau hook), lightLeak,
 * chuyển cảnh mờ… không tạo nét nên không bị tính là chữ.
 * @returns {{cells:Uint8Array, gw:number, gh:number, cell:number, k:number, comps:{x,y,w,h,area,loai}[]}}
 */
export function timKhoiPhu(full, base, imgW, x0, fw, fh, { thr = 30, edge = 60, cell = 6, minPx = 4, minCells = 3 } = {}) {
  const gw = Math.ceil(fw / cell), gh = Math.ceil(fh / cell), k = W / fw;
  const L = (buf, x, y) => { const i = (y * imgW + x0 + x) * 3; return 0.2126 * buf[i] + 0.7152 * buf[i + 1] + 0.0722 * buf[i + 2]; };
  const cnt = new Uint16Array(gw * gh);
  for (let y = 0; y < fh - 1; y++) for (let x = 0; x < fw - 1; x++) {
    const i = (y * imgW + x0 + x) * 3;
    const d = Math.max(Math.abs(full[i] - base[i]), Math.abs(full[i + 1] - base[i + 1]), Math.abs(full[i + 2] - base[i + 2]));
    if (d <= thr) continue;
    const lf = L(full, x, y), lb = L(base, x, y);
    const ef = Math.abs(L(full, x + 1, y) - lf) + Math.abs(L(full, x, y + 1) - lf);
    const eb = Math.abs(L(base, x + 1, y) - lb) + Math.abs(L(base, x, y + 1) - lb);
    if (ef - eb > edge) cnt[((y / cell) | 0) * gw + ((x / cell) | 0)]++;
  }
  const raw = new Uint8Array(gw * gh);
  for (let c = 0; c < raw.length; c++) raw[c] = cnt[c] >= minPx ? 1 : 0;
  // nới 1 ô để nối các nét của cùng 1 chữ/khối
  const cells = new Uint8Array(gw * gh);
  for (let cy = 0; cy < gh; cy++) for (let cx = 0; cx < gw; cx++) {
    if (!raw[cy * gw + cx]) continue;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = cx + dx, ny = cy + dy; if (nx >= 0 && ny >= 0 && nx < gw && ny < gh) cells[ny * gw + nx] = 1; }
  }
  // gom ô liền nhau (8 hướng) thành khối
  const seen = new Uint8Array(gw * gh), comps = [];
  for (let c0 = 0; c0 < cells.length; c0++) {
    if (!cells[c0] || seen[c0]) continue;
    const st = [c0]; seen[c0] = 1;
    let x1 = 1e9, y1 = 1e9, x2 = -1, y2 = -1, area = 0;
    while (st.length) {
      const c = st.pop(), cx = c % gw, cy = (c / gw) | 0;
      if (raw[c]) { area++; x1 = Math.min(x1, cx); y1 = Math.min(y1, cy); x2 = Math.max(x2, cx); y2 = Math.max(y2, cy); } // khung tính theo ô thật, không tính phần nới
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
        const nc = ny * gw + nx;
        if (cells[nc] && !seen[nc]) { seen[nc] = 1; st.push(nc); }
      }
    }
    if (area < minCells) continue;
    const s = cell * k;
    const b = { x: Math.round(x1 * s), y: Math.round(y1 * s), w: Math.round((x2 - x1 + 1) * s), h: Math.round((y2 - y1 + 1) * s), area: Math.round(area * s * s) };
    b.w = Math.min(b.w, W - b.x); b.h = Math.min(b.h, H - b.y);
    b.loai = phanLoaiKhoi(b);
    comps.push(b);
  }
  return { cells, gw, gh, cell, k, comps };
}

/** phu: phủ gần cả khung (chuyển cảnh, khung mờ, lightLeak…) · thanh: thanh mảnh (tiến độ) · chu: chữ/khối thường */
export function phanLoaiKhoi(b) {
  if (b.w * b.h > W * H * 0.55) return "phu";
  if (b.h <= 45 && (b.w >= 250 || b.y <= 10 || b.y + b.h >= H - 10)) return "thanh";
  return "chu";
}

/** Khối "chu" ra ngoài vùng an toàn → danh sách lỗi. Lấn > 30px = loi, ít hơn = canh_bao. */
export function kiemVungAnToan(comps, safe = SAFE) {
  const out = [];
  for (const b of comps) {
    if (b.loai !== "chu") continue;
    const lan = [
      ["tren", safe.top - b.y, `lên quá cao (y=${b.y} < ${safe.top}, bị thanh trên che)`],
      ["phai", b.y < safe.rightBand[1] && b.y + b.h > safe.rightBand[0] ? b.x + b.w - (W - safe.right) : 0, `lấn lề phải (tới x=${b.x + b.w} > ${W - safe.right}, đè cột nút like/share)`],
      ["day", b.y + b.h - (H - safe.bottom), `xuống quá thấp (tới y=${b.y + b.h} > ${H - safe.bottom}, đè caption/tên kênh)`],
      ["trai", safe.left - b.x, `sát lề trái (x=${b.x})`],
    ];
    // khối nhỏ (< 130×130 px: hạt emoji, sticker bay) chỉ cảnh báo
    const nho = b.w * b.h < 130 * 130;
    for (const [canh, px, msg] of lan) if (px > 0) out.push({ loai: "ngoai_vung_an_toan", canh, px, muc: px > 30 && !nho ? "loi" : "canh_bao", khoi: pick(b), msg: nho ? msg + " — khối nhỏ (emoji/hạt?)" : msg });
  }
  return out;
}
const pick = (b) => ({ x: b.x, y: b.y, w: b.w, h: b.h });

/** Mặt ở thời điểm t (faces.json gần nhất), đổi theo zoom của lớp video (transform-origin x,y; scale). */
export function matTaiThoiDiem(faces, t, rec = null) {
  const fr = faces?.frames ?? [];
  if (!fr.length) return [];
  let best = fr[0];
  for (const f of fr) if (Math.abs(f.t - t) < Math.abs(best.t - t)) best = f;
  if (Math.abs(best.t - t) > 1) return [];
  const sx = W / (faces.w ?? W), sy = H / (faces.h ?? H);
  const v = (rec?.layers ?? []).find((l) => l.type === "video" && l.enabled !== false && (l.from ?? 0) <= t && t < (l.to ?? Infinity));
  const z = (v?.zooms ?? []).find((z) => t >= z.from && t < z.to);
  let s = 1, ox = 0.5 * W, oy = 0.5 * H;
  if (z) {
    const k = Math.min(1, Math.max(0, (t - z.from) / Math.max(0.01, z.to - z.from)));
    s = z.scale + ((z.scaleEnd ?? z.scale) - z.scale) * k;
    ox = (z.x ?? 0.5) * W; oy = (z.y ?? 0.5) * H;
  }
  return best.faces.map(([x1, y1, x2, y2]) => {
    const a = [ox + (x1 * sx - ox) * s, oy + (y1 * sy - oy) * s, ox + (x2 * sx - ox) * s, oy + (y2 * sy - oy) * s];
    return { x: Math.round(a[0]), y: Math.round(a[1]), w: Math.round(a[2] - a[0]), h: Math.round(a[3] - a[1]) };
  });
}

/** Phần trăm diện tích mặt bị lớp phủ (ô mask) che. Chỉ tính khối "chu". */
export function kiemDeMat(mask, mats, { nguong = 0.2 } = {}) {
  const { cells, gw, gh, cell, k, comps } = mask;
  const s = cell * k;
  // ô thuộc khối "phu"/"thanh" thì không tính
  const ok = new Uint8Array(gw * gh);
  for (const b of comps.filter((c) => c.loai === "chu")) {
    for (let cy = Math.floor(b.y / s); cy < Math.ceil((b.y + b.h) / s) && cy < gh; cy++)
      for (let cx = Math.floor(b.x / s); cx < Math.ceil((b.x + b.w) / s) && cx < gw; cx++) ok[cy * gw + cx] = 1;
  }
  const out = [];
  for (const m of mats) {
    let tot = 0, hit = 0;
    for (let cy = Math.max(0, Math.floor(m.y / s)); cy < Math.min(gh, Math.ceil((m.y + m.h) / s)); cy++)
      for (let cx = Math.max(0, Math.floor(m.x / s)); cx < Math.min(gw, Math.ceil((m.x + m.w) / s)); cx++) { tot++; if (cells[cy * gw + cx] && ok[cy * gw + cx]) hit++; }
    const p = tot ? hit / tot : 0;
    if (p >= nguong) out.push({ loai: "de_mat", muc: p >= 0.4 ? "loi" : "canh_bao", phanTram: Math.round(p * 100), mat: m, msg: `chữ đè ${Math.round(p * 100)}% mặt (${m.x},${m.y} ${m.w}×${m.h})` });
  }
  return out;
}

/** Khung đen / trống: dựa vào luma trung bình + độ lệch chuẩn của ảnh đủ lớp. */
export function kiemKhungDen({ mean, std }) {
  if (mean < 18) return [{ loai: "khung_den", muc: "loi", msg: `khung đen (sáng TB ${mean})` }];
  if (std < 7) return [{ loai: "khung_trong", muc: "loi", msg: `khung trống/bệt 1 màu (độ lệch ${std})` }];
  if (mean > 235) return [{ loai: "khung_chay", muc: "canh_bao", msg: `khung cháy sáng (sáng TB ${mean})` }];
  return [];
}

/** Lớp đang hiện ở thời điểm t (để báo lỗi kèm tên lớp nghi vấn). */
export function lopTaiThoiDiem(rec, t) {
  return (rec?.layers ?? []).filter((l) => l.enabled !== false && !["video", "music", "sfx", "audio"].includes(l.type) && (l.from ?? 0) <= t && t < (l.to ?? rec.duration ?? Infinity)).map((l) => l.type);
}

/** Điểm 1 tuyến: 100 − 25 nếu lỗi dựng − 8×lỗi − 2×cảnh báo (≥ 0). soLoi tính cả lỗi dựng. */
export function chamDiem(r) {
  const all = (r.khung ?? []).flatMap((k) => k.issues);
  const loi = all.filter((x) => x.muc === "loi").length, cb = all.filter((x) => x.muc === "canh_bao").length;
  return { soLoi: loi + (r.loiDung ? 1 : 0), soCanhBao: cb, diem: Math.max(0, 100 - (r.loiDung ? 25 : 0) - 8 * loi - 2 * cb) };
}

// ---------- chạy thật ----------
const listPresets = () => fs.readdirSync(path.join(KIT, "presets")).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, "")).sort();
const vk = (env, ...args) => spawnSync(process.execPath, [VK, ...args], { cwd: KIT, env: { ...process.env, ...env, VK_HOC_AI: "0" }, encoding: "utf8", maxBuffer: 1 << 26, timeout: 600e3 });
const tail = (r) => `${r.stderr ?? ""}${r.stdout ?? ""}`.split("\n").filter(Boolean).slice(-6).join(" | ").slice(0, 600);
const rawRGB = (png) => {
  const j = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "json", png]).toString());
  const { width, height } = j.streams[0];
  return { w: width, h: height, rgb: execFileSync("ffmpeg", ["-v", "error", "-i", png, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 28 }) };
};
const clone = (src, dst) => { if (spawnSync("cp", ["-cR", src, dst]).status !== 0) fs.cpSync(src, dst, { recursive: true }); };
const ngay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function chupKhung(env, name, dir, ts, outFile) {
  const r = vk(env, "still", name, ...ts.map(String));
  const f = path.join(dir, "still.png");
  if (r.status !== 0 || !fs.existsSync(f)) return { ok: false, err: tail(r) };
  fs.renameSync(f, outFile);
  return { ok: true, warn: (r.stderr ?? "").split("\n").filter((x) => x.startsWith("⚠")) };
}

/** Ảnh tổng hợp 1 tuyến: các khung ghép ngang, kẻ vạch vùng an toàn (vàng), khoanh lỗi (đỏ), cảnh báo (cam), mặt (xanh). */
function veTongHop(fullPng, khung, fw, outJpg) {
  const k = fw / W, f = [];
  khung.forEach((kh, i) => {
    const ox = i * fw;
    const box = (b, c, t = 3) => f.push(`drawbox=x=${Math.round(ox + b.x * k)}:y=${Math.round(b.y * k)}:w=${Math.max(2, Math.round(b.w * k))}:h=${Math.max(2, Math.round(b.h * k))}:color=${c}:t=${t}`);
    f.push(`drawbox=x=${ox}:y=${Math.round(SAFE.top * k)}:w=${fw}:h=1:color=yellow@0.8:t=fill`, `drawbox=x=${ox}:y=${Math.round((H - SAFE.bottom) * k)}:w=${fw}:h=1:color=yellow@0.8:t=fill`,
      `drawbox=x=${Math.round(ox + (W - SAFE.right) * k)}:y=${Math.round(SAFE.rightBand[0] * k)}:w=1:h=${Math.round((SAFE.rightBand[1] - SAFE.rightBand[0]) * k)}:color=yellow@0.8:t=fill`);
    for (const m of kh.mats ?? []) box(m, "cyan@0.7", 2);
    for (const x of kh.issues) if (x.khoi) box(x.khoi, x.muc === "loi" ? "red" : "orange"); else if (x.mat) box(x.mat, x.muc === "loi" ? "red" : "orange", 4);
    if (kh.issues.some((x) => ["khung_den", "khung_trong", "loi_dung"].includes(x.loai))) box({ x: 0, y: 0, w: W, h: H }, "red", 8);
    if (i) f.push(`drawbox=x=${ox}:y=0:w=3:h=${Math.round(H * k)}:color=black:t=fill`);
  });
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", fullPng, "-vf", f.join(",") || "null", "-q:v", "3", outJpg]);
}

/** Kiểm 1 tuyến trên bản sao dự án. Trả kết quả (không throw). */
export function kiemMotTuyen({ tuyen, duAnDir, workRoot, outDir, nhanh = false, faces = null }) {
  const t0 = Date.now();
  const name = `kt-${tuyen}`, dir = path.join(workRoot, name), env = { VK_PROJECTS: workRoot };
  const res = { tuyen, ok: false, loiDung: null, canhBaoDung: [], thoiDiem: [], khung: [], giay: 0 };
  try {
    fs.rmSync(dir, { recursive: true, force: true });
    clone(duAnDir, dir);
    for (const f of ["out.mp4", "draft.mp4", "still.png", "timeline.jpg"]) fs.rmSync(path.join(dir, f), { force: true });
    const r1 = vk(env, "tuyen", name, tuyen);
    if (r1.status !== 0) { res.loiDung = `vk tuyen lỗi: ${tail(r1)}`; return res; }
    const rec = JSON.parse(fs.readFileSync(path.join(dir, "edit.json"), "utf8"));
    const ts = chonThoiDiem(rec.duration, nhanh);
    res.thoiDiem = ts;
    const fullPng = path.join(dir, ".kt-full.png"), basePng = path.join(dir, ".kt-base.png");
    const a = chupKhung(env, name, dir, ts, fullPng);
    if (!a.ok) { res.loiDung = `vk still lỗi: ${a.err}`; return res; }
    res.canhBaoDung = a.warn;
    // bản CHỈ lớp video (giữ zoom/màu y hệt) để tách lớp phủ
    const ef = path.join(dir, "edit.json"), keep = fs.readFileSync(ef, "utf8");
    fs.writeFileSync(ef, JSON.stringify({ ...rec, layers: rec.layers.filter((l) => l.type === "video") }, null, 2));
    const b = chupKhung(env, name, dir, ts, basePng);
    fs.writeFileSync(ef, keep);
    if (!b.ok) { res.loiDung = `vk still (nền) lỗi: ${b.err}`; return res; }
    const F = rawRGB(fullPng), B = rawRGB(basePng);
    const fw = Math.floor(F.w / ts.length), fh = F.h;
    ts.forEach((t, i) => {
      const st = lumaStats(F.rgb, F.w, i * fw, fw, fh);
      const mask = timKhoiPhu(F.rgb, B.rgb, F.w, i * fw, fw, fh);
      const mats = matTaiThoiDiem(faces, t, rec);
      const issues = [...kiemKhungDen(st), ...kiemVungAnToan(mask.comps), ...kiemDeMat(mask, mats)];
      res.khung.push({ t, ...st, lop: lopTaiThoiDiem(rec, t), khoi: mask.comps.map((c) => ({ ...pick(c), loai: c.loai })), mats, issues });
    });
    if (outDir) veTongHop(fullPng, res.khung, fw, path.join(outDir, `${tuyen}.jpg`));
    res.ok = true;
  } catch (e) {
    res.loiDung = `lỗi chạy kiểm: ${String(e.message).slice(0, 400)}`;
  } finally {
    Object.assign(res, chamDiem(res));
    res.giay = Math.round((Date.now() - t0) / 1000);
  }
  return res;
}

/** Kiểm nhiều tuyến. o: { duAn, tuyen:[...]|null, nhanh, giu, out } → report (đã ghi file). */
export function kiemTemplate(o = {}) {
  const duAn = o.duAn ?? "family-mf-0046";
  const duAnDir = path.isAbsolute(duAn) ? duAn : path.join(process.env.VK_PROJECTS ? path.resolve(process.env.VK_PROJECTS) : path.join(KIT, "projects"), duAn);
  if (!fs.existsSync(path.join(duAnDir, "edit.json")) || !fs.existsSync(path.join(duAnDir, "main.mp4"))) throw new Error(`Dự án mẫu thiếu edit.json/main.mp4: ${duAnDir}`);
  const all = listPresets();
  const tuyen = o.tuyen?.length ? o.tuyen.filter((t) => all.includes(t)) : all;
  const bad = (o.tuyen ?? []).filter((t) => !all.includes(t));
  const now = new Date();
  const outDir = o.out ?? path.join(KIT, "logs/kiem-template", ngay(now));
  fs.mkdirSync(outDir, { recursive: true });
  const workRoot = fs.mkdtempSync(path.join(os.tmpdir(), "vk-kiem-template-"));
  let faces = null; try { faces = JSON.parse(fs.readFileSync(path.join(duAnDir, "faces.json"), "utf8")); } catch {}
  const report = { at: now.toISOString(), duAn: path.basename(duAnDir), nhanh: !!o.nhanh, vungAnToan: SAFE, tuyenKhongCo: bad, ketQua: [] };
  try {
    for (const t of tuyen) {
      const r = kiemMotTuyen({ tuyen: t, duAnDir, workRoot, outDir, nhanh: o.nhanh, faces });
      report.ketQua.push(r);
      const top = r.khung.flatMap((k) => k.issues.map((x) => `${k.t}s ${x.msg}`)).slice(0, 3).join(" · ");
      (o.log ?? console.log)(`${r.loiDung ? "✖" : r.soLoi ? "⚠" : "✓"} ${t.padEnd(14)} điểm ${String(r.diem).padStart(3)}  lỗi ${r.soLoi} · cảnh báo ${r.soCanhBao} · ${r.giay}s${r.loiDung ? "  " + r.loiDung.slice(0, 160) : top ? "  " + top : ""}`);
      if (!o.giu) fs.rmSync(path.join(workRoot, `kt-${t}`), { recursive: true, force: true });
    }
  } finally {
    if (!o.giu) fs.rmSync(workRoot, { recursive: true, force: true });
    else report.thuMucTam = workRoot;
  }
  report.tong = { soTuyen: report.ketQua.length, loiDung: report.ketQua.filter((r) => r.loiDung).length, coLoi: report.ketQua.filter((r) => r.soLoi).length, diemTB: Math.round(report.ketQua.reduce((a, r) => a + r.diem, 0) / Math.max(1, report.ketQua.length)) };
  const hhmm = `${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}`;
  const txt = JSON.stringify(report, null, 1);
  fs.writeFileSync(path.join(outDir, `report-${hhmm}.json`), txt);
  fs.writeFileSync(path.join(outDir, "report.json"), txt);
  // bằng chứng vòng phản hồi: lịch sử điểm từng tuyến qua các lần kiểm
  const hist = path.join(KIT, "logs/kiem-template/lich-su.jsonl");
  fs.mkdirSync(path.dirname(hist), { recursive: true });
  if (o.lichSu !== false) fs.appendFileSync(hist, report.ketQua.map((r) => JSON.stringify({ at: report.at, duAn: report.duAn, nhanh: report.nhanh, tuyen: r.tuyen, diem: r.diem, soLoi: r.soLoi, soCanhBao: r.soCanhBao, loiDung: r.loiDung ? r.loiDung.slice(0, 200) : null })).join("\n") + "\n");
  report.outDir = outDir;
  return report;
}

// ---------- CLI ----------
if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(path.resolve(process.argv[1]))).href) {
  const a = process.argv.slice(2), opt = (k) => { const i = a.indexOf(k); return i >= 0 && a[i + 1] && !a[i + 1].startsWith("--") ? a[i + 1] : null; };
  try {
    const r = kiemTemplate({ duAn: opt("--du-an") ?? undefined, tuyen: opt("--tuyen")?.split(",").map((s) => s.trim()).filter(Boolean), nhanh: a.includes("--nhanh"), giu: a.includes("--giu"), out: opt("--out") ?? undefined });
    console.log(`\nXong ${r.tong.soTuyen} tuyến · điểm TB ${r.tong.diemTB} · ${r.tong.coLoi} tuyến có lỗi · ${r.tong.loiDung} lỗi dựng\nBáo cáo: ${path.join(r.outDir, "report.json")}`);
    if (r.tuyenKhongCo.length) console.log(`⚠ Không có tuyến: ${r.tuyenKhongCo.join(", ")}`);
  } catch (e) { console.error("✖ " + e.message); process.exit(1); }
}
