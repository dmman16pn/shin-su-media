// Composition thử "HfTest": video nền (tuỳ chọn) + các lớp {type:"hf", from, to, ...props HfBlock}. Không sửa src/Root.tsx / src/Video.tsx.
// Props: { duration, bg?: "main.mp4" | null, bgColor?: string, layers: [...] }  — mặc định = bộ thử 8 khối bên dưới.
import React from "react";
import { AbsoluteFill, Composition, OffthreadVideo, Sequence, useVideoConfig } from "remotion";
import { src } from "../lib";
import { HfBlock } from "./HfBlock";

type L = { type: "hf"; from: number; to: number; [k: string]: any };
export type HfTestProps = { duration: number; bg?: string | null; bgColor?: string; layers: L[] };

export const DEMO: HfTestProps = {
  duration: 6, bg: "main.mp4",
  layers: [
    { type: "hf", from: 0, to: 3, block: "count-up", y: 470, size: 90, vars: { start: 0, end: 245, prefix: "+", suffix: "%" } },
    { type: "hf", from: 3, to: 6, block: "notification-stack", y: 470, size: 90 },
    { type: "hf", from: 0.3, to: 3.8, block: "marker-highlight", y: 900, vars: { text: "Tiết kiệm thời gian mỗi ngày", emphasis_word: "thời gian" } },
    { type: "hf", from: 0, to: 4.4, block: "lt-clean-bar", texts: { 0: "Dương Minh Mẫn", 1: "Nhà sáng lập Shin Su – Long Xuyên" } },
    { type: "hf", from: 1, to: 4.6, block: "conic-progress-ring", x: 820, y: 1250, size: 40, vars: { progress: 75, label: "Hoàn thành" } },
    { type: "hf", from: 2, to: 4.6, block: "star-rating-fill", x: 300, y: 1250, size: 45 },
    { type: "hf", from: 3.6, to: 6, block: "cta-lockup", y: 1300, size: 80, vars: { action_line: "Đặt hàng ngay hôm nay", button_label: "Nhắn Zalo để được tư vấn", microcopy: "Giao tận nơi – đổi trả 7 ngày" } },
    { type: "hf", from: 4.6, to: 6, block: "torn-paper-rip", fit: "cover", fade: 0, texts: { 0: "Phần hai: Chốt đơn", 1: "Phần một: Giới thiệu" } },
  ],
};

export const HfTest: React.FC<HfTestProps> = (p) => {
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill style={{ backgroundColor: p.bgColor ?? "black" }}>
      {p.bg ? <OffthreadVideo src={src(p.bg)} muted /> : null}
      {p.layers.map((l, i) => {
        const { type, from, to, ...rest } = l;
        if (type !== "hf") return null;
        return (
          <Sequence key={i} from={Math.round(from * fps)} durationInFrames={Math.max(1, Math.round((to - from) * fps))} layout="none" name={`hf ${l.block}`}>
            <HfBlock {...(rest as any)} t0={from} dur={to - from} />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};

export const TestRoot = () => (
  <Composition id="HfTest" component={HfTest as any} defaultProps={DEMO as any} width={1080} height={1920} fps={30} durationInFrames={180}
    calculateMetadata={async ({ props }: any) => ({ durationInFrames: Math.max(1, Math.round((props.duration ?? 6) * 30)) })} />
);
