// Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — engine/packs/transform.js (tf_slider, tf_flash_reveal, tf_grid), references/pack-transform.md
// TRƯỚC → BƯỚC 2 → BƯỚC 3 → SAU: mỗi bước một ảnh/clip, chuyển bằng gạt chéo có vạch sáng (wipe) hoặc trượt đẩy (slide);
// thanh tiến trình các bước, chip TRƯỚC xám / SAU gradient hồng→vàng; bước cuối loé trắng + lấp lánh + viền sáng.
import React from "react";
import { AbsoluteFill } from "remotion";
import { useFont } from "../lib";
import { Base, Media, useT, useDims, cl, easeOutBack, easeOutCubic, easeInOutCubic } from "./_util";

const PINK = "#FF3D8B", GOLD = "#FFC23D", GREY = "#8E97A8", NAVY = "#120D18";

export const BeforeAfterStepsBlock: React.FC<Base & {
  steps: { src: string; label?: string; start?: number }[]; mode?: "wipe" | "slide"; frame?: "full" | "card";
  times?: number[]; trans?: number; title?: string; font?: string; sparkles?: number; color?: string; color2?: string;
}> = (p) => {
  const ff = useFont(p.font || "Montserrat");
  const ffBody = useFont();
  const { lt, now } = useT(p.t0);
  const { W, H, u, safeTop, safeB } = useDims();
  const steps = p.steps?.length ? p.steps : [];
  const n = steps.length;
  if (!n) return null;
  const c1 = p.color ?? PINK, c2 = p.color2 ?? GOLD;
  const grad = `linear-gradient(90deg, ${c1}, ${c2})`;
  // mốc đổi bước (giây tuyệt đối). Mặc định chia đều, bước cuối dài gấp 1.4 để kịp "khoe" kết quả
  const marks = React.useMemo(() => {
    if (p.times?.length === n - 1) return p.times;
    const w = steps.map((_, i) => (i === n - 1 ? 1.4 : 1));
    const sum = w.reduce((a, b) => a + b, 0);
    let acc = p.t0; const out: number[] = [];
    for (let i = 0; i < n - 1; i++) { acc += (p.dur * w[i]) / sum; out.push(acc); }
    return out;
  }, [JSON.stringify(p.times), n, p.t0, p.dur]);
  const TR = p.trans ?? 0.6;
  // bước hiện tại + tiến độ chuyển
  let idx = 0; for (let i = 0; i < marks.length; i++) if (now >= marks[i] - TR / 2) idx = i + 1;
  const tStart = idx > 0 ? marks[idx - 1] - TR / 2 : p.t0;
  const k = idx > 0 ? easeInOutCubic((now - tStart) / TR) : 1;
  const card = p.frame === "card";
  // vùng ảnh
  const titleLines = p.title && card ? Math.ceil((p.title.length * 0.56 * 58 * u) / (W - 200 * u)) : 0;
  const tOff = card ? (p.title ? titleLines * 58 * 1.3 * u + 40 * u : 40 * u) : 0;
  const box = card ? { l: 80 * u, t: safeTop + tOff, w: W - 220 * u, h: H - safeTop - tOff - safeB - 150 * u } : { l: 0, t: 0, w: W, h: H };
  const label = (i: number) => steps[i].label ?? (i === 0 ? "TRƯỚC" : i === n - 1 ? "SAU" : `BƯỚC ${i + 1}`);
  const isLast = (i: number) => i === n - 1;
  const fill: React.CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" };
  const layer = (i: number, extra?: React.CSSProperties) => (
    <AbsoluteFill style={{ overflow: "hidden", ...extra }}>
      <AbsoluteFill style={{ transform: `scale(${1.03 + 0.05 * cl((now - (i ? marks[i - 1] : p.t0)) / 3)})` }}>
        <Media s={steps[i].src} start={steps[i].start ?? 0} style={fill} />
      </AbsoluteFill>
    </AbsoluteFill>
  );
  // chuyển cảnh
  let content: React.ReactNode;
  if (idx === 0 || k >= 1) content = layer(idx);
  else if (p.mode === "slide") {
    content = (
      <>
        {layer(idx - 1, { transform: `translateX(${-k * 100}%)` })}
        {layer(idx, { transform: `translateX(${(1 - k) * 100}%)` })}
      </>
    );
  } else {
    // gạt chéo: đường gạt nghiêng 12°, kèm vạch sáng gradient
    const x = -0.25 + 1.5 * k; // vị trí theo bề ngang (tỉ lệ)
    const sk = 0.22;
    const poly = `polygon(0 0, ${(x + sk / 2) * 100}% 0, ${(x - sk / 2) * 100}% 100%, 0 100%)`;
    content = (
      <>
        {layer(idx - 1)}
        {layer(idx, { clipPath: poly })}
        <div style={{ position: "absolute", left: `${x * 100}%`, top: "-10%", height: "120%", width: 14 * u, marginLeft: -7 * u, background: grad, transform: `rotate(${Math.atan((sk * box.w) / box.h) * (180 / Math.PI)}deg)`, boxShadow: `0 0 ${40 * u}px ${c2}, 0 0 ${12 * u}px white` }} />
      </>
    );
  }
  // loé + lấp lánh khi tới bước cuối
  const lastT = marks[marks.length - 1] ?? p.t0;
  const rev = now - lastT;
  const flash = n > 1 && rev > -0.05 && rev < 0.35 ? 1 - cl((rev + 0.05) / 0.4) : 0;
  const sp = n > 1 && rev > 0 && rev < 1.4 ? rev / 1.4 : -1;
  const chipK = cl((now - (idx ? marks[idx - 1] : p.t0)) / 0.3);
  const out = cl((p.dur - lt) / 0.2);
  const lastOn = isLast(idx) && k >= 1;
  return (
    <AbsoluteFill style={{ opacity: out, background: card ? `radial-gradient(ellipse at 30% 20%, #2A1C3A 0%, ${NAVY} 60%)` : "#000" }}>
      <div style={{ position: "absolute", left: box.l, top: box.t, width: box.w, height: box.h, borderRadius: card ? 30 * u : 0, overflow: "hidden",
        boxShadow: card ? (lastOn ? `0 0 0 ${6 * u}px ${c1}, 0 0 ${60 * u}px ${c2}` : `0 0 0 ${3 * u}px rgba(255,255,255,0.7), 0 ${30 * u}px ${60 * u}px rgba(0,0,0,0.6)`) : "none" }}>
        {content}
        {/* chip nhãn bước */}
        <div style={{ position: "absolute", left: 36 * u, top: card ? 36 * u : safeTop + 20 * u, fontFamily: ff, fontWeight: 900, fontSize: 56 * u, lineHeight: 1.3, color: "white", padding: `${6 * u}px ${26 * u}px`, borderRadius: 18 * u,
          background: idx === 0 ? GREY : isLast(idx) ? grad : "rgba(20,14,28,0.82)", border: isLast(idx) || idx === 0 ? "none" : `${3 * u}px solid ${c2}`,
          boxShadow: "0 8px 0 rgba(0,0,0,0.3)", transform: `scale(${0.5 + 0.5 * easeOutBack(chipK, 2.2)}) rotate(-2deg)`, transformOrigin: "0 50%", whiteSpace: "nowrap" }}>
          {isLast(idx) ? "✦ " : ""}{label(idx)}
        </div>
        {sp >= 0 ? Array.from({ length: p.sparkles ?? 12 }, (_, i) => {
          const a = (i / (p.sparkles ?? 12)) * Math.PI * 2 + i;
          const r = (0.15 + 0.35 * easeOutCubic(sp)) * Math.min(box.w, box.h);
          const s = (1 - sp) * (18 + (i % 3) * 10) * u;
          return <div key={i} style={{ position: "absolute", left: box.w / 2 + Math.cos(a) * r - s, top: box.h / 2 + Math.sin(a) * r - s, width: s * 2, height: s * 2, background: i % 2 ? c2 : "white", clipPath: "polygon(50% 0, 62% 38%, 100% 50%, 62% 62%, 50% 100%, 38% 62%, 0 50%, 38% 38%)", opacity: 1 - sp }} />;
        }) : null}
        <AbsoluteFill style={{ background: "white", opacity: flash * 0.9 }} />
      </div>
      {/* thanh tiến trình các bước (đáy, trên vùng phụ đề) */}
      <div style={{ position: "absolute", left: 90 * u, right: 160 * u, bottom: safeB + (card ? 30 : 60) * u, display: "flex", alignItems: "center" }}>
        {steps.map((_, i) => {
          const done = i < idx || (i === idx);
          const cur = i === idx;
          return (
            <React.Fragment key={i}>
              {i > 0 ? <div style={{ flex: 1, height: 8 * u, background: "rgba(255,255,255,0.3)", position: "relative", borderRadius: 4 * u }}>
                <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${i < idx ? 100 : i === idx ? k * 100 : 0}%`, background: grad, borderRadius: 4 * u }} />
              </div> : null}
              <div style={{ width: (cur ? 46 : 34) * u, height: (cur ? 46 : 34) * u, borderRadius: "50%", background: done ? (i === n - 1 ? grad : i === 0 ? GREY : c2) : "rgba(255,255,255,0.3)", border: `${4 * u}px solid white`, boxShadow: cur ? `0 0 ${20 * u}px ${c2}` : "none",
                display: "flex", alignItems: "center", justifyContent: "center", fontFamily: ffBody, fontWeight: 900, fontSize: 20 * u, color: NAVY }}>{done && i < idx ? "✓" : ""}</div>
            </React.Fragment>
          );
        })}
      </div>
      {p.title ? <div style={{ position: "absolute", left: 60 * u, right: 140 * u, top: safeTop, textAlign: "center", fontFamily: ffBody, fontWeight: 900, fontSize: 58 * u, lineHeight: 1.3, color: "white", textShadow: "0 4px 14px rgba(0,0,0,0.7)", display: card ? "block" : "none" }}>{p.title}</div> : null}
    </AbsoluteFill>
  );
};
