// Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — engine/packs/topn.js (top_title, top_number, top_item), references/pack-topn.md
// TOP N đếm ngược: thẻ mở đầu "TOP 5" (số khổng lồ đập vào + tia sáng xoay) và mục xếp hạng
// (số hạng đập giữa màn → thu về góc thành huy hiệu, thẻ mục trượt lên có ảnh + tên + lý do + điểm sao).
import React from "react";
import { AbsoluteFill, Img } from "remotion";
import { useFont, src } from "../lib";
import { Base, useT, useDims, cl, easeOutBack, easeOutCubic, easeInOutCubic, easeOutExpo, parseHl } from "./_util";

export const RANK_COLORS: Record<string, string> = { "1": "#FFC83D", "2": "#D9E1EC", "3": "#E8894B", "4": "#4FD3EA", "5": "#B793FF" };
const rankColor = (r: number | string, own?: string) => own ?? RANK_COLORS[String(r)] ?? "#FF4F9A";
const NUMF = "Oswald"; // chữ số cao, gọn (thay Anton)

const Rays: React.FC<{ color: string; rot: number; size: number; op?: number }> = ({ color, rot, size, op = 0.35 }) => (
  <div style={{ position: "absolute", left: "50%", top: "50%", width: size, height: size, marginLeft: -size / 2, marginTop: -size / 2, borderRadius: "50%", opacity: op, transform: `rotate(${rot}deg)`,
    background: `repeating-conic-gradient(${color} 0deg 7deg, transparent 7deg 22deg)`, WebkitMaskImage: "radial-gradient(circle, black 10%, transparent 68%)", maskImage: "radial-gradient(circle, black 10%, transparent 68%)" } as React.CSSProperties} />
);

export const TopTitleBlock: React.FC<Base & { count?: number; title?: string; sub?: string; kicker?: string; color?: string; font?: string }> = (p) => {
  const ff = useFont(p.font);
  const fnum = useFont(NUMF);
  const { lt } = useT(p.t0);
  const { W, H, u, safeTop } = useDims();
  const col = p.color ?? "#FFC83D";
  const slam = cl((lt - 0.15) / 0.3);
  const shake = lt > 0.45 && lt < 0.75 ? Math.sin(lt * 90) * 10 * u * (1 - (lt - 0.45) / 0.3) : 0;
  const flash = lt > 0.42 && lt < 0.62 ? 1 - (lt - 0.42) / 0.2 : 0;
  const rib = cl((lt - 0.55) / 0.35), subK = cl((lt - 0.85) / 0.3);
  const out = cl((p.dur - lt) / 0.2);
  const size = 620 * u;
  return (
    <AbsoluteFill style={{ opacity: out, background: "radial-gradient(ellipse at 50% 40%, #2B2340 0%, #0D0B14 70%)", transform: `translate(${shake}px, ${shake * 0.5}px)` }}>
      <div style={{ position: "absolute", left: 0, right: 0, top: H * 0.38 - size * 0.5, height: size, display: "flex", justifyContent: "center", alignItems: "center" }}>
        <Rays color={col} rot={lt * 25} size={1700 * u} op={0.22 * slam} />
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, top: Math.max(safeTop, H * 0.2), textAlign: "center", fontFamily: ff, fontWeight: 900, fontSize: 92 * u, letterSpacing: "0.3em", color: "white", opacity: cl(lt / 0.25), lineHeight: 1.2, paddingLeft: "0.3em" }}>{p.kicker ?? "TOP"}</div>
      <div style={{ position: "absolute", left: 0, right: 0, top: H * 0.38 - size * 0.55, textAlign: "center", fontFamily: fnum, fontWeight: 700, fontSize: size, lineHeight: 1.1, color: col,
        transform: `scale(${2.2 - 1.2 * easeOutExpo(slam)})`, opacity: cl(slam * 4), textShadow: `0 ${16 * u}px 0 rgba(0,0,0,0.45), 0 0 ${80 * u}px ${col}88` }}>{p.count ?? 5}</div>
      {p.title ? (
        <div style={{ position: "absolute", left: 70 * u, right: 140 * u, top: H * 0.38 + size * 0.48, display: "flex", justifyContent: "center" }}>
          <div style={{ fontFamily: ff, fontWeight: 900, fontSize: 70 * u, lineHeight: 1.28, color: "#111", background: col, padding: `${10 * u}px ${36 * u}px`, textAlign: "center",
            clipPath: `inset(0 ${(1 - easeOutCubic(rib)) * 50}% 0 ${(1 - easeOutCubic(rib)) * 50}%)`, transform: "rotate(-2deg)", boxShadow: "0 10px 0 rgba(0,0,0,0.35)", textTransform: "uppercase" }}>{p.title}</div>
        </div>
      ) : null}
      {p.sub ? <div style={{ position: "absolute", left: 70 * u, right: 140 * u, top: H * 0.38 + size * 0.48 + 160 * u, textAlign: "center", fontFamily: ff, fontWeight: 700, fontSize: 46 * u, lineHeight: 1.35, color: "rgba(255,255,255,0.9)", opacity: subK }}>{p.sub}</div> : null}
      <AbsoluteFill style={{ background: "white", opacity: flash * 0.7 }} />
    </AbsoluteFill>
  );
};

