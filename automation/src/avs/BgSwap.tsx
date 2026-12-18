// Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — engine/packs/greenscreen.js (gs_backdrop: nền mới + người tách nền, Ken Burns, rim, outline)
// THAY PHÔNG: nền mới (ảnh / video / màu / gradient) + người tách nền đè lên. 2 nguồn người:
//   1) cutout (thư mục PNG RGBA — tools tách người)  2) chroma: video phông xanh thật, khử màu bằng bộ lọc SVG ngay trong Remotion.
// Chroma chất lượng cao (viền tóc, khử ám xanh): tách sẵn bằng ffmpeg rồi dùng như cutout:
//   ffmpeg -i xanh.mp4 -vf "chromakey=0x00FF00:0.13:0.06,despill=green,scale=540:960,fps=30" cutouts/xanh/%05d.png   (rồi cutFps=30, ảnh bắt đầu 00001 → đặt cutFrom lùi 1/30 s hoặc đổi tên)
import React from "react";
import { AbsoluteFill, OffthreadVideo, Img } from "remotion";
import { src, isVideo } from "../lib";
import { Base, CutProps, CutoutLayer, useT, useDims, cl, easeOutCubic, pickCut, zoomAt } from "./_util";

const GRADS: Record<string, string> = {
  ocean: "linear-gradient(160deg,#0B1E3A 0%,#123E6B 55%,#0A1426 100%)",
  sunset: "linear-gradient(160deg,#FF7A59 0%,#C2306A 55%,#3B1450 100%)",
  purple: "linear-gradient(150deg,#5F4DFC 0%,#9F6AFD 100%)",
  pink: "linear-gradient(150deg,#C4226E 0%,#FE2B6D 100%)",
  mint: "linear-gradient(160deg,#0F3D3A 0%,#1F8A70 60%,#BFF0D4 140%)",
  studio: "radial-gradient(ellipse at 50% 35%,#4A4F5C 0%,#1E2027 60%,#0C0D10 100%)",
};

export const BgSwapBlock: React.FC<Base & CutProps & {
  bg?: string; bgStart?: number; blurBg?: number; dimBg?: number; kb?: number;
  chroma?: string; src?: string; srcStart?: number; keyStrength?: number; despill?: boolean;
  personScale?: number; personX?: number; personY?: number; outline?: number; rim?: string | false; shadow?: boolean; fadeIn?: number;
}> = (p) => {
  const { lt, now, fps } = useT(p.t0);
  const { u } = useDims();
  const id = React.useId().replace(/:/g, "");
  const bg = p.bg ?? "ocean";
  const kb = 1 + (p.kb ?? 0.08) * cl(lt / Math.max(1, p.dur));
  const fin = p.fadeIn == null ? 1 : easeOutCubic(lt / Math.max(0.01, p.fadeIn));
  const bgStyle: React.CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", filter: [p.blurBg ? `blur(${p.blurBg * u}px)` : "", p.dimBg ? `brightness(${1 - p.dimBg})` : ""].filter(Boolean).join(" ") || undefined, transform: `scale(${kb * (p.blurBg ? 1.08 : 1)})` };
  const bgEl = GRADS[bg] || /^(#|rgb|hsl|linear-|radial-)/.test(bg)
    ? <div style={{ ...bgStyle, background: GRADS[bg] ?? bg }} />
    : isVideo(bg) ? <OffthreadVideo src={src(bg)} muted startFrom={Math.round((p.bgStart ?? 0) * fps)} style={bgStyle} />
    : <Img src={src(bg)} style={bgStyle} />;
  // người: dời/thu (mặc định giữ đúng chỗ như video gốc)
  const ps = p.personScale ?? 1;
  const personT: React.CSSProperties = { transform: `translate(${(p.personX ?? 0) * u}px, ${(p.personY ?? 0) * u}px) scale(${ps})`, transformOrigin: "50% 100%" };
  const ol = (p.outline ?? 0) * u;
  const rim = p.rim === false ? "" : `drop-shadow(0 0 ${10 * u}px ${p.rim ?? "rgba(255,255,255,0.35)"})`;
  const outl = ol > 0 ? [0, 90, 180, 270].map((a) => `drop-shadow(${Math.round(Math.cos((a * Math.PI) / 180) * ol)}px ${Math.round(Math.sin((a * Math.PI) / 180) * ol)}px 0 white)`).join(" ") : "";
  const sh = p.shadow === false ? "" : `drop-shadow(0 ${18 * u}px ${30 * u}px rgba(0,0,0,0.45))`;
  const filt = [outl, rim, sh].filter(Boolean).join(" ") || undefined;
  // khử phông xanh bằng SVG feColorMatrix: alpha = 1 + k·(R + B − 2·G) (xanh lá) — kênh khoá đổi theo màu chroma
  const key = (p.chroma ?? "#00FF00").toLowerCase();
  const kk = p.keyStrength ?? 2.4;
  const hx = key.replace("#", "").padEnd(6, "0");
  const blueKey = key === "blue" || parseInt(hx.slice(4, 6), 16) > parseInt(hx.slice(2, 4), 16);
  const row = blueKey ? `${kk} ${kk} ${-2 * kk} 0 1` : `${kk} ${-2 * kk} ${kk} 0 1`;
  // bớt ám xanh: kênh khoá = min(khoá, trung bình 2 kênh kia) — xấp xỉ tuyến tính: kéo kênh khoá về 0.5R+0.5B
  const despill = blueKey ? "1 0 0 0 0  0 1 0 0 0  0.35 0.35 0.3 0 0  0 0 0 1 0" : "1 0 0 0 0  0.35 0.3 0.35 0 0  0 0 1 0 0  0 0 0 1 0";
  const z = zoomAt(p.__zooms ?? p.zooms, now);
  return (
    <AbsoluteFill style={{ opacity: fin }}>
      <AbsoluteFill style={{ overflow: "hidden" }}>{bgEl}</AbsoluteFill>
      {p.chroma && p.src ? (
        <>
          <svg width="0" height="0" style={{ position: "absolute" }}>
            <filter id={`ck${id}`} colorInterpolationFilters="sRGB">
              <feColorMatrix type="matrix" values={`1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  ${row}`} />
              <feComponentTransfer><feFuncA type="linear" slope="1.15" intercept="-0.08" /></feComponentTransfer>
              {p.despill ? <feColorMatrix type="matrix" values={despill} /> : null}
            </filter>
          </svg>
          <AbsoluteFill style={{ ...personT, filter: filt }}>
            <AbsoluteFill style={{ filter: `url(#ck${id})` }}>
              <OffthreadVideo src={src(p.src)} muted startFrom={Math.round((p.srcStart ?? 0) * fps)} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
            </AbsoluteFill>
          </AbsoluteFill>
        </>
      ) : (
        <AbsoluteFill style={personT}>
          <CutoutLayer {...pickCut(p)} t0={p.t0} filter={filt} zoomOverride={z} />
        </AbsoluteFill>
      )}
      {/* chân người hoà vào nền: dải tối mềm ở đáy */}
      <AbsoluteFill style={{ background: `linear-gradient(180deg, rgba(0,0,0,0) 78%, rgba(0,0,0,0.35) 100%)`, pointerEvents: "none" }} />
    </AbsoluteFill>
  );
};
