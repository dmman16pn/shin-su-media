#!/usr/bin/env node
// Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — scripts/profile.mjs phần "Học từ chỉnh sửa" (observe/deriveRules) + references/autopilot.md
// HỌC TỪ CHỈNH SỬA TAY: so edit.json máy dựng với edit.json sau khi người sửa → tóm tắt thay đổi có ý nghĩa → hoc/chinh-tay.jsonl.
// Gom: cùng một kiểu thay đổi lặp ở ≥ 3 dự án (khác nhau) → ĐỀ XUẤT bài học {text, tuyen, bang_chung:[dự án…]}.
// KHÔNG tự ghi hoc/bai-hoc.json — người điều phối (vk.mjs / hoc.mjs) quyết định nạp (gộp trùng, giới hạn, sao lưu sổ).
// Lệnh: node bin/avs/hoc-chinh-tay.mjs ghi <dự án…|--tat-ca> [--hoc <thư mục>]   ·   node bin/avs/hoc-chinh-tay.mjs de-xuat [--ca-may] [--nguong 3]
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";

const KIT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
// Khoá cấp gốc do máy tự ghi khi dựng/soát (không phải người sửa)
const BO_QUA_GOC = new Set(["gate", "gateOnset", "gateIm", "gateTheoPhuDe", "matSang", "chongChay", "review", "prep", "clips", "scenes", "voice", "format", "products", "productSpec"]);
const VI_TRI = ["top", "left", "right", "bottom", "x", "y", "tx", "ty", "rot"]; // tx/ty: biến đổi chung (Video Kit Studio kéo trên khung)
const CO = ["size", "fontSize", "scale", "sc", "width", "height", "w", "h", "op"];
const THOI_GIAN = ["from", "to", "at"];
const CHU = ["line1", "line2", "text", "title", "subtitle", "label", "question", "answer", "value", "name", "emojis", "price", "old"];
const KIEU = ["style", "font", "uppercase", "mode", "look", "color", "activeColor", "position", "avoidFaces", "ghim", "ani", "ts", "adj", "flipX", "flipY", "fit", "kf"]; // + Studio: hoạt ảnh, kiểu chữ chung, điều chỉnh màu, lật, khung, keyframe
const AM = ["volume", "duck", "fadeIn", "fadeOut"];
const MAU = ["brightness", "contrast", "saturate", "vignette", "blur"];
const r2 = (n) => Math.round(n * 100) / 100;
const on = (l) => l && l.enabled !== false;

/** Ghép lớp trước–sau theo loại + thứ tự trong loại (lớp hook thứ 1 ↔ hook thứ 1). */
export function ghepLop(a = [], b = []) {
  const by = (ls) => { const m = new Map(); ls.forEach((l) => { const k = l.type; if (!m.has(k)) m.set(k, []); m.get(k).push(l); }); return m; };
  const A = by(a), B = by(b), out = [];
  for (const t of new Set([...A.keys(), ...B.keys()])) {
    const xa = A.get(t) ?? [], xb = B.get(t) ?? [];
    for (let i = 0; i < Math.max(xa.length, xb.length); i++) out.push({ type: t, i, a: xa[i] ?? null, b: xb[i] ?? null });
  }
  return out;
}

const zoomTB = (zs = []) => { const d = zs.reduce((s, z) => s + (z.to - z.from), 0); return d ? r2(zs.reduce((s, z) => s + ((z.scale + (z.scaleEnd ?? z.scale)) / 2) * (z.to - z.from), 0) / d) : 1; };

