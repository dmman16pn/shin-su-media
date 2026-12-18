// ĐIỀU CHỈNH MÀU + KIỂU CHỮ CHUNG cho mọi lớp (Video Kit Studio — ngăn B, 11/11/2026). Áp ở lớp bọc chung src/transform.tsx.
//   adj: { temp, tint, hue, sharp, gam }   gam: gamma vùng trung <1 = nâng mặt/vùng tối, giữ nguyên đen + trắng (không cháy thêm) — vk chongChay đặt cho tuyến giữ màu (11/11/2026)
//   (cũ) adj: { temp, tint, hue, sharp }   nhiệt màu −100..100 (+ ấm) · sắc độ −100..100 (+ hồng, − xanh lá) · xoay màu (độ) · độ nét 0..100
//        (sáng / tương phản / bão hoà / viền tối của video dùng trường có sẵn của VideoBlock: brightness, contrast, saturate, vignette)
//   flipX, flipY: true = lật ngang / dọc
//   ts: kiểu chữ chung cho MỌI khối có chữ — { bold, italic, underline, ls (giãn chữ px), lh (giãn dòng), strokeC, strokeW, shC, shB, shX, shY,
//        color (khối không có ô màu riêng), bgR (bo góc nền, khối "text"), font (khối không có ô font riêng) } — chèn <style> theo [data-vk-layer] (!important thắng kiểu nội tuyến)
import React from "react";
import { ensureFont, FONTS } from "../lib";
/** Font hệ thống (máy dựng = máy này, có dấu tiếng Việt) dùng được ngoài font của bộ kit */
export const SYSTEM_FONTS = ["Arial", "Arial Black", "Times New Roman", "Georgia", "Verdana", "Tahoma", "Trebuchet MS", "Courier New", "Comic Sans MS"];
export const fontCss = (name: string) => (FONTS[name] ? ensureFont(name) : `"${name.replace(/["\\]/g, "")}", "Be Vietnam Pro", sans-serif`);

export type Adj = { temp?: number; tint?: number; hue?: number; sharp?: number; gam?: number };
export type TextStyle = {
  bold?: boolean; italic?: boolean; underline?: boolean; ls?: number; lh?: number;
  color?: string; strokeC?: string; strokeW?: number; shC?: string; shB?: number; shX?: number; shY?: number; bgR?: number; font?: string;
};
const num = (v: any) => typeof v === "number" && Number.isFinite(v);
export const hasAdj = (a: any): a is Adj => !!a && typeof a === "object" && ((num(a.temp) && a.temp !== 0) || (num(a.tint) && a.tint !== 0) || (num(a.hue) && a.hue !== 0) || (num(a.sharp) && a.sharp > 0) || (num(a.gam) && a.gam > 0 && a.gam !== 1));
export const hasTs = (t: any): t is TextStyle => !!t && typeof t === "object" && Object.values(t).some((v) => v !== undefined && v !== null && v !== "");

const safeId = (id: string) => String(id).replace(/[^A-Za-z0-9_-]/g, "_");

/** SVG <filter> cho nhiệt màu / sắc độ / độ nét (CSS không có sẵn) + chuỗi CSS filter */
export function adjFilter(a: Adj | undefined, id: string): { css: string; svg: React.ReactNode } {
  if (!hasAdj(a)) return { css: "", svg: null };
  const parts: string[] = [];
  let svg: React.ReactNode = null;
  const t = (a.temp ?? 0) / 100, g = (a.tint ?? 0) / 100, s = Math.max(0, Math.min(100, a.sharp ?? 0)) / 100;
  const gm = num(a.gam) && a.gam! > 0 && a.gam !== 1 ? Math.max(0.6, Math.min(1.4, a.gam!)) : 0;
  if (t || g || s || gm) {
    const fid = `vkadj-${safeId(id)}`;
    const r = 1 + 0.16 * t + 0.05 * g, gg = 1 + 0.03 * t - 0.12 * g, b = 1 - 0.18 * t + 0.07 * g;
    const k = s * 1.2;
    svg = (
      <svg key="adj" width="0" height="0" style={{ position: "absolute", width: 0, height: 0 }} aria-hidden>
        <filter id={fid} colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%">
          {gm ? <feComponentTransfer result="g"><feFuncR type="gamma" amplitude="1" exponent={gm.toFixed(3)} offset="0" /><feFuncG type="gamma" amplitude="1" exponent={gm.toFixed(3)} offset="0" /><feFuncB type="gamma" amplitude="1" exponent={gm.toFixed(3)} offset="0" /></feComponentTransfer> : null}
          <feColorMatrix type="matrix" values={`${r.toFixed(4)} 0 0 0 0  0 ${gg.toFixed(4)} 0 0 0  0 0 ${b.toFixed(4)} 0 0  0 0 0 1 0`} result="c" />
          {k > 0 ? <feConvolveMatrix in="c" order="3" preserveAlpha="true" edgeMode="duplicate" kernelMatrix={`0 ${-k} 0 ${-k} ${1 + 4 * k} ${-k} 0 ${-k} 0`} /> : null}
        </filter>
      </svg>
    );
    parts.push(`url(#${fid})`);
  }
  if (a.hue) parts.push(`hue-rotate(${a.hue}deg)`);
  return { css: parts.join(" "), svg };
}

/** <style> kiểu chữ chung cho 1 lớp */
export function textStyleCss(ts: TextStyle | undefined, id: string, type: string): string {
  if (!hasTs(ts)) return "";
  const sel = `[data-vk-layer="${String(id).replace(/["\\]/g, "")}"]`;
  const r: string[] = [];
  if (ts.font) r.push(`font-family: ${fontCss(ts.font)} !important`);
  if (ts.color) r.push(`color: ${ts.color} !important`);
  if (ts.bold === false) r.push("font-weight: 500 !important"); else if (ts.bold === true) r.push("font-weight: 900 !important");
  if (ts.italic) r.push("font-style: italic !important");
  if (ts.underline) r.push("text-decoration: underline !important; text-underline-offset: 0.12em");
  if (num(ts.ls)) r.push(`letter-spacing: ${ts.ls}px !important`);
  if (num(ts.lh) && ts.lh! > 0) r.push(`line-height: ${ts.lh} !important`);
  if (ts.strokeW !== undefined && num(ts.strokeW)) r.push(`-webkit-text-stroke: ${ts.strokeW}px ${ts.strokeC || "#000"} !important; paint-order: stroke fill !important`);
  else if (ts.strokeC) r.push(`-webkit-text-stroke-color: ${ts.strokeC} !important`);
  if (ts.shC || num(ts.shB) || num(ts.shX) || num(ts.shY)) r.push(`text-shadow: ${ts.shX ?? 0}px ${ts.shY ?? 6}px ${ts.shB ?? 12}px ${ts.shC || "rgba(0,0,0,0.7)"} !important`);
  let css = r.length ? `${sel} * { ${r.join("; ")}; }` : "";
  if (num(ts.bgR) && type === "text") css += ` ${sel} span { border-radius: ${ts.bgR}px !important; }`;
  return css;
}
