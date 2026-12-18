import React from "react";
import { cssGrade } from "./color-grade.mjs";
import {
  AbsoluteFill, OffthreadVideo, Img, Audio, useCurrentFrame, useVideoConfig,
  interpolate, spring, Easing,
} from "remotion";
import { useTheme, useFont, src, isVideo, stroke, shadowBox, FacesCtx, facesIn, faceShift } from "./lib";

// ---------- tiện ích chung ----------
type Base = { t0: number; dur: number }; // giây bắt đầu (tuyệt đối) & độ dài của layer

/** Hiệu ứng vào/ra dùng chung cho mọi khối chữ/hình phủ lên */
export const Anim: React.FC<{ anim?: string; dur: number; origin?: string; children: React.ReactNode; style?: React.CSSProperties }> = ({ anim = "pop", dur, origin = "center", children, style }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const end = Math.round(dur * fps);
  const s = spring({ frame, fps, config: { damping: 13, stiffness: 210 } });
  const out = interpolate(frame, [end - 5, end], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  let transform = "";
  let opacity = out;
  if (anim === "pop") { transform = `scale(${0.5 + 0.5 * s})`; opacity *= Math.min(1, s * 1.6); }
  else if (anim === "slide") { transform = `translateX(${(1 - s) * -300}px)`; opacity *= Math.min(1, s * 1.6); }
  else if (anim === "up") { transform = `translateY(${(1 - s) * 200}px)`; opacity *= Math.min(1, s * 1.6); }
  else if (anim === "fade") { opacity *= interpolate(frame, [0, 8], [0, 1], { extrapolateRight: "clamp" }); }
  return <div style={{ transform, transformOrigin: origin, opacity, ...style }}>{children}</div>;
};

const pos = (top?: number, left?: number, align: string = "center"): React.CSSProperties => {
  const st: React.CSSProperties = { position: "absolute", top: top ?? 200 };
  if (align === "left") st.left = left ?? 56;
  else if (align === "right") st.right = left ?? 56;
  else { st.left = 0; st.right = 0; st.display = "flex"; st.justifyContent = "center"; }
  return st;
};

// Bộ lọc màu có sẵn (CSS filter) — dùng cho video & ảnh
export const LOOKS: Record<string, string> = {
  none: "", warm: "sepia(0.18) saturate(1.25) contrast(1.05) brightness(1.03)", cool: "saturate(1.05) hue-rotate(-8deg) contrast(1.05) brightness(1.02)",
  vivid: "saturate(1.45) contrast(1.12)", bw: "grayscale(1) contrast(1.15)", vintage: "sepia(0.45) saturate(0.85) contrast(0.95) brightness(1.05)",
  cinema: "contrast(1.18) saturate(0.9) brightness(0.95)", bright: "brightness(1.06) contrast(1.03) saturate(1.1)", dim: "brightness(0.85) contrast(1.1)",
};
// độ mạnh bộ lọc (Studio "lookAmt" 0–1): kéo từng hàm CSS về giá trị trung tính theo tỉ lệ
const scaleLook = (css: string, a = 1) => (a >= 1 ? css : css.replace(/([a-z-]+)\(([-\d.]+)(deg)?\)/g, (_m, fn, v, deg) => {
  const id = ["sepia", "grayscale", "hue-rotate", "blur", "invert"].includes(fn) ? 0 : 1; return `${fn}(${id + (Number(v) - id) * Math.max(0, a)}${deg ?? ""})`; }));
export const filterOf = (p: any) => {
  const grade=cssGrade(p.__colorGrade);
  return [grade || scaleLook(LOOKS[p.look || "none"] || "", p.lookAmt ?? 1), !grade && p.brightness != null ? `brightness(${p.brightness})` : "", !grade && p.contrast != null ? `contrast(${p.contrast})` : "", !grade && p.saturate != null ? `saturate(${p.saturate})` : "", p.blur ? `blur(${p.blur}px)` : ""].filter(Boolean).join(" ") || undefined;
};
export const Vignette: React.FC<{ strength?: number }> = ({ strength = 0.55 }) => <AbsoluteFill style={{ pointerEvents: "none", background: `radial-gradient(ellipse at center, rgba(0,0,0,0) 45%, rgba(0,0,0,${strength}) 100%)` }} />;

// ---------- 1. VIDEO ----------
// base + ease: cú nhấn (punch) đẩy mượt từ khung nền lên "scale" trong ease giây rồi mượt về lại — không giật
export type Zoom = { from: number; to: number; scale: number; scaleEnd?: number; x?: number; y?: number; base?: number; ease?: number };
export const VideoBlock: React.FC<Base & { src: string; start?: number; muted?: boolean; volume?: number; zooms?: Zoom[]; shakes?: number[]; fit?: string; look?: string; brightness?: number; contrast?: number; saturate?: number; blur?: number; vignette?: number; speed?: number }> = (p) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const now = p.t0 + frame / fps;
  const z = (p.zooms ?? []).find((z) => now >= z.from && now < z.to);
  let scale = 1, ox = 0.5, oy = 0.5;
  if (z) {
    const k = interpolate(now, [z.from, z.to], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
    scale = z.scale + ((z.scaleEnd ?? z.scale) - z.scale) * k;
    if (z.ease && z.base != null) {
      const e = Math.min(1, (now - z.from) / z.ease, (z.to - now) / z.ease);
      const sm = e <= 0 ? 0 : e >= 1 ? 1 : e * e * (3 - 2 * e); // smoothstep
      scale = z.base + (scale - z.base) * sm;
    }
    ox = z.x ?? 0.5; oy = z.y ?? 0.5;
  }
  let shake = 0;
  for (const s of p.shakes ?? []) {
    const d = now - s;
    if (d >= 0 && d < 0.27) shake = Math.sin(frame * 2.7) * 12 * (1 - d / 0.27);
  }
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <AbsoluteFill style={{ transform: `translate(${shake}px,${shake * 0.6}px) scale(${scale})`, transformOrigin: `${ox * 100}% ${oy * 100}%` }}>
        <OffthreadVideo src={src(p.src)} startFrom={Math.round((p.start ?? 0) * fps)} muted={p.muted} volume={p.volume ?? 1} playbackRate={p.speed ?? 1}
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: (p.fit as any) ?? "cover", filter: filterOf(p) }} />
      </AbsoluteFill>
      {p.vignette && !cssGrade((p as any).__colorGrade) ? <Vignette strength={p.vignette} /> : null}
    </AbsoluteFill>
  );
};

