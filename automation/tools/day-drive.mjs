#!/usr/bin/env node
// ĐẨY MỌI VIDEO LÊN DRIVE + GIẢI PHÓNG MÁY (Sếp 01/12/2026: "bắt buộc toàn bộ video Video Kit tạo ra phải chuyển lên Drive,
// không chiếm dung lượng Mac mini"). Chạy 10 phút/lần (crontab), áp cho MỌI đường dựng (vk render, dây chuyền tiếng gốc,
// subagent Video Kit, kênh hàng Tết…) — không phụ thuộc đường nào nhớ gọi `vk upload`.
//   1) Dự án có out.mp4 ổn định ≥ ON_DINH phút, không có lệnh vk đang chạy, mà CHƯA có drive.json khớp (cùng dung lượng,
//      đẩy sau lần dựng cuối) -> `vk upload <dự án>` (rclone, kiểm dung lượng, ghi drive.json). Không xét điểm review.
//   2) Đã lên Drive khớp ≥ GIU_GIO giờ (để kênh hàng Tết/… kịp gửi) -> xoá out.mp4 + out-telegram.mp4 trên máy.
//      Bản xem nhanh preview.mp4 (~5 MB) giữ cho giao diện; tải bản gốc lấy từ Drive. Thư mục nguồn vẫn do don-du-an.mjs xoá sau N ngày.
// Vòng phản hồi: logs/day-drive.jsonl mỗi việc; logs/day-drive.state.json (lượt cuối, đẩy/xoá, MB giải phóng); hỏng 2 lượt liền -> Telegram Sếp.
// Chạy: node tools/day-drive.mjs [--chi-xem]   (VK_GIU_GIO, VK_ON_DINH_PHUT để thử)
import fs from "node:fs";
import {deleting,updateArchiveEntry} from "./project-deletion.mjs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const KIT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const protectedData = JSON.parse(fs.readFileSync(path.join(KIT, "protected.json"), "utf8"));
const CONFIG = JSON.parse(fs.readFileSync(path.join(KIT, "config.json"), "utf8"));
const CHI_XEM = process.argv.includes("--chi-xem");
const PROJ = process.env.VK_DAY_DRIVE_PROJ || path.join(KIT, "projects");
const GIU_GIO = Number(process.env.VK_GIU_GIO ?? CONFIG.drive?.giuMayGio ?? 2);
const ON_DINH = Number(process.env.VK_ON_DINH_PHUT ?? 10) * 60e3;
const LOGS = path.join(KIT, "logs"), LOG = path.join(LOGS, "day-drive.jsonl"), STATE = path.join(LOGS, "day-drive.state.json"), KHOA = path.join(LOGS, "day-drive.lock");
fs.mkdirSync(LOGS, { recursive: true });

// ── LƯU TRỮ DỮ LIỆU DỰNG LÊN DRIVE (Sếp 01/12/2026 lần 2: "mọi dữ liệu đẩy lên Drive, không dùng bộ nhớ Mac mini") ──
// Thư mục Drive: <thư mục Video Kit>/<LUU_GOC>/<nhóm>/<tên>. Sổ logs/luu-tru.json (khoá -> nguồn trên máy, link Drive) để khôi phục:
//   node tools/day-drive.mjs khoi-phuc <khoá>     (vd vk:ht26120101, dcv:goc-jobs/ht26120101, kenh-tet:KT-0100, kenh-tin-tuc:TT-0200)
const LUU_GOC = process.env.VK_LUU_TRU_GOC || CONFIG.drive?.luuTruFolder || "Luu tru may Mac mini";
const LUU_IDX = path.join(LOGS, "luu-tru.json");
const rc = (args, timeout = 60 * 60e3) => spawnSync("rclone", [...args, "--drive-root-folder-id", CONFIG.drive.folderId, "-q"], { encoding: "utf8", timeout });
const remote = (rel, goc = LUU_GOC) => `${String(CONFIG.drive?.remote || "gdrive:").replace(/:$/, "")}:${goc}/${rel}`;
const docIdx = () => { try { return JSON.parse(fs.readFileSync(LUU_IDX, "utf8")); } catch { return {}; } };
if (process.argv[2] === "khoi-phuc") {
  const key = process.argv[3], it = docIdx()[key];
  if (!it) { console.error("Không có trong sổ lưu trữ:", key, "\nCó:", Object.keys(docIdx()).join(", ")); process.exit(2); }
  const r = rc([it.loai === "tep" ? "copyto" : "copy", remote(it.drive, it.goc || LUU_GOC), it.nguon]);
  if (r.status !== 0) { console.error("Khôi phục hỏng:", (r.stderr || "").slice(-400)); process.exit(1); }
  if (it.loai !== "tep") try { fs.rmSync(path.join(it.nguon, "luu-tru.json"), { force: true }); } catch {}
  fs.appendFileSync(path.join(LOGS, "day-drive.jsonl"), JSON.stringify({ luc: new Date().toISOString(), khoa: key, viec: "khoi-phuc", nguon: it.nguon }) + "\n");
  console.log("✅ Đã lấy lại từ Drive về", it.nguon); process.exit(0);
}

