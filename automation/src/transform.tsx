// BIẾN ĐỔI CHUNG CHO MỌI LỚP (Video Kit Studio, 11/11/2026) — kéo / đổi cỡ / xoay / mờ / keyframe thống nhất, xem trước = bản dựng.
// Trường tuỳ chọn trên layer (đơn vị khung 1080×1920):
//   tx, ty  dời ngang/dọc (px)        sc  tỉ lệ (1 = gốc)        rot  xoay (độ)        op  độ mờ 0..1
//   ox, oy  tâm biến đổi (px, mặc định tâm khung 540, 960)
//   kf      keyframe: { tx: [{ t, v, e? }], ty: […], sc: […], rot: […], op: […] }  — t = giây tính từ ĐẦU LỚP, v = giá trị,
//           e = easing của đoạn TỪ keyframe này tới keyframe sau: linear (mặc định) | ease | easeIn | easeOut | easeInOut | hold
//           Có keyframe thì giá trị keyframe THAY giá trị tĩnh; trước keyframe đầu / sau keyframe cuối giữ nguyên giá trị đầu/cuối.
// Lớp KHÔNG có trường nào ở trên -> bọc bằng div display:contents (không tạo hộp) => dựng y hệt trước (tests/studio kiểm md5).
// Ngăn B (11/11/2026) thêm: hoạt ảnh vào/ra/lặp `ani`, điều chỉnh màu `adj`, lật `flipX/flipY`, kiểu chữ chung `ts` (src/studio-blocks/),
//   audio/sfx/music: `speed` (studio-blocks/audio.tsx) · video: `fit: "blur"` (vừa khung + nền mờ), `fadeIn/fadeOut` âm thanh, keyframe âm lượng `kf.vol` (0..1+, thay `volume`).
import React from "react";
import { AbsoluteFill, Easing, OffthreadVideo, useCurrentFrame, useVideoConfig } from "remotion";
import { src as fileSrc } from "./lib";
import { aniAt, aniCss, hasAni } from "./studio-blocks/anim";
import { adjFilter, hasAdj, textStyleCss } from "./studio-blocks/adjust";
import { needSpeedAudio, SpeedAudio } from "./studio-blocks/audio";

export type Keyframe = { t: number; v: number; e?: string };
export type KfProp = "tx" | "ty" | "sc" | "rot" | "op";
/** keyframe âm lượng (chỉ video): kf.vol */
export type KfAny = KfProp | "vol";
export const KF_PROPS: KfProp[] = ["tx", "ty", "sc", "rot", "op"];
export const IDENTITY: Record<KfProp, number> = { tx: 0, ty: 0, sc: 1, rot: 0, op: 1 };
/** Khối tự dùng trường này với nghĩa riêng của nó -> lớp bọc KHÔNG áp lại (vd sticker tự xoay quanh tâm sticker bằng "rot") */
export const NATIVE_PROPS: Record<string, KfProp[]> = { sticker: ["rot"] };

export const EASINGS: Record<string, (x: number) => number> = {
  linear: (x) => x,
  ease: Easing.bezier(0.25, 0.1, 0.25, 1),
  easeIn: Easing.bezier(0.42, 0, 1, 1),
  easeOut: Easing.bezier(0, 0, 0.58, 1),
  easeInOut: Easing.bezier(0.42, 0, 0.58, 1),
  hold: (x) => (x >= 1 ? 1 : 0),
};

/** Giá trị keyframe tại giây t (tính từ đầu lớp). list rỗng -> undefined. */
export function kfValue(list: Keyframe[] | undefined, t: number): number | undefined {
  if (!Array.isArray(list) || !list.length) return undefined;
  const ks = list.filter((k) => k && Number.isFinite(k.t) && Number.isFinite(k.v)).sort((a, b) => a.t - b.t);
  if (!ks.length) return undefined;
  if (t <= ks[0].t) return ks[0].v;
  const last = ks[ks.length - 1];
  if (t >= last.t) return last.v;
  for (let i = 0; i < ks.length - 1; i++) {
    const a = ks[i], b = ks[i + 1];
    if (t >= a.t && t < b.t) {
      const x = b.t > a.t ? (t - a.t) / (b.t - a.t) : 1;
      const f = EASINGS[a.e ?? "linear"] ?? EASINGS.linear;
      return a.v + (b.v - a.v) * f(x);
    }
  }
  return last.v;
}

/** Lớp có dùng biến đổi chung không (bỏ qua trường mà khối tự dùng) */
export function hasTransform(l: Record<string, any>): boolean {
  const own = l.style_event?.category === "stickers" ? [] : NATIVE_PROPS[l.type] ?? [];
  for (const k of KF_PROPS) {
    if (own.includes(k)) continue;
    if (typeof l[k] === "number") return true;
    if (Array.isArray(l.kf?.[k]) && l.kf[k].length) return true;
  }
  return false;
}

/** Giá trị biến đổi của lớp tại giây t (tính từ đầu lớp) */
export function transformAt(l: Record<string, any>, t: number): Record<KfProp, number> {
  const own = l.style_event?.category === "stickers" ? [] : NATIVE_PROPS[l.type] ?? [];
  const out = { ...IDENTITY };
  for (const k of KF_PROPS) {
    if (own.includes(k)) continue;
    const v = kfValue(l.kf?.[k], t) ?? (typeof l[k] === "number" ? l[k] : undefined);
    if (v !== undefined && Number.isFinite(v)) out[k] = v;
  }
  return out;
}

