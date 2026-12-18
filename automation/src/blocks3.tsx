// Khối bổ sung cho video ngắn 9:16: tên + chức danh, trích dẫn, xếp hạng TOP, đếm ngược, mưa emoji,
// chia đôi màn, thẻ kết kênh, checklist, bảng so sánh, tem giá, chữ gõ máy, chữ nhảy từng từ,
// ghim địa điểm, đồng hồ, bong bóng bình luận, nhạc nền tự hạ khi có lời, khung clip ngang nền mờ.
import React from "react";
import { AbsoluteFill, OffthreadVideo, Img, Audio, useCurrentFrame, useVideoConfig, interpolate, spring, Easing, random } from "remotion";
import { Star } from "@remotion/shapes";
import { useTheme, useFont, src, isVideo, stroke, shadowBox } from "./lib";
import { Anim, filterOf } from "./blocks";

type Base = { t0: number; dur: number };
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
/** độ mờ ra ở 6 khung cuối của khối */
const useOut = (dur: number) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const end = Math.round(dur * fps);
  return interpolate(frame, [end - 6, end], [1, 0], clamp);
};
/** tách chữ thành từng ký tự hiển thị (giữ nguyên emoji ghép, dấu tiếng Việt) */
const graphemes = (t: string): string[] => {
  const s = (t || "").normalize("NFC");
  const Seg = (Intl as any).Segmenter;
  if (Seg) return Array.from(new Seg("vi", { granularity: "grapheme" }).segment(s), (x: any) => x.segment as string);
  return Array.from(s);
};
const media = (s: string, start: number, fps: number, muted: boolean, style: React.CSSProperties, volume = 1) =>
  isVideo(s)
    ? <OffthreadVideo src={src(s)} startFrom={Math.round(start * fps)} muted={muted} volume={volume} style={style} />
    : <Img src={src(s)} style={style} />;
const fill: React.CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" };

// ---------- 1. TÊN + CHỨC DANH (lower third) ----------
export const LowerThirdBlock: React.FC<Base & { name: string; role?: string; top?: number; left?: number; align?: string; color?: string; size?: number; font?: string }> = (p) => {
  const th = useTheme();
  const ff = useFont(p.font);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const out = useOut(p.dur);
  const a = spring({ frame, fps, config: { damping: 18, stiffness: 150 } });
  const b = spring({ frame: frame - 7, fps, config: { damping: 18, stiffness: 150 } });
  const size = p.size ?? 60;
  const center = p.align === "center";
  return (
    <div style={{ position: "absolute", top: p.top ?? 900, left: center ? 0 : p.left ?? 56, right: center ? 0 : undefined, display: "flex", flexDirection: "column", alignItems: center ? "center" : "flex-start", fontFamily: ff, opacity: out }}>
      <div style={{ display: "flex", alignItems: "stretch", background: "white", borderRadius: 18, overflow: "hidden", boxShadow: shadowBox, clipPath: `inset(0 ${(1 - a) * 100}% 0 0 round 18px)` }}>
        <div style={{ width: 18, background: p.color ?? th.accent }} />
        <div style={{ padding: "12px 30px 12px 24px", fontWeight: 900, fontSize: size, lineHeight: 1.15, color: th.dark, whiteSpace: "nowrap", transform: `translateX(${(1 - a) * -40}px)` }}>{p.name}</div>
      </div>
      {p.role ? (
        <div style={{ marginTop: 10, marginLeft: center ? 0 : 18, padding: "8px 24px", borderRadius: 14, background: "rgba(17,17,17,0.88)", color: th.primary, fontWeight: 800, fontSize: size * 0.62, whiteSpace: "nowrap", clipPath: `inset(0 ${(1 - b) * 100}% 0 0 round 14px)` }}>{p.role}</div>
      ) : null}
    </div>
  );
};

// ---------- 2. TRÍCH DẪN (quote card) ----------
export const QuoteBlock: React.FC<Base & { text: string; author?: string; top?: number; size?: number; style?: string; color?: string; font?: string; anim?: string }> = (p) => {
  const th = useTheme();
  const ff = useFont(p.font);
  const size = p.size ?? 64;
  const card = p.style !== "plain";
  return (
    <div style={{ position: "absolute", top: p.top ?? 380, left: 60, right: 60 }}>
      <Anim anim={p.anim ?? "up"} dur={p.dur}>
        <div style={{ position: "relative", fontFamily: ff, textAlign: "center", padding: card ? "70px 48px 44px" : "40px 10px", borderRadius: 34, background: card ? "rgba(12,12,12,0.72)" : "transparent", border: card ? `4px solid ${p.color ?? th.primary}` : "none", boxShadow: card ? "0 24px 60px rgba(0,0,0,0.45)" : "none" }}>
          <div style={{ position: "absolute", top: card ? -70 : -60, left: 0, right: 0, fontFamily: "Georgia, serif", fontWeight: 900, fontSize: 220, lineHeight: 1, color: p.color ?? th.primary, textShadow: "0 8px 0 rgba(0,0,0,0.35)" }}>“</div>
          <div style={{ fontWeight: 800, fontSize: size, lineHeight: 1.3, color: th.text, whiteSpace: "pre-line", ...(card ? {} : stroke(10)) }}>{p.text}</div>
          {p.author ? <div style={{ marginTop: 26, fontWeight: 700, fontSize: size * 0.55, color: p.color ?? th.primary, ...(card ? {} : stroke(8)) }}>— {p.author}</div> : null}
        </div>
      </Anim>
    </div>
  );
};

