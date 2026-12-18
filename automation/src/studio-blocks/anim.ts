import type React from "react";
// HOẠT ẢNH VÀO / RA / LẶP kiểu CapCut cho MỌI lớp (Video Kit Studio — ngăn B, 11/11/2026).
// Áp ở lớp bọc chung (src/transform.tsx) nên khối nào cũng dùng được, xem trước = bản dựng.
// Trường trên layer:  ani: { in?: {k, d}, out?: {k, d}, loop?: {k, d}, box?: [x0, y0, x1, y1] }
//   k = tên kiểu (bảng ANIM_IN / ANIM_OUT / ANIM_LOOP), d = thời lượng (giây; với lặp = chu kỳ 1 nhịp)
//   box = hộp nội dung của lớp (px khung 1080×1920, Studio đo khi chọn hoạt ảnh) -> tâm phóng/xoay + vùng cắt khi "gõ máy"/"quét".
export type AniPart = { k: string; d?: number };
export type Ani = { in?: AniPart; out?: AniPart; loop?: AniPart; box?: [number, number, number, number] };

/** [mã, tên tiếng Việt] — thứ tự hiện trong bảng */
export const ANIM_IN: [string, string][] = [
  ["fade", "Mờ dần"], ["zoomIn", "Phóng to"], ["zoomOut", "Thu nhỏ"], ["slideL", "Trượt từ trái"], ["slideR", "Trượt từ phải"],
  ["slideU", "Trượt lên"], ["slideD", "Trượt xuống"], ["bounce", "Nảy"], ["typing", "Gõ máy"], ["spin", "Quay"], ["drop", "Rơi"],
  ["shake", "Lắc"], ["blur", "Mờ nhoè"], ["flip", "Lật"], ["wipe", "Quét"],
];
export const ANIM_OUT: [string, string][] = [
  ["fade", "Mờ dần"], ["zoomIn", "Phóng to"], ["zoomOut", "Thu nhỏ"], ["slideL", "Trượt sang trái"], ["slideR", "Trượt sang phải"],
  ["slideU", "Trượt lên"], ["slideD", "Trượt xuống"], ["bounce", "Nảy"], ["typing", "Xoá gõ máy"], ["spin", "Quay"], ["drop", "Rơi"],
  ["shake", "Lắc"], ["blur", "Mờ nhoè"], ["flip", "Lật"], ["wipe", "Quét"],
];
export const ANIM_LOOP: [string, string][] = [
  ["pulse", "Nhịp tim"], ["wiggle", "Lắc"], ["blink", "Nhấp nháy"], ["float", "Trôi"], ["spin", "Xoay"], ["sparkle", "Lấp lánh"], ["swing", "Đung đưa"], ["breathe", "Phập phồng"],
];
export const ANI_DEFAULT_D = { in: 0.5, out: 0.5, loop: 1 };

export type AniState = { tx: number; ty: number; sc: number; sx: number; rot: number; op: number; blur: number; bright: number; glow: number; clipR: number; clipL: number };
const ID: AniState = { tx: 0, ty: 0, sc: 1, sx: 1, rot: 0, op: 1, blur: 0, bright: 1, glow: 0, clipR: 0, clipL: 0 };

const cl = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const outCubic = (x: number) => 1 - Math.pow(1 - x, 3);
const inCubic = (x: number) => x * x * x;
const outBack = (x: number, s = 2.2) => 1 + (s + 1) * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2);
const outBounce = (x: number) => {
  const n = 7.5625, d = 2.75;
  if (x < 1 / d) return n * x * x;
  if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75;
  if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375;
  return n * (x -= 2.625 / d) * x + 0.984375;
};
const steps = (x: number, n = 14) => Math.floor(x * n) / n;

