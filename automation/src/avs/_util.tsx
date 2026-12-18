// Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — engine/engine.js, engine/packs/*.js (tiện ích dùng chung cho khối AVS)
// Tiện ích chung cho các khối src/avs/*: kích thước khung, easing, ảnh tách người (cutout), zoom khớp video chính.
import React from "react";
import { AbsoluteFill, Img, OffthreadVideo, useCurrentFrame, useVideoConfig, interpolate } from "remotion";
import { src, isVideo } from "../lib";

export type Base = { t0: number; dur: number };
export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
export const cl = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));

// ---------- easing (giống engine AVS) ----------
export const easeOutCubic = (x: number) => 1 - Math.pow(1 - cl(x), 3);
export const easeInCubic = (x: number) => Math.pow(cl(x), 3);
export const easeInOutCubic = (x: number) => { const t = cl(x); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
export const easeOutBack = (x: number, s = 1.70158) => { const t = cl(x) - 1; return 1 + (s + 1) * t * t * t + s * t * t; };
export const easeOutExpo = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * cl(x)));

/** Kích thước khung + hệ số co giãn. Thiết kế gốc 1080×1920; u = cạnh ngắn / 1080. */
export const useDims = () => {
  const { width: W, height: H, fps } = useVideoConfig();
  const vert = H >= W;
  const u = Math.min(W, H) / 1080;
  // vùng an toàn (px khung thật): chữ không lên trên SAFE_TOP, lề phải SAFE_R, đáy chừa SAFE_B
  const safeTop = vert ? 220 * (H / 1920) : 90 * u;
  const safeR = vert ? 140 * u : 160 * u;
  const safeB = vert ? 380 * (H / 1920) : 150 * u;
  return { W, H, fps, vert, u, safeTop, safeR, safeB };
};

/** Thời gian: giây tính từ đầu khối (lt) và giây tuyệt đối (now) */
export const useT = (t0: number) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return { frame, fps, lt: frame / fps, now: t0 + frame / fps };
};

/** Độ mờ vào/ra chuẩn: vào `inS` giây, ra `outS` giây (ra nhanh hơn vào — style-bible mục 5) */
export const fadeIO = (lt: number, dur: number, inS = 0.2, outS = 0.15) =>
  Math.min(cl(lt / Math.max(0.001, inS)), cl((dur - lt) / Math.max(0.001, outS)));

