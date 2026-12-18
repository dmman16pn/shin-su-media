#!/usr/bin/env node
// Tạo LUT 3D chuyển video HDR của điện thoại (iPhone HLG / PQ, gam màu BT.2020) sang SDR BT.709 cho bộ dựng.
// ffmpeg bản cài không có zscale nên dùng LUT: giải mã HLG/PQ -> ánh sáng tuyến tính (nit) -> BT.2020→BT.709
// -> nén dải sáng mềm (trắng SDR ~ 320 nit, vùng sáng cuộn mềm, không cháy) -> gamma BT.1886.
// Chạy: node tools/hdr-lut.mjs  -> assets/lut/hlg-sdr.cube, assets/lut/pq-sdr.cube
import fs from "node:fs";
import path from "node:path";

const KIT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const N = 33, REF = 320; // ánh sáng (nit) ứng với trắng SDR — 203 (BT.2408) cho hình quá sáng/cháy sàn, 320 cân nhất khi thử iPhone HLG
const A = 0.17883277, B = 0.28466892, C = 0.55991073;
const hlgInv = (e) => (e <= 0.5 ? (e * e) / 3 : (Math.exp((e - C) / A) + B) / 12);
const pqInv = (e) => { const m1 = 0.1593017578125, m2 = 78.84375, c1 = 0.8359375, c2 = 18.8515625, c3 = 18.6875; const p = Math.pow(Math.max(e, 0), 1 / m2); return 10000 * Math.pow(Math.max(p - c1, 0) / (c2 - c3 * p), 1 / m1); };
const M = [[1.6605, -0.5876, -0.0728], [-0.1246, 1.1329, -0.0083], [-0.0182, -0.1006, 1.1187]];
// cuộn vùng sáng: tuyến tính tới 0.6 (so với trắng), trên đó nén mềm tiệm cận 1.0 -> vùng sáng còn chi tiết, không cháy
const roll = (x) => (x <= 0.6 ? x : 0.6 + 0.4 * (1 - Math.exp(-(x - 0.6) / 0.4)));
const enc = (l) => Math.pow(Math.min(1, Math.max(0, l)), 1 / 2.4);

function lut(kind) {
  const lines = [`TITLE "${kind.toUpperCase()} BT.2020 -> SDR BT.709 (video-kit)"`, `LUT_3D_SIZE ${N}`, "DOMAIN_MIN 0 0 0", "DOMAIN_MAX 1 1 1"];
  for (let b = 0; b < N; b++) for (let g = 0; g < N; g++) for (let r = 0; r < N; r++) {
    let rgb = [r, g, b].map((v) => v / (N - 1));
    let nits;
    if (kind === "hlg") {
      const s = rgb.map(hlgInv); // ánh sáng cảnh 0..1
      const ys = 0.2627 * s[0] + 0.678 * s[1] + 0.0593 * s[2];
      nits = s.map((v) => 1000 * Math.pow(Math.max(ys, 1e-6), 0.2) * v); // OOTF, màn 1000 nit, gamma 1.2
    } else nits = rgb.map(pqInv);
    let lin = nits.map((v) => v / REF);
    lin = M.map((row) => row[0] * lin[0] + row[1] * lin[1] + row[2] * lin[2]);
    // nén theo độ sáng (giữ sắc độ), rồi cắt phần ngoài gam
    const y = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
    const k = y > 0 ? roll(y) / y : 1;
    const out = lin.map((v) => enc(Math.max(0, v * k)));
    lines.push(out.map((v) => v.toFixed(6)).join(" "));
  }
  return lines.join("\n") + "\n";
}
const dir = path.join(KIT, "assets/lut");
fs.mkdirSync(dir, { recursive: true });
for (const k of ["hlg", "pq"]) { fs.writeFileSync(path.join(dir, `${k}-sdr.cube`), lut(k)); console.log("•", `assets/lut/${k}-sdr.cube`); }