/** p: 0 -> 1 (vào xong). Trả phần thay đổi so với trạng thái đứng yên. */
function inState(k: string, p: number): Partial<AniState> {
  const e = outCubic(p), op = cl(p * 2);
  switch (k) {
    case "fade": return { op: e };
    case "zoomIn": return { sc: 0.3 + 0.7 * e, op };
    case "zoomOut": return { sc: 1.8 - 0.8 * e, op };
    case "slideL": return { tx: -(1 - e) * 600, op };
    case "slideR": return { tx: (1 - e) * 600, op };
    case "slideU": return { ty: (1 - e) * 400, op };
    case "slideD": return { ty: -(1 - e) * 400, op };
    case "bounce": return { sc: 0.2 + 0.8 * outBack(p), op: cl(p * 3) };
    case "typing": return { clipR: 1 - steps(p) };
    case "spin": return { rot: -(1 - e) * 360, sc: 0.3 + 0.7 * e, op };
    case "drop": return { ty: -(1 - outBounce(p)) * 700, op: cl(p * 4) };
    case "shake": return { tx: Math.sin(p * Math.PI * 8) * 36 * (1 - p), op: cl(p * 4) };
    case "blur": return { blur: (1 - e) * 30, op: e };
    case "flip": return { sx: Math.max(0.01, e), op: cl(p * 3) };
    case "wipe": return { clipR: 1 - e };
  }
  return {};
}
/** q: 0 (bắt đầu ra) -> 1 (biến mất) */
function outState(k: string, q: number): Partial<AniState> {
  const e = inCubic(q), op = 1 - cl(q * 1.6 - 0.6);
  switch (k) {
    case "fade": return { op: 1 - e };
    case "zoomIn": return { sc: 1 + 0.8 * e, op: 1 - e };
    case "zoomOut": return { sc: 1 - 0.7 * e, op: 1 - e };
    case "slideL": return { tx: -e * 600, op };
    case "slideR": return { tx: e * 600, op };
    case "slideU": return { ty: -e * 400, op };
    case "slideD": return { ty: e * 400, op };
    case "bounce": return { sc: q < 0.3 ? 1 + 0.15 * (q / 0.3) : 1.15 * (1 - (q - 0.3) / 0.7), op: 1 - cl((q - 0.6) / 0.4) };
    case "typing": return { clipR: steps(q) };
    case "spin": return { rot: e * 360, sc: 1 - 0.7 * e, op: 1 - e };
    case "drop": return { ty: e * 900, op: 1 - cl((q - 0.5) * 2) };
    case "shake": return { tx: Math.sin(q * Math.PI * 8) * 36 * q, op: 1 - e };
    case "blur": return { blur: e * 30, op: 1 - e };
    case "flip": return { sx: Math.max(0.01, 1 - e), op: 1 - cl((q - 0.7) / 0.3) };
    case "wipe": return { clipL: e };
  }
  return {};
}
/** t: giây từ đầu lớp, d: chu kỳ */
function loopState(k: string, t: number, d: number): Partial<AniState> {
  const ph = (t / Math.max(0.1, d)) * Math.PI * 2;
  switch (k) {
    case "pulse": { const x = ((t / Math.max(0.1, d)) % 1); const beat = Math.max(0, Math.sin(Math.min(1, x / 0.3) * Math.PI)) + 0.6 * Math.max(0, Math.sin(Math.min(1, Math.max(0, x - 0.3) / 0.3) * Math.PI)); return { sc: 1 + 0.09 * beat }; }
    case "wiggle": return { rot: 7 * Math.sin(ph * 2) };
    case "blink": return { op: 0.3 + 0.7 * (0.5 + 0.5 * Math.cos(ph)) };
    case "float": return { ty: 20 * Math.sin(ph) };
    case "spin": return { rot: 360 * ((t / Math.max(0.1, d)) % 1) };
    case "sparkle": { const s = Math.max(0, Math.sin(ph)); return { bright: 1 + 0.4 * s, glow: s }; }
    case "swing": return { rot: 12 * Math.sin(ph) };
    case "breathe": return { sc: 1 + 0.06 * Math.sin(ph) };
  }
  return {};
}
const mix = (a: AniState, b: Partial<AniState>): AniState => ({
  tx: a.tx + (b.tx ?? 0), ty: a.ty + (b.ty ?? 0), sc: a.sc * (b.sc ?? 1), sx: a.sx * (b.sx ?? 1), rot: a.rot + (b.rot ?? 0), op: a.op * (b.op ?? 1),
  blur: a.blur + (b.blur ?? 0), bright: a.bright * (b.bright ?? 1), glow: Math.max(a.glow, b.glow ?? 0), clipR: Math.max(a.clipR, b.clipR ?? 0), clipL: Math.max(a.clipL, b.clipL ?? 0),
});