// khoá chống 2 lượt chồng nhau (đẩy video lớn có thể > 10 phút)
try { const k = JSON.parse(fs.readFileSync(KHOA, "utf8")); try { process.kill(k.pid, 0); console.log("lượt khác đang chạy — bỏ qua"); process.exit(0); } catch {} } catch {}
if (!CHI_XEM) fs.writeFileSync(KHOA, JSON.stringify({ pid: process.pid, luc: new Date().toISOString() }));
const thoat = () => { try { const k = JSON.parse(fs.readFileSync(KHOA, "utf8")); if (k.pid === process.pid) fs.rmSync(KHOA); } catch {} };
process.on("exit", thoat);

const ghi = (o) => { const d = { luc: new Date().toISOString(), ...o }; console.log(JSON.stringify(d)); if (!CHI_XEM) fs.appendFileSync(LOG, JSON.stringify(d) + "\n"); };
const dangChay = (ten) => spawnSync("pgrep", ["-f", `vk.mjs .*${ten}`]).status === 0;
const docJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
const state = docJson(STATE) || { hongLienTiep: 0 };
function nhanSep(text) {
  try {
    const env = fs.readFileSync(path.join(process.env.HOME, "apps/tieu-my-telegram/.env"), "utf8");
    const lay = (k) => (env.match(new RegExp(`^${k}=(.*)$`, "m"))?.[1] ?? "").replace(/^"|"$/g, "");
    spawnSync("curl", ["-s", "-m", "20", `https://api.telegram.org/bot${lay("AIOS_TELEGRAM_BOT_TOKEN")}/sendMessage`, "-d", `chat_id=${lay("AIOS_TELEGRAM_HOME_CHAT")}`, "--data-urlencode", `text=${text}`]);
  } catch (e) { console.error("không nhắn được Telegram:", e.message); }
}
// drive.json khớp bản dựng hiện tại? (cùng dung lượng + đẩy sau lần dựng cuối)
export function driveKhop(dv, st) { return !!(dv && dv.id && st && Number(dv.size) === st.size && Number(dv.uploadedAt || 0) >= st.mtimeMs - 1000); }

