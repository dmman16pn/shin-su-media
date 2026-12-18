// HDR (iPhone HLG/PQ) → SDR BT.709: dùng chung cho vk.mjs và làm đẹp nhân vật (tách khỏi vk.mjs 02/12/2026)
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process';
const KIT = path.resolve(import.meta.dirname, '..');
export const LUT = { hlg: path.join(KIT, "assets/lut/hlg-sdr.cube"), pq: path.join(KIT, "assets/lut/pq-sdr.cube") };
const hdrCache = new Map();
export function hdrKind(file) {
  if (hdrCache.has(file)) return hdrCache.get(file);
  const t = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=color_transfer,color_primaries", "-of", "csv=p=0", file], { encoding: "utf8" }).stdout;
  const k = /arib-std-b67/.test(t) ? "hlg" : /smpte2084/.test(t) ? "pq" : null;
  hdrCache.set(file, k);
  return k;
}
// chuỗi lọc HDR -> SDR (rỗng nếu video thường)
export function hdrToSdr(file) {
  const k = hdrKind(file);
  if (!k || !fs.existsSync(LUT[k])) return "";
  return `scale=in_color_matrix=bt2020:in_range=tv,format=gbrpf32le,lut3d=file='${LUT[k]}':interp=tetrahedral,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709,`;
}