// ---------- 3. XẾP HẠNG TOP-N / BƯỚC SỐ ----------
export const RankBlock: React.FC<Base & { rank: number | string; label?: string; text: string; sub?: string; top?: number; size?: number; color?: string; font?: string }> = (p) => {
  const th = useTheme();
  const ff = useFont(p.font);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const out = useOut(p.dur);
  const a = spring({ frame, fps, config: { damping: 9, stiffness: 200 } });
  const b = spring({ frame: frame - 5, fps, config: { damping: 15, stiffness: 170 } });
  const size = p.size ?? 64;
  const col = p.color ?? th.primary;
  return (
    <div style={{ position: "absolute", top: p.top ?? 200, left: 50, right: 50, display: "flex", alignItems: "center", gap: 22, fontFamily: ff, opacity: out }}>
      <div style={{ flex: "none", minWidth: size * 2.6, height: size * 2.6, borderRadius: size * 0.5, background: col, color: th.dark, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", boxShadow: shadowBox, transform: `scale(${a}) rotate(${(1 - a) * -25 - 4}deg)`, padding: "0 14px" }}>
        {p.label !== "" ? <div style={{ fontWeight: 900, fontSize: size * 0.48, lineHeight: 1, letterSpacing: 2 }}>{p.label ?? "TOP"}</div> : null}
        <div style={{ fontWeight: 900, fontSize: size * 1.55, lineHeight: 1 }}>{p.rank}</div>
      </div>
      <div style={{ minWidth: 0, background: "rgba(12,12,12,0.78)", borderRadius: 24, padding: "18px 28px", transform: `translateX(${(1 - b) * 120}px)`, opacity: b }}>
        <div style={{ fontWeight: 900, fontSize: size, lineHeight: 1.15, color: "white" }}>{p.text}</div>
        {p.sub ? <div style={{ fontWeight: 700, fontSize: size * 0.58, color: col, marginTop: 6 }}>{p.sub}</div> : null}
      </div>
    </div>
  );
};

// ---------- 4. ĐẾM NGƯỢC 3-2-1 ----------
export const CountdownBlock: React.FC<Base & { start?: number; end?: number; go?: string; top?: number; size?: number; color?: string; ring?: boolean; dim?: boolean; font?: string }> = (p) => {
  const th = useTheme();
  const ff = useFont(p.font);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const st = Math.round(p.start ?? 3), en = Math.round(p.end ?? 1);
  const nums: string[] = [];
  for (let n = st; st >= en ? n >= en : n <= en; n += st >= en ? -1 : 1) nums.push(String(n));
  if (p.go) nums.push(p.go);
  const seg = (p.dur * fps) / nums.length;
  const i = Math.min(nums.length - 1, Math.floor(frame / seg));
  const local = frame - i * seg;
  const s = spring({ frame: local, fps, config: { damping: 10, stiffness: 240 } });
  const k = Math.min(1, local / seg);
  const size = p.size ?? 280;
  const col = p.color ?? th.primary;
  const R = size * 0.82;
  const isGo = !!p.go && i === nums.length - 1;
  const out = useOut(p.dur);
  return (
    <AbsoluteFill style={{ background: p.dim === false ? undefined : `rgba(0,0,0,${0.35 * out})` }}>
      <div style={{ position: "absolute", top: p.top ?? 560, left: 0, right: 0, height: R * 2 + 40, display: "flex", alignItems: "center", justifyContent: "center", opacity: out }}>
        {p.ring !== false && !isGo ? (
          <svg width={R * 2 + 40} height={R * 2 + 40} style={{ position: "absolute" }}>
            <circle cx={R + 20} cy={R + 20} r={R} fill="rgba(0,0,0,0.45)" stroke="rgba(255,255,255,0.25)" strokeWidth={16} />
            <circle cx={R + 20} cy={R + 20} r={R} fill="none" stroke={col} strokeWidth={16} strokeLinecap="round" strokeDasharray={2 * Math.PI * R} strokeDashoffset={2 * Math.PI * R * k} transform={`rotate(-90 ${R + 20} ${R + 20})`} />
          </svg>
        ) : null}
        <div style={{ position: "relative", fontFamily: ff, fontWeight: 900, fontSize: isGo ? size * 0.42 : size, lineHeight: 1, color: isGo ? th.dark : "white", background: isGo ? col : "transparent", padding: isGo ? "18px 40px" : 0, borderRadius: 28, whiteSpace: "nowrap", transform: `scale(${0.4 + 0.6 * s})`, ...(isGo ? { boxShadow: shadowBox } : stroke(size * 0.06)) }}>{nums[i]}</div>
      </div>
    </AbsoluteFill>
  );
};

// ---------- 5. MƯA / NỔ EMOJI ----------
export const EmojiBlock: React.FC<Base & { emojis?: string | string[]; mode?: string; count?: number; size?: number; x?: number; y?: number; seed?: number }> = (p) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const list = (Array.isArray(p.emojis) ? p.emojis : String(p.emojis ?? "❤️ 🔥 😍 👍").split(/\s+/)).filter(Boolean);
  const n = Math.max(1, Math.min(80, p.count ?? 18));
  const size = p.size ?? 90;
  const mode = p.mode ?? "burst";
  const t = frame / fps;
  const out = useOut(p.dur);
  const seed = p.seed ?? 1;
  return (
    <AbsoluteFill style={{ pointerEvents: "none", opacity: out }}>
      {Array.from({ length: n }).map((_, i) => {
        const r = (k: string) => random(`${seed}-${i}-${k}`);
        const e = list[i % list.length];
        const sz = size * (0.7 + r("s") * 0.6);
        let x = 0, y = 0, rot = 0, sc = 1, op = 1;
        if (mode === "rain") {
          const delay = r("d") * Math.max(0.1, p.dur - 1.2);
          const tt = t - delay; if (tt < 0) return null;
          const v = 900 + r("v") * 700;
          x = r("x") * width; y = -sz + tt * v; rot = (r("r") - 0.5) * 60 + tt * (r("w") - 0.5) * 200;
          if (y > height + sz) return null;
        } else if (mode === "float") {
          const delay = r("d") * Math.max(0.1, p.dur - 1.5);
          const tt = t - delay; if (tt < 0) return null;
          const life = 2.2 + r("l") * 1.2;
          if (tt > life) return null;
          x = (p.x ?? 900) + Math.sin(tt * 3 + r("p") * 6) * 50 + (r("x") - 0.5) * 120; y = (p.y ?? 1500) - tt * (420 + r("v") * 200);
          sc = interpolate(tt, [0, 0.25], [0.3, 1], clamp); op = interpolate(tt, [life - 0.6, life], [1, 0], clamp);
        } else {
          // burst: nổ từ 1 điểm, rơi theo trọng lực
          const ang = r("a") * Math.PI * 2, sp = 700 + r("v") * 900;
          x = (p.x ?? 540) + Math.cos(ang) * sp * t; y = (p.y ?? 900) + Math.sin(ang) * sp * t * 0.85 + 900 * t * t;
          rot = (r("r") - 0.5) * 540 * t;
          sc = spring({ frame, fps, config: { damping: 12, stiffness: 260 } });
          op = interpolate(t, [1.1, 1.6], [1, 0], clamp);
        }
        return <div key={i} style={{ position: "absolute", left: x - sz / 2, top: y - sz / 2, fontSize: sz, lineHeight: 1, opacity: op, transform: `rotate(${rot}deg) scale(${sc})`, filter: "drop-shadow(0 6px 8px rgba(0,0,0,0.35))" }}>{e}</div>;
      })}
    </AbsoluteFill>
  );
};

// ---------- 6. CHIA ĐÔI MÀN HÌNH 2 CLIP ----------
export const SplitBlock: React.FC<Base & { a: string; b: string; dir?: string; labels?: string[]; startA?: number; startB?: number; audio?: string; ratio?: number; lineColor?: string; font?: string; look?: string }> = (p) => {
  const th = useTheme();
  const ff = useFont(p.font);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame, fps, config: { damping: 18, stiffness: 140 } });
  const h = p.dir === "h";
  const r = Math.max(0.2, Math.min(0.8, p.ratio ?? 0.5)) * 100;
  const [la, lb] = p.labels ?? [];
  const tag = (t: string | undefined, bg: string, pos: React.CSSProperties) => t ? <div style={{ position: "absolute", ...pos, fontFamily: ff, fontWeight: 900, fontSize: 52, color: "white", background: bg, padding: "6px 22px", borderRadius: 14, boxShadow: shadowBox, whiteSpace: "nowrap" }}>{t}</div> : null;
  const st = { ...fill, filter: filterOf(p) };
  const paneA: React.CSSProperties = h ? { left: 0, top: 0, bottom: 0, width: `${r}%`, transform: `translateX(${(1 - s) * -100}%)` } : { left: 0, right: 0, top: 0, height: `${r}%`, transform: `translateY(${(1 - s) * -100}%)` };
  const paneB: React.CSSProperties = h ? { right: 0, top: 0, bottom: 0, width: `${100 - r}%`, transform: `translateX(${(1 - s) * 100}%)` } : { left: 0, right: 0, bottom: 0, height: `${100 - r}%`, transform: `translateY(${(1 - s) * 100}%)` };
  return (
    <AbsoluteFill style={{ background: "black" }}>
      <div style={{ position: "absolute", overflow: "hidden", ...paneA }}>{media(p.a, p.startA ?? 0, fps, p.audio !== "a", st)}{tag(la, "#333", h ? { top: 180, left: 24 } : { top: 170, left: 40 })}</div>
      <div style={{ position: "absolute", overflow: "hidden", ...paneB }}>{media(p.b, p.startB ?? 0, fps, p.audio !== "b", st)}{tag(lb, th.accent, h ? { top: 180, left: 24 } : { top: 30, left: 40 })}</div>
      <div style={{ position: "absolute", background: p.lineColor ?? "white", ...(h ? { top: 0, bottom: 0, left: `${r}%`, width: 10, marginLeft: -5, transform: `scaleY(${s})` } : { left: 0, right: 0, top: `${r}%`, height: 10, marginTop: -5, transform: `scaleX(${s})` }) }} />
    </AbsoluteFill>
  );
};

