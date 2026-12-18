// Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — engine/hf.js + engine/hf_seek.js (khối HyperFrames © HeyGen, Apache-2.0, hf/LICENSE-HyperFrames.txt)
// Lớp type "hf": nhúng 1 khối HyperFrames (~/apps/shin-su-media/automation/hf/<block>/index.html) bằng iframe, mỗi khung tua iframe
// tới đúng thời điểm rồi mới cho Remotion chụp (delayRender/continueRender) → dựng tất định, khung nào cũng như nhau.
// Props layer: { type:"hf", block, from, to, x?, y? (tâm, px khung 1080×1920), size? (% so với cỡ mặc định),
//   fit?: "contain"|"cover" (chỉ khối full), speed?=1, offset?=0 (giây vào khối), loop?=false, fade?=0.2 (giây),
//   vars?: {id: giá trị}, texts?: {"số": "chữ"} }
// Dự án cần symlink `hf` → ~/apps/shin-su-media/automation/hf (Remotion --public-dir=<dự án>).
import React, { useLayoutEffect, useRef, useState } from "react";
import { AbsoluteFill, continueRender, delayRender, useCurrentFrame, useVideoConfig } from "remotion";
import { src } from "../lib";
import CATALOG from "../../hf/catalog.json";

type Blk = { block: string; w: number; h: number; dur: number; layer: string; box: [number, number, number, number]; vi: Record<string, any>; vit: Record<string, any> };
const BY: Record<string, Blk> = Object.fromEntries((CATALOG as any).blocks.map((b: Blk) => [b.block, b]));
export const HF_BLOCKS = BY;

export type HfProps = {
  block: string; x?: number; y?: number; size?: number; fit?: "contain" | "cover";
  speed?: number; offset?: number; loop?: boolean; fade?: number;
  vars?: Record<string, any>; texts?: Record<string, string>;
  t0?: number; dur?: number;
};

const DW = 1080, DH = 1920; // khung thiết kế Video Kit
const clampN = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const hash = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };

/** vị trí + tỉ lệ mặc định — y hệt place() của engine/hf.js */
export function hfPlace(s: HfProps, b: Blk) {
  const nat = Math.min(DW / b.w, DH / b.h), [bx, by, bw, bh] = b.box;
  if (b.layer === "full") {
    const k = (s.fit === "cover" ? Math.max(DW / b.w, DH / b.h) : nat) * (s.size ?? 100) / 100;
    return { k, bx: 0, by: 0, bw: b.w, bh: b.h, x: s.x ?? DW / 2, y: s.y ?? DH / 2 };
  }
  const boost = Math.min(2.2, Math.max(1, (b.w / b.h) / (DW / DH) * .7));
  const k = Math.min(nat * boost, DW * .94 / bw, DH * .9 / bh) * (s.size ?? 100) / 100;
  const cx = boost > 1 ? DW / 2 : (bx + bw / 2) * nat + (DW - b.w * nat) / 2, cy = (by + bh / 2) / b.h * DH;
  const half = bh * k / 2;
  return { k, bx, by, bw, bh, x: s.x ?? cx, y: s.y ?? clampN(cy, half + 20, DH - half - 20) };
}

/** tua mọi timeline GSAP (window.__timelines, cộng data-start lồng nhau) + animation CSS/WAAPI tới giây t — y hệt engine/hf_seek.js */
export function hfSeek(w: any, t: number) {
  const doc = w.document, tls = w.__timelines || {};
  for (const el of doc.querySelectorAll("[data-composition-id]")) {
    const tl = tls[el.getAttribute("data-composition-id")];
    if (!tl) continue;
    let st = 0;
    for (let e = el; e; e = e.parentElement && e.parentElement.closest("[data-composition-id]")) st += parseFloat(e.getAttribute("data-start")) || 0;
    const lt = Math.max(0, t - st);
    try { if (tl.pause) tl.pause(); if (tl.totalTime) tl.totalTime(lt, false); else if (tl.seek) tl.seek(lt, false); } catch { /* timeline của khối lỗi */ }
  }
  if (doc.getAnimations) for (const a of doc.getAnimations()) { try { a.pause(); a.currentTime = t * 1000; } catch { /* đã xong/bị gỡ */ } }
}