// ---------- 2. ẢNH / VIDEO PHỤ ----------
export const ImageBlock: React.FC<Base & { src: string; x?: number; y?: number; w?: number; h?: number; full?: boolean; fit?: string; kenburns?: boolean; radius?: number; border?: boolean; anim?: string; start?: number; muted?: boolean; look?: string; crop?: [number, number, number, number]; posX?: number; posY?: number }> = (p) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const kb = p.kenburns ? interpolate(frame, [0, p.dur * fps], [1, 1.12]) : 1;
  const box: React.CSSProperties = p.full
    ? { position: "absolute", left: 0, top: 0, width, height }
    : { position: "absolute", left: p.x ?? 140, top: p.y ?? 400, width: p.w ?? 800, height: p.h ?? 800 };
  // crop = [trái, trên, phải, dưới] tỉ lệ 0–1 bị cắt bỏ; posX/posY = điểm giữ khi phủ kín (0–1)
  const [cl, ct, cr, cb] = p.crop ?? [0, 0, 0, 0];
  const mstyle: React.CSSProperties = { width: "100%", height: "100%", objectFit: (p.fit as any) ?? "cover", objectPosition: `${(p.posX ?? 0.5) * 100}% ${(p.posY ?? 0.5) * 100}%`, filter: filterOf(p),
    ...(p.crop ? { width: `${100 / (1 - cl - cr)}%`, height: `${100 / (1 - ct - cb)}%`, marginLeft: `${(-cl / (1 - cl - cr)) * 100}%`, marginTop: `${(-ct / (1 - ct - cb)) * 100}%`, objectFit: "fill" as const } : {}) };
  const media = isVideo(p.src)
    ? <OffthreadVideo src={src(p.src)} startFrom={Math.round((p.start ?? 0) * fps)} muted={p.muted ?? true} style={mstyle} />
    : <Img src={src(p.src)} style={mstyle} />;
  return (
    <AbsoluteFill>
      <div style={box}>
        <Anim anim={p.full ? "fade" : p.anim ?? "pop"} dur={p.dur} style={{ width: "100%", height: "100%" }}>
          <div style={{ width: "100%", height: "100%", overflow: "hidden", borderRadius: p.full ? 0 : p.radius ?? 28, border: p.border === false || p.full ? "none" : "6px solid white", boxShadow: p.full ? "none" : "0 18px 40px rgba(0,0,0,0.45)" }}>
            <div style={{ width: "100%", height: "100%", transform: `scale(${kb})` }}>{media}</div>
          </div>
        </Anim>
      </div>
    </AbsoluteFill>
  );
};

