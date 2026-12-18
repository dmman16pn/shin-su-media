// Khối mở rộng theo plugin Remotion: đóng băng khung, chữ vẽ tay (rough-notation), khoanh vùng/mũi tên,
// ảnh động GIF/WebP, Lottie, sóng âm thanh, light leak (@remotion/effects), hiệu ứng chuyển cảnh.
import React from "react";
import {
  AbsoluteFill, OffthreadVideo, Freeze, AnimatedImage, Solid, useCurrentFrame, useVideoConfig,
  interpolate, spring, Easing, delayRender, continueRender, cancelRender,
} from "remotion";
import { Highlight, Underline, Circle, Box, StrikeThrough, CrossedOff, Bracket } from "@remotion/rough-notation";
import { Lottie, LottieAnimationData } from "@remotion/lottie";
import { useAudioData, visualizeAudio } from "@remotion/media-utils";
import { lightLeak } from "@remotion/effects/light-leak";
import { useTheme, useFont, src, stroke, shadowBox } from "./lib";
import { Anim, filterOf } from "./blocks";
import { Video as MVideo } from "@remotion/media";
import { blur } from "@remotion/effects/blur";
import { glow } from "@remotion/effects/glow";
import { chromaticAberration } from "@remotion/effects/chromatic-aberration";
import { fisheye } from "@remotion/effects/fisheye";
import { zoomBlur } from "@remotion/effects/zoom-blur";
import { pixelate } from "@remotion/effects/pixelate";
import { tvSignalOff } from "@remotion/effects/tv-signal-off";
import { scanlines } from "@remotion/effects/scanlines";
import { noise } from "@remotion/effects/noise";
import { shine } from "@remotion/effects/shine";
import { halftone } from "@remotion/effects/halftone";
import { thermalVision } from "@remotion/effects/thermal-vision";
import { wave as waveFx } from "@remotion/effects/wave";

type Base = { t0: number; dur: number };
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
/** tiến độ vẽ 0→1 trong `draw` giây đầu */
const useDraw = (draw = 0.6, delay = 0) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return interpolate(frame, [delay * fps, (delay + draw) * fps], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
};

// ---------- ĐÓNG BĂNG KHUNG (freeze frame) ----------
// Dừng hình 1 khoảnh khắc (vd kết quả) trong lúc tiếng vẫn chạy — kiểu "pattern interrupt"
export const FreezeBlock: React.FC<Base & { src?: string; frameAt?: number; zoom?: number; x?: number; y?: number; gray?: boolean; look?: string; flash?: boolean; frameStyle?: string }> = (p) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const z = interpolate(frame, [0, p.dur * fps], [1, p.zoom ?? 1.12], clamp);
  const fl = p.flash !== false ? interpolate(frame, [0, 1, 5], [0, 0.7, 0], clamp) : 0;
  const photo = p.frameStyle === "photo";
  const tilt = photo ? spring({ frame, fps, config: { damping: 12 } }) : 1;
  const media = (
    <Freeze frame={0}>
      <OffthreadVideo src={src(p.src || "main.mp4")} startFrom={Math.round((p.frameAt ?? p.t0) * fps)} muted
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", filter: [p.gray ? "grayscale(1)" : "", filterOf(p) || ""].join(" ") || undefined }} />
    </Freeze>
  );
  return (
    <AbsoluteFill style={{ background: photo ? "rgba(0,0,0,0.55)" : undefined }}>
      {photo ? (
        <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
          <div style={{ width: "82%", height: "74%", background: "white", padding: 18, paddingBottom: 70, borderRadius: 8, boxShadow: "0 30px 60px rgba(0,0,0,0.5)", transform: `rotate(${-4 * tilt}deg) scale(${0.8 + 0.2 * tilt})` }}>
            <div style={{ width: "100%", height: "100%", overflow: "hidden" }}>{media}</div>
          </div>
        </AbsoluteFill>
      ) : (
        <AbsoluteFill style={{ transform: `scale(${z})`, transformOrigin: `${(p.x ?? 0.5) * 100}% ${(p.y ?? 0.5) * 100}%` }}>{media}</AbsoluteFill>
      )}
      <AbsoluteFill style={{ background: "white", opacity: fl }} />
    </AbsoluteFill>
  );
};