declare global { interface Window { HF_VARS?: Record<string, any>; HF_TEXTS?: Record<string, any> } }
const isImg = (v: any) => typeof v === "string" && /\.(jpe?g|png|webp|gif|svg|mp4)$/i.test(v) && !/^(https?:|data:|file:)/.test(v);
const absUrl = (v: any) => (isImg(v) ? new URL(src(v), window.location.href).href : v);
const raf2 = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export const HfBlock: React.FC<HfProps> = (s) => {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const b = BY[s.block];
  const ifr = useRef<HTMLIFrameElement>(null);
  const ready = useRef<{ k: string; p: Promise<void>; res: () => void } | null>(null);
  // chờ iframe nạp xong (font + __hf.buildReady) — tối đa 20s, quá thì vẫn vẽ (không treo cả video)
  const loadDone = useRef(false);
  const [loadH] = useState(() => (b ? delayRender(`hf nạp ${s.block}`, { timeoutInMilliseconds: 60000 }) : null));

  const vars = { ...(b?.vi || {}), ...(s.vars || {}) }, texts = { ...(b?.vit || {}), ...(s.texts || {}) };
  const key = `${s.block}~${hash(JSON.stringify([vars, texts]))}~${s.t0 ?? 0}`;
  // đặt biến/chữ ở trang cha TRƯỚC khi iframe nạp (shim trong khối đọc parent.HF_VARS[window.name])
  if (typeof window !== "undefined") {
    window.HF_VARS = window.HF_VARS || {}; window.HF_TEXTS = window.HF_TEXTS || {};
    window.HF_VARS[key] = Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, absUrl(v)]));
    window.HF_TEXTS[key] = texts;
  }

  // iframe mới (đổi vars/texts → đổi key) thì chờ nạp lại
  if (!ready.current || ready.current.k !== key) { let res!: () => void; const p = new Promise<void>((r) => (res = r)); ready.current = { k: key, p, res }; }

  const lt = frame / fps;
  let bt = 0;
  if (b) { bt = Math.max(0, lt * (s.speed || 1) + (s.offset || 0)); bt = s.loop ? bt % b.dur : Math.min(bt, b.dur - 1e-3); }

  const onLoad = async () => {
    try {
      const w: any = ifr.current?.contentWindow, d = w?.document;
      if (w && d) {
        // lỗi gốc của bản nhập: khối con có id="root" trùng khối demo ngoài → ăn luật `#root{width:1920px;height:1080px}`
        // của trang ngoài, nội dung lệch ra khỏi khung chứa (conic-progress-ring, marker-highlight…). Ép về đúng khung chứa.
        const fix = d.createElement("style");
        fix.textContent = "[data-hf-host]>#root{width:100%!important;height:100%!important}";
        d.head.appendChild(fix);
        if (b.layer !== "full") { const st = d.createElement("style"); st.textContent = "html,body{background:transparent!important}"; d.head.appendChild(st); }
        await Promise.race([Promise.all([d.fonts?.ready, w.__hf?.buildReady]), wait(20000)]);
        // khối nạp dữ liệu sau onload (world-map: d3.json → mới vẽ nước) — chờ mạng trong iframe yên 200ms (tối đa 5s)
        const nRes = () => { try { return w.performance.getEntriesByType("resource").length; } catch { return 0; } };
        for (let n = -1, still = 0, t = 0; still < 2 && t < 5000; t += 100) { await wait(100); const m = nRes(); still = m === n ? still + 1 : 0; n = m; }
        await d.fonts?.ready;
      }
    } catch (e) { console.warn("hf nạp", s.block, e); }
    ready.current!.res();
    if (loadH !== null && !loadDone.current) { loadDone.current = true; continueRender(loadH); }
  };

  // mỗi khung: tua iframe → chờ 2 nhịp vẽ → mới cho chụp
  useLayoutEffect(() => {
    if (!b) return;
    const h = delayRender(`hf tua ${s.block} ${bt.toFixed(3)}`, { timeoutInMilliseconds: 60000 });
    let done = false;
    const fin = () => { if (!done) { done = true; continueRender(h); } };
    ready.current!.p.then(async () => {
      try { hfSeek(ifr.current!.contentWindow, bt); } catch (e) { console.warn("hf tua", s.block, e); }
      await raf2();
      fin();
    });
    return fin;
  }, [bt, key]);

  if (!b) return null;
  // KHỐI TOÀN KHUNG (16:9, có nền) trong video dọc: bản gốc AVS đặt thành DẢI dính 2 mép chắn ngang video (preview mẫu của repo cũng vậy).
  // Video Kit: mặc định thành THẺ NỔI bo góc rộng 84% ở vùng trên + bóng đổ + nảy nhẹ (fit:"cover" = phủ kín như cảnh chèn; card:false = dải như gốc).
  const card = b.layer === "full" && s.fit !== "cover" && (s as any).card !== false && b.w > b.h;
  const p0 = hfPlace(s, b);
  const kc = (DW * 0.84 / b.w) * ((s.size ?? 100) / 100); // thẻ rộng 84%: đặt ngay dưới vùng an toàn trên (240px) — tránh đầu người ở giữa khung
  const p = card ? { ...p0, k: kc, bx: 0, by: 0, bw: b.w, bh: b.h, x: s.x ?? DW / 2, y: s.y ?? 250 + (b.h * kc) / 2 } : p0;
  const w = p.bw * p.k, h = p.bh * p.k;
  const D = s.dur ?? b.dur, fd = s.fade ?? .2;
  const op = fd > 0 ? clampN(Math.min(lt / fd, (D - lt) / fd), 0, 1) : 1;
  const S = width / DW;
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div style={{ position: "absolute", left: 0, top: 0, width: DW, height: DH, transform: `scale(${S})`, transformOrigin: "0 0" }}>
        <div style={{ position: "absolute", left: p.x - w / 2, top: p.y - h / 2, width: w, height: h, opacity: op,
          ...(card ? { overflow: "hidden", borderRadius: 36, boxShadow: "0 24px 70px rgba(0,0,0,0.45)", transform: `scale(${0.94 + 0.06 * op})` } : { overflow: "visible" }) }}>
          <iframe
            ref={ifr} name={key} key={key} src={src(`hf/${s.block}/index.html`)} scrolling="no" onLoad={onLoad}
            style={{ position: "absolute", left: 0, top: 0, width: b.w, height: b.h, border: 0, background: "transparent", colorScheme: "normal",
              transformOrigin: "0 0", transform: `translate(${-p.bx * p.k}px,${-p.by * p.k}px) scale(${p.k})` }}
          />
        </div>
      </div>
    </AbsoluteFill>
  );
};
export default HfBlock;