/** Chuỗi CSS transform (thứ tự: dời -> xoay -> phóng quanh tâm ox,oy) */
export const transformCss = (v: Record<KfProp, number>) => `translate(${v.tx}px, ${v.ty}px) rotate(${v.rot}deg) scale(${v.sc})`;

/** Lớp cần hộp bọc thật (có biến đổi / hoạt ảnh / màu / lật) */
export const needsBox = (l: Record<string, any>) => hasTransform(l) || hasAni(l.ani) || hasAdj(l.adj) || !!l.flipX || !!l.flipY;

/** Ma trận lật (sau tỉ lệ) */
export const flipCss = (l: Record<string, any>) => (l.flipX || l.flipY ? ` scale(${l.flipX ? -1 : 1}, ${l.flipY ? -1 : 1})` : "");

/** Âm lượng video theo thời gian (giây từ đầu lớp): keyframe kf.vol thay volume; fadeIn/fadeOut nhân thêm */
export function videoVolumeAt(l: Record<string, any>, t: number, dur: number): number {
  const base = kfValue(l.kf?.vol, t) ?? (typeof l.volume === "number" ? l.volume : 1);
  const fi = Number(l.fadeIn) || 0, fo = Number(l.fadeOut) || 0;
  const env = Math.min(fi > 0 ? Math.min(1, t / fi) : 1, fo > 0 ? Math.min(1, Math.max(0, (dur - t) / fo)) : 1);
  return Math.max(0, base * env);
}
const needVolFn = (l: Record<string, any>) => l.type === "video" && ((Array.isArray(l.kf?.vol) && l.kf.vol.length > 0) || Number(l.fadeIn) > 0 || Number(l.fadeOut) > 0);

const Moving: React.FC<{ l: Record<string, any>; id: string; dur: number; children: React.ReactNode }> = ({ l, id, dur, children }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = frame / fps;
  const v = transformAt(l, t);
  const ox = l.ox ?? width / 2, oy = l.oy ?? height / 2;
  const adj = adjFilter(l.adj, id);
  const ani = hasAni(l.ani) ? aniCss(aniAt(l.ani, t, dur), l.ani, width, height, ox, oy) : null;
  const full: React.CSSProperties = { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, width: "100%", height: "100%", display: "flex", flexDirection: "column" };
  return (
    <>
      {adj.svg}
      <div data-vk-layer={id} style={{ ...full, transform: transformCss(v) + flipCss(l), transformOrigin: `${ox}px ${oy}px`, opacity: Math.max(0, Math.min(1, v.op)), ...(adj.css ? { filter: adj.css } : {}) }}>
        {ani ? <div data-vk-anim="" style={{ ...full, ...ani }}>{children}</div> : children}
      </div>
    </>
  );
};

/** Nền mờ cho video "vừa khung + nền mờ" (fit: "blur") — nằm dưới, không theo biến đổi của lớp */
const BlurBg: React.FC<{ l: Record<string, any> }> = ({ l }) => {
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <OffthreadVideo src={fileSrc(l.src)} startFrom={Math.round((l.start ?? 0) * fps)} muted playbackRate={l.speed ?? 1}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", filter: "blur(40px) brightness(0.8)", transform: "scale(1.15)" }} />
    </AbsoluteFill>
  );
};

/** Bọc nội dung 1 lớp: luôn có data-vk-layer="<id>" để Studio tìm được lớp trên khung xem trước */
export const LayerFrame: React.FC<{ l: Record<string, any>; id: string; children: React.ReactNode }> = ({ l, id, children }) => {
  const { fps, durationInFrames } = useVideoConfig();
  const el = React.isValidElement(children) ? (children as React.ReactElement<any>) : null;
  const dur = typeof el?.props?.dur === "number" ? el.props.dur : durationInFrames / fps;
  // video: âm lượng theo keyframe/fade, khung "nền mờ" -> khối dựng kiểu "vừa khung"
  let kids: React.ReactNode = children;
  if (el && needSpeedAudio(l)) kids = <SpeedAudio l={l} t0={el.props.t0 ?? 0} dur={dur} />; // âm thanh đổi tốc độ (khối gốc chưa có playbackRate)
  const blurBg = l.type === "video" && l.fit === "blur" && !!l.src;
  if (el && (needVolFn(l) || blurBg)) {
    const extra: Record<string, any> = {};
    if (needVolFn(l)) extra.volume = (f: number) => videoVolumeAt(l, f / fps, dur);
    if (blurBg) extra.fit = "contain";
    kids = React.cloneElement(el, extra);
  }
  const css = textStyleCss(l.ts, id, l.type);
  const style = css ? <style>{css}</style> : null;
  const bg = blurBg ? <BlurBg l={l} /> : null;
  if (needsBox(l)) return <>{bg}<Moving l={l} id={id} dur={dur}>{style}{kids}</Moving></>;
  if (!style && !bg && kids === children) return <div data-vk-layer={id} style={{ display: "contents" }}>{children}</div>;
  return <>{bg}<div data-vk-layer={id} style={{ display: "contents" }}>{style}{kids}</div></>;
};
