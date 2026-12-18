// Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — xuất mọi khối AVS (src/avs/*). Bảng type → component: AVS_REGISTRY (chi tiết props: REGISTRY.md).
import React from "react";
import { StickerBlock } from "./Sticker";
import { BehindTextBlock } from "./BehindText";
import { PopOutBlock } from "./PopOut";
import { BgSwapBlock } from "./BgSwap";
import { CursorBlock } from "./Cursor";
import { PhotoBeatBlock } from "./PhotoBeat";
import { BeforeAfterStepsBlock } from "./BeforeAfterSteps";
import { TopTitleBlock, TopItemBlock } from "./TopN";
import { QaBlock } from "./Qa";
import { NewsTickerBlock } from "./NewsTicker";
import { MagazineBlock } from "./Magazine";
import { CinemaBarsBlock } from "./CinemaBars";
import { GlowTitleBlock, NeonTitleBlock } from "./GlowTitle";
import { SplitProBlock } from "./SplitPro";
export {
  StickerBlock, BehindTextBlock, PopOutBlock, BgSwapBlock, CursorBlock, PhotoBeatBlock, BeforeAfterStepsBlock,
  TopTitleBlock, TopItemBlock, QaBlock, NewsTickerBlock, MagazineBlock, CinemaBarsBlock, GlowTitleBlock, NeonTitleBlock, SplitProBlock,
};

export const AVS_REGISTRY: Record<string, React.FC<any>> = {
  sticker: StickerBlock, behindText: BehindTextBlock, popOut: PopOutBlock, bgSwap: BgSwapBlock, cursor: CursorBlock,
  photoBeat: PhotoBeatBlock, beforeAfterSteps: BeforeAfterStepsBlock, topTitle: TopTitleBlock, topItem: TopItemBlock,
  qa: QaBlock, newsTicker: NewsTickerBlock, magazine: MagazineBlock, cinemaBars: CinemaBarsBlock,
  glowTitle: GlowTitleBlock, neonTitle: NeonTitleBlock, splitPro: SplitProBlock,
};
/** Khối dùng video chính (người tách nền / người nói) → Video.tsx nên tiêm __zooms, videoFrom, videoStart từ layer video "main.mp4" */
export const AVS_NEED_ZOOM: Record<string, boolean> = { behindText: true, bgSwap: true, magazine: true, popOut: true, splitPro: true };
