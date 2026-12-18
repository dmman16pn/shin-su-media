// Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — engine/packs/glow.js (glow_title, glow_keyword), engine/packs/neon.js (neon_bigtype); references/pack-glow.md, pack-neon.md
// CHỮ PHÁT SÁNG.
//  glowTitle: từ kem đứng rất to + cụm trắng NGHIÊNG cạnh/dưới; quầng vàng rộng + viền vàng hẹp + bóng đen lệch, quầng loé rồi dịu.
//  neonTitle: chữ neon gõ dần từng ký tự (ruột nhạt, độ rực nằm ở quầng), nhấp nháy như đèn mới bật, có thể nhiều dòng.
import React from "react";
import { useFont } from "../lib";
import { Base, useT, useDims, cl, easeOutCubic, easeOutBack, graphemes, parseHl } from "./_util";

const CREAM = "#F5F2CD", WHITE = "#FAFAFA", HALO = "#E8C45A";

const glowShadow = (size: number, halo: string, flare: number) =>
  [`0 0 ${size * 0.04}px ${halo}`, `0 0 ${size * (0.16 + 0.22 * flare)}px ${halo}`, `0 0 ${size * (0.42 + 0.4 * flare)}px ${halo}aa`, `0 ${size * 0.05}px ${size * 0.03}px rgba(0,0,0,0.55)`].join(", ");

export const GlowTitleBlock: React.FC<Base & {
  big: string; small?: string; layout?: "right" | "below"; top?: number; size?: number; smallSize?: number;
  color?: string; color2?: string; halo?: string; flare?: number; font?: string; align?: "center" | "left";
}> = (p) => {
  const ff = useFont(p.font);
  const { lt } = useT(p.t0);
  const { W, u, safeTop, safeR } = useDims();
  const halo = p.halo ?? HALO;
  const maxW = W - 60 * u - safeR;
  const bigN = graphemes(p.big || "").length;
  const size = Math.min((p.size ?? 230) * u, maxW / Math.max(2, bigN * 0.66));
  const sSize = (p.smallSize ?? (p.size ?? 230) * 0.4) * u;
  // cạnh nhau nếu vừa, không thì xuống dưới
  const fitsRight = bigN * size * 0.66 + graphemes(p.small || "").length * sSize * 0.55 + 30 * u < maxW;
  const layout = p.layout ?? (fitsRight ? "right" : "below");
  const kIn = cl(lt / 0.22), kOut = cl((p.dur - lt) / 0.18);
  const flareAmt = p.flare ?? 0.6;
  const flare = flareAmt * Math.max(0, 1 - Math.abs(lt - 0.25) / 0.35);
  const k2 = cl((lt - 0.12) / 0.22);
  const rise = (k: number) => `translateY(${(1 - easeOutCubic(k)) * 14 * u}px)`;
  const top = Math.max(safeTop, (p.top ?? 300) * u);
  return (
    <div style={{ position: "absolute", left: 60 * u, width: maxW, top, display: "flex", flexDirection: layout === "right" ? "row" : "column", alignItems: layout === "right" ? "baseline" : p.align === "left" ? "flex-start" : "center",
      justifyContent: p.align === "left" ? "flex-start" : "center", gap: layout === "right" ? 24 * u : 0, fontFamily: ff, opacity: kOut }}>
      <div style={{ fontWeight: 800, fontSize: size, lineHeight: 1.12, color: p.color ?? CREAM, WebkitTextStroke: `${Math.max(1, size * 0.008)}px ${halo}`, textShadow: glowShadow(size, halo, flare), opacity: kIn, transform: rise(kIn), whiteSpace: "nowrap" }}>{p.big}</div>
      {p.small ? <div style={{ fontWeight: 700, fontStyle: "italic", fontSize: sSize, lineHeight: 1.3, color: p.color2 ?? WHITE, textShadow: glowShadow(sSize, halo, flare * 0.6), opacity: k2, transform: `${rise(k2)} skewX(-6deg)`, marginTop: layout === "below" ? -size * 0.05 : 0, textAlign: "center" }}>{p.small}</div> : null}
    </div>
  );
};

export const NeonTitleBlock: React.FC<Base & {
  text: string; top?: number; size?: number; color?: string; glow?: string; color2?: string; glow2?: string;
  typeOn?: boolean; typeDur?: number; flicker?: boolean; font?: string; bg?: boolean;
}> = (p) => {
  const ff = useFont(p.font);
  const { lt, frame } = useT(p.t0);
  const { W, u, safeTop, safeR } = useDims();
  const lines = String(p.text || "").split(/\n|\\n/);
  const maxW = W - 60 * u - safeR;
  const longest = Math.max(...lines.map((l) => graphemes(l.replace(/[|*]/g, "")).length));
  const size = Math.min((p.size ?? 150) * u, maxW / Math.max(3, longest * 0.66));
  const col = p.color ?? "#FFFF6B", glow = p.glow ?? "#FFE11A";
  const col2 = p.color2 ?? "#FFBCFF", glow2 = p.glow2 ?? "#BA50FF";
  const total = lines.reduce((a, l) => a + graphemes(l.replace(/[|*]/g, "")).length, 0);
  const tdur = p.typeDur ?? Math.min(0.9, 0.04 * total + 0.2);
  const shown = p.typeOn === false ? total : Math.floor(cl(lt / tdur) * total + 0.001);
  // nhấp nháy kiểu đèn neon mới bật (tất định theo khung)
  const fl = p.flicker === false ? 1 : lt < tdur + 0.5 ? ([1, 0.35, 1, 1, 0.5, 1, 1, 1][frame % 8]) : 1;
  const kOut = cl((p.dur - lt) / 0.18);
  const neon = (c: string, g: string) => ({
    color: c, textShadow: [`0 0 ${size * 0.03}px #fff`, `0 0 ${size * 0.08}px ${g}`, `0 0 ${size * 0.2}px ${g}`, `0 0 ${size * 0.45}px ${g}`, `0 0 ${size * 0.8}px ${g}88`].join(", "),
  });
  let gi = 0;
  return (
    <div style={{ position: "absolute", left: 60 * u, width: maxW, top: Math.max(safeTop, (p.top ?? 380) * u), textAlign: "center", fontFamily: ff, fontWeight: 800, fontSize: size, lineHeight: 1.22, opacity: kOut * fl,
      transform: `scale(${0.72 + 0.28 * easeOutBack(cl(lt / 0.3), 1.8)})` }}>
      {p.bg ? <div style={{ position: "absolute", inset: `${-30 * u}px ${-30 * u}px`, background: "rgba(12,4,34,0.72)", borderRadius: 30 * u, border: `${3 * u}px solid ${glow2}`, boxShadow: `0 0 ${30 * u}px ${glow2}, inset 0 0 ${30 * u}px ${glow2}66` }} /> : null}
      {lines.map((ln, li) => (
        <div key={li} style={{ position: "relative", whiteSpace: "nowrap" }}>
          {parseHl(ln).map((seg, si) => (
            <span key={si} style={li % 2 === 1 && !seg.hl ? neon(col2, glow2) : seg.hl ? neon(col2, glow2) : neon(col, glow)}>
              {graphemes(seg.t).map((g, i) => <span key={i} style={{ opacity: gi++ < shown ? 1 : 0 }}>{g}</span>)}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
};