// ---------- 3. HOOK ----------
export const HookBlock: React.FC<Base & { line1?: string; line2?: string; delay2?: number; top?: number; size?: number; broll?: { src: string; start: number; scale?: number; x?: number; y?: number }; dim?: boolean }> = (p) => {
  const th = useTheme();
  const ff = useFont((p as any).font);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const a = spring({ frame, fps, config: { damping: 11, stiffness: 180 } });
  // delay2: dòng 2 hiện đúng lúc giọng nói tới (giây, tính từ lúc hook hiện)
  const d2 = p.delay2 != null ? Math.round(p.delay2 * fps) : 6;
  const b = spring({ frame: frame - d2, fps, config: { damping: 10, stiffness: 170 } });
  const size = p.size ?? 96;
  const z = p.broll ? interpolate(frame, [0, p.dur * fps], [p.broll.scale ?? 1.5, (p.broll.scale ?? 1.5) * 1.1]) : 1;
  return (
    <AbsoluteFill>
      {p.broll && (
        <AbsoluteFill style={{ transform: `scale(${z})`, transformOrigin: `${(p.broll.x ?? 0.5) * 100}% ${(p.broll.y ?? 0.5) * 100}%` }}>
          <OffthreadVideo src={src(p.broll.src)} startFrom={Math.round(p.broll.start * fps)} muted style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", filter: filterOf(p) }} />
        </AbsoluteFill>
      )}
      {p.dim !== false && <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0) 40%)" }} />}
      <div style={{ position: "absolute", top: p.top ?? 210, left: 40, right: 40, textAlign: "center", fontFamily: ff, fontWeight: 900 }}>
        {p.line1 ? <div style={{ fontSize: size * 0.92, color: th.text, transform: `scale(${a})`, textShadow: "0 6px 0 #000, 0 0 24px rgba(0,0,0,0.6)", lineHeight: 1.15 }}>{p.line1}</div> : null}
        {p.line2 ? (
          <div style={{ display: "inline-block", marginTop: 16, fontSize: size, lineHeight: 1.15, color: th.dark, background: th.primary, padding: "8px 30px", borderRadius: 22, transform: `scale(${b}) rotate(-2deg)`, boxShadow: shadowBox }}>{p.line2}</div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

// ---------- 4. PHỤ ĐỀ KARAOKE ----------
export type Word = { w: string; s: number; e: number; k?: boolean };
export const CaptionsBlock: React.FC<Base & { words: Word[]; pages?: number[]; wordsPerPage?: number; top?: number; size?: number; uppercase?: boolean; style?: string; color?: string; activeColor?: string; hide?: [number, number][] }> = (p) => {
  const th = useTheme();
  const ff = useFont((p as any).font);
  const fc = React.useContext(FacesCtx);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const now = p.t0 + frame / fps;
  const pages = React.useMemo(() => {
    const out: Word[][] = [];
    let i = 0;
    const sizes = p.pages ?? [];
    let pi = 0;
    while (i < p.words.length) {
      const n = sizes[pi++] ?? p.wordsPerPage ?? 3;
      out.push(p.words.slice(i, i + n));
      i += n;
    }
    return out;
  }, [p.words, p.pages, p.wordsPerPage]);
  // hide: các khoảng (giây) đang có khối chữ lớn (tên món, thẻ chữ, CTA) -> ẩn phụ đề cho khỏi chồng chữ
  if ((p.hide ?? []).some(([a, b]) => now >= a && now < b)) return null;
  const idx = pages.findIndex((pg, i) => now >= pg[0].s - 0.05 && now < (pages[i + 1]?.[0].s ?? pg[pg.length - 1].e + 0.6) - 0.05);
  if (idx < 0) return null;
  const page = pages[idx];
  const pf = Math.round((page[0].s - 0.05 - p.t0) * fps);
  const pop = spring({ frame: frame - pf, fps, config: { damping: 14, stiffness: 260 }, durationInFrames: 6 });
  const size = p.size ?? 86;
  // né mặt: tính cho cả trang (vị trí đứng yên suốt trang, không nhảy)
  const baseTop = (p.top ?? 1130) + (th.captionShift ?? 0);
  const pageEnd = pages[idx + 1]?.[0].s ?? page[page.length - 1].e + 0.6;
  // 10/11/2026: phụ đề rộng tối đa 800px, chừa 140px mỗi bên (vùng an toàn Reels/TikTok — kiem-template: story/tintuc lấn cột nút like)
  const est = Math.min(780, page.map((w) => w.w).join(" ").length * size * 0.66 + page.length * size * 0.6);
  const lines = Math.ceil(est / 780);
  const boxH = lines * size * 1.25 + 16;
  const top = baseTop + (th.avoidFaces !== false && (p as any).avoidFaces !== false ? faceShift(facesIn(fc, page[0].s, pageEnd), 540 - est / 2, 540 + est / 2, baseTop, boxH) : 0);
  const st = p.style ?? "karaoke";
  if (st === "word") {
    // từng chữ một, to giữa màn
    const w = page.find((x) => now >= x.s - 0.03 && now < x.e + 0.02) ?? page.find((x) => x.s > now) ?? page[page.length - 1];
    const wf = Math.round((w.s - p.t0) * fps);
    const ps = spring({ frame: frame - wf, fps, config: { damping: 12, stiffness: 300 }, durationInFrames: 6 });
    return (
      <div style={{ position: "absolute", top, left: 40, right: 40, textAlign: "center", fontFamily: ff, fontWeight: 900, fontSize: size * 1.35, lineHeight: 1.1 }}>
        <span style={{ display: "inline-block", transform: `scale(${0.7 + 0.3 * ps})`, color: w.k ? th.accent : (p.color ?? th.text), ...stroke(size * 0.18), textShadow: "0 8px 14px rgba(0,0,0,0.5)" }}>{p.uppercase === false ? w.w : w.w.toUpperCase()}</span>
      </div>
    );
  }
  if (EXTRA_CAPTION_STYLES.includes(st)) return <CaptionsExtra st={st} page={page} now={now} top={top} size={size} ff={ff} pop={pop} t0={p.t0} uppercase={p.uppercase} color={p.color} activeColor={p.activeColor} />;
  return (
    <div style={{ position: "absolute", top, left: 150, right: 150, textAlign: "center", fontFamily: ff, fontWeight: 900, fontSize: size, lineHeight: 1.2, transform: `scale(${0.85 + 0.15 * pop})` }}>
      {st === "box" ? <div style={{ position: "absolute", inset: "-6px 20px", background: "rgba(0,0,0,0.62)", borderRadius: 22, zIndex: -1 }} /> : null}
      {page.map((w, i) => {
        const active = now >= w.s - 0.03 && now < w.e + 0.02;
        const hot = active && w.k;
        const txt = p.uppercase === false ? w.w : w.w.toUpperCase();
        return (
          <span key={i} style={{
            display: "inline-block", margin: `6px ${size * 0.3}px`, padding: hot ? "0 14px" : 0, borderRadius: 14,
            background: hot ? th.accent : "transparent",
            color: active && !w.k ? (p.activeColor ?? th.primary) : (st === "minimal" && !active ? "rgba(255,255,255,0.85)" : (p.color ?? th.text)),
            transform: `scale(${active ? 1.1 : 1}) rotate(${hot ? -2 : 0}deg)`,
            ...(hot || st === "box" || st === "minimal" ? {} : stroke(size * 0.14)),
            textShadow: hot ? "0 6px 0 rgba(0,0,0,0.45)" : "0 8px 12px rgba(0,0,0,0.55)",
            boxShadow: hot ? shadowBox : "none",
          }}>{txt}</span>
        );
      })}
    </div>
  );
};

// Kiểu phụ đề bổ sung: neon (chữ phát sáng) · pop (chữ bật lần lượt theo lời) · bar (thanh màu sau chữ đang đọc)
// · gradient (chữ đổ màu) · typewriter (gõ từng ký tự theo lời) · podcast (2 dòng chữ thường, chữ chưa đọc mờ)
export const EXTRA_CAPTION_STYLES = ["neon", "pop", "bar", "gradient", "typewriter", "podcast"];
const CaptionsExtra: React.FC<{ st: string; page: Word[]; now: number; top: number; size: number; ff: string; pop: number; t0: number; uppercase?: boolean; color?: string; activeColor?: string }> = (p) => {
  const th = useTheme();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { page, now, size } = p;
  const up = (w: string) => (p.uppercase === false ? w : w.toUpperCase());
  const isOn = (w: Word) => now >= w.s - 0.03 && now < w.e + 0.02;
  const said = (w: Word) => now >= w.s - 0.03;
  const box: React.CSSProperties = { position: "absolute", top: p.top, left: 150, right: 150, textAlign: "center", fontFamily: p.ff, fontWeight: 900, fontSize: size, lineHeight: 1.2 };
  const gap = `6px ${size * 0.3}px`;
  if (p.st === "typewriter") {
    const txt = page.map((w) => {
      const u = up(w.w);
      if (now >= w.e) return u;
      if (now < w.s - 0.03) return "";
      const ch = Array.from(u.normalize("NFC"));
      return ch.slice(0, Math.max(1, Math.ceil((ch.length * (now - w.s)) / Math.max(0.05, w.e - w.s)))).join("");
    }).filter(Boolean).join(" ");
    const blink = Math.floor(frame / (fps * 0.4)) % 2 === 0;
    return (
      <div style={{ ...box, left: 60, right: 60, fontWeight: 800 }}>
        <span style={{ display: "inline-block", background: "rgba(10,10,10,0.75)", color: p.color ?? "white", padding: "8px 26px", borderRadius: 18, lineHeight: 1.25 }}>
          {txt}<span style={{ display: "inline-block", width: size * 0.08, height: size * 0.95, marginLeft: 6, verticalAlign: "-0.12em", background: p.activeColor ?? th.primary, opacity: blink ? 1 : 0.2 }} />
        </span>
      </div>
    );
  }
  if (p.st === "podcast") {
    return (
      <div style={{ ...box, left: 70, right: 70, fontWeight: 800, lineHeight: 1.45, transform: `translateY(${(1 - p.pop) * 14}px)`, opacity: Math.min(1, p.pop * 1.4) }}>
        <span style={{ background: "rgba(10,10,10,0.62)", padding: "6px 18px", borderRadius: 14, boxDecorationBreak: "clone", WebkitBoxDecorationBreak: "clone" }}>
          {page.map((w, i) => (
            <React.Fragment key={i}>
              <span style={{ color: said(w) ? (w.k ? th.accent : p.color ?? "white") : "rgba(255,255,255,0.42)", borderBottom: `${Math.max(4, size * 0.07)}px solid ${isOn(w) ? p.activeColor ?? th.primary : "transparent"}` }}>{up(w.w)}</span>
              {i < page.length - 1 ? " " : ""}
            </React.Fragment>
          ))}
        </span>
      </div>
    );
  }
  return (
    <div style={{ ...box, transform: p.st === "pop" ? undefined : `scale(${0.85 + 0.15 * p.pop})` }}>
      {page.map((w, i) => {
        const on = isOn(w);
        const txt = up(w.w);
        let st: React.CSSProperties = { display: "inline-block", margin: gap };
        if (p.st === "neon") {
          const g = w.k ? th.accent : on ? p.activeColor ?? th.primary : th.primary;
          st = { ...st, color: on || w.k ? "white" : p.color ?? "#FFFDF0", transform: `scale(${on ? 1.12 : 1})`,
            textShadow: `0 0 ${size * 0.06}px #fff, 0 0 ${size * 0.16}px ${g}, 0 0 ${size * 0.34}px ${g}, 0 0 ${size * (on ? 0.6 : 0.45)}px ${g}, 0 6px 10px rgba(0,0,0,0.6)` };
        } else if (p.st === "pop") {
          const f0 = Math.round((w.s - 0.03 - p.t0) * fps);
          const s = spring({ frame: frame - f0, fps, config: { damping: 8, stiffness: 320 }, durationInFrames: 12 });
          if (frame < f0) return <span key={i} style={{ ...st, visibility: "hidden" }}>{txt}</span>;
          st = { ...st, color: w.k ? th.accent : on ? p.activeColor ?? th.primary : p.color ?? th.text, transform: `scale(${0.8 + 0.2 * s}) rotate(${(i % 2 ? 1 : -1) * (on ? 3 : 0)}deg) translateY(${(1 - s) * 14}px)` /* 06/11/2026: bắt đầu 0.4 → chữ cuối cụm chỉ kịp hiện tí hon (review MF-0011, MF-0018) */, ...stroke(size * 0.14), textShadow: "0 8px 12px rgba(0,0,0,0.55)" };
        } else if (p.st === "bar") {
          st = { ...st, margin: `6px ${size * 0.12}px`, padding: `0 ${size * 0.18}px`, borderRadius: size * 0.16, background: on ? (w.k ? th.accent : p.activeColor ?? th.primary) : "transparent", color: on ? (w.k ? "white" : th.dark) : p.color ?? th.text,
            transform: `scale(${on ? 1.06 : 1})`, textShadow: on ? "none" : "0 4px 0 rgba(0,0,0,0.8), 0 0 14px rgba(0,0,0,0.6)", boxShadow: on ? shadowBox : "none" };
        } else {
          // gradient
          const a = on ? "#FFFFFF" : th.primary, b = w.k ? th.accent : on ? p.activeColor ?? th.primary : th.accent;
          st = { ...st, backgroundImage: `linear-gradient(180deg, ${a} 15%, ${b} 95%)`, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent",
            transform: `scale(${on ? 1.14 : 1})`, filter: `drop-shadow(0 ${size * 0.06}px 0 rgba(0,0,0,0.85)) drop-shadow(0 0 ${size * 0.08}px rgba(0,0,0,0.6))` };
        }
        return <span key={i} style={st}>{txt}</span>;
      })}
    </div>
  );
};

// ---------- 5. THẺ CHỮ (chip) ----------
export const ChipBlock: React.FC<Base & { text: string; top?: number; left?: number; align?: string; bg?: string; color?: string; size?: number; anim?: string }> = (p) => {
  const th = useTheme();
  const ff = useFont((p as any).font);
  return (
    <div style={pos(p.top ?? 150, p.left, p.align ?? "left")}>
      <Anim anim={p.anim ?? "slide"} dur={p.dur} origin="left center">
        <div style={{ fontFamily: ff, fontWeight: 900, fontSize: p.size ?? 58, color: p.color ?? th.dark, background: p.bg ?? "white", padding: "10px 28px", borderRadius: 18, boxShadow: shadowBox, whiteSpace: "nowrap" }}>{p.text}</div>
      </Anim>
    </div>
  );
};

// ---------- 6. BANNER nhấn mạnh ----------
export const BannerBlock: React.FC<Base & { text: string; top?: number; bg?: string; color?: string; size?: number; rotate?: number }> = (p) => {
  const th = useTheme();
  const ff = useFont((p as any).font);
  return (
    <div style={pos(p.top ?? 150)}>
      <Anim anim="pop" dur={p.dur}>
        <div style={{ fontFamily: ff, fontWeight: 900, fontSize: p.size ?? 74, whiteSpace: "nowrap", color: p.color ?? "white", background: p.bg ?? th.accent, padding: "8px 34px", borderRadius: 20, transform: `rotate(${p.rotate ?? -3}deg)`, boxShadow: shadowBox }}>{p.text}</div>
      </Anim>
    </div>
  );
};

// ---------- 7. TIÊU ĐỀ / CHƯƠNG ----------
export const TitleBlock: React.FC<Base & { text: string; sub?: string; top?: number; size?: number }> = (p) => {
  const th = useTheme();
  const ff = useFont((p as any).font);
  return (
    <div style={{ position: "absolute", top: p.top ?? 260, left: 50, right: 50, textAlign: "center" }}>
      <Anim anim="up" dur={p.dur}>
        <div style={{ display: "inline-block", fontFamily: ff, fontWeight: 900, fontSize: p.size ?? 84, lineHeight: 1.15, color: th.dark, background: th.primary, padding: "14px 34px", borderRadius: 24, boxShadow: shadowBox }}>{p.text}</div>
        {p.sub ? <div style={{ marginTop: 18, fontFamily: ff, fontWeight: 800, fontSize: (p.size ?? 84) * 0.55, color: th.text, ...stroke(10) }}>{p.sub}</div> : null}
      </Anim>
    </div>
  );
};

// ---------- 8. DANH SÁCH BƯỚC ----------
export const StepsBlock: React.FC<Base & { title?: string; items: (string | { text: string; at: number })[]; top?: number; size?: number; stagger?: number }> = (p) => {
  const th = useTheme();
  const ff = useFont((p as any).font);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const size = p.size ?? 54;
  return (
    <div style={{ position: "absolute", top: p.top ?? 180, left: 56, right: 56 }}>
      <Anim anim="fade" dur={p.dur}>
        <div style={{ background: "rgba(0,0,0,0.62)", borderRadius: 28, padding: "26px 32px", fontFamily: ff }}>
          {p.title ? <div style={{ fontWeight: 900, fontSize: size * 1.1, color: th.primary, marginBottom: 12 }}>{p.title}</div> : null}
          {p.items.map((it, i) => {
            const text = typeof it === "string" ? it : it.text;
            const at = typeof it === "string" ? i * (p.stagger ?? 0.6) : it.at - p.t0;
            const s = spring({ frame: frame - Math.round(at * fps), fps, config: { damping: 13 } });
            if (frame < at * fps) return null;
            return (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 18, fontWeight: 800, fontSize: size, color: "white", margin: "10px 0", transform: `translateX(${(1 - s) * -80}px)`, opacity: s }}>
                <span style={{ minWidth: size * 1.3, height: size * 1.3, borderRadius: 999, background: th.primary, color: th.dark, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: size * 0.8 }}>{i + 1}</span>
                <span>{text}</span>
              </div>
            );
          })}
        </div>
      </Anim>
    </div>
  );
};

// ---------- 9. THẺ SẢN PHẨM ----------
export const ProductBlock: React.FC<Base & { image?: string; name: string; price?: string; oldPrice?: string; badge?: string; desc?: string; top?: number }> = (p) => {
  const th = useTheme();
  const ff = useFont((p as any).font);
  return (
    <div style={{ position: "absolute", top: p.top ?? 980, left: 50, right: 50 }}>
      <Anim anim="up" dur={p.dur}>
        <div style={{ display: "flex", gap: 28, alignItems: "center", background: "white", borderRadius: 32, padding: 24, boxShadow: "0 20px 50px rgba(0,0,0,0.5)", fontFamily: ff, position: "relative" }}>
          {p.image ? <Img src={src(p.image)} style={{ width: 260, height: 260, objectFit: "cover", filter: filterOf(p), borderRadius: 22 }} /> : null}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 900, fontSize: 52, lineHeight: 1.15, color: th.dark }}>{p.name}</div>
            {p.oldPrice ? <div style={{ fontWeight: 700, fontSize: 40, color: "#888", textDecoration: "line-through", marginTop: 8 }}>{p.oldPrice}</div> : null}
            {p.price ? <div style={{ fontWeight: 900, fontSize: 76, color: th.accent, lineHeight: 1.1 }}>{p.price}</div> : null}
            {p.desc ? <div style={{ fontWeight: 700, fontSize: 34, color: "#444", marginTop: 6 }}>{p.desc}</div> : null}
          </div>
          {p.badge ? <div style={{ position: "absolute", top: -34, right: 24, background: th.accent, color: "white", fontWeight: 900, fontSize: 44, padding: "6px 22px", borderRadius: 16, transform: "rotate(4deg)", boxShadow: shadowBox }}>{p.badge}</div> : null}
        </div>
      </Anim>
    </div>
  );
};

