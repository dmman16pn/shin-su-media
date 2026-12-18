import { Theme, Faces, facesIn, faceShift } from "./lib";
export type Layer = { type: string; enabled?: boolean; from?: number; to?: number; at?: number; note?: string; [k: string]: any };

// ---------- ước lượng khung chữ để né mặt ----------
const textW = (t: string, size: number) => Math.min(1000, (t || "").length * size * 0.62 + size);
const lines = (t: string, size: number, maxW = 1000) => Math.max(1, Math.ceil(((t || "").length * size * 0.62) / maxW));
/** [x0, x1, chiều cao, tên thuộc tính vị trí] của khối chữ nằm theo "top"; null = khối không áp dụng */
function boxOf(l: Layer): [number, number, number, string] | null {
  const center = (w: number): [number, number] => [540 - w / 2, 540 + w / 2];
  switch (l.type) {
    case "hook": { const s = l.size ?? 96; const t = `${l.line1 || ""} ${l.line2 || ""}`; return [...center(textW(t, s)), (l.line1 ? s * 1.1 : 0) + lines(l.line2, s) * s * 1.2 + 40, "top"] as any; }
    case "chip": { const s = l.size ?? 58; const w = textW(l.text, s) + 56; const left = l.left ?? 56; return l.align === "center" ? [...center(w), s * 1.25 + 20, "top"] as any : l.align === "right" ? [1080 - left - w, 1080 - left, s * 1.25 + 20, "top"] : [left, left + w, s * 1.25 + 20, "top"]; }
    case "banner": { const s = l.size ?? 74; return [...center(textW(l.text, s) + 68), s * 1.3 + 20, "top"] as any; }
    case "title": { const s = l.size ?? 84; return [...center(textW(l.text, s) + 68), lines(l.text, s) * s * 1.15 + 28 + (l.sub ? s * 0.75 : 0), "top"] as any; }
    case "note": { const s = l.size ?? 82; return [...center(textW(l.text, s)), lines(l.text, s) * s * 1.3, "top"] as any; }
    case "steps": { const s = l.size ?? 54; return [56, 1024, (l.title ? s * 1.4 : 0) + (l.items?.length || 1) * s * 1.55 + 52, "top"]; }
    case "product": return [50, 1030, 310, "top"];
    case "counter": { const s = l.size ?? 160; return [...center(textW(`${l.prefix || ""}${l.value}${l.suffix || ""}`, s)), s + (l.label ? s * 0.45 : 0), "top"] as any; }
    case "bars": return [56, 1024, 120 + (l.items?.length || 1) * 90, "top"];
    case "cta": return [l.left ?? 44, (l.left ?? 44) + 420, (l.items?.length || 1) * (l.gap ?? 140), "top"];
    case "text": { const s = l.size ?? 72; const x = l.x ?? 60; const w = l.w ?? 960; return [x, x + w, String(l.text || "").split("\n").length * s * 1.25, "y"]; }
    case "lowerThird": { const s = l.size ?? 60; const w = Math.max(textW(l.name, s) + 80, l.role ? textW(l.role, s * 0.62) + 70 : 0); const left = l.left ?? 56; return l.align === "center" ? [...center(w), s * 1.3 + 24 + (l.role ? s * 0.62 * 1.3 + 26 : 0), "top"] as any : [left, left + w, s * 1.3 + 24 + (l.role ? s * 0.62 * 1.3 + 26 : 0), "top"]; }
    case "quote": { const s = l.size ?? 64; const n = String(l.text || "").split("\n").reduce((a: number, t: string) => a + lines(t, s, 860), 0); return [60, 1020, n * s * 1.3 + (l.author ? s * 0.55 * 1.3 + 26 : 0) + (l.style === "plain" ? 80 : 114), "top"]; }
    case "rank": { const s = l.size ?? 64; return [50, 1030, Math.max(s * 2.6, lines(l.text, s, 1030 - 50 - s * 2.6 - 80) * s * 1.15 + 36 + (l.sub ? s * 0.58 * 1.3 : 0)), "top"]; }
    case "checklist": { const s = l.size ?? 56; return [56, 1024, (l.title ? s * 1.05 * 1.3 + 30 : 0) + (l.items?.length || 1) * (s * 1.2 + 28) + 56, "top"]; }
    case "compare": { const s = l.size ?? 46; return [50, 1030, (1 + (l.rows?.length || 1)) * (s * 1.25 * 1.2 + 35), "top"]; }
    case "typewriter": { const s = l.size ?? 72; const n = String(l.text || "").split("\n").reduce((a: number, t: string) => a + lines(t, s, 880), 0); return [56, 1024, n * s * 1.3 + (l.bg === "none" ? 0 : 36), "top"]; }
    case "kinetic": { const s = l.size ?? 110; const n = String(l.text || "").split("\n").reduce((a: number, t: string) => a + lines(t, s, 940), 0); return [...center(textW(l.text, s)), n * s * 1.28 + 10, "top"] as any; }
    case "pin": { const s = l.size ?? 56; return [...center(Math.min(980, textW(`${l.place || ""}`, s) + s * 2.4)), s * 2.4, "top"] as any; }
    case "timer": { const s = l.size ?? 96; return [...center(s * 1.4 + textW("00:00", s) + 60), s * 1.4 + 28, "top"] as any; }
    case "comment": { const s = l.size ?? 46; return [50, 1030, s * 0.72 * 1.3 + lines(l.text, s, 760) * s * 1.25 + 40 + (l.platform === "tiktok" ? 30 : s * 0.58 * 1.3 + 8), "top"]; }
    default: return null;
  }
}
const DEFAULT_TOP: Record<string, number> = { hook: 210, chip: 150, banner: 150, title: 260, note: 300, steps: 180, product: 980, counter: 400, bars: 300, cta: 560, text: 300,
  lowerThird: 900, quote: 380, rank: 200, checklist: 220, compare: 260, typewriter: 320, kinetic: 300, pin: 170, timer: 170, comment: 300 };

