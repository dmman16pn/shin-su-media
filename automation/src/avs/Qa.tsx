// Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — engine/packs/qa.js (qa_question, qa_answer, qa_reveal), references/pack-qa.md
// HỎI – ĐÁP kiểu sticker đường phố: thẻ trắng viền mực dày + bóng cứng lệch; câu hỏi GÕ từng ký tự có con trỏ
// (phần chưa gõ để trong suốt → khung không nhảy, dấu tiếng Việt không tách), rồi thẻ TRẢ LỜI cao dần theo từng ý.
import React from "react";
import { useFont } from "../lib";
import { Base, useT, useDims, cl, easeOutBack, graphemes, parseHl } from "./_util";

const INK = "#111216", YEL = "#FFD60A", PINK = "#FF3D7F", GREEN = "#22C55E";

export const QaBlock: React.FC<Base & {
  q: string; a?: string | string[]; label?: string; answerLabel?: string; num?: number | string; total?: number;
  cps?: number; answerAt?: number; stagger?: number; top?: number; color?: string; font?: string; variant?: "card" | "full";
}> = (p) => {
  const ff = useFont(p.font);
  const { lt, frame, fps } = useT(p.t0);
  const { W, H, u, safeTop, safeR, safeB } = useDims();
  const yel = p.color ?? YEL;
  const left = 60 * u, w = W - left - safeR;
  const pop = (t: number) => { const k = cl(t / 0.38); return { transform: `scale(${0.82 + 0.18 * easeOutBack(k, 2.4)})`, opacity: cl(k * 3) }; };
  const out = cl((p.dur - lt) / 0.22);
  // câu hỏi gõ chữ
  const cps = p.cps ?? 30;
  const segs = parseHl(p.q);
  const all = segs.flatMap((s) => graphemes(s.t).map((g) => ({ g, hl: s.hl })));
  const typed = Math.floor(cl((lt - 0.3) * cps, 0, all.length));
  const blink = Math.floor(frame / (fps * 0.4)) % 2 === 0;
  const qSize = all.length > 40 ? 62 * u : 72 * u;
  const answers = p.a == null ? [] : Array.isArray(p.a) ? p.a : [p.a];
  const aAt = p.answerAt ?? Math.max(1.2, 0.3 + all.length / cps + 0.6);
  const stag = p.stagger ?? 0.7;
  const shownA = answers.filter((_, i) => lt >= aAt + i * stag).length;
  const top = (p.top ?? (p.variant === "full" ? 560 : 300)) * u;
  const card: React.CSSProperties = { background: "white", border: `${5 * u}px solid ${INK}`, borderRadius: 28 * u, boxShadow: `${10 * u}px ${12 * u}px 0 ${INK}` };
  return (
    <>
      {p.variant === "full" ? <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.5)", backdropFilter: "blur(10px)", opacity: out }} /> : null}
      <div style={{ position: "absolute", left, width: w, top: Math.max(safeTop, top), fontFamily: ff, opacity: out }}>
        <div style={{ position: "relative", ...card, padding: `${54 * u}px ${40 * u}px ${36 * u}px`, transformOrigin: "20% 0", ...pop(lt) }}>
          {/* nhãn + số câu */}
          <div style={{ position: "absolute", left: 30 * u, top: -36 * u, display: "flex", gap: 14 * u, alignItems: "center" }}>
            <div style={{ background: yel, color: INK, border: `${4 * u}px solid ${INK}`, borderRadius: 16 * u, padding: `${4 * u}px ${22 * u}px`, fontWeight: 900, fontSize: 40 * u, lineHeight: 1.3, transform: "rotate(-3deg)", boxShadow: `${5 * u}px ${6 * u}px 0 ${INK}` }}>{p.label ?? "CÂU HỎI"}</div>
            {p.num != null ? <div style={{ background: INK, color: yel, borderRadius: 14 * u, padding: `${4 * u}px ${16 * u}px`, fontWeight: 900, fontSize: 36 * u, lineHeight: 1.3 }}>#{p.num}{p.total ? `/${p.total}` : ""}</div> : null}
          </div>
          <div style={{ fontWeight: 900, fontSize: qSize, lineHeight: 1.3, color: INK }}>
            {all.map((c, i) => <span key={i} style={{ color: c.hl ? PINK : INK, opacity: i < typed ? 1 : 0 }}>{c.g}</span>)}
            {typed < all.length || blink ? <span style={{ display: "inline-block", width: 6 * u, height: qSize * 0.95, marginLeft: 4 * u, verticalAlign: "-0.12em", background: PINK, opacity: typed < all.length || blink ? 1 : 0 }} /> : null}
          </div>
          {/* dấu ? sticker góc phải */}
          <div style={{ position: "absolute", right: -22 * u, top: -46 * u, width: 96 * u, height: 96 * u, borderRadius: "50%", background: PINK, border: `${5 * u}px solid ${INK}`, color: "white", fontWeight: 900, fontSize: 64 * u, display: "flex", alignItems: "center", justifyContent: "center",
            transform: `rotate(${12 + 6 * Math.sin(lt * 2.6)}deg) translateY(${6 * u * Math.sin(lt * 2.6)}px)` }}>?</div>
        </div>
        {shownA > 0 ? (
          <div style={{ position: "relative", marginTop: 70 * u, ...card, padding: `${50 * u}px ${36 * u}px ${24 * u}px`, transformOrigin: "20% 0", ...pop(lt - aAt), maxHeight: H - safeB - top - 300 * u }}>
            <div style={{ position: "absolute", left: 30 * u, top: -34 * u, background: GREEN, color: "white", border: `${4 * u}px solid ${INK}`, borderRadius: 16 * u, padding: `${4 * u}px ${22 * u}px`, fontWeight: 900, fontSize: 38 * u, lineHeight: 1.3, transform: "rotate(2deg)", boxShadow: `${5 * u}px ${6 * u}px 0 ${INK}` }}>{p.answerLabel ?? "TRẢ LỜI"}</div>
            {answers.slice(0, shownA).map((a, i) => {
              const k = cl((lt - aAt - i * stag) / 0.3);
              const pr = parseHl(a);
              return (
                <div key={i} style={{ display: "flex", gap: 18 * u, alignItems: "flex-start", marginBottom: 16 * u, opacity: k, transform: `translateX(${(1 - k) * -30 * u}px)` }}>
                  {answers.length > 1 ? <div style={{ flex: "none", width: 58 * u, height: 58 * u, borderRadius: "50%", background: INK, color: yel, fontWeight: 900, fontSize: 34 * u, display: "flex", alignItems: "center", justifyContent: "center", marginTop: 4 * u }}>{i + 1}</div> : null}
                  <div style={{ fontWeight: 800, fontSize: 52 * u, lineHeight: 1.35, color: INK }}>
                    {pr.map((s, j) => s.hl ? <span key={j} style={{ backgroundImage: `linear-gradient(transparent 58%, ${yel} 58%, ${yel} 92%, transparent 92%)`, backgroundSize: `${cl((lt - aAt - i * stag - 0.2) / 0.5) * 100}% 100%`, backgroundRepeat: "no-repeat" }}>{s.t}</span> : <span key={j}>{s.t}</span>)}
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
    </>
  );
};