// ---------- 7. THẺ KẾT KÊNH (theo dõi kênh) ----------
export const EndCardBlock: React.FC<Base & { name: string; handle?: string; avatar?: string; sub?: string; button?: string; top?: number; dim?: boolean; color?: string; font?: string }> = (p) => {
  const th = useTheme();
  const ff = useFont(p.font);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const out = useOut(p.dur);
  const a = spring({ frame, fps, config: { damping: 14, stiffness: 170 } });
  const tapAt = Math.round(0.9 * fps);
  const tap = frame >= tapAt ? spring({ frame: frame - tapAt, fps, config: { damping: 10, stiffness: 260 } }) : 0;
  const pressed = frame >= tapAt + 4;
  const handIn = interpolate(frame, [0.4 * fps, tapAt], [1, 0], { ...clamp, easing: Easing.out(Easing.cubic) });
  const col = p.color ?? th.accent;
  const btn = pressed ? "✓ Đã theo dõi" : p.button ?? "➕ Theo dõi";
  return (
    <AbsoluteFill style={{ background: p.dim === false ? undefined : `rgba(0,0,0,${0.55 * out * Math.min(1, a * 1.5)})` }}>
      <div style={{ position: "absolute", top: p.top ?? 560, left: 90, right: 90, opacity: out, transform: `translateY(${(1 - a) * 260}px) scale(${0.9 + 0.1 * a})`, fontFamily: ff }}>
        <div style={{ background: "white", borderRadius: 40, padding: "120px 40px 46px", textAlign: "center", boxShadow: "0 30px 70px rgba(0,0,0,0.5)", position: "relative" }}>
          <div style={{ position: "absolute", top: -110, left: "50%", marginLeft: -110, width: 220, height: 220, borderRadius: 999, border: `8px solid ${col}`, background: th.primary, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: 110, color: th.dark }}>
            {p.avatar ? <Img src={src(p.avatar)} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : (p.name || "?").trim().charAt(0).toUpperCase()}
          </div>
          <div style={{ fontWeight: 900, fontSize: 66, lineHeight: 1.15, color: th.dark }}>{p.name}</div>
          {p.handle ? <div style={{ fontWeight: 700, fontSize: 40, color: "#777", marginTop: 6 }}>{p.handle}</div> : null}
          {p.sub ? <div style={{ fontWeight: 700, fontSize: 40, color: "#333", marginTop: 18, lineHeight: 1.3 }}>{p.sub}</div> : null}
          <div style={{ position: "relative", display: "inline-block", marginTop: 34 }}>
            <div style={{ fontWeight: 900, fontSize: 54, color: pressed ? th.dark : "white", background: pressed ? "#E8E8E8" : col, padding: "18px 56px", borderRadius: 999, transform: `scale(${1 - 0.08 * tap * (1 - tap) * 4})`, boxShadow: pressed ? "none" : shadowBox, whiteSpace: "nowrap" }}>{btn}</div>
            <div style={{ position: "absolute", right: -30, bottom: -70, fontSize: 110, transform: `translate(${handIn * 160}px, ${handIn * 200}px) scale(${pressed ? 0.9 : 1})`, opacity: frame > tapAt + 25 ? interpolate(frame, [tapAt + 25, tapAt + 35], [1, 0], clamp) : 1 }}>👆</div>
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---------- 8. CHECKLIST có dấu tích ----------
type CheckItem = string | { text: string; ok?: boolean; at?: number };
export const ChecklistBlock: React.FC<Base & { title?: string; items: CheckItem[]; top?: number; size?: number; stagger?: number; font?: string; color?: string }> = (p) => {
  const th = useTheme();
  const ff = useFont(p.font);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const size = p.size ?? 56;
  const col = p.color ?? "#2BD46A";
  return (
    <div style={{ position: "absolute", top: p.top ?? 220, left: 56, right: 56 }}>
      <Anim anim="fade" dur={p.dur}>
        <div style={{ background: "rgba(255,255,255,0.95)", borderRadius: 30, padding: "28px 34px", fontFamily: ff, boxShadow: "0 20px 50px rgba(0,0,0,0.45)" }}>
          {p.title ? <div style={{ fontWeight: 900, fontSize: size * 1.05, color: th.dark, marginBottom: 10, borderBottom: `5px solid ${th.primary}`, paddingBottom: 10 }}>{p.title}</div> : null}
          {(p.items ?? []).map((it, i) => {
            let text = typeof it === "string" ? it : it.text;
            let ok = typeof it === "string" ? true : it.ok !== false;
            if (/^(❌|✗|✘|x:)\s*/i.test(text)) { ok = false; text = text.replace(/^(❌|✗|✘|x:)\s*/i, ""); }
            text = text.replace(/^(✅|✓|✔️?)\s*/, "");
            const at = typeof it === "object" && it.at != null ? it.at - p.t0 : 0.3 + i * (p.stagger ?? 0.6);
            const f0 = Math.round(at * fps);
            const s = spring({ frame: frame - f0, fps, config: { damping: 14 } });
            const draw = interpolate(frame, [f0 + 4, f0 + 14], [0, 1], clamp);
            const mark = ok ? col : th.accent;
            return (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 20, margin: "14px 0", opacity: Math.max(0.25, Math.min(1, s * 1.4)) }}>
                <svg width={size * 1.15} height={size * 1.15} viewBox="0 0 60 60" style={{ flex: "none" }}>
                  <rect x={4} y={4} width={52} height={52} rx={14} fill={frame >= f0 ? mark : "white"} stroke={frame >= f0 ? mark : "#BBB"} strokeWidth={5} />
                  {ok
                    ? <path d="M16 31 L26 41 L45 20" fill="none" stroke="white" strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={45} strokeDashoffset={45 * (1 - draw)} />
                    : <path d="M19 19 L41 41 M41 19 L19 41" fill="none" stroke="white" strokeWidth={7} strokeLinecap="round" strokeDasharray={62} strokeDashoffset={62 * (1 - draw)} />}
                </svg>
                <span style={{ fontWeight: 800, fontSize: size, lineHeight: 1.2, color: frame >= f0 ? th.dark : "#999", textDecoration: !ok && draw >= 1 ? "line-through" : "none", textDecorationColor: th.accent }}>{text}</span>
              </div>
            );
          })}
        </div>
      </Anim>
    </div>
  );
};