// ---------- 10. TRƯỚC / SAU ----------
export const BeforeAfterBlock: React.FC<Base & { before: string; after: string; labels?: [string, string]; mode?: string; wipeAt?: number }> = (p) => {
  const th = useTheme();
  const ff = useFont((p as any).font);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const media = (s: string) => isVideo(s)
    ? <OffthreadVideo src={src(s)} muted style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", filter: filterOf(p) }} />
    : <Img src={src(s)} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", filter: filterOf(p) }} />;
  const [l1, l2] = p.labels ?? ["TRƯỚC", "SAU"];
  const tag = (t: string, bg: string): React.ReactNode => <div style={{ position: "absolute", top: 40, left: 40, fontFamily: ff, fontWeight: 900, fontSize: 64, color: "white", background: bg, padding: "6px 26px", borderRadius: 16, boxShadow: shadowBox }}>{t}</div>;
  if (p.mode === "wipe") {
    const at = (p.wipeAt ?? p.dur / 2) * fps;
    const k = interpolate(frame, [at - 8, at + 8], [0, 100], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.inOut(Easing.cubic) });
    return (
      <AbsoluteFill>
        <AbsoluteFill>{media(p.before)}{tag(l1, "#555")}</AbsoluteFill>
        <AbsoluteFill style={{ clipPath: `inset(0 ${100 - k}% 0 0)` }}>{media(p.after)}{tag(l2, th.accent)}</AbsoluteFill>
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill>
      <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: "50%", overflow: "hidden" }}>{media(p.before)}{tag(l1, "#555")}</div>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: "50%", overflow: "hidden" }}>{media(p.after)}{tag(l2, th.accent)}</div>
      <div style={{ position: "absolute", left: 0, right: 0, top: "50%", height: 10, marginTop: -5, background: "white" }} />
    </AbsoluteFill>
  );
};

