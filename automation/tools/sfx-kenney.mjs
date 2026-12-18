#!/usr/bin/env node
// Dựng bộ hiệu ứng âm thanh dùng thật (assets/sfx/*.wav) từ tiếng thu thật của Kenney (CC0, assets/kenney-goc)
// + vài tiếng máy tổng hợp không có trong Kenney (assets/sfx/tonghop: riser, sparkle…). Chạy: node tools/sfx-kenney.mjs
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const KIT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const K = (p) => path.join(KIT, "assets/kenney-goc", p);
const T = (f) => path.join(KIT, "assets/sfx/tonghop", f);
const OUT = path.join(KIT, "assets/sfx");

// layers: [file, giây bắt đầu, âm lượng, bộ lọc thêm]; post: bộ lọc cả tiếng (vang, cắt…)
function build(name, layers, post = "") {
  const args = ["-v", "error", "-y"];
  layers.forEach(([f]) => args.push("-i", f));
  const parts = layers.map(([, at, vol, fx], i) => `[${i}:a]aresample=48000,aformat=channel_layouts=stereo,${fx ? fx + "," : ""}volume=${vol},adelay=${Math.round(at * 1000)}:all=1[l${i}]`);
  parts.push(`${layers.map((_, i) => `[l${i}]`).join("")}amix=inputs=${layers.length}:normalize=0:duration=longest${post ? "," + post : ""},silenceremove=stop_periods=1:stop_threshold=-60dB:stop_duration=0.15,loudnorm=I=-16:TP=-1:LRA=11,aresample=48000[a]`);
  args.push("-filter_complex", parts.join(";"), "-map", "[a]", "-c:a", "pcm_s16le", path.join(OUT, name));
  const r = spawnSync("ffmpeg", args, { encoding: "utf8" });
  if (r.status) throw new Error(name + ": " + r.stderr);
  console.log("•", name);
}

// chạm chữ / tên món hiện ra: tiếng gảy nhẹ
build("pop.wav", [[K("interface-sounds/Audio/pluck_002.ogg"), 0, 1]], "aecho=0.8:0.5:40:0.2");
// ka-ching tem giá: xu va nhau + chuông xác nhận sáng
build("cash.wav", [[K("casino-audio/Audio/chips-stack-3.ogg"), 0, 1], [K("interface-sounds/Audio/confirmation_002.ogg"), 0.05, 0.8], [K("casino-audio/Audio/chips-collide-1.ogg"), 0.14, 0.6]], "aecho=0.8:0.6:60:0.18");
// kêu gọi cuối video
build("ding.wav", [[K("interface-sounds/Audio/confirmation_004.ogg"), 0, 1]], "aecho=0.8:0.7:90:0.25");
// điểm "drop" sau hook: cú đấm + nổ trầm
build("impact.wav", [[K("impact-sounds/Audio/impactPunch_heavy_000.ogg"), 0, 1], [K("sci-fi-sounds/Audio/lowFrequency_explosion_000.ogg"), 0, 0.9]], "aecho=0.8:0.6:120:0.2");
// chuyển cảnh: tiếng quẹt thật kéo chậm (trầm, dài) + lớp gió tổng hợp
build("whoosh.wav", [[K("casino-audio/Audio/card-slide-1.ogg"), 0, 1, "asetrate=48000*0.62,aresample=48000,highpass=f=120"], [T("whoosh.wav"), 0, 0.45]], "aecho=0.8:0.5:70:0.25,afade=t=out:st=0.8:d=0.3");
build("swoosh.wav", [[K("casino-audio/Audio/card-slide-4.ogg"), 0, 1]], "aecho=0.8:0.4:50:0.15");
// tiếng Kenney không có -> giữ bản tổng hợp
for (const f of ["riser.wav", "sparkle.wav", "shutter.wav", "boing.wav", "boom.wav"]) fs.copyFileSync(T(f), path.join(OUT, f));
console.log("✓ xong — nguồn: Kenney (www.kenney.nl, CC0)");