// ---------- 9. BẢNG SO SÁNH (sai / đúng, cũ / mới) ----------
export const CompareBlock: React.FC<Base & { left?: string; right?: string; rows: (string[] | { a: string; b: string })[]; top?: number; size?: number; stagger?: number; leftColor?: string; rightColor?: string; font?: string }> = (p) => {
  const th = useTheme();
  const ff = useFont(p.font);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const size = p.size ?? 46;
  const lc = p.leftColor ?? th.accent, rc = p.rightColor ?? "#22C55E";
  const rows = (p.rows ?? []).map((r) => (Array.isArray(r) ? r : [r.a, r.b]));
  const cell: React.CSSProperties = { flex: 1, padding: "16px 18px", fontWeight: 800, fontSize: size, lineHeight: 1.2, textAlign: "center", display: "flex", alignItems: "center", justifyContent: "center" };
  return (
    <div style={{ position: "absolute", top: p.top ?? 260, left: 50, right: 50 }}>
      <Anim anim="up" dur={p.dur}>
        <div style={{ borderRadius: 30, overflow: "hidden", fontFamily: ff, boxShadow: "0 20px 50px rgba(0,0,0,0.5)", background: "rgba(255,255,255,0.96)" }}>
          <div style={{ display: "flex" }}>
            <div style={{ ...cell, background: lc, color: "white", fontWeight: 900, fontSize: size * 1.15 }}>{p.left ?? "❌ SAI"}</div>
            <div style={{ ...cell, background: rc, color: "white", fontWeight: 900, fontSize: size * 1.15 }}>{p.right ?? "✅ ĐÚNG"}</div>
          </div>
          {rows.map(([a, b], i) => {
            const f0 = Math.round((0.4 + i * (p.stagger ?? 0.7)) * fps);
            const sa = spring({ frame: frame - f0, fps, config: { damping: 15 } });
            const sb = spring({ frame: frame - f0 - 6, fps, config: { damping: 15 } });
            return (
              <div key={i} style={{ display: "flex", borderTop: "3px solid #E5E5E5" }}>
                <div style={{ ...cell, color: "#444", opacity: sa, transform: `translateX(${(1 - sa) * -60}px)`, borderRight: "3px solid #E5E5E5" }}>{a}</div>
                <div style={{ ...cell, color: th.dark, opacity: sb, transform: `translateX(${(1 - sb) * 60}px)` }}>{b}</div>
              </div>
            );
          })}
        </div>
      </Anim>
    </div>
  );
};