/** So 2 edit.json → danh sách thay đổi có ý nghĩa: [{kieu, lop, truong?, truoc?, sau?, huong?, msg}] */
export function soSanhEdit(truoc, sau) {
  const out = [];
  const add = (x) => out.push(x);
  if (Math.abs((sau?.duration ?? 0) - (truoc?.duration ?? 0)) > 0.3) add({ kieu: "doi_thoi_luong", lop: "*", truoc: truoc.duration, sau: sau.duration, huong: sau.duration > truoc.duration ? "tang" : "giam", msg: `thời lượng ${truoc.duration}s → ${sau.duration}s` });
  for (const k of new Set([...Object.keys(truoc?.theme ?? {}), ...Object.keys(sau?.theme ?? {})])) {
    if (JSON.stringify(truoc?.theme?.[k]) !== JSON.stringify(sau?.theme?.[k])) add({ kieu: "doi_theme", lop: "theme", truong: k, truoc: truoc?.theme?.[k] ?? null, sau: sau?.theme?.[k] ?? null, msg: `theme.${k}: ${JSON.stringify(truoc?.theme?.[k])} → ${JSON.stringify(sau?.theme?.[k])}` });
  }
  // CẮT GHÉP VIDEO CHÍNH (Studio, 11/11/2026): so phần nguồn main.mp4 được giữ — cắt đầu / cắt cuối / cắt giữa / tốc độ / chuyển cảnh
  const clips = (r) => (r?.layers ?? []).filter((l) => l.type === "video" && l.src === "main.mp4" && l.enabled !== false).sort((x, y) => (x.from ?? 0) - (y.from ?? 0));
  const ca = clips(truoc), cb = clips(sau);
  const nguon = (cs) => cs.map((c) => [Number(c.start ?? 0), Number(c.start ?? 0) + ((c.to ?? 0) - (c.from ?? 0)) * Number(c.speed ?? 1)]);
  if (ca.length && cb.length) {
    const na = nguon(ca), nb = nguon(cb), tong = (n) => n.reduce((t, [x, y]) => t + Math.max(0, y - x), 0);
    const dauA = Math.min(...na.map((x) => x[0])), dauB = Math.min(...nb.map((x) => x[0])), cuoiA = Math.max(...na.map((x) => x[1])), cuoiB = Math.max(...nb.map((x) => x[1]));
    if (dauB - dauA > 0.3) add({ kieu: "cat_dau", lop: "video", truoc: +dauA.toFixed(2), sau: +dauB.toFixed(2), huong: "tang", msg: `cắt bỏ ${(dauB - dauA).toFixed(1)}s đầu video` });
    if (cuoiA - cuoiB > 0.3) add({ kieu: "cat_cuoi", lop: "video", truoc: +cuoiA.toFixed(2), sau: +cuoiB.toFixed(2), huong: "giam", msg: `cắt bỏ ${(cuoiA - cuoiB).toFixed(1)}s cuối video` });
    const giua = (tong(na) - (dauB - dauA > 0 ? dauB - dauA : 0) - (cuoiA - cuoiB > 0 ? cuoiA - cuoiB : 0)) - tong(nb);
    if (giua > 0.3) add({ kieu: "cat_giua", lop: "video", truoc: +tong(na).toFixed(2), sau: +tong(nb).toFixed(2), so: cb.length, huong: "giam", msg: `cắt bỏ ${giua.toFixed(1)}s giữa video (${cb.length} đoạn)` });
    const sp = (cs) => cs.reduce((t, c) => t + Number(c.speed ?? 1) * ((c.to ?? 0) - (c.from ?? 0)), 0) / Math.max(0.01, cs.reduce((t, c) => t + ((c.to ?? 0) - (c.from ?? 0)), 0));
    if (Math.abs(sp(cb) - sp(ca)) > 0.04) add({ kieu: "doi_toc_do", lop: "video", truong: "speed", truoc: +sp(ca).toFixed(2), sau: +sp(cb).toFixed(2), huong: sp(cb) > sp(ca) ? "tang" : "giam", msg: `tốc độ video ${sp(ca).toFixed(2)}× → ${sp(cb).toFixed(2)}×` });
  }
  const tr = (r) => (r?.layers ?? []).filter((l) => l.type === "transition" && l.enabled !== false).length;
  if (tr(sau) > tr(truoc)) add({ kieu: "them_chuyen_canh", lop: "transition", truoc: tr(truoc), sau: tr(sau), huong: "tang", msg: `thêm ${tr(sau) - tr(truoc)} chuyển cảnh` });
  const tachClip = ca.length !== cb.length;
  for (const { type, i, a, b } of ghepLop(truoc?.layers, sau?.layers)) {
    if (tachClip && type === "video" && ((a ?? b)?.src === "main.mp4")) continue; // clip video chính đã so ở phần cắt ghép
    if (type === "transition" && tr(sau) !== tr(truoc)) continue;
    const ten = i ? `${type}#${i + 1}` : type;
    if (on(a) && !on(b)) { add({ kieu: b ? "tat_lop" : "xoa_lop", lop: type, msg: `${b ? "tắt" : "xoá"} lớp ${ten}` }); continue; }
    if (!on(a) && on(b)) { add({ kieu: a ? "bat_lop" : "them_lop", lop: type, msg: `${a ? "bật" : "thêm"} lớp ${ten}` }); continue; }
    if (!on(a) || !on(b)) continue;
    const num = (k, kieu, huongFn) => {
      const x = a[k], y = b[k];
      if (typeof y !== "number" && typeof x !== "number") return;
      if (x === y) return;
      if (typeof x === "number" && typeof y === "number") {
        const nguong = THOI_GIAN.includes(k) ? 0.15 : AM.includes(k) || MAU.includes(k) || k === "scale" || k === "sc" ? 0.02 : 4;
        if (Math.abs(y - x) < nguong) return;
      }
      add({ kieu, lop: type, truong: k, truoc: x ?? null, sau: y ?? null, huong: typeof x === "number" && typeof y === "number" ? huongFn(y - x) : y == null ? "bo" : "dat", msg: `${ten}.${k}: ${x ?? "—"} → ${y ?? "—"}` });
    };
    for (const k of VI_TRI) num(k, "doi_vi_tri", (d) => (k === "top" || k === "y" || k === "ty" ? (d < 0 ? "len" : "xuong") : d < 0 ? "trai" : "phai"));
    for (const k of CO) if (!(type === "video" && k === "scale")) num(k, "doi_co", (d) => (d > 0 ? "tang" : "giam"));
    for (const k of THOI_GIAN) num(k, "doi_thoi_gian", (d) => (d < 0 ? "som" : "muon"));
    for (const k of AM) num(k, "doi_am_luong", (d) => (d > 0 ? "tang" : "giam"));
    for (const k of MAU) num(k, "doi_mau", (d) => (d > 0 ? "tang" : "giam"));
    for (const k of CHU) if ((a[k] ?? "") !== (b[k] ?? "") && (typeof a[k] === "string" || typeof b[k] === "string")) add({ kieu: "sua_chu", lop: type, truong: k, truoc: a[k] ?? "", sau: b[k] ?? "", msg: `${ten}.${k}: "${a[k] ?? ""}" → "${b[k] ?? ""}"` });
    for (const k of KIEU) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) add({ kieu: "doi_kieu", lop: type, truong: k, truoc: a[k] ?? null, sau: b[k] ?? null, huong: String(b[k] ?? "bo"), msg: `${ten}.${k}: ${JSON.stringify(a[k] ?? null)} → ${JSON.stringify(b[k] ?? null)}` });
    if (type === "music" && a.src !== b.src) add({ kieu: "doi_nhac", lop: type, truoc: a.src ?? null, sau: b.src ?? null, msg: `nhạc ${a.src} → ${b.src}` });
    if (["image", "video"].includes(type) && a.src !== b.src && type !== "music") add({ kieu: "doi_nguon", lop: type, truoc: a.src, sau: b.src, msg: `${ten}.src ${a.src} → ${b.src}` });
    if (JSON.stringify(a.items) !== JSON.stringify(b.items) && (a.items || b.items)) {
      const lb = (x) => (x ?? []).map((it) => it.label ?? it.text ?? "").join(" / ");
      if (lb(a.items) !== lb(b.items)) add({ kieu: "sua_chu", lop: type, truong: "items", truoc: lb(a.items), sau: lb(b.items), msg: `${ten}.items: "${lb(a.items)}" → "${lb(b.items)}"` });
    }
    if (type === "video" && JSON.stringify(a.zooms ?? []) !== JSON.stringify(b.zooms ?? [])) {
      const za = zoomTB(a.zooms), zb = zoomTB(b.zooms);
      add({ kieu: "doi_zoom", lop: "video", truoc: { tb: za, doan: (a.zooms ?? []).length }, sau: { tb: zb, doan: (b.zooms ?? []).length }, huong: Math.abs(zb - za) < 0.03 ? "giu" : zb > za ? "tang" : "giam", msg: `zoom TB ${za}× (${(a.zooms ?? []).length} đoạn) → ${zb}× (${(b.zooms ?? []).length} đoạn)` });
    }
    if (type === "captions") {
      const wa = a.words ?? [], wb = b.words ?? [];
      const sua = [];
      if (wa.length === wb.length) wa.forEach((w, j) => { if (w.w !== wb[j].w) sua.push([w.w, wb[j].w]); });
      else sua.push([`${wa.length} chữ`, `${wb.length} chữ`]);
      if (sua.length) add({ kieu: "sua_chu_phu_de", lop: "captions", so: sua.length, viDu: sua.slice(0, 12), msg: `sửa ${sua.length} chữ phụ đề (${sua.slice(0, 3).map(([x, y]) => `${x}→${y}`).join(", ")})` });
      const kA = wa.filter((w) => w.k).length, kB = wb.filter((w) => w.k).length;
      if (kA !== kB) add({ kieu: "doi_tu_khoa", lop: "captions", truoc: kA, sau: kB, huong: kB > kA ? "tang" : "giam", msg: `từ khoá nổi ${kA} → ${kB}` });
      if (JSON.stringify(a.pages) !== JSON.stringify(b.pages) && a.pages && b.pages) add({ kieu: "doi_ngat_trang", lop: "captions", truoc: a.pages.length, sau: b.pages.length, huong: b.pages.length < a.pages.length ? "it_trang" : "nhieu_trang", msg: `ngắt trang ${a.pages.length} → ${b.pages.length} trang` });
    }
  }
  return out;
}

