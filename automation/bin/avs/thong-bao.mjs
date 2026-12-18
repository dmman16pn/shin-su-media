#!/usr/bin/env node
// Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — scripts/notify.mjs
// Báo trên máy Mac (Notification Center) khi việc dựng xong / lỗi. KHÔNG BAO GIỜ throw, không chặn tiến trình (≤ 5s).
//   import { thongBao, baoXong, baoLoi } from "./avs/thong-bao.mjs"; await baoXong("family-mf-0046", "out.mp4 1080×1920, 16s")
//   node bin/avs/thong-bao.mjs "<tiêu đề>" "<nội dung>" [--loi] [--im]
// Tắt hẳn: VK_NO_NOTIFY=1 (máy chủ chạy đêm, test).
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { pathToFileURL } from "node:url";

/** Làm sạch chuỗi cho AppleScript: thoát \ và ", bỏ xuống dòng, cắt ≤ n ký tự. */
export const q = (s, n = 220) => String(s ?? "").replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\r\n]+/g, " ").slice(0, n);

/** Câu lệnh AppleScript (tách ra để test). */
export function appleScript(title, msg, { loi = false, sound = true, app = "Video Kit" } = {}) {
  const snd = sound ? ` sound name "${loi ? "Basso" : "Glass"}"` : "";
  return `display notification "${q(msg)}" with title "${q(app, 60)}" subtitle "${q((loi ? "⚠️ " : "✅ ") + title, 120)}"${snd}`;
}

/** Hiện thông báo. Trả Promise<boolean> (true = đã hiện). Không bao giờ reject. */
export function thongBao(title, msg = "", o = {}) {
  return new Promise((ok) => {
    try {
      if (process.env.VK_NO_NOTIFY === "1" || process.platform !== "darwin") return ok(false);
      execFile("osascript", ["-e", appleScript(title, msg, o)], { timeout: 5000 }, (e) => ok(!e));
    } catch { ok(false); }
  });
}
export const baoXong = (title, msg, o = {}) => thongBao(title, msg, { ...o, loi: false });
export const baoLoi = (title, msg, o = {}) => thongBao(title, msg, { ...o, loi: true });

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(path.resolve(process.argv[1]))).href) {
  const a = process.argv.slice(2), pos = a.filter((x) => !x.startsWith("--"));
  thongBao(pos[0] ?? "Video Kit", pos[1] ?? "", { loi: a.includes("--loi"), sound: !a.includes("--im") }).then((r) => { console.log(r ? "đã báo" : "không báo được (đã bỏ qua)"); process.exit(0); });
}
