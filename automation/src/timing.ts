// THỜI GIAN CỦA 1 LỚP — dùng chung cho bản dựng (src/Video.tsx) và Video Kit Studio (ui/studio) để timeline khớp đúng bản dựng.
// Lớp có "at" (sfx/flash/transition…) = khối ngắn: dài l.dur ?? POINT_LEN[type] ?? 1 giây; transition đặt GIỮA điểm at.
// Lớp có from/to: thiếu from = 0, thiếu to = hết video.

/** Khối chỉ có 1 thời điểm "at" -> độ dài mặc định (giây) */
export const POINT_LEN: Record<string, number> = { sfx: 3, flash: 0.3, transition: 0.5 };
/** Khối đặt giữa điểm "at" (chuyển cảnh: nửa trước nửa sau điểm cắt) */
export const CENTERED: Record<string, boolean> = { transition: true };

export type Span = { from: number; to: number };

/** Khoảng [from, to) (giây) lớp thật sự hiện trong bản dựng; null = không hiện (to ≤ from). Không xét enabled. */
export function layerSpan(l: { type: string; at?: number; from?: number; to?: number; dur?: number }, duration: number): Span | null {
  const len = l.at !== undefined ? (l.dur ?? POINT_LEN[l.type] ?? 1) : 0;
  const from = Math.max(0, l.at !== undefined ? (CENTERED[l.type] ? l.at - len / 2 : l.at) : l.from ?? 0);
  const to = Math.min(duration, l.at !== undefined ? from + len : l.to ?? duration);
  return to > from ? { from, to } : null;
}
