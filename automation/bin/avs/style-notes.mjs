// Chuyển từ AI Video Studio (MIT, © Nguyễn Tất Kiểm) — references/style-bible.md, decode-hype-cam.md, decode-bubble.md, decode-slate.md
// Ghi chú style để chèn vào prompt AI đạo diễn (bin/daodien.mjs). Nguồn: docs/style-bible/<style>.md, mục "## Tóm tắt cho AI đạo diễn".
//   import { styleNotes, STYLES } from "./avs/style-notes.mjs";
//   styleNotes("bubble")  → chuỗi ≤ 1500 ký tự (style đó)
//   styleNotes(null)      → danh sách style + 1 dòng mô tả mỗi style (để AI tự chọn)
//   styleNotes("khong-co") → "" (không có style đó)
import fs from "node:fs";
import path from "node:path";

const DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../docs/style-bible");
export const MAX = 1500;
/** Tên style → file + 1 dòng mô tả (khi hỏi null). Thêm style mới: thêm file .md có mục "## Tóm tắt cho AI đạo diễn" + 1 dòng ở đây. */
export const STYLES = {
  "hype-cam": { file: "hype-cam.md", mo_ta: "người nói + chữ động dày đặc, 1 màu nhấn cam, chữ mega/counter/dấu mộc — video tuyên bố kết quả, trước–sau" },
  bubble: { file: "bubble.md", mo_ta: "bong bóng người nói + màn hình thao tác, không phụ đề chạy, từ khoá vào đúng lúc nói — hướng dẫn thao tác app/AI" },
  slate: { file: "slate.md", mo_ta: "khung trong khung trên nền lưới xám xanh, từ khoá serif ô vàng, mỗi ý 1 đồ hoạ khác — tin tức, công nghệ" },
};
const ALIAS = { hype: "hype-cam", hypecam: "hype-cam", "ai-hype-cam": "hype-cam", "slate-grid": "slate", bubble_screen: "bubble" };
export const listStyles = () => Object.keys(STYLES);

/** Rút gọn theo CÂU (không cắt ngang chữ) cho vừa n ký tự; có cắt thì ghi rõ "(rút gọn…)". */
export function vuaKhung(s, n = MAX) {
  s = String(s ?? "").trim();
  if (s.length <= n) return s;
  const note = " (rút gọn — đủ ở docs/style-bible)";
  const parts = s.split(/(?<=[.;!?])\s+|\n/);
  let out = "";
  for (const p of parts) { if ((out + (out ? " " : "") + p).length + note.length > n) break; out += (out ? " " : "") + p; }
  return (out || s.slice(0, n - note.length)) + note;
}

function tomTat(file) {
  try {
    const txt = fs.readFileSync(path.join(DIR, file), "utf8");
    const m = txt.split(/^## Tóm tắt cho AI đạo diễn\s*$/m)[1];
    return m ? m.split(/^## /m)[0].trim() : "";
  } catch { return ""; }
}

/** Chuỗi ≤ 1500 ký tự để chèn vào prompt. tenStyle null/"" → danh sách style. Không có style → "". */
export function styleNotes(tenStyle = null) {
  if (!tenStyle) {
    const s = `# STYLE CÓ SẴN (chọn 1 nếu hợp nội dung, ghi tên vào "style")\n${listStyles().map((k) => `- ${k}: ${STYLES[k].mo_ta}`).join("\n")}`;
    return vuaKhung(s);
  }
  const k = String(tenStyle).toLowerCase().trim();
  // 🧬 Clone mẫu edit (12/11/2026): style tự giải mã từ video mẫu → docs/style-bible/mau-<tên>.md (cùng mục "Tóm tắt cho AI đạo diễn")
  if (/^mau-[a-z0-9-]{1,60}$/.test(k) && !STYLES[k] && fs.existsSync(path.join(DIR, `${k}.md`))) {
    const body = tomTat(`${k}.md`);
    return body ? vuaKhung(`# STYLE ${k} (học từ video mẫu — số đo trên khung 1080×1920; luật vùng an toàn/chất lượng của Video Kit vẫn ưu tiên)\n${body}`) : "";
  }
  const st = STYLES[ALIAS[k] ?? k];
  if (!st) return "";
  const body = tomTat(st.file);
  return body ? vuaKhung(`# STYLE ${ALIAS[k] ?? k} (số đo trên khung 1080×1920 — luật vùng an toàn/chất lượng của Video Kit vẫn ưu tiên)\n${body}`) : "";
}