// ---------- CHỮ VẼ TAY: tô sáng / gạch chân / khoanh tròn / đóng khung / gạch ngang / gạch chéo ----------
const NOTE: Record<string, React.FC<any>> = { highlight: Highlight, underline: Underline, circle: Circle, box: Box, strike: StrikeThrough, crossed: CrossedOff, bracket: Bracket };
export const NoteBlock: React.FC<Base & { text: string; kind?: string; color?: string; textColor?: string; top?: number; size?: number; draw?: number; delay?: number; strokeWidth?: number; font?: string; bg?: string; anim?: string }> = (p) => {
  const th = useTheme();
  const ff = useFont(p.font);
  const progress = useDraw(p.draw ?? 0.6, p.delay ?? 0.25);
  const kind = p.kind ?? "highlight";
  const C = NOTE[kind] ?? Highlight;
  const color = p.color ?? (kind === "highlight" ? "rgba(255,225,77,0.85)" : th.accent);
  return (
    <div style={{ position: "absolute", top: p.top ?? 300, left: 40, right: 40, textAlign: "center" }}>
      <Anim anim={p.anim ?? "pop"} dur={p.dur}>
        <span style={{ display: "inline-block", fontFamily: ff, fontWeight: 900, fontSize: p.size ?? 82, lineHeight: 1.25, color: p.textColor ?? (kind === "highlight" ? th.dark : th.text), ...(kind === "highlight" || p.bg ? {} : stroke(12)), background: p.bg, padding: p.bg ? "4px 18px" : 0, borderRadius: 14 }}>
          <C progress={progress} color={color} strokeWidth={p.strokeWidth ?? 6} iterations={2} padding={kind === "circle" ? { top: 18, bottom: 18, left: 30, right: 30 } : { top: 6, bottom: 6, left: 10, right: 10 }}>
            {p.text}
          </C>
        </span>
      </Anim>
    </div>
  );
};

