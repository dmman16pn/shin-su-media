import React from "react";
import { AbsoluteFill, Sequence, useVideoConfig } from "remotion";
import { ThemeCtx, DEFAULT_THEME, Theme, FacesCtx, Faces } from "./lib";
import { placeLayers, Layer } from "./layout";
export type { Layer };
import * as B from "./blocks";
import { active as gradeActive, table as gradeTable, parameters as gradeParameters } from "./color-grade.mjs";
import * as B2 from "./blocks2";
import { HfBlock } from "./avs-hf/HfBlock";
import { AVS_REGISTRY, AVS_NEED_ZOOM } from "./avs";
import { STUDIO_REGISTRY } from "./studio-blocks"; // khối mới của Video Kit Studio (ngăn B)
import { layerSpan } from "./timing";
import { LayerFrame } from "./transform"; // biến đổi chung tx/ty/sc/rot/op/kf (Video Kit Studio 11/11/2026) // 16 khối chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) // khối HyperFrames (HeyGen, Apache-2.0) qua AI Video Studio (MIT, © Nguyễn Tất Kiểm)

export type Recipe = { format?: { width?: number; height?: number; fps?: number }; duration: number; theme?: Partial<Theme>; layers: Layer[]; faces?: Faces | null; [k: string]: any };

// Bảng tra: tên "type" trong edit.json -> khối dựng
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
  hf: HfBlock,
  ...AVS_REGISTRY,
  ...STUDIO_REGISTRY,
};
// Thời gian mỗi lớp (at/dur/from/to, POINT_LEN, CENTERED): src/timing.ts — dùng chung với timeline của Studio

export const Video: React.FC<Recipe> = (recipe) => {
  const { fps } = useVideoConfig();
  const gradeId = "vk-grade-" + React.useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const theme = { ...DEFAULT_THEME, ...(recipe.theme ?? {}) } as Theme;
  const faces = recipe.faces ?? null;
  const layers = React.useMemo(() => {
    const placed = placeLayers(recipe.layers, recipe.duration, theme, faces).map(l => gradeActive(recipe.color_grade) && !l.mauTay && l.style_event?.category !== "stickers" && l.role !== "sticker" ? {...l, __colorGrade: {...recipe.color_grade,filter_id:gradeId}} : l);
    // khối hiệu ứng hình cần biết zoom của video chính để khớp khung
    const mv = placed.find((l) => l.type === "video" && l.src === "main.mp4");
    // nhạc nền tự hạ khi có lời: lấy các đoạn có lời từ phụ đề
    const cap = placed.find((l) => l.type === "captions" && Array.isArray(l.words));
    const speech = placed.some((l) => l.type === "music") ? B2.speechSpans(cap?.words ?? []) : [];
    // 11/11/2026 (Studio tách/đổi thứ tự clip): lấy ĐÚNG clip video chính đang chạy ở thời điểm của lớp, không mặc định clip đầu
    const mains = placed.filter((l) => l.type === "video" && l.src === "main.mp4" && l.enabled !== false);
    const mvAt = (t: number) => mains.find((v) => t >= (v.from ?? 0) && t < (v.to ?? recipe.duration)) ?? mv;
    const tOf = (l: any) => Number(l.at ?? l.from ?? 0);
    const out = placed.map((l) => { const m = mvAt(tOf(l)); return l.type === "effect" ? { ...l, __zooms: m?.zooms ?? [], __start: m?.start ?? 0, __videoFrom: m?.from ?? 0, __grade: m, adj: l.adj ?? m?.adj } : l.type === "music" ? { ...l, __speech: speech }
      : AVS_NEED_ZOOM[l.type] ? { ...l, __zooms: l.zooms ?? m?.zooms ?? [], videoFrom: l.videoFrom ?? m?.from ?? 0, videoStart: l.videoStart ?? m?.start ?? 0 } : l; });
    // lớp hiệu ứng hình luôn nằm ngay trên video chính (dưới mọi lớp chữ), dù thêm ở đâu trong danh sách
    const fx = out.filter((l) => l.type === "effect");
    if (!fx.length || !mv) return out;
    const rest = out.filter((l) => l.type !== "effect");
    const vi = rest.findIndex((l) => l.type === "video" && l.src === "main.mp4");
    return [...rest.slice(0, vi + 1), ...fx, ...rest.slice(vi + 1)];
  }, [recipe.layers, recipe.duration, JSON.stringify(theme), faces, recipe.color_grade, gradeId]);
  return (
    <ThemeCtx.Provider value={theme}>
      <FacesCtx.Provider value={faces}>
        <AbsoluteFill style={{ backgroundColor: (recipe as any).bg ?? "black" }}>
          {gradeActive(recipe.color_grade) && <svg width="0" height="0" aria-hidden style={{position:'absolute'}}><defs><filter id={gradeId} colorInterpolationFilters="sRGB"><feComponentTransfer><feFuncR type="table" tableValues={gradeTable(recipe.color_grade).join(' ')} /><feFuncG type="table" tableValues={gradeTable(recipe.color_grade).join(' ')} /><feFuncB type="table" tableValues={gradeTable(recipe.color_grade).join(' ')} /></feComponentTransfer><feColorMatrix type="saturate" values={String(gradeParameters(recipe.color_grade).s)} /></filter></defs></svg>}
          {layers.map((l, i) => {
            if (l.enabled === false) return null;
            const Comp = REGISTRY[l.type];
            if (!Comp) return null; // type lạ: bỏ qua, không làm hỏng video
            const span = layerSpan(l, recipe.duration);
            if (!span) return null;
            const { from, to } = span;
            // mỗi lớp bọc trong div data-vk-layer (lớp không có tx/ty/sc/rot/op/kf: display:contents -> hình y hệt trước)
            return (
              <Sequence key={l.id ?? i} from={Math.round(from * fps)} durationInFrames={Math.max(1, Math.round((to - from) * fps))} layout="none" name={`${l.type} ${l.text || l.line2 || ""}`.trim()}>
                <LayerFrame l={l} id={String(l.id ?? `@${i}`)}><Comp {...l} t0={from} dur={to - from} /></LayerFrame>
              </Sequence>
            );
          })}
        </AbsoluteFill>
      </FacesCtx.Provider>
    </ThemeCtx.Provider>
  );
};