// ---------- 11. CTA (thả tim / lưu / theo dõi / chia sẻ / mua) ----------
export const CtaBlock: React.FC<Base & { items: { icon: string; label: string; at: number }[]; top?: number; left?: number; gap?: number }> = (p) => {
  const th = useTheme();
  const ff = useFont((p as any).font);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <>
      {p.items.map((it, i) => {
        const st = Math.round((it.at - p.t0) * fps);
        if (frame < st) return null;
        const s = spring({ frame: frame - st, fps, config: { damping: 9, stiffness: 220 } });
        const bump = 1 + 0.12 * Math.max(0, 1 - (frame - st) / 10);
        return (
          <div key={i} style={{ position: "absolute", left: p.left ?? 44, top: (p.top ?? 560) + i * (p.gap ?? 140), display: "flex", alignItems: "center", gap: 16, transform: `scale(${s * bump})`, transformOrigin: "left center" }}>
            <div style={{ width: 112, height: 112, borderRadius: 56, background: "rgba(255,255,255,0.95)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 60, boxShadow: "0 8px 20px rgba(0,0,0,0.4)" }}>{it.icon}</div>
            <div style={{ fontFamily: ff, fontWeight: 900, fontSize: 46, color: "white", ...stroke(10) }}>{it.label}</div>
          </div>
        );
      })}
    </>
  );
};

// ---------- 12. TEXT tự do ----------
export const TextBlock: React.FC<Base & { text: string; x?: number; y?: number; w?: number; size?: number; color?: string; bg?: string; align?: string; weight?: number; anim?: string }> = (p) => {
  const th = useTheme();
  const ff = useFont((p as any).font);
  return (
    <div style={{ position: "absolute", left: p.x ?? 60, top: p.y ?? 300, width: p.w ?? 960, textAlign: (p.align as any) ?? "center" }}>
      <Anim anim={p.anim ?? "pop"} dur={p.dur}>
        <span style={{ display: "inline-block", whiteSpace: "pre-line", fontFamily: ff, fontWeight: p.weight ?? 900, fontSize: p.size ?? 72, lineHeight: 1.2, color: p.color ?? th.text, background: p.bg ?? "transparent", padding: p.bg ? "8px 26px" : 0, borderRadius: 18, ...(p.bg ? {} : stroke(12)) }}>{p.text}</span>
      </Anim>
    </div>
  );
};

// ---------- 13. SỐ CHẠY ----------
export const CounterBlock: React.FC<Base & { startValue?: number; value: number; prefix?: string; suffix?: string; label?: string; top?: number; size?: number; run?: number }> = (p) => {
  const th = useTheme();
  const ff = useFont((p as any).font);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const v = interpolate(frame, [0, (p.run ?? 1.2) * fps], [p.startValue ?? 0, p.value], { extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) });
  const n = Math.round(v).toLocaleString("vi-VN");
  return (
    <div style={{ position: "absolute", top: p.top ?? 400, left: 0, right: 0, textAlign: "center", fontFamily: ff }}>
      <Anim anim="pop" dur={p.dur}>
        <div style={{ fontWeight: 900, fontSize: p.size ?? 160, color: th.primary, ...stroke(16), lineHeight: 1 }}>{p.prefix ?? ""}{n}{p.suffix ?? ""}</div>
        {p.label ? <div style={{ fontWeight: 800, fontSize: (p.size ?? 160) * 0.32, color: "white", ...stroke(10), marginTop: 10 }}>{p.label}</div> : null}
      </Anim>
    </div>
  );
};