const now = Date.now();
let day = 0, xoa = 0, mb = 0; const hong = [];
if (CONFIG.drive?.enabled === false) { console.log("Drive đang tắt trong config.json — không làm gì"); process.exit(0); }
for (const ten of fs.existsSync(PROJ) ? fs.readdirSync(PROJ) : []) {
  if (protectedData.projects.includes(ten)) continue;
  if (ten.startsWith(".") || deleting(path.join(PROJ,ten))) continue;
  const d = path.join(PROJ, ten), out = path.join(d, "out.mp4");
  let st; try { if (!fs.statSync(d).isDirectory()) continue; st = fs.statSync(out); } catch { continue; }
  if (now - st.mtimeMs < ON_DINH) continue;                  // đang dựng / vừa chép xong
  if (dangChay(ten)) { ghi({ du_an: ten, viec: "bo-qua", ly_do: "đang có lệnh vk chạy" }); continue; }
  let dv = docJson(path.join(d, "drive.json"));
  if (!driveKhop(dv, st)) {
    if (CHI_XEM) { ghi({ du_an: ten, viec: "se-day-drive", mb: Math.round(st.size / 1e6) }); day++; continue; }
    const r = spawnSync(process.execPath, [path.join(KIT, "bin/vk.mjs"), "upload", ten], { cwd: KIT, encoding: "utf8", timeout: 40 * 60e3 });
    dv = docJson(path.join(d, "drive.json"));
    if (r.status !== 0 || !driveKhop(dv, fs.statSync(out))) { hong.push(ten); ghi({ du_an: ten, viec: "day-hong", loi: String(r.stderr || r.stdout || "").slice(-300) }); continue; }
    day++; ghi({ du_an: ten, viec: "da-day-drive", mb: Math.round(st.size / 1e6), drive: dv.link });
    continue;                                                  // xoá ở lượt sau khi đủ GIU_GIO
  }
  if (now - Number(dv.uploadedAt) < GIU_GIO * 3600e3) continue;
  const bo = ["out.mp4", "out-telegram.mp4"].map((f) => path.join(d, f)).filter((f) => fs.existsSync(f));
  const m = bo.reduce((s, f) => s + fs.statSync(f).size, 0) / 1e6;
  if (!CHI_XEM) for (const f of bo) fs.rmSync(f, { force: true });
  xoa++; mb += m; ghi({ du_an: ten, viec: CHI_XEM ? "se-xoa-ban-may" : "da-xoa-ban-may", mb: Math.round(m), drive: dv.link });
}
// ── 3) Link "Lưu vào Ảnh" (bot-noi-bo /v/<id>/<mã ký>) ghi vào drive.json để giao diện hiện ──
const LUU_ANH_CLI = path.join(process.env.HOME, "apps/bot-noi-bo/backend/services/videoLuuAnh.js");
for (const ten of fs.existsSync(PROJ) ? fs.readdirSync(PROJ) : []) {
  if (protectedData.projects.includes(ten)) continue;
  if (ten.startsWith(".") || deleting(path.join(PROJ,ten))) continue;
  const f = path.join(PROJ, ten, "drive.json"), dv = docJson(f);
  if (!dv?.id || (dv.luuAnh && dv.luuAnh.includes(`/v/${dv.id}/`)) || CHI_XEM || !fs.existsSync(LUU_ANH_CLI)) continue;
  const r = spawnSync(process.execPath, [LUU_ANH_CLI, dv.id], { encoding: "utf8", timeout: 30e3 });
  const link = String(r.stdout || "").trim().split("\n").pop();
  if (r.status === 0 && /^https:\/\/\S+\/v\//.test(link)) fs.writeFileSync(f, JSON.stringify({ ...dv, luuAnh: link }, null, 2));
}

// ── 4) Lưu trữ dữ liệu dựng lên Drive rồi xoá trên máy ──
const moiNhat = (p, bo = new Set()) => { const st = fs.statSync(p); if (!st.isDirectory()) return st.mtimeMs; let t = 0;
  for (const e of fs.readdirSync(p, { withFileTypes: true })) { if (bo.has(e.name)) continue; try { t = Math.max(t, moiNhat(path.join(p, e.name))); } catch {} } return t || st.mtimeMs; };
const kichThuoc = (p) => { const st = fs.statSync(p); if (!st.isDirectory()) return st.size; let n = 0;
  for (const e of fs.readdirSync(p, { withFileTypes: true })) { try { n += kichThuoc(path.join(p, e.name)); } catch {} } return n; };
let luuSo = 0, luuMb = 0; const luuHong = [];
// giuLai(tên mục cấp 1, kích thước) -> true = để lại trên máy (file nhỏ cho giao diện)
function luuTru(key, nguon, rel, { boQua = [], giuLai = null } = {}) {
  const laTep = !fs.statSync(nguon).isDirectory(), m = kichThuoc(nguon) / 1e6;
  if (CHI_XEM) { ghi({ khoa: key, viec: "se-luu-tru", mb: Math.round(m) }); luuSo++; luuMb += m; return; }
  const ex = boQua.flatMap((b) => ["--exclude", `/${b}`]);
  let r = rc([laTep ? "copyto" : "copy", nguon, remote(rel), ...ex]);
  if (r.status === 0) r = laTep ? rc(["lsjson", remote(rel)], 120e3) : rc(["check", nguon, remote(rel), "--one-way", "--size-only", ...ex]);
  let tt = null;
  if (r.status === 0 && laTep) { tt = (JSON.parse(r.stdout || "[]")[0]) || null; if (!tt || tt.Size !== fs.statSync(nguon).size) r = { status: 1, stderr: "dung lượng trên Drive không khớp" }; }
  if (r.status !== 0) { luuHong.push(key); ghi({ khoa: key, viec: "luu-tru-hong", loi: String(r.stderr || r.stdout || "").slice(-300) }); return; }
  if (!laTep) { const cha = path.posix.dirname(rel), d = rc(["lsjson", "--dirs-only", remote(cha)], 120e3);
    try { tt = JSON.parse(d.stdout || "[]").find((x) => x.Name === path.posix.basename(rel)); } catch {} }
  const link = tt?.ID ? (laTep ? `https://drive.google.com/file/d/${tt.ID}/view` : `https://drive.google.com/drive/folders/${tt.ID}`) : null;
  // xoá trên máy (đã kiểm Drive đủ)
  let da = 0;
  if (laTep) { fs.rmSync(nguon, { force: true }); da = m; }
  else if (!giuLai) { fs.rmSync(nguon, { recursive: true, force: true }); da = m; }
  else for (const e of fs.readdirSync(nguon, { withFileTypes: true })) {
    if (boQua.includes(e.name)) continue; const p = path.join(nguon, e.name), s = kichThuoc(p);
    if (giuLai(e.name, s, e.isDirectory())) continue; fs.rmSync(p, { recursive: true, force: true }); da += s / 1e6;
  }
  const rec = { nguon, goc: LUU_GOC, drive: rel, loai: laTep ? "tep" : "thu-muc", link, mb: Math.round(m), da_xoa_mb: Math.round(da), luc: new Date().toISOString() };
  updateArchiveEntry(key,rec);
  if (giuLai) fs.writeFileSync(path.join(nguon, "luu-tru.json"), JSON.stringify(rec, null, 2));
  luuSo++; luuMb += da; ghi({ khoa: key, viec: "da-luu-tru", mb: Math.round(da), drive: link });
}
const GIO = 3600e3, CHUA_XONG_GIO = Number(process.env.VK_LUU_CHUA_XONG_GIO ?? 24);
// 4a) Dự án Video Kit: video đã lên Drive + đã xoá out.mp4 + không đổi gì ≥ GIU_GIO giờ; dự án chưa có video thì ≥ 24h.
//     Để lại file nhỏ (edit.json, drive.json, ảnh bìa, preview ≤ 15 MB) để dự án + link Drive vẫn hiện trong Video Kit.
const BO_MOC = new Set(["drive.json", "luu-tru.json"]);
for (const ten of fs.existsSync(PROJ) ? fs.readdirSync(PROJ) : []) {
  if (protectedData.projects.includes(ten)) continue;
  if (ten.startsWith(".") || deleting(path.join(PROJ,ten))) continue;
  const d = path.join(PROJ, ten);
  try { if (!fs.statSync(d).isDirectory() || fs.existsSync(path.join(d, "out.mp4"))) continue; } catch { continue; }
  const lt = docJson(path.join(d, "luu-tru.json")), tMoi = moiNhat(d, BO_MOC), han = (docJson(path.join(d, "drive.json"))?.id ? GIU_GIO : CHUA_XONG_GIO) * GIO;
  if (now - tMoi < han || (lt && Date.parse(lt.luc) >= tMoi) || dangChay(ten)) continue;
  const giuLai = (n, s, laThuMuc) => !laThuMuc && (s < 1e6 || (n === "preview.mp4" && s <= 15e6) || n === "cover.jpg");
  // chỉ đáng làm khi còn ≥ 5 MB sẽ xoá được
  let seXoa = 0; for (const e of fs.readdirSync(d, { withFileTypes: true })) { try { const s = kichThuoc(path.join(d, e.name)); if (!giuLai(e.name, s, e.isDirectory())) seXoa += s; } catch {} }
  if (seXoa < 5e6) continue;
  luuTru(`vk:${ten}`, d, `video-kit/${ten}`, { boQua: ["out.mp4", "out-telegram.mp4"], giuLai });
}
// 4b) Dây chuyền video (~/apps/day-chuyen-video/du-lieu): bản sao video cuối, thư mục làm việc từng video, thư mục thử nghiệm.
const DCV = process.env.VK_DCV_DU_LIEU || path.join(process.env.HOME, "apps/day-chuyen-video/du-lieu");
const dcvMuc = [];
if (fs.existsSync(path.join(DCV, "video"))) for (const f of fs.readdirSync(path.join(DCV, "video"))) dcvMuc.push([`video/${f}`, GIU_GIO]);
if (fs.existsSync(path.join(DCV, "goc-jobs"))) for (const f of fs.readdirSync(path.join(DCV, "goc-jobs"))) dcvMuc.push([`goc-jobs/${f}`, 6]);
const DCV_GIU = new Set(["video", "goc-jobs", "luot", "mau-da-duyet"]); // luot/mau = sổ nhỏ dây chuyền đang đọc
if (fs.existsSync(DCV)) for (const e of fs.readdirSync(DCV, { withFileTypes: true })) if (e.isDirectory() && !DCV_GIU.has(e.name)) dcvMuc.push([e.name, CHUA_XONG_GIO]);
for (const [rel, gio] of dcvMuc) {
  const p = path.join(DCV, rel);
  try { if (now - moiNhat(p) < gio * GIO || kichThuoc(p) < 5e6) continue; } catch { continue; }
  if (spawnSync("pgrep", ["-f", path.basename(rel).replace(/\.mp4$/, "")]).status === 0 && !rel.startsWith("video/")) continue; // đang có tiến trình dùng
  luuTru(`dcv:${rel}`, p, `day-chuyen-video/${rel}`);
}

// 4c) Kênh Tết + kênh tin tức (~/apps/kenh-*/ra/<mã>): Sếp 15/12/2026 "mọi dữ liệu lưu ở Drive".
//     Thư mục video không đổi gì ≥ VK_KENH_GIU_NGAY (7) ngày -> đẩy cả thư mục lên Drive, kiểm đủ, xoá trên máy.
//     Giữ lại file < 1 MB (canh.json, caption…) + ảnh ai-*.png / bao-*.jpg vì video mới dùng lại theo đường dẫn ra/<mã cũ>/.
const KENH_NGAY = Number(process.env.VK_KENH_GIU_NGAY ?? 7);
const giuKenh = (n, s, laThuMuc) => !laThuMuc && (s < 1e6 || /^(ai-\d+(-lai)?\.png|bao-\d+\.(jpe?g|png|webp))$/i.test(n));
for (const kenh of ["kenh-tet", "kenh-tin-tuc"]) {
  const RA = path.join(process.env.HOME, "apps", kenh, "ra");
  for (const ma of fs.existsSync(RA) ? fs.readdirSync(RA) : []) {
    const d = path.join(RA, ma);
    try {
      if (!fs.statSync(d).isDirectory()) continue;
      const lt = docJson(path.join(d, "luu-tru.json")), tMoi = moiNhat(d, BO_MOC);
      if (now - tMoi < KENH_NGAY * 24 * GIO || (lt && Date.parse(lt.luc) >= tMoi)) continue;
      if (spawnSync("pgrep", ["-f", ma]).status === 0) continue;   // đang có tiến trình dùng mã này
      let seXoa = 0; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const s = kichThuoc(path.join(d, e.name)); if (!giuKenh(e.name, s, e.isDirectory())) seXoa += s; }
      if (seXoa < 5e6) continue;
    } catch { continue; }
    luuTru(`${kenh}:${ma}`, d, `${kenh}/${ma}`, { giuLai: giuKenh });
  }
}