/** Chọn bản "máy dựng" để so. Ưu tiên .edit.may-dung.json (nếu người điều phối lưu sau vk new) → .edit.prev.json khác bản trước-bài-học (= người lưu tay qua UI) → .edit.truoc-bai-hoc.json. */
export function chonBanGoc(dir) {
  const f = (n) => path.join(dir, n), has = (n) => fs.existsSync(f(n)), same = (x, y) => has(x) && has(y) && fs.readFileSync(f(x)).equals(fs.readFileSync(f(y)));
  if (has(".edit.may-dung.json")) return { file: f(".edit.may-dung.json"), nguon: "may_dung" };
  if (has(".edit.prev.json") && !same(".edit.prev.json", ".edit.truoc-bai-hoc.json")) return { file: f(".edit.prev.json"), nguon: "nguoi_luu_ui" };
  // prev == bản trước khi AI áp bài học → khác biệt là do AI tự soát/tự sửa sau review (+ có thể người sửa thẳng file), KHÔNG chắc là người
  if (has(".edit.truoc-bai-hoc.json")) return { file: f(".edit.truoc-bai-hoc.json"), nguon: "ai_ap_bai_hoc" };
  if (has(".edit.prev.json")) return { file: f(".edit.prev.json"), nguon: "nguoi_luu_ui" };
  return null;
}
export const NGUON_NGUOI = new Set(["may_dung", "nguoi_luu_ui"]);