// ---------- 14. BIỂU ĐỒ CỘT ----------
export const BarsBlock: React.FC<Base & { title?: string; items: { label: string; value: number; text?: string }[]; top?: number; unit?: string }> = (p) => {
  const th = useTheme();
  const ff = useFont((p as any).font);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const max = Math.max(...p.items.map((i) => i.value), 1);
  return (
    <div style={{ position: "absolute", top: p.top ?? 300, left: 56, right: 56 }}>
      <Anim anim="fade" dur={p.dur}>
        <div style={{ background: "rgba(0,0,0,0.65)", borderRadius: 28, padding: 30, fontFamily: ff }}>
          {p.title ? <div style={{ fontWeight: 900, fontSize: 58, color: th.primary, marginBottom: 18 }}>{p.title}</div> : null}
          {p.items.map((it, i) => {
            const k = interpolate(frame, [i * 5, i * 5 + fps * 0.8], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) });
            return (
              <div key={i} style={{ margin: "14px 0" }}>
                <div style={{ display: "flex", justifyContent: "space-between", color: "white", fontWeight: 800, fontSize: 40 }}>
                  <span>{it.label}</span><span>{it.text ?? `${Math.round(it.value * k).toLocaleString("vi-VN")}${p.unit ?? ""}`}</span>
                </div>
                <div style={{ height: 34, borderRadius: 17, background: "rgba(255,255,255,0.15)", marginTop: 6 }}>
                  <div style={{ height: "100%", width: `${(it.value / max) * 100 * k}%`, borderRadius: 17, background: i === 0 ? th.primary : "white" }} />
                </div>
              </div>
            );
          })}
        </div>
      </Anim>
    </div>
  );
};