if (!CHI_XEM) {
  state.hongLienTiep = (hong.length || luuHong.length) ? (state.hongLienTiep || 0) + 1 : 0;
  Object.assign(state, { luuTruLanCuoi: luuSo, luuTruMbLanCuoi: Math.round(luuMb), luuTruMbTong: Math.round((state.luuTruMbTong || 0) + luuMb), luuHong });
  Object.assign(state, { lanCuoi: new Date().toISOString(), dayLanCuoi: day, xoaLanCuoi: xoa, mbLanCuoi: Math.round(mb), mbTong: Math.round((state.mbTong || 0) + mb), hong });
  if (state.hongLienTiep >= 2 && state.hongLienTiep % 18 === 2) nhanSep(`⚠️ Video Kit: ${state.hongLienTiep} lượt liền không đẩy được video/dữ liệu lên Drive (${[...hong, ...luuHong].join(", ")}) — còn nằm trên máy. Kiểm rclone gdrive:.`);
  fs.writeFileSync(STATE, JSON.stringify(state, null, 1));
}
console.log(`${CHI_XEM ? "[chỉ xem] " : ""}đẩy Drive ${day} · xoá bản trên máy ${xoa} (~${Math.round(mb)} MB) · lưu trữ dữ liệu dựng ${luuSo} mục (~${Math.round(luuMb)} MB)${hong.length || luuHong.length ? ` · hỏng: ${[...hong, ...luuHong].join(", ")}` : ""}`);