/** Ảnh/video bất kỳ phủ khung chứa */
export const Media: React.FC<{ s: string; start?: number; style?: React.CSSProperties; muted?: boolean }> = ({ s, start = 0, style, muted = true }) => {
  const { fps } = useVideoConfig();
  const st: React.CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", ...style };
  if (!s) return null;
  if (/^(#|rgb|hsl|linear-gradient|radial-gradient)/.test(s)) return <div style={{ ...st, background: s }} />;
  return isVideo(s) ? <OffthreadVideo src={src(s)} startFrom={Math.round(start * fps)} muted={muted} style={st} /> : <Img src={src(s)} style={st} />;
};

/** Tách chữ thành ký tự hiển thị (giữ dấu tiếng Việt, emoji ghép) */
export const graphemes = (t: string): string[] => {
  const s = (t || "").normalize("NFC");
  const Seg = (Intl as any).Segmenter;
  if (Seg) return Array.from(new Seg("vi", { granularity: "grapheme" }).segment(s), (x: any) => x.segment as string);
  return Array.from(s);
};

/** "a |từ khoá| b" hoặc "a *từ* b" -> [{t, hl}] */
export const parseHl = (t: string): { t: string; hl: boolean }[] =>
  (t || "").split(/(\|[^|]+\||\*[^*]+\*)/).filter(Boolean).map((x) => (/^[|*].*[|*]$/.test(x) ? { t: x.slice(1, -1), hl: true } : { t: x, hl: false }));

/** Ước lượng cỡ chữ để dòng dài nhất vừa bề ngang (Be Vietnam Pro 900 in hoa ≈ 0.7em/ký tự) */
export const fitSize = (lines: string[], maxW: number, want: number, em = 0.7) => {
  const n = Math.max(1, ...lines.map((l) => graphemes(l).length));
  return Math.min(want, maxW / (n * em));
};

// ---------- zoom khớp video chính (sao lại công thức VideoBlock) ----------
export type Zoom = { from: number; to: number; scale: number; scaleEnd?: number; x?: number; y?: number; base?: number; ease?: number };
export const zoomAt = (zooms: Zoom[] | undefined, now: number) => {
  const z = (zooms ?? []).find((z) => now >= z.from && now < z.to);
  let scale = 1, ox = 0.5, oy = 0.5;
  if (z) {
    const k = interpolate(now, [z.from, z.to], [0, 1], clamp);
    scale = z.scale + ((z.scaleEnd ?? z.scale) - z.scale) * k;
    if (z.ease && z.base != null) {
      const e = Math.min(1, (now - z.from) / z.ease, (z.to - now) / z.ease);
      const sm = e <= 0 ? 0 : e >= 1 ? 1 : e * e * (3 - 2 * e);
      scale = z.base + (scale - z.base) * sm;
    }
    ox = z.x ?? 0.5; oy = z.y ?? 0.5;
  }
  return { transform: `scale(${scale})`, transformOrigin: `${ox * 100}% ${oy * 100}%`, scale, ox, oy };
};

// ---------- Ảnh tách người (cutout) ----------
// cutout: thư mục trong dự án chứa 00000.png, 00001.png… (RGBA, cùng tỉ lệ khung video, có thể nhỏ hơn: 540×960)
// cutFrom: giây trên timeline ứng với 00000.png · cutFps: số ảnh/giây · cutCount: tổng số ảnh (để không gọi ảnh không tồn tại)
export type CutProps = {
  cutout?: string; cutFps?: number; cutFrom?: number; cutCount?: number; cutExt?: string; cutDigits?: number;
  sharp?: boolean | string;  // true/"main.mp4": dùng ảnh cutout làm MẶT NẠ cho chính video (nét như video gốc) thay vì vẽ ảnh cutout
  videoFrom?: number; videoStart?: number; // video chính bắt đầu ở giây nào trên timeline + start trong file (để khớp khung)
  zooms?: Zoom[]; __zooms?: Zoom[]; // zoom của video chính (chép từ layer video) để người khớp đúng chỗ
};
export const cutPath = (p: CutProps, now: number) => {
  if (!p.cutout) return null;
  const fps = p.cutFps ?? 30;
  let i = Math.round((now - (p.cutFrom ?? 0)) * fps);
  if (p.cutCount != null) i = Math.min(p.cutCount - 1, i);
  i = Math.max(0, i);
  const dir = p.cutout.replace(/\/+$/, "");
  return `${dir}/${String(i).padStart(p.cutDigits ?? 5, "0")}.${p.cutExt ?? "png"}`;
};

/** Lớp người tách nền phủ toàn khung (khớp object-fit cover của video chính). */
export const CutoutLayer: React.FC<CutProps & { t0: number; style?: React.CSSProperties; filter?: string; zoomOverride?: { transform: string; transformOrigin: string } }> = (p) => {
  const { now, fps } = useT(p.t0);
  const [bad, setBad] = React.useState(false);
  const f = cutPath(p, now);
  if (!f) return null;
  const z = p.zoomOverride ?? zoomAt(p.__zooms ?? p.zooms, now);
  const vid = p.sharp ? (typeof p.sharp === "string" ? p.sharp : "main.mp4") : null;
  const fill: React.CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" };
  return (
    <AbsoluteFill style={{ filter: p.filter, ...p.style }}>
      <AbsoluteFill style={{ transform: z.transform, transformOrigin: z.transformOrigin }}>
        {bad ? null : vid ? (
          <>
            {/* nạp trước ảnh mặt nạ để Remotion chờ ảnh tải xong (CSS mask không tự chờ) */}
            <Img src={src(f)} onError={() => setBad(true)} style={{ position: "absolute", width: 2, height: 2, opacity: 0.001 }} />
            <AbsoluteFill style={{ WebkitMaskImage: `url("${src(f)}")`, maskImage: `url("${src(f)}")`, WebkitMaskSize: "cover", maskSize: "cover", WebkitMaskPosition: "center", maskPosition: "center", WebkitMaskRepeat: "no-repeat", maskRepeat: "no-repeat" } as React.CSSProperties}>
              <OffthreadVideo src={src(vid)} muted startFrom={Math.max(0, Math.round((p.t0 - (p.videoFrom ?? 0) + (p.videoStart ?? 0)) * fps))} style={fill} />
            </AbsoluteFill>
          </>
        ) : (
          <Img src={src(f)} onError={() => setBad(true)} style={fill} />
        )}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/** Khuôn mặt (khung 1080×1920 quy về khung thật) quanh thời điểm now */
export const facesNear = (fc: any, now: number, W: number, H: number): number[][] => {
  if (!fc?.frames?.length) return [];
  let best = fc.frames[0];
  for (const fr of fc.frames) if (Math.abs(fr.t - now) < Math.abs(best.t - now)) best = fr;
  const sx = W / fc.w, sy = H / fc.h;
  return (best.faces || []).map(([a, b, c, d]: number[]) => [a * sx, b * sy, c * sx, d * sy]).filter((f: number[]) => ((f[2] - f[0]) * (f[3] - f[1])) / (W * H) > 0.008);
};

/** Lấy riêng các thuộc tính cutout từ props của khối */
export const pickCut = (p: any): CutProps => ({
  cutout: p.cutout, cutFps: p.cutFps, cutFrom: p.cutFrom, cutCount: p.cutCount, cutExt: p.cutExt, cutDigits: p.cutDigits,
  sharp: p.sharp, videoFrom: p.videoFrom, videoStart: p.videoStart, zooms: p.zooms, __zooms: p.__zooms,
});
