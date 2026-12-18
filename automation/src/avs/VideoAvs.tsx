// Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — khối AVS (src/avs/*) ghép vào bản sao của src/Video.tsx để TEST riêng.
// KHÔNG thay src/Video.tsx. Người điều phối nối thật bằng cách: import { AVS_REGISTRY, AVS_NEED_ZOOM } from "./avs" rồi gộp vào REGISTRY.
import React from "react";
import { AbsoluteFill, Sequence, useVideoConfig } from "remotion";
import { ThemeCtx, DEFAULT_THEME, Theme, FacesCtx, Faces } from "../lib";
import { placeLayers, Layer } from "../layout";
import * as B from "../blocks";
import * as B2 from "../blocks2";
import { AVS_REGISTRY, AVS_NEED_ZOOM } from "./index";

export type Recipe = { format?: { width?: number; height?: number; fps?: number }; duration: number; theme?: Partial<Theme>; layers: Layer[]; faces?: Faces | null; [k: string]: any };

// REGISTRY cũ (chép nguyên từ src/Video.tsx 10/11/2026) + khối AVS mới
const REGISTRY: Record<string, React.FC<any>> = {
  video: B.VideoBlock, image: B.ImageBlock, hook: B.HookBlock, captions: B.CaptionsBlock,
  chip: B.ChipBlock, banner: B.BannerBlock, title: B.TitleBlock, steps: B.StepsBlock,
  product: B.ProductBlock, beforeAfter: B.BeforeAfterBlock, cta: B.CtaBlock, text: B.TextBlock,
  counter: B.CounterBlock, bars: B.BarsBlock, pip: B.PipBlock, logo: B.LogoBlock,
  progress: B.ProgressBlock, flash: B.FlashBlock, audio: B.AudioBlock, sfx: B.AudioBlock,
  freeze: B2.FreezeBlock, note: B2.NoteBlock, spot: B2.SpotBlock, gif: B2.GifBlock,
  lottie: B2.LottieBlock, wave: B2.WaveBlock, lightLeak: B2.LightLeakBlock, transition: B2.TransitionBlock, effect: B2.EffectBlock,
  lowerThird: B2.LowerThirdBlock, quote: B2.QuoteBlock, rank: B2.RankBlock, countdown: B2.CountdownBlock,
  emoji: B2.EmojiBlock, split: B2.SplitBlock, endCard: B2.EndCardBlock, checklist: B2.ChecklistBlock,
  compare: B2.CompareBlock, priceTag: B2.PriceTagBlock, typewriter: B2.TypewriterBlock, kinetic: B2.KineticBlock,
  pin: B2.PinBlock, timer: B2.TimerBlock, comment: B2.CommentBlock, music: B2.MusicBlock, blurFrame: B2.BlurFrameBlock,
  ...AVS_REGISTRY,
};
const POINT_LEN: Record<string, number> = { sfx: 3, flash: 0.3, transition: 0.5 };
const CENTERED: Record<string, boolean> = { transition: true };

export const VideoAvs: React.FC<Recipe> = (recipe) => {
  const { fps } = useVideoConfig();
  const theme = { ...DEFAULT_THEME, ...(recipe.theme ?? {}) } as Theme;
  const faces = recipe.faces ?? null;
  const layers = React.useMemo(() => {
    const placed = placeLayers(recipe.layers, recipe.duration, theme, faces);
    const mv = placed.find((l) => l.type === "video" && l.src === "main.mp4");
    const cap = placed.find((l) => l.type === "captions" && Array.isArray(l.words));
    const speech = placed.some((l) => l.type === "music") ? B2.speechSpans(cap?.words ?? []) : [];
    const out = placed.map((l) =>
      l.type === "effect" ? { ...l, __zooms: mv?.zooms ?? [], __start: mv?.start ?? 0 }
      : l.type === "music" ? { ...l, __speech: speech }
      // khối AVS có người tách nền: biết zoom + mốc của video chính để người khớp đúng chỗ
      : AVS_NEED_ZOOM[l.type] ? { ...l, __zooms: l.zooms ?? mv?.zooms ?? [], videoFrom: l.videoFrom ?? mv?.from ?? 0, videoStart: l.videoStart ?? mv?.start ?? 0 }
      : l);
    const fx = out.filter((l) => l.type === "effect");
    if (!fx.length || !mv) return out;
    const rest = out.filter((l) => l.type !== "effect");
    const vi = rest.findIndex((l) => l.type === "video" && l.src === "main.mp4");
    return [...rest.slice(0, vi + 1), ...fx, ...rest.slice(vi + 1)];
  }, [recipe.layers, recipe.duration, JSON.stringify(theme), faces]);
  return (
    <ThemeCtx.Provider value={theme}>
      <FacesCtx.Provider value={faces}>
        <AbsoluteFill style={{ backgroundColor: "black" }}>
          {layers.map((l, i) => {
            if (l.enabled === false) return null;
            const Comp = REGISTRY[l.type];
            if (!Comp) return null;
            const len = l.at !== undefined ? (l.dur ?? POINT_LEN[l.type] ?? 1) : 0;
            const from = Math.max(0, l.at !== undefined ? (CENTERED[l.type] ? l.at - len / 2 : l.at) : l.from ?? 0);
            const to = Math.min(recipe.duration, l.at !== undefined ? from + len : l.to ?? recipe.duration);
            if (to <= from) return null;
            return (
              <Sequence key={i} from={Math.round(from * fps)} durationInFrames={Math.max(1, Math.round((to - from) * fps))} layout="none" name={`${l.type} ${l.text || l.title || ""}`.trim()}>
                <Comp {...l} t0={from} dur={to - from} />
              </Sequence>
            );
          })}
        </AbsoluteFill>
      </FacesCtx.Provider>
    </ThemeCtx.Provider>
  );
};