const hocDirMacDinh = () => (process.env.VK_HOC ? path.resolve(process.env.VK_HOC) : path.join(KIT, "hoc"));

/** So & ghi 1 dự án vào <hoc>/chinh-tay.jsonl. Trả bản ghi (hoặc null nếu không có gì / trùng lần ghi trước). */
export function ghiChinhTay(dir, { hocDir = hocDirMacDinh(), banGoc = null, now = Date.now() } = {}) {
  const g = banGoc ?? chonBanGoc(dir);
  if (!g) return null;
  const truoc = JSON.parse(fs.readFileSync(g.file, "utf8")), sau = JSON.parse(fs.readFileSync(path.join(dir, "edit.json"), "utf8"));
  const thay = soSanhEdit(truoc, sau);
  if (!thay.length) return null;
  const hash = crypto.createHash("md5").update(JSON.stringify(thay)).digest("hex").slice(0, 12);
  const project = path.basename(dir);
  const f = path.join(hocDir, "chinh-tay.jsonl");
  if (docChinhTay(hocDir, { tatCa: true }).some((r) => r.project === project && r.hash === hash)) return null; // đã ghi đúng bộ thay đổi này
  const rec = { at: now, project, tuyen: sau.tuyen ?? truoc.tuyen ?? "", nguon: g.nguon, banGoc: path.basename(g.file), hash, thay_doi: thay };
  fs.mkdirSync(hocDir, { recursive: true });
  fs.appendFileSync(f, JSON.stringify(rec) + "\n");
  return rec;
}