// ---------- KHOANH VÙNG / MŨI TÊN chỉ vào 1 chỗ trên video ----------
export const SpotBlock: React.FC<Base & { x: number; y: number; w: number; h: number; kind?: string; color?: string; draw?: number; label?: string; labelX?: number; labelY?: number; size?: number; font?: string; strokeWidth?: number }> = (p) => {
  const th = useTheme();
  const ff = useFont(p.font);
  const progress = useDraw(p.draw ?? 0.6, 0.1);
  const kind = p.kind ?? "circle";
  const color = p.color ?? th.accent;
  const sw = p.strokeWidth ?? 9;
  const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
  const lx = p.labelX ?? (cx > 540 ? 120 : 600), ly = p.labelY ?? Math.max(160, p.y - 260);
  const C = kind === "box" ? Box : Circle;
  const showLabel = !!p.label;
  // mũi tên: từ nhãn tới mép vùng
  const ax0 = lx + 180, ay0 = ly + 70, ax1 = cx + (lx < cx ? -p.w / 2 : p.w / 2) * 0.7, ay1 = cy - p.h / 2 * 0.7;
  const len = Math.hypot(ax1 - ax0, ay1 - ay0);
  const ang = Math.atan2(ay1 - ay0, ax1 - ax0);
  const arrowP = useDraw(0.45, 0.4);
  return (
    <AbsoluteFill>
      {kind !== "arrow" ? (
        <div style={{ position: "absolute", left: p.x, top: p.y }}>
          <C progress={progress} color={color} strokeWidth={sw} iterations={2} padding={{ top: 0, bottom: 0, left: 0, right: 0 }}>
            <div style={{ width: p.w, height: p.h }} />
          </C>
        </div>
      ) : null}
      {(kind === "arrow" || showLabel) && (
        <svg width={1080} height={1920} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
          <line x1={ax0} y1={ay0} x2={ax0 + (ax1 - ax0) * arrowP} y2={ay0 + (ay1 - ay0) * arrowP} stroke={color} strokeWidth={sw} strokeLinecap="round" />
          {arrowP > 0.95 ? (
            <polygon points="0,0 -46,-24 -46,24" fill={color} transform={`translate(${ax1},${ay1}) rotate(${(ang * 180) / Math.PI})`} />
          ) : null}
        </svg>
      )}
      {showLabel ? (
        <div style={{ position: "absolute", left: lx, top: ly }}>
          <Anim anim="pop" dur={p.dur}>
            <div style={{ fontFamily: ff, fontWeight: 900, fontSize: p.size ?? 56, color: "white", background: color, padding: "8px 22px", borderRadius: 16, boxShadow: shadowBox, whiteSpace: "nowrap" }}>{p.label}</div>
          </Anim>
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

// ---------- ẢNH ĐỘNG: GIF / WebP / APNG (sticker) ----------
export const GifBlock: React.FC<Base & { src: string; x?: number; y?: number; w?: number; h?: number; fit?: string; speed?: number; anim?: string }> = (p) => (
  <div style={{ position: "absolute", left: p.x ?? 340, top: p.y ?? 500, width: p.w ?? 400, height: p.h ?? 400 }}>
    <Anim anim={p.anim ?? "pop"} dur={p.dur} style={{ width: "100%", height: "100%" }}>
      <AnimatedImage src={src(p.src)} width={p.w ?? 400} height={p.h ?? 400} fit={(p.fit as any) ?? "contain"} playbackRate={p.speed ?? 1} />
    </Anim>
  </div>
);

// ---------- LOTTIE (file .json tải từ LottieFiles) ----------
export const LottieBlock: React.FC<Base & { src: string; x?: number; y?: number; w?: number; h?: number; loop?: boolean; speed?: number }> = (p) => {
  const [handle] = React.useState(() => delayRender("Tải Lottie " + p.src));
  const [data, setData] = React.useState<LottieAnimationData | null>(null);
  React.useEffect(() => {
    fetch(src(p.src)).then((r) => r.json()).then((j) => { setData(j); continueRender(handle); }).catch((e) => cancelRender(e));
  }, [p.src, handle]);
  if (!data) return null;
  return (
    <div style={{ position: "absolute", left: p.x ?? 290, top: p.y ?? 500, width: p.w ?? 500, height: p.h ?? 500 }}>
      <Lottie animationData={data} loop={p.loop !== false} playbackRate={p.speed ?? 1} style={{ width: "100%", height: "100%" }} />
    </div>
  );
};

// ---------- SÓNG ÂM THANH (podcast / nhạc) ----------
export const WaveBlock: React.FC<Base & { src?: string; top?: number; height?: number; color?: string; bars?: number; style?: string; mirror?: boolean }> = (p) => {
  const th = useTheme();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const audio = useAudioData(src(p.src || "main.mp4"));
  if (!audio) return null;
  const n = p.bars ?? 48;
  const vals = visualizeAudio({ fps, frame: frame + Math.round(p.t0 * fps), audioData: audio, numberOfSamples: 128, optimizeFor: "speed" }).slice(0, n).map((v) => Math.min(1, Math.sqrt(v) * 3.2));
  const h = p.height ?? 220;
  const color = p.color ?? th.primary;
  const list = p.mirror !== false ? [...vals.slice().reverse(), ...vals] : vals;
  return (
    <div style={{ position: "absolute", top: p.top ?? 1340, left: 60, right: 60, height: h, display: "flex", alignItems: p.style === "bottom" ? "flex-end" : "center", gap: 4 }}>
      {list.map((v, i) => (
        <div key={i} style={{ flex: 1, height: `${Math.max(6, v * 100)}%`, background: color, borderRadius: 999, opacity: 0.92 }} />
      ))}
    </div>
  );
};

// ---------- LIGHT LEAK (vệt sáng phim, @remotion/effects) ----------
export const LightLeakBlock: React.FC<Base & { seed?: number; hueShift?: number; opacity?: number }> = (p) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  return (
    <AbsoluteFill style={{ opacity: p.opacity ?? 1, mixBlendMode: "screen" }}>
      <Solid width={width} height={height} effects={[lightLeak({ seed: p.seed ?? 0, hueShift: p.hueShift ?? 0, progress: interpolate(frame, [0, Math.max(1, p.dur * fps - 1)], [0, 1], clamp) })]} />
    </AbsoluteFill>
  );
};

// ---------- HIỆU ỨNG CHUYỂN CẢNH đặt tại điểm cắt ----------
// flash (chớp trắng) · dip (tối đen) · blur (mờ nhanh) · glitch (nhiễu màu) · shutter (màn trập) · zoom (vụt sáng tâm) · leak (vệt sáng)
export const TransitionBlock: React.FC<Base & { kind?: string; color?: string; seed?: number }> = (p) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const n = Math.max(2, p.dur * fps);
  const mid = n / 2;
  const k = interpolate(frame, [0, mid, n], [0, 1, 0], clamp); // 0 → 1 (điểm cắt) → 0
  const kind = p.kind ?? "flash";
  if (kind === "dip") return <AbsoluteFill style={{ background: p.color ?? "black", opacity: k }} />;
  if (kind === "blur") return <AbsoluteFill style={{ backdropFilter: `blur(${k * 28}px) brightness(${1 + k * 0.25})` }} />;
  if (kind === "shutter") return (
    <AbsoluteFill>
      <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: `${k * 50}%`, background: p.color ?? "black" }} />
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: `${k * 50}%`, background: p.color ?? "black" }} />
    </AbsoluteFill>
  );
  if (kind === "glitch") {
    const rows = 9;
    return (
      <AbsoluteFill style={{ mixBlendMode: "screen" }}>
        {Array.from({ length: rows }).map((_, i) => {
          const r = Math.sin(i * 12.9898 + frame * 78.233) * 43758.5453;
          const f = r - Math.floor(r);
          return <div key={i} style={{ position: "absolute", left: 0, right: 0, top: `${(i / rows) * 100}%`, height: `${100 / rows}%`, transform: `translateX(${(f - 0.5) * 160 * k}px)`, background: i % 3 === 0 ? `rgba(255,0,80,${0.35 * k})` : i % 3 === 1 ? `rgba(0,255,220,${0.3 * k})` : `rgba(255,255,255,${0.15 * k})` }} />;
        })}
      </AbsoluteFill>
    );
  }
  if (kind === "zoom") return <AbsoluteFill style={{ background: `radial-gradient(circle at center, rgba(255,255,255,${k}) 0%, rgba(255,255,255,${k * 0.6}) ${20 + k * 50}%, rgba(255,255,255,0) ${40 + k * 60}%)` }} />;
  if (kind === "leak") return (
    <AbsoluteFill style={{ mixBlendMode: "screen" }}>
      <Solid width={width} height={height} effects={[lightLeak({ seed: p.seed ?? 3, progress: interpolate(frame, [0, n - 1], [0, 1], clamp) })]} />
    </AbsoluteFill>
  );
  return <AbsoluteFill style={{ background: p.color ?? "white", opacity: k * 0.85 }} />;
};