export const TopItemBlock: React.FC<Base & {
  rank: number | string; name: string; reason?: string; image?: string; emoji?: string; price?: string; score?: number; max?: number;
  kicker?: string; hold?: number; color?: string; font?: string; corner?: "tl" | "tr"; noNumber?: boolean;
}> = (p) => {
  const ff = useFont(p.font);
  const fnum = useFont(NUMF);
  const { lt } = useT(p.t0);
  const { W, H, u, safeTop, safeB, safeR } = useDims();
  const col = rankColor(p.rank, p.color);
  const hold = p.noNumber ? 0 : p.hold ?? 1.15;
  // 1) số đập giữa màn
  const slam = cl(lt / 0.28);
  const fly = easeInOutCubic((lt - hold) / 0.45);
  const shake = lt > 0.25 && lt < 0.5 ? Math.sin(lt * 95) * 9 * u * (1 - (lt - 0.25) / 0.25) : 0;
  const bigS = 520 * u;
  const cx = W / 2, cy = H * 0.42;
  const corner = p.corner ?? "tl";
  const bx = corner === "tl" ? 60 * u + 80 * u : W - safeR - 80 * u, by = safeTop + 80 * u;
  const nx = cx + (bx - cx) * fly, ny = cy + (by - cy) * fly;
  const ns = 1 - 0.7 * fly;
  const ringK = cl((lt - 0.2) / 0.6);
  // 2) thẻ mục trượt lên
  const ck = cl((lt - hold - 0.2) / 0.45);
  const out = cl((p.dur - lt) / 0.2);
  const { vert } = { vert: H >= W };
  const cardW = vert ? W - 60 * u - safeR : Math.min(W * 0.46, 900 * u);
  const imgH = (vert ? 560 : 300) * u;
  const max = p.max ?? (p.score && p.score > 5 ? 10 : 5);
  const stars = p.score != null ? Math.round((p.score / max) * 5 * 2) / 2 : 0;
  return (
    <AbsoluteFill style={{ opacity: out }}>
      {!p.noNumber && fly < 1 ? <AbsoluteFill style={{ background: `rgba(10,8,18,${0.55 * (1 - fly)})` }} /> : null}
      {!p.noNumber ? (
        <>
          {lt < 0.9 ? <div style={{ position: "absolute", left: cx - 300 * u * ringK, top: cy - 300 * u * ringK, width: 600 * u * ringK, height: 600 * u * ringK, borderRadius: "50%", border: `${10 * u}px solid ${col}`, opacity: 1 - ringK }} /> : null}
          <div style={{ position: "absolute", left: nx, top: ny, transform: `translate(-50%, -50%) translate(${shake}px, 0) scale(${ns * (1.9 - 0.9 * easeOutExpo(slam))})`, opacity: cl(slam * 4) }}>
            <div style={{ position: "relative", minWidth: bigS * 0.55, padding: `0 ${40 * u}px`, height: bigS * 0.62, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: (24 + 50 * fly) * u, background: fly > 0.05 ? col : "transparent",
              boxShadow: fly > 0.05 ? `0 ${12 * u}px ${30 * u}px rgba(0,0,0,0.5)` : "none" }}>
              <span style={{ fontFamily: fnum, fontWeight: 700, fontSize: bigS * 0.62, lineHeight: 1, color: fly > 0.5 ? "#111" : col, textShadow: fly > 0.5 ? "none" : `0 ${14 * u}px 0 rgba(0,0,0,0.45), 0 0 ${60 * u}px ${col}` }}>
                <span style={{ fontSize: "0.5em", verticalAlign: "0.55em" }}>#</span>{p.rank}
              </span>
            </div>
          </div>
        </>
      ) : null}
      {ck > 0 ? (
        <div style={{ position: "absolute", left: 60 * u, width: cardW, bottom: safeB + 20 * u, borderRadius: 34 * u, overflow: "hidden", background: "rgba(26,28,40,0.94)", border: `${5 * u}px solid ${col}`,
          boxShadow: `0 ${24 * u}px ${60 * u}px rgba(0,0,0,0.55), 0 0 ${40 * u}px ${col}55`, transform: `translateY(${(1 - easeOutBack(ck, 1.4)) * 300 * u}px)`, opacity: cl(ck * 3) }}>
          {p.image || p.emoji ? (
            <div style={{ height: p.image ? imgH : 260 * u, position: "relative", overflow: "hidden", background: "#111", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 200 * u }}>
              {p.image ? <Img src={src(p.image)} style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${1.12 - 0.08 * ck + 0.03 * cl((lt - hold) / 4)})` }} /> : p.emoji}
              {p.price ? <div style={{ position: "absolute", right: 24 * u, bottom: 24 * u, fontFamily: ff, fontWeight: 900, fontSize: 48 * u, color: "#111", background: col, padding: `${6 * u}px ${22 * u}px`, borderRadius: 14 * u, lineHeight: 1.3 }}>{p.price}</div> : null}
            </div>
          ) : null}
          <div style={{ padding: `${26 * u}px ${36 * u}px ${30 * u}px`, fontFamily: ff }}>
            {p.kicker !== "" ? <div style={{ fontWeight: 800, fontSize: 34 * u, letterSpacing: "0.12em", color: col, lineHeight: 1.3, textTransform: "uppercase" }}>{p.kicker ?? `Hạng ${p.rank}`}</div> : null}
            <div style={{ fontWeight: 900, fontSize: 68 * u, lineHeight: 1.22, color: "white", marginTop: 4 * u }}>{p.name}</div>
            {p.reason ? <div style={{ fontWeight: 600, fontSize: 40 * u, lineHeight: 1.4, color: "rgba(255,255,255,0.86)", marginTop: 10 * u }}>{parseHl(p.reason).map((s, i) => <span key={i} style={{ color: s.hl ? col : undefined, fontWeight: s.hl ? 800 : 600 }}>{s.t}</span>)}</div> : null}
            {p.score != null ? (
              <div style={{ marginTop: 14 * u, display: "flex", alignItems: "center", gap: 8 * u, fontWeight: 900, fontSize: 40 * u, color: col }}>
                {Array.from({ length: 5 }, (_, i) => <span key={i} style={{ opacity: i < stars - 0.5 ? 1 : i < stars ? 0.6 : 0.25, transform: `scale(${easeOutBack(cl((lt - hold - 0.5 - i * 0.08) / 0.25), 2.5)})`, display: "inline-block" }}>★</span>)}
                <span style={{ marginLeft: 12 * u, color: "white" }}>{String(p.score).replace(".", ",")}/{max}</span>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