/** Đọc sổ chỉnh tay. Mặc định chỉ giữ bản ghi MỚI NHẤT mỗi dự án (sửa lại cùng dự án thì thay, không cộng dồn). */
export function docChinhTay(hocDir = hocDirMacDinh(), { tatCa = false } = {}) {
  const f = path.join(hocDir, "chinh-tay.jsonl");
  if (!fs.existsSync(f)) return [];
  const all = fs.readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  if (tatCa) return all;
  const m = new Map();
  for (const r of all) m.set(r.project, r);
  return [...m.values()];
}

// chữ ký để gom: cùng kiểu + lớp + trường + hướng
const chuKy = (x) => [x.kieu, x.lop, x.truong ?? "", ["sua_chu", "sua_chu_phu_de", "doi_nhac", "doi_nguon"].includes(x.kieu) ? "" : x.huong ?? ""].join("|");
const tb = (xs) => { const n = xs.filter((v) => typeof v === "number"); return n.length ? r2(n.reduce((a, b) => a + b, 0) / n.length) : null; };
const HUONG = { tang: "TĂNG", giam: "GIẢM", len: "dời LÊN", xuong: "dời XUỐNG", trai: "dời sang TRÁI", phai: "dời sang PHẢI", som: "cho hiện SỚM hơn", muon: "cho hiện MUỘN hơn", it_trang: "gộp phụ đề ÍT trang hơn (mỗi trang nhiều chữ hơn)", nhieu_trang: "chia phụ đề NHIỀU trang hơn (mỗi trang ít chữ)", bo: "bỏ", dat: "đặt", giu: "đổi" };

