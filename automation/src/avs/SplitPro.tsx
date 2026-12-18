// Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — engine/packs/split.js (split_stack, split_pip, split_compare, split_focus), references/pack-split.md
// CHIA ĐÔI MÀN HÌNH bản nâng cấp (bổ sung cho khối "split" cũ, không thay):
//  - người nói THU NHỎ TỪ TOÀN KHUNG vào ô của mình (0.55 s) rồi phóng ngược về toàn khung ở cuối → nối liền đoạn chỉ có người nói;
//  - mặt người nói tự giữ ở ~42% chiều cao ô (theo faces.json); nguồn thứ hai trượt vào từ mép đối diện;
//  - đường chia PHÁT SÁNG màu nhấn, chip nhãn kính mờ, huy hiệu VS (compare), đổi tỉ lệ theo nhịp nói (focus), khung nhỏ góc (pip).
import React from "react";
import { AbsoluteFill, OffthreadVideo, Img } from "remotion";
import { useTheme, useFont, src, isVideo, FacesCtx } from "../lib";
import { Base, useT, useDims, cl, easeOutCubic, easeOutBack, easeInOutCubic, facesNear } from "./_util";

type R = { x: number; y: number; w: number; h: number };
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const lerpR = (a: R, b: R, k: number): R => ({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), w: lerp(a.w, b.w, k), h: lerp(a.h, b.h, k) });
const inOutSine = (x: number) => -(Math.cos(Math.PI * cl(x)) - 1) / 2;