// ---------- 15. PIP (giữ cố định 1 vùng của video gốc, vd avatar) ----------
export const PipBlock: React.FC<Base & { src: string; rect: [number, number, number, number]; radius?: number; start?: number }> = (p) => {
  const { fps } = useVideoConfig();
  const [x0, y0, x1, y1] = p.rect;
  const r = p.radius ?? 34;
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ clipPath: `inset(${y0 * 100}% ${(1 - x1) * 100}% ${(1 - y1) * 100}% ${x0 * 100}% round ${r}px)` }}>
        <OffthreadVideo src={src(p.src)} startFrom={Math.round(((p.start ?? 0) + p.t0) * fps)} muted style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", filter: filterOf(p) }} />
      </AbsoluteFill>
      <div style={{ position: "absolute", left: `${x0 * 100}%`, top: `${y0 * 100}%`, right: `${(1 - x1) * 100}%`, bottom: `${(1 - y1) * 100}%`, borderRadius: r, border: "5px solid rgba(255,255,255,0.9)", boxShadow: "0 0 30px rgba(0,0,0,0.45)" }} />
    </AbsoluteFill>
  );
};

// ---------- 16. LOGO ----------
export const LogoBlock: React.FC<Base & { src: string; position?: string; size?: number; opacity?: number }> = (p) => {
  const m = 40, s = p.size ?? 150;
  const ps = p.position ?? "tr";
  const st: React.CSSProperties = { position: "absolute", width: s, height: s, opacity: p.opacity ?? 0.9, objectFit: "contain" };
  if (ps.includes("t")) st.top = m + 20; else st.bottom = m + 260;
  if (ps.includes("l")) st.left = m; else st.right = m;
  return <Img src={src(p.src)} style={st} />;
};