// ---------- 10. TEM GIÁ / NỔ SALE ----------
export const PriceTagBlock: React.FC<Base & { text: string; sub?: string; x?: number; y?: number; size?: number; color?: string; textColor?: string; shape?: string; rotate?: number; font?: string }> = (p) => {
  const th = useTheme();
  const ff = useFont(p.font);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const out = useOut(p.dur);
  const s = spring({ frame, fps, config: { damping: 8, stiffness: 220 } });
  const D = p.size ?? 320;
  const wob = Math.sin(frame / 5) * 3;
  const shape = p.shape ?? "burst";
  const col = p.color ?? th.accent, tc = p.textColor ?? "white";
  const bg = shape === "burst"
    ? <Star points={16} innerRadius={D * 0.4} outerRadius={D / 2} fill={col} stroke="white" strokeWidth={8} style={{ position: "absolute", left: 0, top: 0, overflow: "visible", filter: "drop-shadow(0 12px 18px rgba(0,0,0,0.4))" }} />
    : <div style={{ position: "absolute", inset: 0, borderRadius: shape === "tag" ? 28 : 999, background: col, border: "8px solid white", boxShadow: "0 12px 30px rgba(0,0,0,0.4)" }} />;
  return (
    <div style={{ position: "absolute", left: (p.x ?? 700) - (shape === "tag" ? D * 0.2 : 0), top: p.y ?? 240, width: shape === "tag" ? D * 1.4 : D, height: shape === "tag" ? D * 0.62 : D, opacity: out, transform: `scale(${s}) rotate(${(p.rotate ?? -10) + wob}deg)`, fontFamily: ff }}>
      {bg}
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", color: tc, textAlign: "center", lineHeight: 1 }}>
        {p.sub ? <div style={{ fontWeight: 800, fontSize: D * 0.13, marginBottom: 6 }}>{p.sub}</div> : null}
        <div style={{ fontWeight: 900, fontSize: Math.min(D * 0.24, (D * (shape === "tag" ? 1.2 : 0.7)) / Math.max(1, String(p.text).length * 0.6)), whiteSpace: "nowrap" }}>{p.text}</div>
      </div>
    </div>
  );
};