/** Lớp có hoạt ảnh nào không */
export const hasAni = (a: any): a is Ani => !!a && typeof a === "object" && !!((a.in && a.in.k) || (a.out && a.out.k) || (a.loop && a.loop.k));

/** Trạng thái hoạt ảnh tại giây t (tính từ đầu lớp), lớp dài dur giây. Vào và ra không chồng nhau (tự co khi lớp ngắn). */
export function aniAt(a: Ani | undefined, t: number, dur: number): AniState {
  if (!hasAni(a)) return ID;
  let s = ID;
  let di = a.in?.k ? Math.max(0.05, a.in.d ?? ANI_DEFAULT_D.in) : 0;
  let dO = a.out?.k ? Math.max(0.05, a.out.d ?? ANI_DEFAULT_D.out) : 0;
  if (di + dO > dur && di + dO > 0) { const k = dur / (di + dO); di *= k; dO *= k; }
  if (a.loop?.k) s = mix(s, loopState(a.loop.k, t, a.loop.d ?? ANI_DEFAULT_D.loop));
  if (di > 0 && t < di) s = mix(s, inState(a.in!.k, cl(t / di)));
  if (dO > 0 && t > dur - dO) s = mix(s, outState(a.out!.k, cl((t - (dur - dO)) / dO)));
  return s;
}

/** Kiểu CSS cho lớp hoạt ảnh. W = rộng khung (px) để cắt khi chưa đo hộp. */
export function aniCss(s: AniState, a: Ani | undefined, W: number, H: number, ox: number, oy: number): React.CSSProperties {
  const box = a?.box;
  const cx = box ? (box[0] + box[2]) / 2 : ox, cy = box ? (box[1] + box[3]) / 2 : oy;
  const css: React.CSSProperties = { transformOrigin: `${cx}px ${cy}px` };
  const tr: string[] = [];
  if (s.tx || s.ty) tr.push(`translate(${s.tx}px, ${s.ty}px)`);
  if (s.rot) tr.push(`rotate(${s.rot}deg)`);
  if (s.sc !== 1 || s.sx !== 1) tr.push(`scale(${s.sc * s.sx}, ${s.sc})`);
  if (tr.length) css.transform = tr.join(" ");
  if (s.op !== 1) css.opacity = Math.max(0, Math.min(1, s.op));
  const f: string[] = [];
  if (s.blur > 0.05) f.push(`blur(${s.blur.toFixed(2)}px)`);
  if (s.bright !== 1) f.push(`brightness(${s.bright.toFixed(3)})`);
  if (s.glow > 0.02) f.push(`drop-shadow(0 0 ${(6 + 18 * s.glow).toFixed(1)}px rgba(255,255,220,${(0.85 * s.glow).toFixed(2)}))`);
  if (f.length) css.filter = f.join(" ");
  if (s.clipR > 0 || s.clipL > 0) {
    const x0 = box ? box[0] : 0, x1 = box ? box[2] : W, w = Math.max(1, x1 - x0);
    const right = W - x1 + s.clipR * w, left = x0 + s.clipL * w;
    css.clipPath = `inset(0px ${Math.max(0, right).toFixed(1)}px 0px ${Math.max(0, left).toFixed(1)}px)`; void H;
  }
  return css;
}