/** Nguồn trong 1 ô: video/ảnh/màu, phủ kín ô. Người nói: giữ mặt ở fy (0..1) của ô. */
const Fill: React.FC<{ s: string; r: R; W: number; H: number; start: number; face?: { x: number; y: number } | null; fy?: number; zoom?: number; muted: boolean; filter?: string; kb?: number }> = ({ s, r, W, H, start, face, fy = 0.42, zoom = 1, muted, filter, kb = 0 }) => {
  if (/^(#|rgb|hsl|linear-|radial-)/.test(s)) return <div style={{ position: "absolute", inset: 0, background: s }} />;
  // khung nguồn giả định cùng tỉ lệ khung video (W×H); phủ kín ô rồi canh theo mặt
  const sc = Math.max(r.w / W, r.h / H) * zoom * (1 + kb);
  const vw = W * sc, vh = H * sc;
  const fx = face?.x ?? 0.5, fyy = face?.y ?? 0.4;
  const left = cl(r.w / 2 - fx * vw, r.w - vw, 0);
  const top = cl(fy * r.h - fyy * vh, r.h - vh, 0);
  const st: React.CSSProperties = { position: "absolute", left, top, width: vw, height: vh, objectFit: "cover", filter };
  return isVideo(s) ? <OffthreadVideo src={src(s)} muted={muted} startFrom={Math.max(0, Math.round(start))} style={st} /> : <Img src={src(s)} style={st} />;
};

export const SplitProBlock: React.FC<Base & {
  mode?: "stack" | "side" | "pip" | "compare" | "focus"; a?: string; b: string; labelA?: string; labelB?: string;
  ratio?: number; speakerPos?: "bottom" | "top" | "left" | "right"; corner?: "tr" | "tl" | "br" | "bl"; pipSize?: number; shape?: "round" | "circle";
  keys?: { t: number; v: number; dur?: number }[]; vs?: string | false; color?: string; colorA?: string; colorB?: string; bg?: string;
  startA?: number; startB?: number; audio?: "a" | "b" | "none"; gap?: number; keep?: boolean; videoFrom?: number; videoStart?: number; font?: string; filterA?: string; filterB?: string;
}> = (p) => {
  const th = useTheme();
  const ff = useFont(p.font || "Montserrat");
  const fc = React.useContext(FacesCtx);
  const { lt, now, fps } = useT(p.t0);
  const { W, H, u, safeTop, vert } = useDims();
  const acc = p.color ?? "#FFD84A";
  const bgc = p.bg ?? "#0B0D12";
  const mode = p.mode ?? "stack";
  const A = p.a ?? "main.mp4"; // nguồn thứ nhất = người nói (video chính) mặc định
  const spkA = A === "main.mp4";
  const g = (p.gap ?? 8) * u;
  // m: 0 = toàn khung người nói, 1 = đã chia. Vào .55 s (outCubic), ra .45 s (inOutSine) — như split.js
  const m = easeOutCubic(lt / 0.55) * (p.keep ? 1 : 1 - inOutSine((lt - (p.dur - 0.45)) / 0.45));
  // mặt người nói (tâm mặt lớn nhất, tỉ lệ 0..1)
  const fs = facesNear(fc, now, W, H);
  const big = fs.sort((x, y) => (y[2] - y[0]) * (y[3] - y[1]) - (x[2] - x[0]) * (x[3] - x[1]))[0];
  const face = big ? { x: (big[0] + big[2]) / 2 / W, y: (big[1] + big[3]) / 2 / H } : { x: 0.5, y: 0.4 };
  const startA = (p.startA ?? (spkA ? p.t0 - (p.videoFrom ?? 0) + (p.videoStart ?? 0) : 0)) * fps;
  const startB = (p.startB ?? 0) * fps;
  const full: R = { x: 0, y: 0, w: W, h: H };
  const chip = (text: string | undefined, x: number, y: number, k: number, color: string, solid = false) => text ? (
    <div style={{ position: "absolute", left: x, top: y, transform: `translateY(${(1 - k) * -14 * u}px) scale(${0.85 + 0.15 * cl(k)})`, transformOrigin: "0 0", opacity: cl(k * 1.5),
      fontFamily: ff, fontWeight: 800, fontSize: 42 * u, lineHeight: 1.3, textTransform: "uppercase", letterSpacing: "0.03em", whiteSpace: "nowrap",
      color: solid ? "#111" : "white", background: solid ? color : "rgba(12,14,20,0.62)", backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)",
      border: solid ? "none" : `${2 * u}px solid rgba(255,255,255,0.18)`, borderRadius: 999, padding: `${8 * u}px ${26 * u}px`, display: "flex", alignItems: "center", gap: 12 * u, boxShadow: "0 8px 20px rgba(0,0,0,0.35)" } as React.CSSProperties}>
      {solid ? null : <span style={{ width: 14 * u, height: 14 * u, borderRadius: "50%", background: color, boxShadow: `0 0 10px ${color}` }} />}{text}
    </div>
  ) : null;
  const kl = (i: number) => easeOutBack(cl((lt - 0.45 - i * 0.12) / 0.35), 2) * (p.keep ? 1 : 1 - cl((lt - (p.dur - 0.5)) / 0.25));
  const audio = p.audio ?? (spkA ? "a" : "none");

  // ---------- PIP: nguồn B toàn khung, người nói lui vào khung nhỏ ở góc ----------
  if (mode === "pip") {
    const circle = p.shape === "circle";
    const pw = (p.pipSize ?? (circle ? 380 : 400)) * u, ph = circle ? pw : pw * 1.35;
    const corner = p.corner ?? (vert ? "tr" : "br");
    const px = corner.endsWith("r") ? W - 150 * u - pw : 50 * u;
    const py = corner.startsWith("t") ? safeTop + 60 * u : H - 420 * (H / 1920) - ph;
    const r = lerpR(full, { x: px, y: py, w: pw, h: ph }, m);
    const rad = lerp(0, circle ? pw / 2 : 36 * u, m);
    return (
      <AbsoluteFill style={{ background: bgc }}>
        <AbsoluteFill style={{ opacity: cl(m * 2), transform: `scale(${1.08 - 0.08 * m})` }}><Fill s={p.b} r={full} W={W} H={H} start={startB} muted={audio !== "b"} filter={p.filterB} kb={0.04 * cl(lt / p.dur)} /></AbsoluteFill>
        {chip(p.labelB, 50 * u, safeTop + 10 * u, kl(0), acc, true)}
        <div style={{ position: "absolute", left: r.x, top: r.y, width: r.w, height: r.h, borderRadius: rad, overflow: "hidden", boxShadow: m > 0.05 ? `0 0 0 ${6 * u * m}px ${acc}, 0 ${20 * u}px ${50 * u}px rgba(0,0,0,0.55), 0 0 ${40 * u}px ${acc}66` : "none" }}>
          <Fill s={A} r={r} W={W} H={H} start={startA} face={spkA ? face : null} fy={0.45} zoom={spkA ? lerp(1, 1.6, m) : 1} muted={audio !== "a"} filter={p.filterA} />
        </div>
        {p.labelA ? chip(p.labelA, r.x + 10 * u, r.y + r.h - 30 * u, kl(1), acc) : null}
      </AbsoluteFill>
    );
  }

  // ---------- 2 ô: stack / side / compare / focus ----------
  const axis: "v" | "h" = mode === "side" || p.speakerPos === "left" || p.speakerPos === "right" ? "h" : "v";
  // share = phần của ô THỨ NHẤT (trên/trái). Người nói mặc định ở dưới với ratio phần người nói.
  const spkFirst = p.speakerPos === "top" || p.speakerPos === "left";
  let spkShare = cl(p.ratio ?? 0.5, 0.25, 0.75);
  if (mode === "focus") {
    const ks = p.keys?.length ? p.keys : [{ t: p.t0, v: 0.5 }, { t: p.t0 + p.dur * 0.35, v: 0.7 }, { t: p.t0 + p.dur * 0.7, v: 0.3 }];
    let v = ks[0].v;
    for (const k of ks) { const d = k.dur ?? 0.5; if (now >= k.t - d) v = lerp(v, k.v, easeInOutCubic((now - (k.t - d)) / d)); }
    spkShare = cl(v, 0.2, 0.8);
  }
  const compare = mode === "compare";
  // compare: A trên/trái, B dưới/phải. Còn lại: người nói (A) ở vị trí speakerPos
  const first = compare || spkFirst ? A : p.b, second = compare || spkFirst ? p.b : A;
  const share = compare ? cl(p.ratio ?? 0.5, 0.25, 0.75) : spkFirst ? spkShare : 1 - spkShare;
  const rects = (sh: number): [R, R] => axis === "v"
    ? [{ x: 0, y: 0, w: W, h: H * sh - g / 2 }, { x: 0, y: H * sh + g / 2, w: W, h: H * (1 - sh) - g / 2 }]
    : [{ x: 0, y: 0, w: W * sh - g / 2, h: H }, { x: W * sh + g / 2, y: 0, w: W * (1 - sh) - g / 2, h: H }];
  const [rA, rB] = rects(share);
  const isSpk = [first === A && spkA, second === A && spkA && !(first === A)];
  const off = (r: R, i: number): R => axis === "v" ? { ...r, y: i ? H : -r.h } : { ...r, x: i ? W : -r.w };
  const anySpk = isSpk[0] || isSpk[1];
  const R2 = [rA, rB].map((r, i) => isSpk[i] ? lerpR(full, r, m) : lerpR(off(r, i), r, anySpk ? m : easeOutCubic((lt - i * 0.08) / 0.5) * (p.keep ? 1 : 1 - inOutSine((lt - (p.dur - 0.4)) / 0.4))));
  const srcs = [first, second];
  const dim = (i: number) => (mode === "focus" ? lerp(0.6, 1, cl(((i ? 1 - share : share) - 0.3) / 0.2)) : 1);
  const panes = R2.map((r, i) => (
    <div key={i} style={{ position: "absolute", left: r.x, top: r.y, width: r.w, height: r.h, overflow: "hidden", background: bgc, filter: dim(i) < 0.999 ? `brightness(${dim(i)})` : undefined }}>
      <Fill s={srcs[i]} r={r} W={W} H={H} start={srcs[i] === A ? startA : startB} face={srcs[i] === A && spkA ? face : null} muted={srcs[i] === A ? audio !== "a" : audio !== "b"}
        filter={srcs[i] === A ? p.filterA : p.filterB} kb={srcs[i] === A ? 0 : 0.06 * cl(lt / p.dur)} />
    </div>
  ));
  const order = isSpk[0] ? [panes[1], panes[0]] : [panes[0], panes[1]]; // ô người nói nằm trên để cú "thu nhỏ" liền mạch
  const kd = easeOutCubic(cl((lt - 0.25) / 0.45)) * (p.keep ? 1 : 1 - cl((lt - (p.dur - 0.45)) / 0.3));
  const dPos = axis === "v" ? (R2[0].y + R2[0].h + R2[1].y) / 2 : (R2[0].x + R2[0].w + R2[1].x) / 2;
  const dLen = (axis === "v" ? W : H) * kd;
  const cA = p.colorA ?? (compare ? "#FF5A5A" : acc), cB = p.colorB ?? (compare ? "#2EE59D" : th.accent ?? acc);
  const labs = [compare ? p.labelA : first === A ? p.labelA : p.labelB, compare ? p.labelB : second === A ? p.labelA : p.labelB];
  const labY = (i: number) => axis === "v" ? (i ? rB.y + 24 * u : Math.max(safeTop, rA.y + 24 * u)) : safeTop;
  const kv = easeOutBack(cl((lt - 0.35) / 0.4), 2.6) * (p.keep ? 1 : 1 - cl((lt - (p.dur - 0.4)) / 0.25));
  const d = 150 * u, pulse = 1 + 0.04 * Math.sin(lt * 5);
  const vcx = axis === "v" ? W / 2 : dPos, vcy = axis === "v" ? dPos : H / 2;
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ background: bgc, opacity: cl(m * 3) }} />
      {order}
      <div style={{ position: "absolute", background: acc, boxShadow: `0 0 ${18 * u}px ${acc}cc, 0 0 ${46 * u}px ${acc}59`,
        ...(axis === "v" ? { left: (W - dLen) / 2, top: dPos - g / 2, width: dLen, height: g } : { top: (H - dLen) / 2, left: dPos - g / 2, height: dLen, width: g }) }} />
      {labs.map((t, i) => <React.Fragment key={i}>{chip(t, [rA, rB][i].x + 34 * u, labY(i), kl(i), i ? cB : cA, compare || mode === "focus" ? (mode === "focus" ? (i ? 1 - share : share) >= 0.5 : true) : false)}</React.Fragment>)}
      {compare && p.vs !== false ? (
        <div style={{ position: "absolute", left: vcx - d / 2, top: vcy - d / 2, width: d, height: d, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center",
          background: `radial-gradient(circle at 35% 30%, #fff 0, ${acc} 30%, ${acc} 55%, #E08A00 100%)`, border: `${6 * u}px solid ${bgc}`, boxShadow: `0 0 0 ${4 * u}px ${acc}, 0 0 ${40 * u}px ${acc}b3, 0 ${16 * u}px ${34 * u}px rgba(0,0,0,0.6)`,
          transform: `rotate(${-10 + (1 - cl(kv)) * -120}deg) scale(${cl(kv, 0, 1.4) * pulse})`, opacity: cl(kv * 3) }}>
          <b style={{ fontFamily: ff, fontWeight: 900, fontStyle: "italic", fontSize: d * 0.4, lineHeight: 1, color: "#111", letterSpacing: "-0.03em" }}>{p.vs || "VS"}</b>
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