// ---------- 11. CHỮ GÕ MÁY ----------
export const TypewriterBlock: React.FC<Base & { text: string; top?: number; size?: number; speed?: number; delay?: number; cursor?: boolean; color?: string; bg?: string; align?: string; font?: string }> = (p) => {
  const th = useTheme();
  const ff = useFont(p.font);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const out = useOut(p.dur);
  const chars = React.useMemo(() => graphemes(p.text), [p.text]);
  const n = Math.max(0, Math.floor((frame / fps - (p.delay ?? 0.15)) * (p.speed ?? 18)));
  const shown = chars.slice(0, n).join("");
  const blink = Math.floor(frame / (fps * 0.45)) % 2 === 0 || n < chars.length;
  const size = p.size ?? 72;
  const hasBg = p.bg !== "none";
  return (
    <div style={{ position: "absolute", top: p.top ?? 320, left: 56, right: 56, textAlign: (p.align as any) ?? "center", opacity: out }}>
      <div style={{ display: "inline-block", position: "relative", textAlign: "left", fontFamily: ff, fontWeight: 800, fontSize: size, lineHeight: 1.3, color: p.color ?? (hasBg ? "white" : th.text), background: hasBg ? (p.bg ?? "rgba(12,12,12,0.78)") : "transparent", padding: hasBg ? "18px 30px" : 0, borderRadius: 22, whiteSpace: "pre-wrap", ...(hasBg ? {} : stroke(10)) }}>
        {/* bản ẩn giữ kích thước khung cố định từ đầu */}
        <span style={{ visibility: "hidden" }}>{p.text}</span>
        <span style={{ position: "absolute", left: hasBg ? 30 : 0, top: hasBg ? 18 : 0, right: hasBg ? 30 : 0 }}>
          {shown}
          {p.cursor !== false ? <span style={{ display: "inline-block", width: size * 0.09, height: size * 1.0, marginLeft: 4, verticalAlign: "-0.15em", background: th.primary, opacity: blink ? 1 : 0 }} /> : null}
        </span>
      </div>
    </div>
  );
};

// ---------- 12. CHỮ NHẢY TỪNG TỪ (kinetic headline) ----------
export const KineticBlock: React.FC<Base & { text: string; top?: number; size?: number; stagger?: number; uppercase?: boolean; color?: string; color2?: string; font?: string }> = (p) => {
  const th = useTheme();
  const ff = useFont(p.font);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const out = useOut(p.dur);
  const size = p.size ?? 110;
  const lines = String(p.text || "").split("\n");
  let wi = 0;
  let inHot = false; // *nhiều chữ* được tô nền: mở bằng * ở đầu chữ, đóng bằng * ở cuối chữ
  return (
    <div style={{ position: "absolute", top: p.top ?? 300, left: 40, right: 40, textAlign: "center", fontFamily: ff, fontWeight: 900, fontSize: size, lineHeight: 1.28, opacity: out }}>
      {lines.map((ln, li) => (
        <div key={li}>
          {ln.split(/\s+/).filter(Boolean).map((raw) => {
            const i = wi++;
            let w0 = raw;
            if (w0.startsWith("*")) { inHot = true; w0 = w0.slice(1); }
            const hot = inHot;
            if (w0.endsWith("*")) { inHot = false; w0 = w0.slice(0, -1); }
            if (!w0) return null;
            const w = p.uppercase === false ? w0 : w0.toUpperCase();
            const f0 = Math.round(i * (p.stagger ?? 0.16) * fps);
            const s = spring({ frame: frame - f0, fps, config: { damping: 9, stiffness: 260 } });
            if (frame < f0) return <span key={i} style={{ display: "inline-block", margin: `4px ${size * 0.2}px`, visibility: "hidden" }}>{w}</span>;
            return (
              <span key={i} style={{ display: "inline-block", margin: `4px ${size * 0.2}px`, padding: hot ? "0 18px" : 0, borderRadius: 18, background: hot ? th.accent : "transparent",
                color: hot ? "white" : i % 2 ? (p.color2 ?? th.primary) : (p.color ?? th.text), transform: `translateY(${(1 - s) * 60}px) scale(${0.3 + 0.7 * s}) rotate(${hot ? -3 : (1 - s) * (i % 2 ? 8 : -8)}deg)`,
                ...(hot ? { boxShadow: shadowBox } : stroke(size * 0.12)) }}>{w}</span>
            );
          })}
        </div>
      ))}
    </div>
  );
};

// ---------- 13. GHIM ĐỊA ĐIỂM ----------
export const PinBlock: React.FC<Base & { place: string; address?: string; top?: number; color?: string; size?: number; font?: string }> = (p) => {
  const th = useTheme();
  const ff = useFont(p.font);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const out = useOut(p.dur);
  const drop = spring({ frame, fps, config: { damping: 9, stiffness: 180 } });
  const card = spring({ frame: frame - 8, fps, config: { damping: 15, stiffness: 160 } });
  const size = p.size ?? 56;
  const col = p.color ?? th.accent;
  const ph = size * 2.4;
  return (
    <div style={{ position: "absolute", top: p.top ?? 170, left: 50, right: 50, display: "flex", alignItems: "center", justifyContent: "center", gap: 16, fontFamily: ff, opacity: out }}>
      <div style={{ position: "relative", width: ph * 0.78, height: ph, flex: "none", transform: `translateY(${(1 - drop) * -260}px)` }}>
        <svg viewBox="0 0 78 100" width={ph * 0.78} height={ph} style={{ filter: "drop-shadow(0 8px 10px rgba(0,0,0,0.45))" }}>
          <path d="M39 98 C39 98 4 58 4 37 A35 35 0 0 1 74 37 C74 58 39 98 39 98 Z" fill={col} stroke="white" strokeWidth={5} />
          <circle cx={39} cy={37} r={14} fill="white" />
        </svg>
      </div>
      <div style={{ minWidth: 0, background: "white", borderRadius: 24, padding: "14px 28px", boxShadow: shadowBox, clipPath: `inset(0 ${(1 - card) * 100}% 0 0 round 24px)` }}>
        <div style={{ fontWeight: 900, fontSize: size, lineHeight: 1.15, color: th.dark }}>{p.place}</div>
        {p.address ? <div style={{ fontWeight: 700, fontSize: size * 0.6, color: "#666", marginTop: 4 }}>{p.address}</div> : null}
      </div>
    </div>
  );
};