/** Tính vị trí cuối cùng cho mọi khối chữ: + textShift, rồi né mặt (nhóm thẻ chồng nhau dời cùng nhau) */
export function placeLayers(layers: Layer[], duration: number, theme: Theme, faces: Faces | null): Layer[] {
  const shift = theme.textShift ?? 0;
  // vùng phụ đề là "vùng cấm" như khuôn mặt: chữ khác không được dời đè lên phụ đề
  const cap = layers.find((l) => l.type === "captions" && l.enabled !== false);
  const capBand = cap ? [40, (cap.top ?? 1130) + (theme.captionShift ?? 0) - 16, 1040, (cap.top ?? 1130) + (theme.captionShift ?? 0) + (cap.size ?? 86) * 1.3 + 20] : null;
  const hard = capBand ? [capBand] : [];
  const items = layers.map((l, i) => {
    const b = l.enabled === false ? null : boxOf(l);
    if (!b) return null;
    const [x0, x1, h, key] = b;
    // vùng an toàn Reels/TikTok (10/11/2026): khối chữ không lên trên 220px (thanh trên che) — áp chung cho dựng, chụp khung, xem trước
    const top = Math.max(["hook", "chip", "kinetic", "title", "banner", "typewriter"].includes(l.type) ? 240 : 0, (l[key] ?? DEFAULT_TOP[l.type] ?? 200) + shift);
    const from = l.type === "cta" && l.items?.length ? Math.min(...l.items.map((x: any) => x.at ?? 0)) : l.at ?? l.from ?? 0;
    const to = l.to ?? duration;
    let d = 0;
    if (theme.avoidFaces !== false && l.avoidFaces !== false && faces) {
      let fs = facesIn(faces, from, to);
      // hook có cảnh chèn (broll) phóng to: lấy mặt ở đoạn cảnh chèn rồi phóng theo đúng tỉ lệ
      if (l.broll?.start != null) {
        const sc = l.broll.scale ?? 1.5, ox = (l.broll.x ?? 0.5) * 1080, oy = (l.broll.y ?? 0.5) * 1920;
        fs = facesIn(faces, l.broll.start, l.broll.start + (to - from)).map(([a, b, c, e]) => [(a - ox) * sc + ox, (b - oy) * sc + oy, (c - ox) * sc + ox, (e - oy) * sc + oy]);
      }
      // chỉ dời khi đè mặt; khi đã phải dời thì chỗ mới phải né cả phụ đề
      d = faceShift(fs, x0, x1, top, h, undefined, undefined, hard);
    }
    return { i, key, top, h, from, to, d, type: l.type, x0, x1 };
  });
  // nhóm: các khối CÙNG LOẠI hiện cùng lúc & xếp gần nhau (vd 3 thẻ chữ) -> dời chung 1 độ dời để giữ hàng lối.
  // Dùng độ dời gốc (không lan dây chuyền); độ dời chung phải không làm khối nào trong nhóm đè mặt.
  const act = items.filter(Boolean) as NonNullable<(typeof items)[number]>[];
  const orig = new Map(act.map((x) => [x, x.d]));
  for (const a of act) {
    const group = act.filter((b) => b.type === a.type && b.from < a.to && b.to > a.from && Math.abs(b.top - a.top) < 360);
    if (group.length < 2 || !group.some((g) => orig.get(g))) continue;
    // thử từng độ dời ứng viên, chọn cái nhỏ nhất mà cả nhóm không đè mặt
    const cands = [0, ...group.map((g) => orig.get(g)!)].sort((x, y) => Math.abs(x) - Math.abs(y));
    const top = Math.min(...group.map((g) => g.top)), bottom = Math.max(...group.map((g) => g.top + g.h));
    const x0 = Math.min(...group.map((g) => g.x0)), x1 = Math.max(...group.map((g) => g.x1));
    const fs = facesIn(faces, Math.min(...group.map((g) => g.from)), Math.max(...group.map((g) => g.to)));
    const fsc = [...fs, ...hard];
    const span = faceShift(fs, x0, x1, top, bottom - top, undefined, undefined, hard);
    const pick = cands.find((d) => faceShift(fsc, x0, x1, top + d, bottom - top) === 0) ?? span;
    for (const g of group) g.d = pick;
  }
  return layers.map((l, i) => {
    const it = items[i];
    return it ? { ...l, [it.key]: Math.round(it.top + it.d) } : l;
  });
}
