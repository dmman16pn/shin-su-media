// Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — composition TEST "AvsTest" cho khối AVS (không đụng src/Root.tsx)
import { Composition, staticFile } from "remotion";
import { VideoAvs, Recipe } from "./VideoAvs";

const demo: Recipe = { format: { width: 1080, height: 1920, fps: 30 }, duration: 3, layers: [{ type: "glowTitle", from: 0, to: 3, big: "AVS", small: "test" }] };

export const TestRoot = () => (
  <Composition
    id="AvsTest"
    component={VideoAvs}
    defaultProps={demo}
    width={1080} height={1920} fps={30} durationInFrames={90}
    calculateMetadata={async ({ props }) => {
      const fmt = { width: 1080, height: 1920, fps: 30, ...(props.format ?? {}) };
      let faces = props.faces ?? null;
      if (!faces) { try { const r = await fetch(staticFile("faces.json")); if (r.ok) faces = await r.json(); } catch {} }
      return { width: fmt.width, height: fmt.height, fps: fmt.fps, durationInFrames: Math.max(1, Math.round(props.duration * fmt.fps)), props: { ...props, faces } };
    }}
  />
);