// ---------- 14. ĐỒNG HỒ / BẤM GIỜ ----------
const mmss = (s: number) => { const v = Math.max(0, Math.round(s)); const h = Math.floor(v / 3600), m = Math.floor((v % 3600) / 60), x = v % 60; return (h ? `${h}:${String(m).padStart(2, "0")}` : String(m).padStart(2, "0")) + ":" + String(x).padStart(2, "0"); };
export const TimerBlock: React.FC<Base & { startSec?: number; endSec?: number; label?: string; top?: number; size?: number; style?: string; color?: string; font?: string }> = (p) => {
  const th = useTheme();
  const ff = useFont(p.font);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const out = useOut(p.dur);
  const a = spring({ frame, fps, config: { damping: 12, stiffness: 200 } });
  const st = p.startSec ?? 0, en = p.endSec ?? 15 * 60;
  const k = interpolate(frame, [0.3 * fps, Math.max(0.3 * fps + 1, p.dur * fps - 0.4 * fps)], [0, 1], { ...clamp, easing: Easing.inOut(Easing.quad) });
  const v = st + (en - st) * k;
  const size = p.size ?? 96;
  const col = p.color ?? th.primary;
  const R = size * 0.62;
  const total = Math.max(Math.abs(en - st), 1);
  const frac = Math.abs(v - st) / total;
  return (
    <div style={{ position: "absolute", top: p.top ?? 170, left: 0, right: 0, display: "flex", justifyContent: "center", opacity: out, fontFamily: ff }}>
      <div style={{ display: "flex", alignItems: "center", gap: 24, background: "rgba(12,12,12,0.8)", borderRadius: 999, padding: "14px 40px 14px 16px", boxShadow: shadowBox, transform: `scale(${0.6 + 0.4 * a})` }}>
        {p.style !== "digital" ? (
          <svg width={R * 2 + 12} height={R * 2 + 12}>
            <circle cx={R + 6} cy={R + 6} r={R} fill="white" />
            <path d={`M ${R + 6} ${R + 6} L ${R + 6} 6 A ${R} ${R} 0 ${frac > 0.5 ? 1 : 0} 1 ${R + 6 + R * Math.sin(frac * 2 * Math.PI)} ${R + 6 - R * Math.cos(frac * 2 * Math.PI)} Z`} fill={col} opacity={frac > 0.999 ? 0 : 1} />
            {frac > 0.999 ? <circle cx={R + 6} cy={R + 6} r={R} fill={col} /> : null}
            <line x1={R + 6} y1={R + 6} x2={R + 6 + R * 0.85 * Math.sin(frac * 2 * Math.PI)} y2={R + 6 - R * 0.85 * Math.cos(frac * 2 * Math.PI)} stroke={th.dark} strokeWidth={6} strokeLinecap="round" />
            <circle cx={R + 6} cy={R + 6} r={7} fill={th.dark} />
          </svg>
        ) : <div style={{ fontSize: size * 0.9, lineHeight: 1 }}>⏱️</div>}
        <div>
          <div style={{ fontWeight: 900, fontSize: size, lineHeight: 1, color: "white", fontVariantNumeric: "tabular-nums" }}>{mmss(v)}</div>
          {p.label ? <div style={{ fontWeight: 800, fontSize: size * 0.4, color: col, marginTop: 6, whiteSpace: "nowrap" }}>{p.label}</div> : null}
        </div>
      </div>
    </div>
  );
};

