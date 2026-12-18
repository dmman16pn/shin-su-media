// ÂM THANH ĐỔI TỐC ĐỘ (Video Kit Studio — ngăn B, 11/11/2026): khối audio/sfx/music gốc chưa có playbackRate,
// nên khi lớp có `speed` ≠ 1 lớp bọc chung (src/transform.tsx) dựng bằng khối này (cùng công thức âm lượng/fade/hạ khi có lời như khối gốc).
import React from "react";
import { Audio, useVideoConfig } from "remotion";
import { src } from "../lib";

export const needSpeedAudio = (l: Record<string, any>) => ["audio", "sfx", "music"].includes(l.type) && typeof l.speed === "number" && l.speed > 0 && Math.abs(l.speed - 1) > 1e-3 && !!l.src;

export const SpeedAudio: React.FC<{ l: Record<string, any>; t0: number; dur: number }> = ({ l, t0, dur }) => {
  const { fps } = useVideoConfig();
  const music = l.type === "music";
  const v = l.volume ?? (music ? 0.15 : 0.5), dv = music ? l.duck ?? Math.min(v, 0.04) : v;
  const ramp = Math.max(0.05, l.ramp ?? 0.3), pad = l.pad ?? 0.12;
  const sp: [number, number][] = music ? l.__speech ?? [] : [];
  const total = dur * fps;
  const fi = (l.fadeIn ?? (music ? 0.5 : 0)) * fps, fo = (l.fadeOut ?? (music ? 1 : 0)) * fps;
  const loop = music ? l.loop !== false : !!l.loop;
  return (
    <Audio src={src(l.src)} loop={loop} startFrom={Math.round((l.start ?? 0) * fps)} playbackRate={l.speed}
      volume={(f) => {
        let k = 1;
        if (sp.length) {
          const t = t0 + f / fps;
          let d = Infinity;
          for (const [a, b] of sp) { const x = t < a - pad ? a - pad - t : t > b + pad ? t - b - pad : 0; if (x < d) d = x; if (d === 0) break; }
          k = Math.min(1, d / ramp);
        }
        const env = Math.min(fi > 0 ? Math.min(1, f / fi) : 1, fo > 0 ? Math.min(1, Math.max(0, (total - f) / fo)) : 1);
        return (dv + (v - dv) * k) * env;
      }} />
  );
};
