import { Composition, staticFile } from "remotion";
import { Video, Recipe } from "./Video";

const demo: Recipe = { format: { width: 1080, height: 1920, fps: 30 }, duration: 3, layers: [{ type: "text", from: 0, to: 3, text: "VIDEO-KIT", y: 860 }] };

export const Root = () => (
  <Composition
    id="Video"
    component={Video}
    defaultProps={demo}
    width={1080} height={1920} fps={30} durationInFrames={90}
    calculateMetadata={async ({ props }) => {
      const fmt = { width: 1080, height: 1920, fps: 30, ...(props.format ?? {}) };
      // dữ liệu khuôn mặt (tools/faces) để chữ tự né mặt — không có thì bỏ qua
      let faces = props.faces ?? null;
      if (!faces) { try { const r = await fetch(staticFile("faces.json")); if (r.ok) faces = await r.json(); } catch {} }
      return { width: fmt.width, height: fmt.height, fps: fmt.fps, durationInFrames: Math.max(1, Math.round(props.duration * fmt.fps)), props: { ...props, faces } };
    }}
  />
);
