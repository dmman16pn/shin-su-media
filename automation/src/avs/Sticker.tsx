// Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — engine/modules.js (sticker / pop easeOutBack), references/style-bible.md mục 5, 7
// STICKER sản phẩm: ảnh PNG trong suốt nảy vào, lắc/bập bềnh nhẹ, viền trắng kiểu sticker + bóng đổ mềm.
import React from "react";
import { Img } from "remotion";
import { src } from "../lib";
import { Base, useT, useDims, cl, easeOutBack, easeOutCubic } from "./_util";

export const StickerBlock: React.FC<Base & {
  src: string; x?: number; y?: number; w?: number; rot?: number; anim?: "pop" | "drop" | "spin";
  outline?: number; shadow?: boolean; wiggle?: number; float?: boolean; delay?: number;
}> = (p) => {
  const { lt } = useT(p.t0);
  const { u } = useDims();
  const w = (p.w ?? 420) * u;
  const x = (p.x ?? 560) * u, y = (p.y ?? 900) * u; // x,y = TÂM sticker (px khung thiết kế)
  const rot0 = p.rot ?? -6;
  const t = lt - (p.delay ?? 0);
  if (t < 0) return null;
  const anim = p.anim ?? "pop";
  const k = cl(t / 0.42);
  let sc = 1, dy = 0, r = rot0, op = 1;
  if (anim === "pop") { sc = 0.25 + 0.75 * easeOutBack(k, 2.6); op = cl(t / 0.12); }
  else if (anim === "drop") {
    // rơi từ trên xuống, đập nhẹ rồi nảy
    const d = cl(t / 0.38);
    dy = -(900 * u) * (1 - easeOutCubic(d)) ** 2;
    const sq = t > 0.38 && t < 0.62 ? Math.sin(((t - 0.38) / 0.24) * Math.PI) : 0;
    sc = 1 + 0.08 * sq; op = cl(t / 0.08);
  } else if (anim === "spin") { sc = 0.2 + 0.8 * easeOutBack(k, 1.9); r = rot0 - 360 * (1 - easeOutCubic(k)); op = cl(t / 0.12); }
  // lắc sau khi vào (tắt dần) + bập bềnh chu kỳ 2.4 s (style-bible: y ±6, rotate ±4)
  const wig = p.wiggle ?? 1;
  const settle = Math.max(0, t - 0.42);
  r += wig * 7 * Math.sin(settle * 14) * Math.exp(-settle * 4);
  if (p.float !== false) { dy += 8 * u * Math.sin((t * 2 * Math.PI) / 2.4); r += 2.5 * Math.sin((t * 2 * Math.PI) / 2.4 + 1); }
  // ra: thu nhỏ nhanh
  const out = cl((p.dur - lt) / 0.18);
  sc *= 0.6 + 0.4 * easeOutCubic(out); op *= out;
  const ol = (p.outline ?? 10) * u;
  const outlineF = ol > 0 ? [0, 60, 120, 180, 240, 300].map((a) => `drop-shadow(${(Math.cos((a * Math.PI) / 180) * ol).toFixed(1)}px ${(Math.sin((a * Math.PI) / 180) * ol).toFixed(1)}px 0 white)`).join(" ") : "";
  const shadowF = p.shadow === false ? "" : `drop-shadow(0 ${26 * u}px ${22 * u}px rgba(0,0,0,0.42))`;
  // bóng đổ đất bên dưới (elip mờ), co lại khi sticker đang bay
  const lift = Math.max(0, -dy) / (900 * u);
  return (
    <>
      {p.shadow === false ? null : (
        <div style={{ position: "absolute", left: x - w * 0.36, top: y + w * 0.62, width: w * 0.72, height: w * 0.12, borderRadius: "50%", background: "radial-gradient(ellipse, rgba(0,0,0,0.38), rgba(0,0,0,0) 70%)", opacity: op * (1 - lift), transform: `scale(${(1 - lift * 0.6) * sc})` }} />
      )}
      <div style={{ position: "absolute", left: x - w / 2, top: y - w / 2 + dy, width: w, height: w, transform: `rotate(${r}deg) scale(${sc})`, opacity: op, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <Img src={src(p.src)} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", filter: `${outlineF} ${shadowF}`.trim() || undefined }} />
      </div>
    </>
  );
};
