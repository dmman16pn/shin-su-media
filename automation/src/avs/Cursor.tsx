// Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — engine/packs/screencast.js (sc_cursor, sc_click), references/pack-screencast.md
// CON TRỎ + VÒNG CLICK cho video quay màn hình. Toạ độ 0..1 theo khung (hoặc theo vùng `area` nếu màn hình chỉ chiếm 1 phần khung).
import React from "react";
import { useTheme } from "../lib";
import { Base, useT, useDims, cl, easeInOutCubic, easeOutCubic } from "./_util";

type Pt = { t: number; x: number; y: number; dur?: number };

export const CursorBlock: React.FC<Base & {
  clicks?: Pt[]; keys?: Pt[]; area?: { x: number; y: number; w: number; h: number }; size?: number;
  style?: "mac" | "dot"; color?: string; ring?: number; lead?: number; hideIdle?: number;
}> = (p) => {
  const th = useTheme();
  const { now } = useT(p.t0);
  const { W, H, u } = useDims();
  const A = p.area ?? { x: 0, y: 0, w: W, h: H };
  const map = (q: { x: number; y: number }) => ({ x: A.x + q.x * A.w, y: A.y + q.y * A.h });
  const clicks = (p.clicks ?? []).slice().sort((a, b) => a.t - b.t);
  // không có keys: con trỏ tới mỗi điểm click sớm `lead` giây (mặc định .35 — như screen_focus.py)
  const lead = p.lead ?? 0.35;
  const keys: Pt[] = (p.keys?.length ? p.keys : clicks.map((c) => ({ t: c.t - lead, x: c.x, y: c.y }))).slice().sort((a, b) => a.t - b.t);
  if (!keys.length) return null;
  // vị trí: tới điểm k đúng lúc k.t, di chuyển easeInOutCubic trong `dur` (.55 s) trước đó, có cong nhẹ
  let pos = map(keys[0]);
  for (let i = 1; i < keys.length; i++) {
    const a = map(keys[i - 1]), b = map(keys[i]);
    const d = keys[i].dur ?? Math.min(0.55, Math.max(0.2, keys[i].t - keys[i - 1].t));
    const k = easeInOutCubic((now - (keys[i].t - d)) / d);
    if (now < keys[i].t - d) break;
    const bend = Math.sin(k * Math.PI) * Math.hypot(b.x - a.x, b.y - a.y) * 0.08;
    const nx = -(b.y - a.y), ny = b.x - a.x, nl = Math.hypot(nx, ny) || 1;
    pos = { x: a.x + (b.x - a.x) * k + (nx / nl) * bend, y: a.y + (b.y - a.y) * k + (ny / nl) * bend };
  }
  // nhún khi bấm
  let press = 0;
  for (const c of clicks) { const d = now - c.t; if (d > -0.06 && d < 0.18) press = Math.max(press, Math.sin(cl((d + 0.06) / 0.24) * Math.PI)); }
  const z = (p.size ?? 2.6) * u;
  const col = p.color ?? th.accent ?? "#F0543A";
  const R = (p.ring ?? 64) * u;
  // ẩn khi đứng yên quá lâu (tuỳ chọn)
  let op = cl((now - p.t0) / 0.15) * cl((p.t0 + p.dur - now) / 0.15);
  if (p.hideIdle) { const last = Math.max(...keys.filter((k) => k.t <= now).map((k) => k.t), ...clicks.filter((c) => c.t <= now).map((c) => c.t), p.t0); op *= cl(1 - (now - last - p.hideIdle) / 0.3); }
  return (
    <>
      {clicks.map((c, i) => {
        const d = now - c.t;
        if (d < 0 || d > 0.7) return null;
        const q = map(c);
        const r1 = R * (0.3 + 1.1 * easeOutCubic(d / 0.55));
        const r2 = R * (0.2 + 0.8 * easeOutCubic((d - 0.1) / 0.55));
        const o1 = cl(1 - d / 0.6), o2 = cl(1 - (d - 0.1) / 0.6) * (d > 0.1 ? 1 : 0);
        const dot = cl(1 - d / 0.3);
        return (
          <React.Fragment key={i}>
            <div style={{ position: "absolute", left: q.x - r1, top: q.y - r1, width: r1 * 2, height: r1 * 2, borderRadius: "50%", border: `${5 * u}px solid ${col}`, opacity: o1, boxShadow: `0 0 ${18 * u}px ${col}` }} />
            <div style={{ position: "absolute", left: q.x - r2, top: q.y - r2, width: r2 * 2, height: r2 * 2, borderRadius: "50%", border: `${3 * u}px solid white`, opacity: o2 * 0.9 }} />
            <div style={{ position: "absolute", left: q.x - 16 * u, top: q.y - 16 * u, width: 32 * u, height: 32 * u, borderRadius: "50%", background: col, opacity: dot * 0.85, transform: `scale(${0.6 + 0.6 * dot})` }} />
          </React.Fragment>
        );
      })}
      <div style={{ position: "absolute", left: pos.x, top: pos.y, opacity: op, transform: `scale(${1 - 0.14 * press})`, transformOrigin: "0 0" }}>
        {p.style === "dot" ? (
          <div style={{ width: 34 * z, height: 34 * z, marginLeft: -17 * z, marginTop: -17 * z, borderRadius: "50%", background: "rgba(255,255,255,0.35)", border: `${3 * z}px solid white`, boxShadow: "0 4px 12px rgba(0,0,0,.35)" }} />
        ) : (
          <svg width={24 * z} height={32 * z} viewBox="0 0 24 32" style={{ display: "block", marginLeft: -2 * z, marginTop: -2 * z, filter: `drop-shadow(0 ${3 * z}px ${4 * z}px rgba(0,0,0,.35))` }}>
            <path d="M2 2 L2 25 L8 19.5 L12.2 29 L16 27.4 L11.9 18 L20 18 Z" fill="#111" stroke="#fff" strokeWidth="2" strokeLinejoin="round" />
          </svg>
        )}
      </div>
    </>
  );
};