// ---------- 15. BONG BÓNG BÌNH LUẬN (yếu tố thiết kế — chỉ dùng bình luận có thật) ----------
export const CommentBlock: React.FC<Base & { name: string; text: string; avatar?: string; likes?: string; platform?: string; top?: number; size?: number; font?: string }> = (p) => {
  const th = useTheme();
  const ff = useFont(p.font);
  const size = p.size ?? 46;
  const av = (d: number) => (
    <div style={{ width: d, height: d, flex: "none", borderRadius: 999, overflow: "hidden", background: th.primary, color: th.dark, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: d * 0.5 }}>
      {p.avatar ? <Img src={src(p.avatar)} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : (p.name || "?").trim().charAt(0).toUpperCase()}
    </div>
  );
  if (p.platform === "tiktok") {
    // kiểu sticker "Trả lời bình luận của …"
    return (
      <div style={{ position: "absolute", top: p.top ?? 300, left: 70, right: 70, display: "flex", justifyContent: "center" }}>
        <Anim anim={"pop"} dur={p.dur}>
          <div style={{ background: "white", borderRadius: 26, padding: "20px 28px", fontFamily: ff, boxShadow: "0 16px 40px rgba(0,0,0,0.45)", maxWidth: 900 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14, fontWeight: 700, fontSize: size * 0.62, color: "#888" }}>{av(size * 1.2)}<span>Trả lời bình luận của <b style={{ color: "#333" }}>{p.name}</b></span></div>
            <div style={{ fontWeight: 800, fontSize: size, lineHeight: 1.25, color: "#111", marginTop: 12 }}>{p.text}</div>
          </div>
        </Anim>
      </div>
    );
  }
  return (
    <div style={{ position: "absolute", top: p.top ?? 300, left: 50, right: 50 }}>
      <Anim anim="slide" dur={p.dur} origin="left center">
        <div style={{ display: "flex", alignItems: "flex-start", gap: 18, fontFamily: ff }}>
          {av(size * 2)}
          <div style={{ minWidth: 0 }}>
            <div style={{ background: "#F0F2F5", borderRadius: 30, padding: "16px 28px", boxShadow: "0 12px 30px rgba(0,0,0,0.4)" }}>
              <div style={{ fontWeight: 800, fontSize: size * 0.72, color: "#050505" }}>{p.name}</div>
              <div style={{ fontWeight: 600, fontSize: size, lineHeight: 1.25, color: "#050505", marginTop: 4 }}>{p.text}</div>
            </div>
            <div style={{ display: "flex", gap: 26, marginTop: 8, marginLeft: 22, fontWeight: 800, fontSize: size * 0.58, color: "white", ...stroke(6) }}>
              <span>Thích</span><span>Phản hồi</span>{p.likes ? <span>👍❤️ {p.likes}</span> : null}
            </div>
          </div>
        </div>
      </Anim>
    </div>
  );
};

// ---------- 16. NHẠC NỀN tự hạ âm lượng khi có lời nói (ducking) ----------
export const MusicBlock: React.FC<Base & { src: string; volume?: number; duck?: number; ramp?: number; pad?: number; fadeIn?: number; fadeOut?: number; start?: number; loop?: boolean; __speech?: [number, number][] }> = (p) => {
  const { fps } = useVideoConfig();
  const v = p.volume ?? 0.15, dv = p.duck ?? Math.min(v, 0.04);
  const ramp = Math.max(0.05, p.ramp ?? 0.3), pad = p.pad ?? 0.12;
  const sp = p.__speech ?? [];
  const total = p.dur * fps;
  const fi = (p.fadeIn ?? 0.5) * fps, fo = (p.fadeOut ?? 1) * fps;
  return (
    <Audio src={src(p.src)} loop={p.loop !== false} startFrom={Math.round((p.start ?? 0) * fps)}
      volume={(f) => {
        const t = p.t0 + f / fps;
        // khoảng cách (giây) tới đoạn có lời gần nhất -> 0 = đang nói
        let d = Infinity;
        for (const [a, b] of sp) { const x = t < a - pad ? a - pad - t : t > b + pad ? t - b - pad : 0; if (x < d) d = x; if (d === 0) break; }
        const k = Math.min(1, d / ramp);
        const env = Math.min(fi > 0 ? Math.min(1, f / fi) : 1, fo > 0 ? Math.min(1, Math.max(0, (total - f) / fo)) : 1);
        return (dv + (v - dv) * k) * env;
      }} />
  );
};
/** gộp chữ phụ đề thành các đoạn có lời (khoảng nghỉ < gap giây thì nối liền) */
export const speechSpans = (words: { s: number; e: number }[] = [], gap = 0.35): [number, number][] => {
  const ws = [...words].filter((w) => w && w.e > w.s).sort((a, b) => a.s - b.s);
  const out: [number, number][] = [];
  for (const w of ws) {
    const last = out[out.length - 1];
    if (last && w.s - last[1] < gap) last[1] = Math.max(last[1], w.e);
    else out.push([w.s, w.e]);
  }
  return out;
};

// ---------- 17. KHUNG CLIP NGANG NỀN MỜ ----------
export const BlurFrameBlock: React.FC<Base & { src: string; start?: number; muted?: boolean; volume?: number; y?: number; scale?: number; aspect?: number; blur?: number; dimBg?: number; radius?: number; look?: string; anim?: string }> = (p) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame, fps, config: { damping: 16, stiffness: 150 } });
  const sc = p.scale ?? 1;
  const st = p.start ?? 0;
  const fg: React.CSSProperties = { width: "100%", height: "100%", objectFit: "cover", filter: filterOf(p) };
  const h = 1080 / Math.max(0.5, p.aspect ?? 16 / 9);
  return (
    <AbsoluteFill style={{ background: "black", overflow: "hidden" }}>
      <AbsoluteFill style={{ transform: "scale(1.15)" }}>
        {media(p.src, st, fps, true, { ...fill, filter: `blur(${p.blur ?? 40}px) brightness(${1 - (p.dimBg ?? 0.35)}) saturate(1.2)` })}
      </AbsoluteFill>
      <div style={{ position: "absolute", left: 0, right: 0, top: (p.y ?? 960) - h / 2, height: h, transform: `scale(${sc * (p.anim === "none" ? 1 : 0.9 + 0.1 * s)})`, opacity: p.anim === "none" ? 1 : Math.min(1, s * 1.5), borderRadius: p.radius ?? 0, overflow: "hidden" }}>
        {media(p.src, st, fps, p.muted ?? false, fg, p.volume ?? 1)}
      </div>
    </AbsoluteFill>
  );
};
