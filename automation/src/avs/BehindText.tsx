// Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — references/style-bible.md mục 4 ("Mega word… khi có mask thì nằm SAU đầu"), engine/packs/neon.js (cutouts)
// CHỮ TO SAU LƯNG NGƯỜI: vẽ chữ khổng lồ rồi đè người tách nền (ảnh cutout khung gần nhất) lên trên → người đứng trước chữ.
import React from "react";
import { useTheme, useFont, FacesCtx } from "../lib";
import { Base, CutProps, CutoutLayer, useT, useDims, cl, easeOutBack, easeOutCubic, graphemes, fitSize, facesNear, pickCut } from "./_util";

export const BehindTextBlock: React.FC<Base & CutProps & {
  text: string; color?: string; color2?: string; size?: number; top?: number | "auto"; font?: string;
  style?: "solid" | "gradient" | "outline"; stagger?: number; shadow?: boolean; dimBg?: number; letterSpacing?: number;
}> = (p) => {
  const th = useTheme();
  const ff = useFont(p.font);
  const fc = React.useContext(FacesCtx);
  const { lt, now } = useT(p.t0);
  const { W, H, u, safeTop, safeR } = useDims();
  const left = 60 * u, right = safeR;
  const maxW = W - left - right;
  const want = (p.size ?? 340) * u;
  // chiều cao tối đa của khối: ≤ 38% khung; khi tự đặt theo mặt thì còn phải lọt giữa vùng an toàn trên và đỉnh đầu
  // (đầu được che ≤ 1/4 dưới khối) → chọn cách ngắt dòng cho chữ TO nhất trong giới hạn đó
  const fs0 = typeof p.top === "number" ? [] : facesNear(fc, p.t0 + 0.2, W, H);
  const headTop0 = fs0.length ? Math.min(...fs0.map((f) => f[1] - (f[3] - f[1]) * 0.35)) : Infinity;
  const maxH = Math.min(H * 0.38, headTop0 < Infinity ? Math.max(H * 0.12, (headTop0 - safeTop) / 0.76) : Infinity);
  const raw = String(p.text || "").toUpperCase();
  let lines = raw.split(/\n|\\n/);
  if (lines.length === 1) {
    const ws = raw.split(/\s+/).filter(Boolean);
    let best = { s: 0, ls: [raw] };
    for (let n = 1; n <= Math.min(4, ws.length); n++) {
      const ls: string[] = []; const per = Math.ceil(graphemes(raw).length / n); let cur = "";
      for (const w of ws) { if (cur && graphemes(cur + " " + w).length > per && ls.length < n - 1) { ls.push(cur); cur = w; } else cur = cur ? cur + " " + w : w; }
      ls.push(cur);
      const s2 = Math.min(fitSize(ls, maxW, want, 0.68), maxH / (ls.length * 1.04));
      if (s2 > best.s * 1.05) best = { s: s2, ls };
    }
    lines = best.ls;
  }
  const size = Math.min(fitSize(lines, maxW, want, 0.68), maxH / (lines.length * 1.04));
  const lh = 1.04; // chữ hoa tiếng Việt: chừa đỉnh dấu bằng padding phía trên mỗi dòng
  const blockH = lines.length * size * lh;
  // top: số px, hoặc "auto" = đặt chữ ngang đỉnh đầu người (mặt đầu tiên của khối) để đầu che 1 phần chữ
  let top = typeof p.top === "number" ? p.top * u : NaN;
  if (!Number.isFinite(top)) {
    const fs = facesNear(fc, p.t0 + 0.2, W, H);
    if (fs.length) {
      const headTop = Math.min(...fs.map((f) => f[1] - (f[3] - f[1]) * 0.35));
      // đầu người che ~1/4 dưới của khối chữ: phần lớn chữ vẫn đọc được, nhưng rõ là nằm SAU người
      top = headTop - blockH * 0.76;
    } else top = H * 0.2;
  }
  top = Math.max(safeTop, top);
  const out = cl((p.dur - lt) / 0.2);
  const stag = p.stagger ?? 0.045;
  const c1 = p.color ?? th.primary ?? "#FFE14D";
  const c2 = p.color2 ?? th.accent ?? "#FF3B3B";
  const st = p.style ?? "solid";
  const fillCss: React.CSSProperties =
    st === "gradient" ? { backgroundImage: `linear-gradient(180deg, ${c1} 10%, ${c2} 95%)`, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }
    : st === "outline" ? { color: "transparent", WebkitTextStroke: `${Math.max(3, size * 0.022)}px ${c1}` }
    : { color: c1 };
  let gi = 0;
  return (
    <>
      {p.dimBg ? <div style={{ position: "absolute", inset: 0, background: `rgba(0,0,0,${p.dimBg * out})` }} /> : null}
      <div style={{ position: "absolute", left, width: maxW, top, textAlign: "center", fontFamily: ff, fontWeight: 900, fontSize: size, lineHeight: lh, letterSpacing: `${p.letterSpacing ?? -0.02}em`, opacity: out,
        filter: p.shadow === false ? undefined : `drop-shadow(0 ${10 * u}px ${18 * u}px rgba(0,0,0,0.35))` }}>
        {lines.map((ln, li) => (
          <div key={li} style={{ whiteSpace: "nowrap", paddingTop: size * 0.12, marginTop: -size * 0.12 }}>
            {graphemes(ln).map((g, i) => {
              const k = cl((lt - (gi++) * stag) / 0.42);
              const e = easeOutBack(k, 1.8);
              return (
                <span key={i} style={{ display: "inline-block", whiteSpace: "pre", transform: `translateY(${(1 - e) * size * 0.55}px) scale(${0.7 + 0.3 * easeOutCubic(k)})`, opacity: cl(k * 3), ...fillCss }}>{g}</span>
              );
            })}
          </div>
        ))}
      </div>
      {/* người tách nền đè lên chữ — bóng đổ nhẹ để tách lớp */}
      <CutoutLayer {...pickCut(p)} t0={p.t0} filter={`drop-shadow(0 ${12 * u}px ${24 * u}px rgba(0,0,0,0.35))`} />
    </>
  );
};
