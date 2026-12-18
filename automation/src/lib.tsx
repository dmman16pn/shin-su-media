import React from "react";
import { staticFile, useVideoConfig } from "remotion";
import { loadFont } from "@remotion/fonts";

// ---------- Đường dẫn file ----------
// Khi dựng (CLI): file nằm trong thư mục project (--public-dir) -> staticFile().
// Khi xem trước trên web (Player): window.__VK_BASE = "/files/<project>/", và main.mp4 đổi sang proxy.mp4 (bản nhẹ).
declare global { interface Window { __VK_BASE?: string; __VK_PROXY?: Record<string, string> } }
const inBrowserPreview = () => typeof window !== "undefined" && !!window.__VK_BASE;
export const src = (p: string) => {
  if (!p) return p;
  if (/^https?:\/\//.test(p)) return p;
  if (inBrowserPreview()) {
    if (p.startsWith("assets/")) return "/kit-assets/" + encodeURI(p.slice(7)); // font, SFX dùng chung của bộ kit
    return window.__VK_BASE + encodeURI(window.__VK_PROXY?.[p] ?? p);
  }
  return staticFile(p);
};
export const isVideo = (p: string) => /\.(mp4|mov|webm|m4v)$/i.test(p || "");

// ---------- Font (tất cả giấy phép OFL, hỗ trợ tiếng Việt) ----------
export const FONTS: Record<string, { label: string; files: [string, string][] }> = {
  "Be Vietnam Pro": { label: "Be Vietnam Pro (đậm, mặc định)", files: [["600", "BeVietnamPro-SemiBold.ttf"], ["700", "BeVietnamPro-Bold.ttf"], ["800", "BeVietnamPro-ExtraBold.ttf"], ["900", "BeVietnamPro-Black.ttf"]] },
  Montserrat: { label: "Montserrat (hiện đại)", files: [["100 900", "Montserrat.ttf"]] },
  Oswald: { label: "Oswald (cao, gọn)", files: [["200 700", "Oswald.ttf"]] },
  Nunito: { label: "Nunito (bo tròn, dễ thương)", files: [["200 1000", "Nunito.ttf"]] },
  Lobster: { label: "Lobster (chữ uốn)", files: [["400", "Lobster.ttf"]] },
  "Dancing Script": { label: "Dancing Script (viết tay)", files: [["400 700", "DancingScript.ttf"]] },
  Pacifico: { label: "Pacifico (cọ vẽ)", files: [["400", "Pacifico.ttf"]] },
};
export const FONT = "Be Vietnam Pro";
const loaded = new Set<string>();
export const ensureFont = (name?: string) => {
  const f = FONTS[name || FONT] ? (name || FONT) : FONT;
  if (!loaded.has(f)) {
    loaded.add(f);
    for (const [w, file] of FONTS[f].files) loadFont({ family: f, url: src(`assets/fonts/${file}`), weight: w }).catch(() => {});
  }
  return `"${f}", "Be Vietnam Pro", sans-serif`;
};
ensureFont(FONT);

// ---------- Theme ----------
export type Theme = {
  primary: string; accent: string; text: string; dark: string; font: string;
  avoidFaces?: boolean;   // tự dời chữ khỏi khuôn mặt
  textShift?: number;     // dời mọi chữ phía trên (px, + là xuống)
  captionShift?: number;  // dời phụ đề (px, + là xuống)
};
export const DEFAULT_THEME: Theme = { primary: "#FFE14D", accent: "#FF3B3B", text: "#FFFFFF", dark: "#111111", font: FONT, avoidFaces: true, textShift: 0, captionShift: 0 };
export const ThemeCtx = React.createContext<Theme>(DEFAULT_THEME);
export const useTheme = () => React.useContext(ThemeCtx);
/** Font của 1 khối: thuộc tính font riêng, không có thì theo theme */
export const useFont = (own?: string) => { const th = useTheme(); return ensureFont(own || th.font); };

/** giây -> frame */
export const useSec = () => {
  const { fps } = useVideoConfig();
  return (s: number) => Math.round(s * fps);
};

/** Chữ viền đen dày, đọc rõ trên mọi nền */
export const stroke = (px = 12): React.CSSProperties => ({ WebkitTextStroke: `${px}px #000`, paintOrder: "stroke fill" });
export const shadowBox = "0 10px 0 rgba(0,0,0,0.35)";

// ---------- Né khuôn mặt ----------
// faces.json: { w, h, step, frames: [{ t, faces: [[x0,y0,x1,y1]] }] } — tạo bởi tools/faces (Vision macOS)
export type Faces = { w: number; h: number; step: number; frames: { t: number; faces: number[][] }[] };
export const FacesCtx = React.createContext<Faces | null>(null);
const MIN_FACE_AREA = 0.012; // bỏ qua mặt quá nhỏ (avatar dán góc, người ở xa)

/** Các khuôn mặt (đã quy về khung 1080x1920) xuất hiện trong khoảng [t0, t1] */
export function facesIn(fc: Faces | null, t0: number, t1: number, W = 1080, H = 1920): number[][] {
  if (!fc) return [];
  const sx = W / fc.w, sy = H / fc.h;
  const out: number[][] = [];
  for (const fr of fc.frames) {
    if (fr.t < t0 - fc.step || fr.t > t1 + fc.step) continue;
    for (const [x0, y0, x1, y1] of fr.faces) {
      const b = [x0 * sx, y0 * sy, x1 * sx, y1 * sy];
      if (((b[2] - b[0]) * (b[3] - b[1])) / (W * H) < MIN_FACE_AREA) continue;
      // nới vùng mặt: thêm tóc phía trên + cằm phía dưới
      const h = b[3] - b[1];
      out.push([b[0] - h * 0.1, b[1] - h * 0.35, b[2] + h * 0.1, b[3] + h * 0.2]);
    }
  }
  return out;
}

/** Trả về độ dời (px) để khung [x0,x1]×[top, top+h] không đè mặt nào. 0 nếu không cần.
 *  hard = vùng tuyệt đối không được đè (vd dải phụ đề) — chỉ để chọn chỗ mới, không tự gây dời. */
export function faceShift(faces: number[][], x0: number, x1: number, top: number, h: number, maxBottom = 1520, minTop = 220 /* 06/11/2026: 70 đẩy hook vào vùng thanh trên Reels/TikTok */, hard: number[][] = []): number {
  const hit = faces.filter((f) => f[0] < x1 && f[2] > x0 && f[1] < top + h && f[3] > top);
  if (!hit.length) return 0;
  const all = [...faces, ...hard].filter((f) => f[0] < x1 && f[2] > x0);
  const clear = (t: number) => !all.some((f) => f[1] < t + h && f[3] > t);
  const below = Math.max(...all.filter((f) => f[1] < top + h + 400).map((f) => f[3])) + 20;
  const above = Math.min(...all.filter((f) => f[3] > top - 400).map((f) => f[1])) - 20 - h;
  // khối đang nằm phía trên tâm mặt -> ưu tiên đẩy lên; đang ở dưới -> ưu tiên kéo xuống
  const faceMid = hit.reduce((a, f) => a + (f[1] + f[3]) / 2, 0) / hit.length;
  const order = top + h / 2 < faceMid ? [above, below] : [below, above];
  for (const t of order) if (t >= minTop && t + h <= maxBottom && clear(t)) return t - top;
  // không còn chỗ trống hẳn: chọn chỗ đè ít nhất (đè vùng cấm tính nặng gấp 20 lần đè mặt), hoà thì gần chỗ cũ
  const ov = (fs: number[][], t: number) => fs.filter((f) => f[0] < x1 && f[2] > x0).reduce((a, f) => a + Math.max(0, Math.min(f[3], t + h) - Math.max(f[1], t)), 0);
  let best = top, cost = Infinity;
  for (let t = minTop; t + h <= maxBottom; t += 10) {
    const c = ov(faces, t) + 20 * ov(hard, t);
    if (c < cost || (c === cost && Math.abs(t - top) < Math.abs(best - top))) { best = t; cost = c; }
  }
  return best - top;
}