// ---------- HIỆU ỨNG HÌNH (@remotion/effects) áp lên video chính trong 1 đoạn ----------

// k: cường độ 0→1 (tự lên/xuống ở đầu/cuối đoạn), s: mức người dùng chọn (mặc định 1)
const FX: Record<string, (k: number, s: number) => any> = {
  blur: (k, s) => blur({ radius: 30 * k * s }),
  glow: (k, s) => glow({ intensity: 1.6 * k * s, radius: 24, threshold: 0.55 }),
  rgb: (k, s) => chromaticAberration({ amount: 0.07 * k * s }),
  fisheye: (k, s) => fisheye({ fieldOfView: 0.5 + 1.2 * k * s }),
  zoomblur: (k, s) => zoomBlur({ amount: 0.6 * k * s }),
  pixelate: (k, s) => pixelate({ blockSize: Math.max(1, Math.round(48 * k * s)) }),
  tvoff: (k, s) => tvSignalOff({ amount: k * s }),
  scanlines: (k, s) => scanlines({ amount: 0.6 * k * s }),
  noise: (k, s) => noise({ amount: 1 * k * s }),
  shine: (k) => shine({ progress: k }),
  halftone: () => halftone({}),
  thermal: (k, s) => thermalVision({ amount: k * s }),
  wave: (k, s) => waveFx({ amplitude: 0.06 * k * s, wavelength: 0.2 }),
};
export const EffectBlock: React.FC<Base & { kind?: string; strength?: number; ramp?: number; src?: string; __zooms?: any[]; __start?: number; __videoFrom?: number; __grade?: any }> = (p) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const n = p.dur * fps;
  const r = Math.min(n / 2, (p.ramp ?? 0.25) * fps);
  // shine chạy 0→1 suốt đoạn; còn lại: lên trong `ramp` giây, giữ, xuống
  const k = p.kind === "shine" ? frame / Math.max(1, n - 1) : r > 0 ? interpolate(frame, [0, r, n - r, n], [0, 1, 1, 0], clamp) : 1;
  const make = FX[p.kind ?? "rgb"] ?? FX.rgb;
  const now = p.t0 + frame / fps;
  const z = (p.__zooms ?? []).find((z: any) => now >= z.from && now < z.to);
  let scale = 1, ox = 0.5, oy = 0.5;
  if (z) { const kk = interpolate(now, [z.from, z.to], [0, 1], clamp); scale = z.scale + ((z.scaleEnd ?? z.scale) - z.scale) * kk; ox = z.x ?? 0.5; oy = z.y ?? 0.5; }
  return (
    <AbsoluteFill style={{ transform: `scale(${scale})`, transformOrigin: `${ox * 100}% ${oy * 100}%`, filter: p.__grade ? filterOf(p.__grade) : undefined }}>
      <MVideo src={src(p.src || "main.mp4")} trimBefore={Math.round(((p.__start ?? 0) + p.t0 - (p.__videoFrom ?? 0)) * fps)} muted objectFit="cover"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} effects={[make(k, p.strength ?? 1)]} />
    </AbsoluteFill>
  );
};

// Khối bổ sung (blocks3.tsx) xuất lại qua đây để REGISTRY dùng chung tiền tố B2.
export * from "./blocks3";
