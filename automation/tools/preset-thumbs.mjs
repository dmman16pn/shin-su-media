#!/usr/bin/env node
// Tạo ảnh xem trước cho mọi tuyến (preset): assets/preset-thumbs/<tuyến>.jpg (rộng 360px, 9:16)
// Cách làm: chép projects/vi-du-meo-ran sang project nháp zz-thumb, với mỗi tuyến: vk tuyen → bật tạm vài lớp
// để thấy rõ "chất" của tuyến → vk still → thu nhỏ bằng ffmpeg. Xong xoá project nháp.
// Chạy:  node tools/preset-thumbs.mjs            (tất cả tuyến)
//        node tools/preset-thumbs.mjs meo top5   (chỉ vài tuyến)
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const KIT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const SRC = path.join(KIT, "projects/vi-du-meo-ran");
const PROJ = path.join(KIT, "projects/zz-thumb");
const OUT = path.join(KIT, "assets/preset-thumbs");

// Mỗi tuyến: giây chụp + loại lớp đang tắt cần bật tạm (video mẫu: mẹo đuổi rắn 15,2s, 9 câu)
const THUMB = {
  meo: { sec: 1.0 }, sanpham: { sec: 13.4 }, khuyenmai: { sec: 2.6 }, review: { sec: 3.9, on: ["chip"] },
  podcast: { sec: 1.2 }, story: { sec: 0.9 }, giaithich: { sec: 12.5 }, baocao: { sec: 4.6 }, truocsau: { sec: 13.0, on: ["beforeAfter"] },
  tintuc: { sec: 2.2, on: ["lowerThird"] }, top5: { sec: 4.4 }, podcastclip: { sec: 2.6, on: ["lowerThird"] },
  truyencamhung: { sec: 1.2 }, huongdan: { sec: 4.4, on: ["timer"] }, dapho: { sec: 2.2 },
  flashsale: { sec: 4.4, on: ["priceTag", "timer"] }, camnhan: { sec: 1.9, on: ["lowerThird"] }, hoidap: { sec: 1.6 },
  vlog: { sec: 2.6, on: ["pin"] }, nauan: { sec: 2.6, on: ["checklist"] }, kechuyen: { sec: 1.5 },
  toigian: { sec: 1.4, on: ["lowerThird"] }, tiktoknhanh: { sec: 1.2 }, dungsai: { sec: 7.2 },
};

const sh = (cmd, args) => {
  const r = spawnSync(cmd, args, { cwd: KIT, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")}\n${r.stderr || r.stdout}`);
  return r.stdout;
};
const MEDIA_KEYS = ["src", "image", "before", "after", "a", "b"];

const presets = fs.readdirSync(path.join(KIT, "presets")).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));
const want = process.argv.slice(2).length ? process.argv.slice(2) : presets;
fs.rmSync(PROJ, { recursive: true, force: true });
fs.cpSync(SRC, PROJ, { recursive: true });
for (const f of ["draft.mp4", "out.mp4", "preview.mp4", "drive.json", "still.png"]) fs.rmSync(path.join(PROJ, f), { force: true });
fs.cpSync(path.join(KIT, "assets"), path.join(PROJ, "assets"), { recursive: true }); // tài sản mới nhất (nhạc, sfx)
const base = fs.readFileSync(path.join(SRC, "edit.json"), "utf8");
fs.mkdirSync(OUT, { recursive: true });
let ok = 0;
try {
  for (const name of want) {
    if (!presets.includes(name)) { console.warn(`Bỏ qua "${name}": không có preset`); continue; }
    const cfg = THUMB[name] ?? { sec: 1.5 };
    fs.writeFileSync(path.join(PROJ, "edit.json"), base);
    sh("node", ["bin/vk.mjs", "tuyen", "zz-thumb", name]);
    const f = path.join(PROJ, "edit.json");
    const rec = JSON.parse(fs.readFileSync(f, "utf8"));
    for (const l of rec.layers) {
      if (l.enabled === false && (cfg.on ?? []).includes(l.type)) l.enabled = true;
      // thiếu file ảnh/clip: dùng tạm video chính để thấy bố cục
      for (const k of MEDIA_KEYS) {
        if (l.enabled === false || typeof l[k] !== "string" || !l[k] || /^(assets\/|https?:)/.test(l[k])) continue;
        if (!fs.existsSync(path.join(PROJ, l[k]))) { if (["audio", "music", "sfx", "logo"].includes(l.type)) l.enabled = false; else l[k] = "main.mp4"; }
      }
    }
    // ảnh mẫu: bỏ dấu ✏️ cho gọn
    const clean = JSON.parse(JSON.stringify(rec).replace(/✏️ ?/g, ""));
    fs.writeFileSync(f, JSON.stringify(clean, null, 2));
    sh("node", ["bin/vk.mjs", "still", "zz-thumb", String(cfg.sec)]);
    sh("ffmpeg", ["-v", "error", "-y", "-i", path.join(PROJ, "still.png"), "-vf", "scale=360:-2", "-q:v", "4", path.join(OUT, `${name}.jpg`)]);
    console.log(`✓ ${name} (${cfg.sec}s)`);
    ok++;
  }
} finally {
  if (!process.env.KEEP_THUMB_PROJECT) fs.rmSync(PROJ, { recursive: true, force: true });
}
console.log(`Xong ${ok} ảnh → ${OUT}`);
