// Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — engine/packs/greenscreen.js (cutouts + outline/rim), engine/packs/split.js (thu nhỏ từ toàn khung vào ô)
// POP-OUT (hook): video co lại thành thẻ / điện thoại / vòng tròn, người tách nền "bật" ra khỏi khung — đầu vượt mép trên khung.
import React from "react";
import { AbsoluteFill, OffthreadVideo, Img } from "remotion";
import { useTheme, useFont, src, FacesCtx } from "../lib";
import { Base, CutProps, useT, useDims, cl, easeOutBack, easeOutCubic, easeInOutCubic, cutPath, facesNear } from "./_util";

export const PopOutBlock: React.FC<Base & CutProps & {
  frame?: "card" | "phone" | "circle"; title?: string; sub?: string; video?: string;
  scale?: number; cardTop?: number; cardH?: number; cardW?: number; bg?: string; color?: string; font?: string; enter?: number; keepFull?: boolean;
}> = (p) => {
  const th = useTheme();
  const ff = useFont(p.font);
  const fc = React.useContext(FacesCtx);
  const { lt, now, fps } = useT(p.t0);
  const { W, H, u, safeTop } = useDims();
  const kind = p.frame ?? "card";
  // vào: 0.55 s thu từ toàn khung → khung nhỏ; ra: 0.4 s phóng ngược lại về toàn khung (nối liền video gốc)
  const ent = p.enter ?? 0.55;
  const kIn = easeInOutCubic(lt / ent);
  const kOut = p.keepFull ? 1 : easeInOutCubic((p.dur - lt) / 0.4);
  const k = Math.min(kIn, kOut);
  const S = p.scale ?? (kind === "circle" ? 0.74 : 0.8); // độ thu của video
  const sc = 1 + (S - 1) * k;
  const cx = W / 2, cy = H / 2;
  // khung đích (px khung thật). Mặc định: mép trên khung đi ngang tâm mặt cao nhất (sau thu) → đầu nhô ra ngoài
  const fs = facesNear(fc, p.t0 + 0.3, W, H);
  const faceMidY = fs.length ? Math.min(...fs.map((f) => (f[1] + f[3]) / 2)) : H * 0.4;
  const faceTopS = (faceMidY - cy) * S + cy;
  const cw = (p.cardW ?? (kind === "circle" ? 900 : kind === "phone" ? 760 : 860)) * u;
  let top = p.cardTop != null ? p.cardTop * u : faceTopS;
  top = Math.max(safeTop + 40 * u, top);
  const bottomMax = H - 300 * (H / 1920);
  const ch = kind === "circle" ? cw : Math.min((p.cardH ?? 2000) * u, bottomMax - top);
  const L = cx - cw / 2, T = top;
  // nội suy khung từ toàn màn → khung đích
  const fL = L * k, fT = T * k, fR = W - (W - (L + cw)) * k, fB = H - (H - (T + ch)) * k;
  const rad = (kind === "circle" ? cw / 2 : kind === "phone" ? 70 * u : 46 * u) * k;
  const vid = p.video ?? "main.mp4";
  const start = Math.round((p.t0 - (p.videoFrom ?? 0) + (p.videoStart ?? 0)) * fps);
  const vFill: React.CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" };
  const scaled: React.CSSProperties = { transform: `scale(${sc})`, transformOrigin: "50% 50%" };
  const cutF = cutPath(p, now);
  // vùng cắt cho người: trùng khung nhưng mở toang phía trên (đầu tràn ra ngoài)
  const clipPerson = kind === "circle"
    ? `path('M ${fL} 0 L ${fR} 0 L ${fR} ${(fT + fB) / 2} A ${(fR - fL) / 2} ${(fB - fT) / 2} 0 0 1 ${fL} ${(fT + fB) / 2} Z')`
    : `polygon(${fL}px 0px, ${fR}px 0px, ${fR}px ${fB - rad * 0.3}px, ${fL}px ${fB - rad * 0.3}px)`;
  const ring = kind === "phone" ? 18 * u : 10 * u;
  const accent = p.color ?? th.primary;
  // tiêu đề dưới khung: chip nảy vào sau khi khung ổn định
  const tk = cl((lt - ent * 0.8) / 0.35);
  const titleTop = Math.min(fB - 40 * u, H - 380 * (H / 1920) - 150 * u);
  return (
    <AbsoluteFill>
      {/* nền: video gốc mờ + tối, hoặc màu/gradient */}
      <AbsoluteFill style={{ opacity: k }}>
        {p.bg ? <AbsoluteFill style={{ background: p.bg }} /> : (
          <AbsoluteFill style={{ filter: "blur(28px) brightness(0.5) saturate(1.2)", transform: "scale(1.12)" }}>
            <OffthreadVideo src={src(vid)} muted startFrom={Math.max(0, start)} style={vFill} />
          </AbsoluteFill>
        )}
      </AbsoluteFill>
      {/* khung chứa video thu nhỏ */}
      <div style={{ position: "absolute", left: fL, top: fT, width: fR - fL, height: fB - fT, borderRadius: rad, overflow: "hidden",
        boxShadow: k > 0.05 ? `0 ${30 * u}px ${70 * u}px rgba(0,0,0,${0.55 * k}), 0 0 0 ${ring * k}px ${kind === "phone" ? "#111" : "white"}` : "none" }}>
        <div style={{ position: "absolute", left: -fL, top: -fT, width: W, height: H, ...scaled }}>
          <OffthreadVideo src={src(vid)} muted startFrom={Math.max(0, start)} style={vFill} />
        </div>
        {kind === "phone" && k > 0.5 ? <div style={{ position: "absolute", top: 18 * u, left: "50%", width: 190 * u, height: 46 * u, marginLeft: -95 * u, borderRadius: 30 * u, background: "#111", opacity: (k - 0.5) * 2 }} /> : null}
      </div>
      {/* người tách nền: cùng phép thu như video, chỉ cắt 2 bên + đáy → phần đầu nhô khỏi mép trên */}
      {cutF ? (
        <AbsoluteFill style={{ clipPath: clipPerson, filter: `drop-shadow(0 ${14 * u}px ${20 * u}px rgba(0,0,0,0.45))` }}>
          <AbsoluteFill style={scaled}>
            <Img src={src(cutF)} style={vFill} />
          </AbsoluteFill>
        </AbsoluteFill>
      ) : null}
      {p.title ? (
        <div style={{ position: "absolute", left: 60 * u, right: 140 * u, top: titleTop, display: "flex", flexDirection: "column", alignItems: "center", fontFamily: ff, fontWeight: 900,
          transform: `translateY(${(1 - easeOutCubic(tk)) * 60 * u}px) scale(${0.6 + 0.4 * easeOutBack(tk, 2.2)})`, opacity: Math.min(cl(tk * 3), kOut) }}>
          <div style={{ fontSize: 76 * u, lineHeight: 1.25, color: th.dark, background: accent, padding: `${8 * u}px ${34 * u}px`, borderRadius: 22 * u, boxShadow: "0 10px 0 rgba(0,0,0,0.35)", transform: "rotate(-2deg)", textAlign: "center" }}>{p.title}</div>
          {p.sub ? <div style={{ marginTop: 16 * u, fontSize: 46 * u, lineHeight: 1.3, color: "white", fontWeight: 800, textShadow: "0 4px 12px rgba(0,0,0,0.7)", textAlign: "center" }}>{p.sub}</div> : null}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
