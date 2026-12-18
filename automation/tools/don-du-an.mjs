#!/usr/bin/env node
// Tự dọn dự án của chủ trên máy (Sếp đặt 28/10/2026): mỗi dự án chỉ nằm trên máy tối đa N ngày (config.json cleanup.days, mặc định 3)
// Quá hạn: xác minh và xoá video + bản lưu trữ riêng trên Drive, rồi mới xoá dự án trên Mac.
// --chi-xem chỉ kiểm kê. Các thẻ nhỏ đã lưu trữ và dữ liệu điều phối giữ theo chính sách hiện hành.
import {deleteProject,pendingDeletion} from "./project-deletion.mjs";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const KIT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const protectedData = JSON.parse(fs.readFileSync(path.join(KIT, "protected.json"), "utf8"));
const CONFIG = JSON.parse(fs.readFileSync(path.join(KIT, "config.json"), "utf8"));
const DAYS = Number(process.env.VK_DON_NGAY ?? CONFIG.cleanup?.days ?? 3); // VK_DON_NGAY: thử với hạn khác
const CHI_XEM = process.argv.includes("--chi-xem");
const PROJ = path.join(KIT, "projects"), UP = path.join(KIT, "uploads");
const LOGS = path.join(KIT, "logs"), LOG = path.join(LOGS, "don-du-an.jsonl"), STATE = path.join(LOGS, "don-du-an.state.json");
fs.mkdirSync(LOGS, { recursive: true });

const now = Date.now(), han = DAYS * 864e5;
const ghi = (o) => { const d = { luc: new Date().toISOString(), ...o }; console.log(JSON.stringify(d)); if (!CHI_XEM) fs.appendFileSync(LOG, JSON.stringify(d) + "\n"); };
const moiNhat = (d) => { let t = fs.statSync(d).mtimeMs; for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); try { t = Math.max(t, f.isDirectory() ? moiNhat(p) : fs.statSync(p).mtimeMs); } catch {} } return t; };
const coKichThuoc = (d) => { let n = 0; for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); try { n += f.isDirectory() ? coKichThuoc(p) : fs.statSync(p).size; } catch {} } return n; };
const dangChay = (ten) => spawnSync("pgrep", ["-f", `vk.mjs .*${ten}`]).status === 0;
const state = (() => { try { return JSON.parse(fs.readFileSync(STATE, "utf8")); } catch { return { hongLienTiep: 0 }; } })();

let xoa = 0, giaiPhong = 0, hong = [];
for (const ten of fs.existsSync(PROJ) ? fs.readdirSync(PROJ) : []) {
  if (protectedData.projects.includes(ten)) continue;
  const d = path.join(PROJ, ten);
  if (ten.startsWith(".") || !fs.lstatSync(d).isDirectory()) continue;
  if (!["edit.json","main.mp4","out.mp4","drive.json","luu-tru.json","script-video-request.json","script.txt","style-snapshot.json"].some(f=>fs.existsSync(path.join(d,f)))) continue;
  const tuoi = (now - moiNhat(d)) / 864e5;
  const retry = pendingDeletion(d);
  if (!retry && tuoi * 864e5 <= han) continue;
  if (dangChay(ten)) { ghi({ du_an: ten, viec: "bo-qua", ly_do: "đang có lệnh vk chạy" }); continue; }
  // Sếp 01/12/2026: dữ liệu dựng đã chuyển lên Drive (tools/day-drive.mjs) -> giữ thẻ dự án nhỏ để link Drive vẫn hiện trong Video Kit
  if (!retry && fs.existsSync(path.join(d, "luu-tru.json")) && coKichThuoc(d) < 30e6) continue;
  const mb = Math.round(coKichThuoc(d) / 1e6);
  try {
    const result=await deleteProject(d,{preview:CHI_XEM,source:"owner-retention"});
    xoa++; giaiPhong+=mb;
    ghi({du_an:ten,viec:CHI_XEM?"se-xoa":"da-xoa",tuoi_ngay:+tuoi.toFixed(1),mb,deletion_id:result.id,drive_items:result.files.length});
  } catch(e) {
    hong.push(ten); ghi({du_an:ten,viec:"giu",ly_do:e.message});
  }
}
for (const f of fs.existsSync(UP) ? fs.readdirSync(UP) : []) {
  if (protectedData.uploads.includes(f)) continue;
  const p = path.join(UP, f);
  try { const st = fs.statSync(p); if (st.isFile() && now - st.mtimeMs > han) { if (!CHI_XEM) fs.rmSync(p, { force: true }); giaiPhong += Math.round(st.size / 1e6); ghi({ file_tai_len: f, viec: CHI_XEM ? "se-xoa" : "da-xoa" }); } } catch {}
}

if (!CHI_XEM) {
  state.hongLienTiep = hong.length ? (state.hongLienTiep || 0) + 1 : 0;
  state.lanCuoi = new Date().toISOString(); state.xoaLanCuoi = xoa; state.mbLanCuoi = giaiPhong;
  fs.writeFileSync(STATE, JSON.stringify(state, null, 1));
}
console.log(`${CHI_XEM ? "[chỉ xem] " : ""}Hạn ${DAYS} ngày · ${xoa} dự án ${CHI_XEM ? "sẽ" : "đã"} xoá · ~${giaiPhong} MB${hong.length ? ` · chưa xoá: ${hong.join(", ")}` : ""}`);
