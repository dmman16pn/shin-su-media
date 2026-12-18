// Bản sao NGUYÊN VĂN sentences() + pagesFor() của bin/vk.mjs (10/11/2026) — chỉ để test so sánh trước/sau, không dùng khi chạy.
export function sentences(words) {
  const out = [];
  let cur = [];
  words.forEach((w, i) => {
    const prev = words[i - 1];
    const upper = w.w[0] !== w.w[0].toLowerCase() && !w.fixed && !(prev?.fixed);
    if (cur.length && (upper || /[.!?…]$/.test(prev.w) || w.s - prev.e > 0.6)) { out.push(cur); cur = []; }
    cur.push(w);
  });
  if (cur.length) out.push(cur);
  return out.map((ws) => ({ words: ws, start: ws[0].s, end: ws[ws.length - 1].e, text: ws.map((x) => x.w).join(" ").replace(/[,.]$/, "") }));
}
const STOPW = new Set(["là", "của", "và", "mà", "thì", "có", "các", "những", "cái", "tại", "ở", "với", "cho", "để", "nào", "rất", "vô", "đồ", "một", "1", "được", "cũng"]);
export function pagesFor(sents, per, maxChars = 20) {
  const pages = [];
  for (const s of sents) {
    let chunk = [];
    const flush = () => { if (chunk.length) pages.push(chunk.length); chunk = []; };
    for (const w of s.words) {
      const len = [...chunk, w].map((x) => x.w).join(" ").length;
      if (chunk.length >= per || (chunk.length && len > maxChars)) {
        const lastW = chunk[chunk.length - 1];
        if (chunk.length > 1 && lastW && STOPW.has(lastW.w.toLowerCase().replace(/[.,!?…]/g, ""))) { chunk.pop(); flush(); chunk.push(lastW); }
        else flush();
      }
      chunk.push(w);
    }
    if (chunk.length === 1 && s.words.length > 2 && pages[pages.length - 1] > 2) { pages[pages.length - 1] -= 1; chunk = [null, null]; }
    flush();
    chunk = [];
  }
  return pages;
}
