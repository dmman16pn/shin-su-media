// Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — engine/packs/print.js (look báo in: giấy, mực, một màu tín hiệu), engine/packs/luxury.js; references/pack-print.md
// BÌA TẠP CHÍ: tên tạp chí khổng lồ (serif) ở đầu khung — người tách nền đứng TRƯỚC tên tạp chí như bìa thật,
// dòng số báo, các dòng tít bên trái, tít lớn cuối bìa, mã vạch + giá; viền giấy trắng mảnh quanh khung.
import React from "react";
import { useTheme, useFont } from "../lib";
import { Base, CutProps, CutoutLayer, useT, useDims, cl, easeOutCubic, graphemes, parseHl, pickCut } from "./_util";

const SERIF = `"Didot", "Bodoni 72", "Playfair Display", Georgia, "Times New Roman", serif`;

export const MagazineBlock: React.FC<Base & CutProps & {
  masthead?: string; issue?: string; headlines?: string[]; cover?: string; coverSub?: string; price?: string; barcode?: boolean;
  color?: string; ink?: string; frame?: boolean; font?: string; mastSize?: number; tint?: number;
}> = (p) => {
  const th = useTheme();
  const ff = useFont(p.font);
  const { lt } = useT(p.t0);
  const { W, H, u, safeTop, safeR, safeB } = useDims();
  const col = p.color ?? th.accent ?? "#E30613";
  const ink = p.ink ?? "white";
  const out = cl((p.dur - lt) / 0.2);
  const mast = (p.masthead ?? "SHINSU").toUpperCase();
  const mg = graphemes(mast);
  const mastW = W - 60 * u - safeR + 80 * u; // tên tạp chí được phép tràn sát lề phải (là hình, không phải chữ đọc)
  const mastSize = p.mastSize ? p.mastSize * u : Math.min(330 * u, mastW / (mg.length * 0.72));
  const fr = p.frame === false ? 0 : 22 * u;
  const lineK = (i: number) => cl((lt - 0.55 - i * 0.14) / 0.35);
  return (
    <div style={{ position: "absolute", inset: 0, opacity: out }}>
      {/* tối nhẹ trên/dưới cho chữ bìa đọc rõ */}
      <div style={{ position: "absolute", inset: 0, background: `linear-gradient(180deg, rgba(0,0,0,${p.tint ?? 0.35}) 0%, rgba(0,0,0,0) 30%, rgba(0,0,0,0) 55%, rgba(0,0,0,${(p.tint ?? 0.35) + 0.2}) 100%)` }} />
      {/* tên tạp chí — các chữ rơi xuống so le */}
      <div style={{ position: "absolute", left: 50 * u, width: mastW, top: safeTop - 20 * u, textAlign: "center", fontFamily: SERIF, fontWeight: 700, fontSize: mastSize, lineHeight: 1, letterSpacing: "-0.01em", color: ink, whiteSpace: "nowrap", textShadow: "0 6px 24px rgba(0,0,0,0.25)" }}>
        {mg.map((g, i) => { const k = cl((lt - i * 0.05) / 0.4); return <span key={i} style={{ display: "inline-block", whiteSpace: "pre", transform: `translateY(${(1 - easeOutCubic(k)) * -mastSize * 0.4}px)`, opacity: k }}>{g}</span>; })}
      </div>
      {/* người đứng trước tên tạp chí */}
      {p.cutout ? <CutoutLayer {...pickCut(p)} t0={p.t0} filter={`drop-shadow(0 ${10 * u}px ${20 * u}px rgba(0,0,0,0.3))`} /> : null}
      {/* dòng số báo in đè lên người (như bìa thật) */}
      <div style={{ position: "absolute", left: 60 * u, right: safeR, top: safeTop + mastSize * 0.98, display: "flex", justifyContent: "space-between", fontFamily: ff, fontWeight: 700, fontSize: 28 * u, letterSpacing: "0.18em", color: ink, opacity: cl((lt - 0.4) / 0.3), textTransform: "uppercase", textShadow: "0 2px 8px rgba(0,0,0,0.6)", borderTop: `${2 * u}px solid ${ink}`, paddingTop: 8 * u }}>
        <span>{p.issue ?? "SỐ ĐẶC BIỆT"}</span><span style={{ color: col }}>●</span>
      </div>
      {/* tít bên trái */}
      <div style={{ position: "absolute", left: 60 * u, width: 470 * u, top: H * 0.42, fontFamily: ff, color: ink }}>
        {(p.headlines ?? []).map((h, i) => {
          const k = lineK(i);
          const [head, ...rest] = h.split("|").length > 1 ? [h.split("|")[0], h.split("|").slice(1).join(" ")] : [h];
          return (
            <div key={i} style={{ marginBottom: 30 * u, opacity: k, transform: `translateX(${(1 - easeOutCubic(k)) * -40 * u}px)`, textShadow: "0 3px 12px rgba(0,0,0,0.6)" }}>
              <div style={{ fontWeight: 900, fontSize: 50 * u, lineHeight: 1.18, textTransform: "uppercase", color: i === 0 ? col : ink }}>{head}</div>
              {rest.length ? <div style={{ fontWeight: 600, fontSize: 32 * u, lineHeight: 1.35, marginTop: 4 * u }}>{rest.join(" ")}</div> : null}
            </div>
          );
        })}
      </div>
      {/* tít lớn cuối bìa */}
      {p.cover ? (
        <div style={{ position: "absolute", left: 60 * u, right: safeR + 120 * u, bottom: safeB + 10 * u, fontFamily: ff, color: ink, opacity: cl((lt - 0.9) / 0.35), transform: `translateY(${(1 - easeOutCubic(cl((lt - 0.9) / 0.35))) * 30 * u}px)` }}>
          <div style={{ fontWeight: 900, fontSize: 92 * u, lineHeight: 1.12, textTransform: "uppercase", textShadow: "0 4px 18px rgba(0,0,0,0.6)" }}>
            {parseHl(p.cover).map((s, i) => <span key={i} style={{ color: s.hl ? col : ink, fontStyle: s.hl ? "italic" : "normal" }}>{s.t}</span>)}
          </div>
          {p.coverSub ? <div style={{ fontFamily: SERIF, fontStyle: "italic", fontSize: 44 * u, lineHeight: 1.35, marginTop: 8 * u, textShadow: "0 3px 12px rgba(0,0,0,0.6)" }}>{p.coverSub}</div> : null}
        </div>
      ) : null}
      {/* mã vạch + giá */}
      {p.barcode !== false ? (
        <div style={{ position: "absolute", right: safeR - 40 * u, bottom: safeB + 14 * u, width: 150 * u, background: "white", padding: `${10 * u}px ${10 * u}px ${6 * u}px`, opacity: cl((lt - 1.1) / 0.3) }}>
          <div style={{ height: 70 * u, background: `repeating-linear-gradient(90deg, #111 0 ${2 * u}px, transparent ${2 * u}px ${4 * u}px, #111 ${4 * u}px ${7 * u}px, transparent ${7 * u}px ${9 * u}px, #111 ${9 * u}px ${10 * u}px, transparent ${10 * u}px ${13 * u}px)` }} />
          <div style={{ fontFamily: ff, fontWeight: 800, fontSize: 20 * u, color: "#111", textAlign: "center", lineHeight: 1.4 }}>{p.price ?? "49.000đ"}</div>
        </div>
      ) : null}
      {fr ? <div style={{ position: "absolute", inset: 0, border: `${fr}px solid #F7F5F0`, boxShadow: `inset 0 0 ${30 * u}px rgba(0,0,0,0.35)` }} /> : null}
    </div>
  );
};
