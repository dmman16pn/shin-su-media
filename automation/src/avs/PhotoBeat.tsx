// Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — engine/packs/beatslide.js (beat_intro, beat_slideshow, beat_frame, beat_text), references/pack-beatslide.md
// ẢNH THEO NHỊP NHẠC: intro 4 phách (tiêu đề đập vào + chớp) → ảnh đổi đúng phách (zoom-punch / trượt / chớp / glitch xoay vòng,
// Ken Burns giữa 2 phách) → collage polaroid rơi theo phách → chữ hiện từng từ theo phách.
import React from "react";
import { AbsoluteFill, Img } from "remotion";
import { useTheme, useFont, src, ensureFont } from "../lib";
import { Base, useT, useDims, cl, easeOutBack, easeOutCubic, easeOutExpo, parseHl } from "./_util";

const TRANS = ["zoom", "slide", "flash", "glitch"] as const;

export const PhotoBeatBlock: React.FC<Base & {
  photos: string[]; beats?: number[]; bpm?: number; title?: string; sub?: string; tag?: string;
  style?: "slide" | "collage" | "mix"; every?: number; labels?: string[]; words?: string[]; trans?: string;
  counter?: boolean; progress?: boolean; accent?: string; font?: string; introBeats?: number;
}> = (p) => {
  const th = useTheme();
  const ff = useFont(p.font || "Montserrat");
  const hand = ensureFont("Pacifico");
  const { now } = useT(p.t0);
  const { W, H, u, safeTop, safeB, vert } = useDims();
  const acc = p.accent ?? th.primary ?? "#FFD84A";
  const photos = p.photos?.length ? p.photos : [];
  // phách: tuyệt đối trên timeline; không có thì lưới đều theo bpm (mặc định 120)
  const beats = React.useMemo(() => {
    if (p.beats?.length) return p.beats.filter((b) => b >= p.t0 - 0.01 && b < p.t0 + p.dur).sort((a, b) => a - b);
    const step = 60 / (p.bpm ?? 120); const out: number[] = [];
    for (let t = p.t0; t < p.t0 + p.dur; t += step) out.push(t);
    return out;
  }, [JSON.stringify(p.beats), p.bpm, p.t0, p.dur]);
  const bi = beats.filter((b) => b <= now + 1e-6).length - 1; // phách vừa qua
  const beatAge = bi >= 0 ? now - beats[bi] : 99;
  const introN = p.title ? (p.introBeats ?? 4) : 0;
  const every = p.every ?? 1;
  const after = beats.slice(introN);
  const cuts = after.filter((_, i) => i % every === 0);
  const st = p.style ?? "slide";
  // mix: 60% đầu slideshow, phần còn lại collage
  const collageFrom = st === "collage" ? 0 : st === "mix" ? Math.max(2, Math.floor(cuts.length * 0.6)) : Infinity;
  const ci = cuts.filter((b) => b <= now + 1e-6).length - 1; // chỉ số cú cắt hiện tại
  const inIntro = introN > 0 && (ci < 0 || now < (after[0] ?? Infinity));
  const outFade = cl((p.t0 + p.dur - now) / 0.2);
  const photoAt = (i: number) => photos[((i % photos.length) + photos.length) % photos.length];
  const transOf = (i: number) => (p.trans && p.trans !== "mix" ? p.trans : TRANS[i % TRANS.length]);
  const kbStyle = (i: number, since: number, span: number): React.CSSProperties => {
    const k = cl(since / Math.max(0.3, span));
    const dir = i % 2 ? 1 : -1;
    const s = i % 2 ? 1.16 - 0.12 * k : 1.04 + 0.12 * k;
    return { transform: `scale(${s}) translate(${dir * 2 * k}%, ${-dir * 1.2 * k}%)` };
  };
  const fill: React.CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" };
  const words = (t: string, size: number, hlColor = acc) => parseHl(t).map((s, i) => <span key={i} style={{ color: s.hl ? hlColor : "white" }}>{s.t}</span>);
  const strokeTxt = (px: number): React.CSSProperties => ({ WebkitTextStroke: `${px}px rgba(0,0,0,0.85)`, paintOrder: "stroke fill", textShadow: `0 ${6 * u}px ${18 * u}px rgba(0,0,0,0.55)` });

  // ---------- INTRO 4 phách ----------
  if (inIntro) {
    const b = (k: number) => beats[k] ?? p.t0 + k * 0.5;
    const tl = (k: number) => now - b(k);
    const titleK = tl(Math.min(2, introN - 1));
    const slam = cl(titleK / 0.22);
    const flash = titleK >= 0 && titleK < 0.18 ? 1 - titleK / 0.18 : 0;
    const tagK = cl(tl(1) / 0.3), subK = cl(tl(Math.min(3, introN - 1)) / 0.35), bgK = now - p.t0;
    const size = Math.min(150 * u, (W - 200 * u) / Math.max(4, (p.title || "").length * 0.62));
    return (
      <AbsoluteFill style={{ opacity: outFade, background: "#000" }}>
        <AbsoluteFill style={{ overflow: "hidden", filter: "brightness(0.42) saturate(1.1)" }}>
          {photos[0] ? <Img src={src(photos[0])} style={{ ...fill, ...kbStyle(0, bgK, p.dur) }} /> : <div style={{ ...fill, background: "linear-gradient(160deg,#222,#000)" }} />}
        </AbsoluteFill>
        <div style={{ position: "absolute", left: 70 * u, right: 140 * u, top: vert ? H * 0.34 : H * 0.3, textAlign: "center", fontFamily: ff, fontWeight: 900 }}>
          {p.tag !== "" ? <div style={{ display: "inline-block", fontSize: 40 * u, letterSpacing: "0.18em", color: "#111", background: acc, padding: `${6 * u}px ${22 * u}px`, borderRadius: 8 * u, opacity: tagK, transform: `translateY(${(1 - easeOutCubic(tagK)) * 30 * u}px)` }}>{p.tag ?? "GIỚI THIỆU"}</div> : null}
          <div style={{ marginTop: 26 * u, fontSize: size, lineHeight: 1.18, textTransform: "uppercase", opacity: titleK >= 0 ? 1 : 0, transform: `scale(${1.6 - 0.6 * easeOutExpo(slam)})`, filter: `blur(${(1 - slam) * 16 * u}px)`, ...strokeTxt(size * 0.05) }}>{words(p.title || "", size)}</div>
          {p.sub ? <div style={{ marginTop: 22 * u, fontFamily: subFont(th.font), fontWeight: 700, fontSize: 48 * u, lineHeight: 1.35, color: "white", opacity: subK, transform: `translateY(${(1 - easeOutCubic(subK)) * 24 * u}px)`, textShadow: "0 4px 14px rgba(0,0,0,0.7)" }}>{p.sub}</div> : null}
        </div>
        <AbsoluteFill style={{ background: "white", opacity: flash * 0.85 }} />
      </AbsoluteFill>
    );
  }

  // ---------- COLLAGE polaroid ----------
  const cIdx = Math.max(0, ci);
  if (cIdx >= collageFrom) {
    const start = collageFrom === Infinity ? 0 : collageFrom;
    const shown = Math.min(5, cIdx - start + 1);
    const cardW = (vert ? 470 : 380) * u;
    // bố cục tất định: lệch trái/phải xen kẽ, xoay ±7°
    const slots = [[0.36, 0.33, -7], [0.62, 0.45, 6], [0.38, 0.6, 4], [0.6, 0.27, -4], [0.5, 0.5, -2]];
    const latest = photoAt(start + shown - 1);
    return (
      <AbsoluteFill style={{ opacity: outFade, background: "#111" }}>
        <AbsoluteFill style={{ overflow: "hidden", filter: "blur(30px) brightness(0.5)" }}><Img src={src(latest)} style={{ ...fill, transform: "scale(1.15)" }} /></AbsoluteFill>
        {Array.from({ length: shown }, (_, j) => {
          const t = now - cuts[start + j];
          const k = cl(t / 0.32);
          const [sx, sy, r] = slots[j % slots.length];
          const lab = p.labels?.[(start + j) % (p.labels?.length || 1)];
          return (
            <div key={j} style={{ position: "absolute", left: W * sx - cardW / 2, top: H * sy - cardW * 0.62, width: cardW, background: "#FAF7F0", padding: `${18 * u}px ${18 * u}px ${lab ? 90 * u : 54 * u}px`, boxShadow: `0 ${24 * u}px ${50 * u}px rgba(0,0,0,0.55)`,
              transform: `translateY(${(1 - easeOutCubic(k)) * -260 * u}px) rotate(${r + (1 - k) * 12}deg) scale(${1.25 - 0.25 * easeOutBack(k, 1.6)})`, opacity: cl(k * 4) }}>
              <div style={{ width: "100%", height: cardW * 0.92, overflow: "hidden", background: "#ddd" }}><Img src={src(photoAt(start + j))} style={{ width: "100%", height: "100%", objectFit: "cover" }} /></div>
              {lab ? <div style={{ position: "absolute", left: 0, right: 0, bottom: 16 * u, textAlign: "center", fontFamily: hand, fontSize: 46 * u, color: "#333", lineHeight: 1.3 }}>{lab}</div> : null}
            </div>
          );
        })}
        {beatAge < 0.12 ? <AbsoluteFill style={{ background: "white", opacity: (1 - beatAge / 0.12) * 0.25 }} /> : null}
      </AbsoluteFill>
    );
  }

  // ---------- SLIDESHOW theo phách ----------
  const since = now - (cuts[cIdx] ?? p.t0);
  const span = (cuts[cIdx + 1] ?? p.t0 + p.dur) - (cuts[cIdx] ?? p.t0);
  const tr = transOf(cIdx);
  const trK = cl(since / (tr === "slide" ? 0.22 : 0.18));
  const cur = photoAt(cIdx), prev = photoAt(cIdx - 1);
  let curStyle: React.CSSProperties = {}, prevEl: React.ReactNode = null, overlay: React.ReactNode = null;
  if (cIdx > 0 && trK < 1) {
    if (tr === "zoom") curStyle = { transform: `scale(${1.3 - 0.3 * easeOutCubic(trK)})`, filter: `blur(${(1 - trK) * 10 * u}px)` };
    if (tr === "slide") {
      curStyle = { transform: `translateX(${(1 - easeOutCubic(trK)) * 100}%)` };
      prevEl = <AbsoluteFill style={{ transform: `translateX(${-easeOutCubic(trK) * 35}%)`, filter: "brightness(0.7)" }}><Img src={src(prev)} style={fill} /></AbsoluteFill>;
    }
    if (tr === "flash") overlay = <AbsoluteFill style={{ background: "white", opacity: (1 - trK) * 0.9 }} />;
    if (tr === "glitch") {
      const j = (1 - trK) * 26 * u;
      overlay = (
        <>
          <AbsoluteFill style={{ mixBlendMode: "screen", opacity: 0.6, transform: `translateX(${j}px)`, filter: "sepia(1) hue-rotate(-50deg) saturate(6)" }}><Img src={src(cur)} style={fill} /></AbsoluteFill>
          <AbsoluteFill style={{ mixBlendMode: "screen", opacity: 0.6, transform: `translateX(${-j}px)`, filter: "sepia(1) hue-rotate(160deg) saturate(6)" }}><Img src={src(cur)} style={fill} /></AbsoluteFill>
        </>
      );
    }
  }
  const lab = p.labels?.[cIdx % (p.labels?.length || 1)];
  const labK = cl((since - 0.08) / 0.3);
  // chữ theo phách (beat_text, 1 từ to): từ thứ n hiện ở phách thứ n sau intro
  const wi = after.filter((b) => b <= now + 1e-6).length - 1;
  const word = p.words?.length && wi >= 0 && wi < p.words.length ? p.words[wi] : null;
  const wAge = wi >= 0 ? now - after[wi] : 0;
  const wsz = Math.min(170 * u, (W - 220 * u) / Math.max(3, (word || "").replace(/[*|]/g, "").length * 0.66));
  const total = cuts.length;
  return (
    <AbsoluteFill style={{ opacity: outFade, background: "#000", overflow: "hidden" }}>
      {prevEl}
      <AbsoluteFill style={curStyle}>
        <AbsoluteFill style={{ overflow: "hidden" }}><Img src={src(cur)} style={{ ...fill, ...kbStyle(cIdx, since, span) }} /></AbsoluteFill>
      </AbsoluteFill>
      {overlay}
      {/* tối nhẹ đáy để chữ đọc rõ */}
      <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0) 22%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.55) 100%)" }} />
      {p.progress !== false ? (
        <div style={{ position: "absolute", left: 40 * u, right: 40 * u, top: safeTop - 40 * u, display: "flex", gap: 8 * u }}>
          {Array.from({ length: Math.min(total, 12) }, (_, j) => (
            <div key={j} style={{ flex: 1, height: 7 * u, borderRadius: 4 * u, background: "rgba(255,255,255,0.35)", overflow: "hidden" }}>
              <div style={{ height: "100%", width: `${j < cIdx ? 100 : j === cIdx ? cl(since / span) * 100 : 0}%`, background: "white" }} />
            </div>
          ))}
        </div>
      ) : null}
      {p.counter !== false ? (
        <div style={{ position: "absolute", right: 150 * u, top: safeTop + 10 * u, fontFamily: ff, fontWeight: 900, fontSize: 44 * u, color: "white", ...strokeTxt(3 * u) }}>
          <span style={{ color: acc }}>{String((cIdx % Math.max(1, p.photos.length)) + 1).padStart(2, "0")}</span> / {String(Math.max(1, p.photos.length)).padStart(2, "0")}
        </div>
      ) : null}
      {lab ? (
        <div style={{ position: "absolute", left: 60 * u, bottom: safeB + 40 * u, fontFamily: ff, fontWeight: 900, fontSize: 70 * u, lineHeight: 1.25, color: "white", textTransform: "uppercase", opacity: labK, transform: `translateX(${(1 - easeOutCubic(labK)) * -40 * u}px)`, ...strokeTxt(4 * u) }}>
          {lab}
          <div style={{ height: 10 * u, marginTop: 6 * u, width: `${easeOutCubic(cl((since - 0.15) / 0.35)) * 100}%`, background: acc, borderRadius: 5 * u }} />
        </div>
      ) : null}
      {word ? (
        <div style={{ position: "absolute", left: 60 * u, right: 140 * u, top: H * 0.4, textAlign: "center", fontFamily: ff, fontWeight: 900, fontSize: wsz, lineHeight: 1.2, textTransform: "uppercase",
          transform: `scale(${1.25 - 0.25 * easeOutBack(cl(wAge / 0.2), 2)})`, ...strokeTxt(wsz * 0.05) }}>{words(word, wsz)}</div>
      ) : null}
      {beatAge < 0.1 && tr !== "flash" ? <AbsoluteFill style={{ background: "white", opacity: (1 - beatAge / 0.1) * 0.12 }} /> : null}
    </AbsoluteFill>
  );
};
// font chữ phụ (Be Vietnam Pro theo theme) — gọi ngoài hook để không đổi thứ tự hook giữa các nhánh
const subFont = (f?: string) => ensureFont(f);
