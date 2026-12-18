// Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — engine/packs/news.js (news_ticker, news_breaking, news_live), references/pack-news.md
// BẢN TIN: băng chữ chạy vô tận (tính thuần theo thời gian → khung nào render độc lập cũng đúng), ô logo kênh,
// nhãn "TIN NÓNG"; tuỳ chọn dải TIN NÓNG đập vào phía trên (sọc đỏ chạy, chớp, còi) + huy hiệu TRỰC TIẾP có đồng hồ chạy.
import React from "react";
import { Img } from "remotion";
import { useFont, src } from "../lib";
import { Base, useT, useDims, cl, easeOutBack, easeOutCubic, graphemes } from "./_util";

const RED = "#D90F1A", NAVY = "#0A1C44", BLUE = "#1556D8", GOLD = "#FFC21A";

export const NewsTickerBlock: React.FC<Base & {
  items: string[]; label?: string; channel?: string; logo?: string; speed?: number; bottom?: number; h?: number;
  breaking?: string; breakingSub?: string; breakingTop?: number; live?: string | false; clock?: string; color?: string; font?: string;
}> = (p) => {
  const ff = useFont(p.font);
  const { lt } = useT(p.t0);
  const { u, safeTop, safeB } = useDims();
  const red = p.color ?? RED;
  const h = (p.h ?? 96) * u;
  const bottom = (p.bottom != null ? p.bottom * u : safeB);
  const ent = easeOutCubic(lt / 0.4);
  const out = cl((p.dur - lt) / 0.2);
  // logo: ảnh, hoặc chữ viết tắt từ tên kênh: "TIN TỨC 24H" → ô đỏ "TT" + "24H"
  const ch = (p.channel ?? "TIN TỨC 24H").toUpperCase();
  const words = ch.split(/\s+/);
  const abbr = words.filter((w) => /^\p{L}/u.test(w)).map((w) => graphemes(w)[0]).join("").slice(0, 3) || "TV";
  const tail = words.filter((w) => !/^\p{L}/u.test(w)).join(" ");
  // băng chữ: nối các tin bằng " ◆ ", chạy speed px/s, lặp liền mạch (vẽ 2 bản)
  const sep = "   ◆   ";
  const text = (p.items?.length ? p.items : ["Cập nhật tin tức mới nhất"]).join(sep) + sep;
  const fs = 46 * u;
  // đo bề rộng thật của 1 bản (canvas) để vòng lặp nối liền không giật; lỗi thì ước lượng
  const estW = React.useMemo(() => {
    try {
      const c = document.createElement("canvas").getContext("2d")!;
      c.font = `700 ${fs}px ${ff}`;
      const m = c.measureText(text).width;
      if (m > 0) return m;
    } catch {}
    return graphemes(text).length * fs * 0.56;
  }, [text, fs, ff]);
  const speed = (p.speed ?? 160) * u;
  const x = -((lt * speed) % estW);
  // dải TIN NÓNG phía trên (tuỳ chọn)
  const bk = p.breaking != null ? cl((lt - 0.1) / 0.3) : 0;
  const bShake = lt > 0.35 && lt < 0.6 ? Math.sin(lt * 100) * 8 * u * (1 - (lt - 0.35) / 0.25) : 0;
  const siren = Math.floor(lt * 4) % 2 === 0;
  // đồng hồ chạy theo t
  const clock = (() => {
    if (!p.clock) return "";
    const [hh, mm, ss = "0"] = p.clock.split(":");
    const s0 = (+hh * 3600 + +mm * 60 + +ss + Math.floor(lt)) % 86400;
    const f = (n: number) => String(n).padStart(2, "0");
    return `${f(Math.floor(s0 / 3600))}:${f(Math.floor((s0 % 3600) / 60))}:${f(s0 % 60)}`;
  })();
  return (
    <div style={{ position: "absolute", inset: 0, opacity: out, fontFamily: ff }}>
      {p.live !== false ? (
        <div style={{ position: "absolute", left: 40 * u, top: safeTop, display: "flex", alignItems: "stretch", height: 62 * u, transform: `translateX(${(1 - ent) * -300 * u}px)`, boxShadow: "0 6px 16px rgba(0,0,0,0.35)" }}>
          <div style={{ background: red, color: "white", fontWeight: 900, fontSize: 34 * u, display: "flex", alignItems: "center", gap: 12 * u, padding: `0 ${20 * u}px`, borderRadius: `${10 * u}px 0 0 ${10 * u}px` }}>
            <span style={{ width: 16 * u, height: 16 * u, borderRadius: "50%", background: "white", opacity: Math.floor(lt * 2) % 2 ? 0.3 : 1 }} />{p.live ?? "TRỰC TIẾP"}
          </div>
          {clock ? <div style={{ background: NAVY, color: "white", fontWeight: 800, fontSize: 32 * u, display: "flex", alignItems: "center", padding: `0 ${18 * u}px`, borderRadius: `0 ${10 * u}px ${10 * u}px 0`, fontVariantNumeric: "tabular-nums" }}>{clock}</div> : null}
        </div>
      ) : null}
      {p.breaking != null ? (
        <div style={{ position: "absolute", left: 0, right: 0, top: (p.breakingTop ?? 330) * u, transform: `translate(${bShake}px,0) scale(${1.5 - 0.5 * easeOutBack(bk, 1.6)})`, opacity: cl(bk * 3) }}>
          <div style={{ margin: `0 ${140 * u}px 0 ${40 * u}px`, height: 150 * u, position: "relative", overflow: "hidden", borderRadius: 14 * u,
            background: `repeating-linear-gradient(-45deg, ${red} 0 ${40 * u}px, #B00A14 ${40 * u}px ${80 * u}px)`, backgroundPositionX: `${lt * 160 * u}px`,
            boxShadow: `0 0 0 ${6 * u}px ${siren ? "#FF3B3B" : BLUE}, 0 ${16 * u}px ${30 * u}px rgba(0,0,0,0.45)`, display: "flex", alignItems: "center", justifyContent: "center", gap: 20 * u }}>
            <span style={{ fontSize: 70 * u }}>🚨</span>
            <div style={{ textAlign: "center", color: "white" }}>
              <div style={{ fontWeight: 900, fontSize: 84 * u, lineHeight: 1.05, letterSpacing: "0.02em", textShadow: "0 5px 0 rgba(0,0,0,0.35)" }}>{(p.label ?? "TIN NÓNG").toUpperCase()}</div>
              <div style={{ fontWeight: 800, fontSize: 28 * u, letterSpacing: "0.4em", color: GOLD, lineHeight: 1.3 }}>{p.breakingSub ?? "BREAKING NEWS"}</div>
            </div>
            <span style={{ fontSize: 70 * u }}>🚨</span>
          </div>
          {p.breaking ? <div style={{ margin: `${12 * u}px ${140 * u}px 0 ${40 * u}px`, background: "white", color: NAVY, fontWeight: 900, fontSize: 52 * u, lineHeight: 1.3, padding: `${12 * u}px ${28 * u}px`, borderRadius: 10 * u, borderLeft: `${14 * u}px solid ${red}`,
            clipPath: `inset(0 ${(1 - easeOutCubic(cl((lt - 0.45) / 0.4))) * 100}% 0 0)` }}>{p.breaking}</div> : null}
        </div>
      ) : null}
      {/* băng chữ chạy ở đáy */}
      <div style={{ position: "absolute", left: 0, right: 0, bottom, height: h, display: "flex", transform: `translateY(${(1 - ent) * (h + bottom)}px)`, boxShadow: "0 -6px 20px rgba(0,0,0,0.35)" }}>
        <div style={{ flex: "none", display: "flex", alignItems: "center", background: "white", padding: `0 ${14 * u}px`, gap: 10 * u, zIndex: 2 }}>
          {p.logo ? <Img src={src(p.logo)} style={{ height: h * 0.72, objectFit: "contain" }} /> : (
            <>
              <div style={{ background: red, color: "white", fontWeight: 900, fontSize: h * 0.42, lineHeight: 1, padding: `${h * 0.12}px ${h * 0.12}px`, borderRadius: 8 * u }}>{abbr}</div>
              {tail ? <div style={{ color: NAVY, fontWeight: 900, fontSize: h * 0.36 }}>{tail}</div> : null}
            </>
          )}
        </div>
        <div style={{ flex: "none", display: "flex", alignItems: "center", background: red, color: "white", fontWeight: 900, fontSize: 40 * u, padding: `0 ${22 * u}px`, zIndex: 2, clipPath: "polygon(0 0, 100% 0, 88% 100%, 0 100%)", paddingRight: 40 * u }}>
          {(p.label ?? "TIN NÓNG").toUpperCase()}
        </div>
        <div style={{ flex: 1, position: "relative", overflow: "hidden", background: NAVY, borderTop: `${5 * u}px solid ${GOLD}` }}>
          <div style={{ position: "absolute", top: 0, bottom: 0, left: x, display: "flex", alignItems: "center", whiteSpace: "pre", color: "white", fontWeight: 700, fontSize: fs }}>
            <span>{text}</span><span>{text}</span><span>{text}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
