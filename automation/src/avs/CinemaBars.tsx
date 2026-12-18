// Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — engine/packs/cinema.js (cine_letterbox, cine_title, cine_location), references/pack-cinema.md
// VIỀN ĐIỆN ẢNH: 2 thanh đen trượt vào (dọc: trên 225 / dưới 435 px; ngang: 2.35:1), hạt phim + vignette + nhấp nháy nhẹ,
// tiêu đề chương "CHƯƠNG I" giữa 2 vạch mảnh — chữ serif nghiêng mờ → nét, giãn chữ co dần; dòng địa điểm/thời gian gõ máy.
import React from "react";
import { random } from "remotion";
import { useFont } from "../lib";
import { Base, useT, useDims, cl, easeOutCubic, easeInOutCubic, graphemes } from "./_util";

const SERIF = `Georgia, "Times New Roman", serif`;
const MONO = `"SF Mono", Menlo, "Courier New", monospace`;
const GOLD = "#E9C77B";

export const CinemaBarsBlock: React.FC<Base & {
  kicker?: string; title?: string; sub?: string; place?: string; time?: string; titleAt?: number; titleDur?: number;
  ratio?: number; top?: number; bottom?: number; intro?: number; outro?: number; grain?: number; vignette?: number; grade?: "teal" | "warm" | "bw" | "none";
  barColor?: string; accent?: string; font?: string; wash?: number;
}> = (p) => {
  const ff = useFont(p.font);
  const { lt, frame } = useT(p.t0);
  const { W, H, u, vert } = useDims();
  const acc = p.accent ?? GOLD;
  // thanh: dọc mặc định trên 225 / dưới 435 (đáy ≥ vùng UI Reels); ngang theo ratio 2.35
  const ratio = p.ratio ?? 2.35;
  const barT = p.top != null ? p.top * u : vert ? 225 * (H / 1920) : Math.max(0, (H - W / ratio) / 2);
  const barB = p.bottom != null ? p.bottom * u : vert ? 435 * (H / 1920) : barT;
  const kin = easeInOutCubic(lt / (p.intro ?? 0.9));
  const kout = p.outro ? easeInOutCubic((p.dur - lt) / p.outro) : 1;
  const kb = Math.min(kin, kout);
  // tiêu đề chương
  const ta = p.titleAt ?? 0.3, td = p.titleDur ?? 2.6;
  const tl = lt - ta;
  const tIn = cl(tl / 0.7), tOut = cl((td - tl) / 0.4);
  const tOn = tl > 0 && tl < td && (p.title || p.kicker);
  const innerTop = barT, innerH = H - barT - barB;
  // địa điểm (góc dưới trái khung hình): chữ hoa giãn rộng + dòng thời gian gõ máy
  const pl = lt - (ta + td + 0.2);
  const plIn = cl(pl / 0.5);
  const typed = p.time ? graphemes(p.time).slice(0, Math.floor(cl((pl - 0.8) * 12, 0, 99))).join("") : "";
  const blink = Math.floor(frame / 15) % 2 === 0;
  const grade = p.grade ?? "teal";
  const gradeBg = grade === "teal" ? "linear-gradient(180deg, rgba(0,70,90,0.18), rgba(255,140,60,0.10))" : grade === "warm" ? "rgba(255,150,60,0.12)" : "none";
  return (
    <div style={{ position: "absolute", inset: 0 }}>
      {/* màu phim (phủ màu mềm) + đen trắng */}
      {grade === "bw" ? <div style={{ position: "absolute", inset: 0, backdropFilter: "grayscale(1) contrast(1.15)", WebkitBackdropFilter: "grayscale(1) contrast(1.15)" } as React.CSSProperties} /> : null}
      {grade !== "bw" && grade !== "none" ? <div style={{ position: "absolute", inset: 0, background: gradeBg, mixBlendMode: "soft-light" }} /> : null}
      {/* vignette + nhấp nháy */}
      <div style={{ position: "absolute", inset: 0, background: `radial-gradient(ellipse at center, rgba(0,0,0,0) 50%, rgba(0,0,0,${p.vignette ?? 0.55}) 100%)`, opacity: 0.9 + random(`f${frame}`) * 0.1 }} />
      {/* hạt phim: lưới nhiễu SVG đổi seed mỗi 2 khung */}
      {(p.grain ?? 0.3) > 0 ? (
        <svg style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: p.grain ?? 0.3, mixBlendMode: "overlay" }}>
          <filter id={`gr${Math.floor(frame / 2)}`}><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed={Math.floor(frame / 2)} /><feColorMatrix type="saturate" values="0" /></filter>
          <rect width="100%" height="100%" filter={`url(#gr${Math.floor(frame / 2)})`} />
        </svg>
      ) : null}
      {/* tiêu đề chương */}
      {tOn ? (
        <div style={{ position: "absolute", left: 0, right: 0, top: innerTop, height: innerH, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: `rgba(0,0,0,${0.62 * (p.wash ?? 1) * Math.min(tIn, tOut)})` }}>
          <div style={{ opacity: Math.min(tIn, tOut), textAlign: "center", padding: `0 ${150 * u}px 0 ${70 * u}px` }}>
            {p.kicker !== "" ? (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 22 * u, fontFamily: ff, fontWeight: 700, fontSize: 36 * u, letterSpacing: `${0.5 - 0.2 * easeOutCubic(tIn)}em`, color: acc, lineHeight: 1.4 }}>
                <span style={{ width: 80 * u * easeOutCubic(tIn), height: 2 * u, background: acc }} />{p.kicker ?? "CHƯƠNG I"}<span style={{ width: 80 * u * easeOutCubic(tIn), height: 2 * u, background: acc }} />
              </div>
            ) : null}
            {p.title ? <div style={{ marginTop: 18 * u, fontFamily: SERIF, fontStyle: "italic", fontSize: 120 * u, lineHeight: 1.25, color: "#F2EEE6", letterSpacing: `${0.12 - 0.12 * easeOutCubic(tIn)}em`, filter: `blur(${(1 - tIn) * 10 * u}px)`, textShadow: "0 4px 24px rgba(0,0,0,0.6)" }}>{p.title}</div> : null}
            {p.sub ? <div style={{ marginTop: 16 * u, fontFamily: ff, fontWeight: 400, fontSize: 36 * u, letterSpacing: "0.08em", color: "rgba(242,238,230,0.85)", lineHeight: 1.4, opacity: cl((tl - 0.6) / 0.6) }}>{p.sub}</div> : null}
          </div>
        </div>
      ) : null}
      {p.place && pl > 0 ? (
        <div style={{ position: "absolute", left: 70 * u, bottom: barB + 50 * u, borderLeft: `${4 * u}px solid ${acc}`, paddingLeft: 22 * u, opacity: cl((p.dur - lt) / 0.3) }}>
          <div style={{ fontFamily: ff, fontWeight: 600, fontSize: 44 * u, letterSpacing: "0.35em", color: "#F2EEE6", lineHeight: 1.35, clipPath: `inset(0 ${(1 - easeOutCubic(plIn)) * 100}% 0 0)`, textShadow: "0 2px 10px rgba(0,0,0,0.6)" }}>{p.place.toUpperCase()}</div>
          {p.time ? <div style={{ fontFamily: MONO, fontSize: 32 * u, color: acc, lineHeight: 1.5 }}>{typed}<span style={{ opacity: blink ? 1 : 0 }}>▍</span></div> : null}
        </div>
      ) : null}
      {/* 2 thanh đen */}
      <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: barT * kb, background: p.barColor ?? "#000" }} />
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: barB * kb, background: p.barColor ?? "#000" }} />
    </div>
  );
};