/** Câu bài học từ 1 nhóm thay đổi cùng kiểu. */
export function cauBaiHoc(kieu, lop, truong, huong, items, tuyen) {
  const n = new Set(items.map((x) => x.project)).size, tt = tuyen === "*" ? "mọi tuyến" : `tuyến ${tuyen}`;
  const a = tb(items.map((x) => x.truoc)), b = tb(items.map((x) => x.sau));
  const so = a != null && b != null ? ` (TB ${a} → ${b})` : "";
  switch (kieu) {
    case "doi_co": return `Chủ kênh hay ${HUONG[huong] ?? "đổi"} cỡ ${lop}.${truong} ở ${n} video${so} — ${tt}: đặt sẵn ${lop}.${truong} ≈ ${b ?? "giá trị chủ hay dùng"}.`;
    case "doi_vi_tri": return `Chủ kênh hay ${HUONG[huong] ?? "dời"} lớp ${lop} (${truong}) ở ${n} video${so} — ${tt}: đặt sẵn ${lop}.${truong} ≈ ${b ?? "vị trí chủ hay dùng"}.`;
    case "doi_thoi_gian": return `Chủ kênh hay ${HUONG[huong] ?? "dời giờ"} lớp ${lop} (${truong}) ở ${n} video — ${tt}: canh ${lop}.${truong} theo đúng lúc lời nói tới, đừng để lệch như bản máy dựng.`;
    case "doi_am_luong": return `Chủ kênh hay ${HUONG[huong] ?? "chỉnh"} ${lop}.${truong} ở ${n} video${so} — ${tt}: đặt sẵn ≈ ${b}.`;
    case "doi_mau": return `Chủ kênh hay ${HUONG[huong] ?? "chỉnh"} ${truong} lớp ${lop} ở ${n} video${so} — ${tt}: chỉnh sẵn theo hướng đó.`;
    case "tat_lop": case "xoa_lop": return `Chủ kênh hay tắt/xoá lớp ${lop} do máy chèn (${n} video) — ${tt}: đừng chèn ${lop} trừ khi lời nói thật sự cần.`;
    case "them_lop": case "bat_lop": return `Chủ kênh hay tự thêm/bật lớp ${lop} (${n} video) — ${tt}: nên có sẵn lớp ${lop}.`;
    case "doi_nhac": return `Chủ kênh hay đổi nhạc nền máy chọn (${n} video, vd ${items.slice(-2).map((x) => path.basename(String(x.sau))).join(", ")}) — ${tt}: chọn nhạc gần với các bài chủ đã thay.`;
    case "doi_zoom": return `Chủ kênh hay ${HUONG[huong] ?? "đổi"} zoom khung hình (${n} video, TB ${tb(items.map((x) => x.truoc?.tb))}× → ${tb(items.map((x) => x.sau?.tb))}×) — ${tt}: zoom sẵn theo mức đó, tâm vào chủ thể.`;
    case "sua_chu": return `Chủ kênh hay viết lại chữ ${lop}.${truong} máy đặt (${n} video, vd "${String(items.at(-1).truoc).slice(0, 40)}" → "${String(items.at(-1).sau).slice(0, 40)}") — ${tt}: viết ${lop} theo giọng chủ đã sửa.`;
    case "sua_chu_phu_de": return `Chủ kênh hay sửa chữ phụ đề (${n} video, vd ${items.flatMap((x) => x.viDu ?? []).slice(0, 4).map(([p, q]) => `${p}→${q}`).join(", ")}) — kiểm lại tên riêng/từ nghe sai trước khi dựng.`;
    case "doi_ngat_trang": return `Chủ kênh hay ${HUONG[huong] ?? "đổi cách ngắt trang phụ đề"} (${n} video, TB ${a} → ${b} trang) — ${tt}: chỉnh wordsPerPage theo hướng đó.`;
    case "doi_kieu": return `Chủ kênh hay đổi ${lop}.${truong} sang ${JSON.stringify(items.at(-1).sau)} (${n} video) — ${tt}: dùng sẵn giá trị này.`;
    case "doi_tu_khoa": return `Chủ kênh hay ${HUONG[huong] ?? "đổi"} số từ khoá nổi trong phụ đề (${n} video${so}) — ${tt}: chỉnh số từ khoá theo hướng đó.`;
    case "cat_dau": return `Chủ kênh hay CẮT BỎ phần đầu video (${n} video, TB bỏ ${tb(items.map((x) => (x.sau ?? 0) - (x.truoc ?? 0)))}s) — ${tt}: tự cắt lặng/câu thừa đầu video mạnh tay hơn, vào thẳng nội dung.`;
    case "cat_cuoi": return `Chủ kênh hay CẮT BỎ phần cuối video (${n} video, TB bỏ ${tb(items.map((x) => (x.truoc ?? 0) - (x.sau ?? 0)))}s) — ${tt}: kết video sớm hơn, bỏ đoạn thừa sau câu chốt.`;
    case "cat_giua": return `Chủ kênh hay cắt bỏ đoạn giữa video (${n} video, nguồn giữ TB ${b}s/${a}s) — ${tt}: cắt khoảng lặng/câu lặp giữa video mạnh tay hơn.`;
    case "doi_toc_do": return `Chủ kênh hay ${HUONG[huong] ?? "đổi"} tốc độ video${so} (${n} video) — ${tt}: đặt sẵn tốc độ ≈ ${b}×.`;
    case "them_chuyen_canh": return `Chủ kênh hay tự thêm chuyển cảnh giữa các đoạn (${n} video) — ${tt}: đặt sẵn chuyển cảnh ở chỗ nối.`;
    default: return `Chủ kênh hay ${kieu.replace(/_/g, " ")} ${lop}${truong ? "." + truong : ""} (${n} video) — ${tt}.`;
  }
}