// ---------- 17. THANH TIẾN TRÌNH ----------
export const ProgressBlock: React.FC<Base & { color?: string; height?: number }> = (p) => {
  const th = useTheme();
  const ff = useFont((p as any).font);
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  return <div style={{ position: "absolute", top: 0, left: 0, height: p.height ?? 10, width: `${(frame / Math.max(1, durationInFrames - 1)) * 100}%`, background: p.color ?? th.primary, boxShadow: "0 0 10px rgba(0,0,0,0.5)" }} />;
};

// ---------- 18. CHỚP SÁNG ----------
export const FlashBlock: React.FC<Base & { color?: string }> = (p) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [0, 1, 5], [0, 0.6, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return <AbsoluteFill style={{ background: p.color ?? "white", opacity: o }} />;
};

// ---------- 19. ÂM THANH ----------
export const AudioBlock: React.FC<Base & { src: string; volume?: number; fadeIn?: number; fadeOut?: number; start?: number; loop?: boolean }> = (p) => {
  const { fps } = useVideoConfig();
  const v = p.volume ?? 0.5;
  const total = p.dur * fps;
  const fi = (p.fadeIn ?? 0) * fps, fo = (p.fadeOut ?? 0) * fps;
  return (
    <Audio src={src(p.src)} loop={p.loop} startFrom={Math.round((p.start ?? 0) * fps)}
      volume={(f) => v * Math.min(fi > 0 ? Math.min(1, f / fi) : 1, fo > 0 ? Math.min(1, Math.max(0, (total - f) / fo)) : 1)} />
  );
};