/**
 * Gom ≥ nguong dự án cùng kiểu thay đổi → đề xuất bài học (KHÔNG ghi bai-hoc.json).
 * o.caMay: tính cả bản ghi nguồn "ai_ap_bai_hoc" (mặc định chỉ tính bản ghi chắc chắn là người sửa).
 * @returns {{text, tuyen, kieu, chuKy, so_du_an, bang_chung:string[]}[]}
 */
export function deXuatBaiHoc(records, { nguong = 3, caMay = false, toiDa = 10 } = {}) {
  const recs = records.filter((r) => caMay || NGUON_NGUOI.has(r.nguon));
  const nhom = new Map();
  for (const r of recs) for (const x of r.thay_doi ?? []) {
    for (const tuyen of [r.tuyen || "?", "*"]) {
      const k = `${tuyen}§${chuKy(x)}`;
      if (!nhom.has(k)) nhom.set(k, { tuyen, x, items: [] });
      nhom.get(k).items.push({ ...x, project: r.project, tuyenGoc: r.tuyen });
    }
  }
  const out = [];
  for (const [k, g] of nhom) {
    const prj = [...new Set(g.items.map((i) => i.project))];
    if (prj.length < nguong) continue;
    // nhóm "*" chỉ giữ khi trải trên ≥ 2 tuyến (không thì đã có nhóm theo tuyến)
    if (g.tuyen === "*" && new Set(g.items.map((i) => i.tuyenGoc)).size < 2) continue;
    out.push({ text: cauBaiHoc(g.x.kieu, g.x.lop, g.x.truong, g.x.huong, g.items, g.tuyen), tuyen: g.tuyen, kieu: g.x.kieu, chuKy: k.split("§")[1], so_du_an: prj.length, bang_chung: prj });
  }
  return out.sort((a, b) => b.so_du_an - a.so_du_an).slice(0, toiDa);
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(path.resolve(process.argv[1]))).href) {
  const a = process.argv.slice(2), opt = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined; };
  const hocDir = opt("--hoc") ? path.resolve(opt("--hoc")) : hocDirMacDinh();
  const PROJECTS = process.env.VK_PROJECTS ? path.resolve(process.env.VK_PROJECTS) : path.join(KIT, "projects");
  if (a[0] === "ghi") {
    const names = a.includes("--tat-ca") ? fs.readdirSync(PROJECTS).filter((d) => fs.existsSync(path.join(PROJECTS, d, "edit.json"))) : a.slice(1).filter((x, i, arr) => !x.startsWith("--") && arr[i - 1] !== "--hoc");
    for (const n of names) {
      const dir = fs.existsSync(path.join(n, "edit.json")) ? path.resolve(n) : path.join(PROJECTS, n);
      try { const r = ghiChinhTay(dir, { hocDir }); console.log(r ? `✓ ${n}: ${r.thay_doi.length} thay đổi (${r.nguon})` : `· ${n}: không có thay đổi mới`); } catch (e) { console.log(`✖ ${n}: ${e.message}`); }
    }
  } else if (a[0] === "de-xuat") {
    console.log(JSON.stringify(deXuatBaiHoc(docChinhTay(hocDir), { nguong: Number(opt("--nguong") ?? 3), caMay: a.includes("--ca-may") }), null, 1));
  } else console.log("Cách dùng: node bin/avs/hoc-chinh-tay.mjs ghi <dự án…|--tat-ca> [--hoc dir]  |  de-xuat [--ca-may] [--nguong 3] [--hoc dir]");
}
