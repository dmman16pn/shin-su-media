// HỌC TỪ GÓP Ý — mỗi chủ (chủ Video Kit / từng khách) có 1 sổ bài học riêng: <gốc>/hoc/
//   gop-y.jsonl   mọi góp ý đã gửi (kèm AI rút ra được gì)
//   bai-hoc.json  { lessons: [{ id, tuyen ("*" = mọi tuyến), text, on, at, from: [id góp ý] }], fixPhrases: [["sai", "đúng"]] }
// Bài học được nạp vào: (1) lượt AI tự soát mỗi video mới (vk new), (2) nút 🤖 AI sửa; fixPhrases sửa chữ ngay lúc bóc lời.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";

export const MAX_THEO_TUYEN = 12, MAX_CHUNG = 20, MAX_FIX = 200;
export const AI_MODEL = process.env.VK_AI_MODEL || "claude-opus-5-5";
export const claudeBin = () => process.env.CLAUDE_BIN || [path.join(os.homedir(), ".local/bin/claude"), "/opt/homebrew/bin/claude"].find((f) => fs.existsSync(f)) || "claude";
// chạy gọn: không công cụ, không MCP/skill/plugin/CLAUDE.md -> chỉ tốn token phần dự án
export const claudeArgs = (system, model = AI_MODEL) => ["-p", "--model", model, "--tools", "", "--strict-mcp-config", "--disable-slash-commands", "--setting-sources", "", "--no-session-persistence", "--system-prompt", system, "--output-format", "json"];
// khách (public): tính tiền vào API key riêng, không dùng gói Claude cá nhân của chủ
export function claudeEnv(isUser) {
  const env = Object.fromEntries(["PATH", "HOME", "USER", "LOGNAME", "SHELL", "LANG", "TMPDIR", "TZ", "CLAUDE_CODE_OAUTH_TOKEN", "ANTHROPIC_API_KEY", "HTTPS_PROXY", "NO_PROXY"].filter((k) => process.env[k] != null).map((k) => [k, process.env[k]]));
  if (isUser) { delete env.CLAUDE_CODE_OAUTH_TOKEN; env.ANTHROPIC_API_KEY = process.env.VK_USER_ANTHROPIC_API_KEY; }
  return env;
}

export const AI_RULES = `Bạn là biên tập viên video ngắn 9:16 tiếng Việt, sửa file edit.json của bộ dựng VIDEO-KIT (Remotion).
QUY TẮC BẮT BUỘC:
- Chỉ trả về MỘT khối \`\`\`json chứa TOÀN BỘ edit.json sau khi sửa, rồi dưới khối đó viết tối đa 5 gạch đầu dòng tiếng Việt tóm tắt đã sửa gì.
- Giữ nguyên mọi trường không liên quan yêu cầu (đặc biệt giờ "s"/"e" của từng chữ phụ đề, "duration", "format", "clips", "prep", "src").
- Sửa chữ phụ đề: chỉ đổi "w" (đúng chính tả tiếng Việt, tên riêng: Kho Sỉ Shin Su, Shin Su, Minh Mẫn), không thêm/bớt chữ trừ khi được yêu cầu; số chữ không đổi thì "pages" giữ nguyên.
- Chỉ dùng các "type" khối có trong hướng dẫn. Mốc giờ phải nằm trong 0..duration và khớp lúc nói trong lời thoại.
- Không bịa giá, khuyến mãi, số liệu, công dụng sức khoẻ; thiếu thông tin thật thì để chữ mẫu ✏️ và "enabled": false.
- Kênh mẹo vặt: không bán hàng, không claim sức khoẻ.`;

// ---------- sổ bài học ----------
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
// 01/12/2026: sổ chung của Sếp (KIT/hoc) — bài tuyến "*" đang bật áp cho MỌI tài khoản (NV dùng sổ riêng users/<id>/hoc trước đây không nhận bài chung).
const HOC_CHUNG = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "hoc");
export function loadHoc(dir) {
  const h = readJson(path.join(dir, "bai-hoc.json"), {});
  const own = Array.isArray(h.lessons) ? h.lessons : [];
  let chung = [];
  if (path.resolve(dir) !== HOC_CHUNG) { const g = readJson(path.join(HOC_CHUNG, "bai-hoc.json"), {}); const ids = new Set(own.map((l) => l.id)); chung = (Array.isArray(g.lessons) ? g.lessons : []).filter((l) => l.tuyen === "*" && l.on !== false && !l.merged_into && !ids.has(l.id)).map((l) => ({ ...l, ke_thua: "chung" })); }
  return { lessons: [...own, ...chung], fixPhrases: Array.isArray(h.fixPhrases) ? h.fixPhrases : [], updatedAt: h.updatedAt ?? 0 };
}
export function saveHoc(dir, h) {
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, "bai-hoc.json");
  if (fs.existsSync(f)) fs.copyFileSync(f, path.join(dir, "bai-hoc.prev.json")); // AI gộp hỏng thì còn bản trước
  fs.writeFileSync(f, JSON.stringify({ ...h, lessons: (h.lessons || []).filter((l) => !l.ke_thua), updatedAt: Date.now() }, null, 1)); // bài thừa hưởng từ sổ chung không chép vào sổ riêng
}
export function addGopY(dir, e) {
  fs.mkdirSync(dir, { recursive: true });
  const entry = { id: crypto.randomBytes(5).toString("hex"), at: Date.now(), ...e };
  fs.appendFileSync(path.join(dir, "gop-y.jsonl"), JSON.stringify(entry) + "\n");
  return entry;
}
// ghi thêm kết quả học vào 1 góp ý (dòng mới cùng id, đọc thì dòng sau đè dòng trước)
export const markGopY = (dir, id, patch) => fs.appendFileSync(path.join(dir, "gop-y.jsonl"), JSON.stringify({ id, ...patch }) + "\n");
export function listGopY(dir, project = null, limit = 50) {
  let txt = ""; try { txt = fs.readFileSync(path.join(dir, "gop-y.jsonl"), "utf8"); } catch { return []; }
  const by = new Map();
  for (const l of txt.split("\n")) { try { const j = JSON.parse(l); by.set(j.id, { ...(by.get(j.id) ?? {}), ...j }); } catch {} }
  return [...by.values()].filter((g) => g.text && (!project || g.project === project)).sort((a, b) => b.at - a.at).slice(0, limit);
}
export const lessonsFor = (h, tuyen) => h.lessons.filter((l) => l.on !== false && (l.tuyen === "*" || l.tuyen === tuyen));
// HỆ ĐIỀU HÀNH EDITOR (docs/he-dieu-hanh-editor.md): luật chung chủ kênh giao, nạp cho MỌI bước AI (đạo diễn, tự soát, review) ở mọi template
const OS_FILE = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "docs", "he-dieu-hanh-editor.md");
export const editorOS = () => { try { return fs.readFileSync(OS_FILE, "utf8"); } catch { return ""; } };
// bài đã tái phạm lên đầu, đánh dấu rõ để AI ưu tiên số 1
export const lessonsBlock = (list) => list.length ? `# BÀI HỌC TỪ GÓP Ý CỦA CHỦ KÊNH (rút từ các video trước — BẮT BUỘC làm theo, trừ khi yêu cầu lần này nói khác)\n${[...list].sort((a, b) => (b.taiPham ?? 0) - (a.taiPham ?? 0)).map((l) => `- ${l.taiPham ? `⚠️ ĐÃ TÁI PHẠM ${l.taiPham} LẦN — ƯU TIÊN SỐ 1: ` : ""}${l.text}`).join("\n")}` : "";
// vòng phản hồi: ghi tái phạm vào bài học (theo id bài, hoặc theo từ khoá trong mô tả lỗi)
export function markRepeat(dir, hits, project = "") {
  if (!dir || !hits.length) return [];
  if (/^zz-/.test(project)) return []; // dự án thử (test) không được tính tái phạm vào sổ — tránh học bừa (11/11/2026)
  const h = loadHoc(dir), done = [];
  for (const hit of hits) {
    const l = h.lessons.find((x) => x.id === hit.id || (hit.kw && hit.kw.test(x.text)));
    if (!l || done.includes(l.id)) continue;
    l.taiPham = (l.taiPham ?? 0) + 1; l.lanCuoi = { at: Date.now(), project, loi: String(hit.why ?? "").slice(0, 200) };
    done.push(l.id);
  }
  if (done.length) { saveHoc(dir, h); fs.appendFileSync(path.join(dir, "tai-pham.jsonl"), JSON.stringify({ at: Date.now(), project, ids: done, hits: hits.map((x) => x.why) }) + "\n"); }
  return done;
}

// edit.json gọn để gửi AI: bỏ mảng chữ phụ đề (dài, AI không cần để chỉnh bố cục) rồi ráp lại sau
export function compactEdit(rec) {
  const c = JSON.parse(JSON.stringify(rec));
  for (const l of c.layers ?? []) if (l.type === "captions") { if (l.words) l.words = `(${l.words.length} chữ — giữ nguyên)`; if (l.pages) l.pages = "(giữ nguyên)"; }
  return c;
}
export function restoreEdit(orig, out) {
  const caps = (orig.layers ?? []).filter((l) => l.type === "captions");
  let i = 0;
  for (const l of out.layers ?? []) if (l.type === "captions") { const o = caps[i++]; if (o) { l.words = o.words; if (o.pages) l.pages = o.pages; else delete l.pages; } }
  for (const k of ["duration", "format", "clips", "prep", "scenes", "clipLabels", "voice", "tuyen"]) if (orig[k] !== undefined) out[k] = orig[k];
  return out;
}
export function jsonBlock(raw) {
  const m = String(raw).match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = m ? m[1] : String(raw).slice(String(raw).indexOf("{"), String(raw).lastIndexOf("}") + 1);
  const notes = m ? String(raw).slice(String(raw).indexOf("```", String(raw).indexOf("```") + 3) + 3).trim() : "";
  return { json: JSON.parse(body.replace(/[“”]/g, '"')), notes };
}

// ---------- rút kinh nghiệm từ 1 góp ý ----------
export const LEARN_RULES = `Bạn là trưởng nhóm biên tập video ngắn 9:16 tiếng Việt, giữ SỔ BÀI HỌC cho bộ dựng tự động VIDEO-KIT.
Mỗi lần chủ kênh góp ý 1 video, bạn cập nhật sổ để các video SAU tự làm đúng ngay từ đầu, không cần chủ nhắc lại.
QUY TẮC:
- Bài học = quy tắc cụ thể cho bộ dựng (cắt lời vấp/nói lại/khoảng chết, chọn cảnh, crop, màu, cỡ/vị trí/màu chữ, phụ đề, hook, thẻ/banner và lúc hiện, CTA, nhịp, chuyển cảnh, nhạc/SFX, độ dài…).
- Góp ý chỉ ra lỗi mà sổ ĐÃ CÓ bài (máy tái phạm) thì ghi id bài đó vào "tai_pham" và viết lại bài cho chặt hơn (nêu rõ cách kiểm), không thêm bài trùng. Viết 1 câu ≤ 220 ký tự, nêu rõ làm gì (có con số nếu góp ý có), vd "Hook 2 dòng ≤ 6 chữ/dòng, dòng 2 là câu hỏi gây tò mò".
- Góp ý chỉ đúng riêng video này (sửa 1 giá, 1 tên món, 1 câu) thì KHÔNG thành bài học chung. Chủ kênh chỉ ra máy nghe sai chữ/tên riêng thì thêm vào fixPhrases [["cụm nghe sai viết thường", "cụm đúng"]] — CHỈ cụm chủ kênh ghi trong góp ý, không tự dò thêm từ lời thoại.
- "tuyen": tên tuyến của video nếu bài học chỉ hợp tuyến đó; "*" nếu đúng cho mọi video.
- Gộp bài trùng ý. Góp ý mới mâu thuẫn bài cũ thì sửa bài cũ theo góp ý mới (giữ "id" cũ). Tối đa ${MAX_THEO_TUYEN} bài mỗi tuyến và ${MAX_CHUNG} bài "*": quá thì gộp hoặc bỏ bài kém quan trọng nhất.
- Không tự bịa bài học mà góp ý không nói tới. Không thêm lại bài chủ đã TẮT.
- Chỉ trả về đúng 1 khối \`\`\`json: {"lessons":[{"id":"<id cũ, hoặc bỏ trống nếu bài mới>","tuyen":"...","text":"..."}],"fixPhrases":[["...","..."]],"tai_pham":["<id bài cũ bị tái phạm>"],"rut_ra":"1–2 câu nói với chủ kênh đã học được gì (hoặc vì sao không thành bài học chung)"}
- "lessons" là TOÀN BỘ sổ đang bật sau khi cập nhật (kể cả bài cũ giữ nguyên). "fixPhrases" chỉ ghi cụm MỚI.`;

export function learnPrompt(h, g, rec, loiThoai) {
  const on = h.lessons.filter((l) => l.on !== false).map(({ id, tuyen, text }) => ({ id, tuyen, text }));
  const off = h.lessons.filter((l) => l.on === false).map((l) => l.text);
  return `## Sổ bài học đang bật\n\`\`\`json\n${JSON.stringify(on, null, 1)}\n\`\`\`\n${off.length ? `\n## Bài chủ đã TẮT (không thêm lại)\n${off.map((t) => `- ${t}`).join("\n")}\n` : ""}
## Video được góp ý: "${g.project}" — tuyến "${g.tuyen || "?"}"
\`\`\`json\n${JSON.stringify(compactEdit(rec ?? { layers: [] }), null, 1).slice(0, 60_000)}\n\`\`\`
## Lời thoại\n\`\`\`\n${String(loiThoai ?? "").slice(0, 8000)}\`\`\`

## GÓP Ý CỦA CHỦ KÊNH\n${g.text}\n${g.chung ? CHUNG_NOTE : ""}`;
}
// 🌐 Dạy cho mọi video + template: chủ kênh tự đánh dấu góp ý là QUY TẮC CHUNG -> không được coi là việc riêng 1 video
export const CHUNG_NOTE = `
## ⚠️ CHỦ KÊNH BẤM "DẠY CHO MỌI VIDEO + TEMPLATE"
Góp ý trên là QUY TẮC CHUNG chủ kênh muốn áp cho MỌI video và MỌI template sau này. BẮT BUỘC: đưa nó thành bài học "tuyen":"*"
(hoặc sửa/ghi tái phạm bài cũ cùng ý). Viết thành quy tắc tổng quát, bỏ chi tiết chỉ đúng video này (tên món, giá, giây cụ thể),
giữ con số chủ kênh nêu. KHÔNG được trả lời "chỉ đúng riêng video này".`;
// gộp câu trả lời AI vào sổ: giữ thông tin cũ (on/at/from) theo id, bài mới cấp id, bài AI bỏ đi thì bỏ (đã gộp); bài đã tắt giữ nguyên
export function mergeLearn(h, out, g) {
  const old = new Map(h.lessons.map((l) => [l.id, l]));
  const lessons = [];
  const before = new Set(h.lessons.filter((l) => l.on !== false).map((l) => l.id));
  let added = 0, changed = 0;
  for (const x of Array.isArray(out.lessons) ? out.lessons : []) {
    const o = old.get(String(x.id ?? ""));
    // bài cũ dài (ghi tay) mà AI chép lại nguyên/cắt bớt đuôi -> giữ nguyên bài cũ, không cắt cụt âm thầm (lỗi 02/11/2026: bài 504 ký tự bị cắt còn 300 mỗi lần học)
    const raw = String(x?.text ?? "").trim();
    const text = o && raw && o.text.startsWith(raw) ? o.text : raw.slice(0, 600);
    if (!text) continue;
    // dạy chung: bài mới/bài sửa từ góp ý này luôn áp mọi video (không để AI khoá vào 1 tuyến)
    const tuyen = g.chung && (!o || o.text !== text) ? "*" : /^[a-z0-9-]{1,60}$/.test(String(x.tuyen)) ? String(x.tuyen) : "*";
    if (o && o.on !== false) {
      if (o.text !== text || o.tuyen !== tuyen) { changed++; lessons.push({ ...o, text, tuyen, from: [...new Set([...(o.from ?? []), g.id])], sua: Date.now() }); }
      else lessons.push(o);
      before.delete(o.id);
    } else { added++; lessons.push({ id: crypto.randomBytes(4).toString("hex"), tuyen, text, on: true, at: Date.now(), from: [g.id] }); }
  }
  const removed = before.size;
  // chặn AI xoá trắng sổ do trả lời hỏng: bỏ quá nửa sổ cũ mà không thêm gì -> giữ sổ cũ
  if (removed > 2 && removed > h.lessons.filter((l) => l.on !== false).length / 2 && !added) throw new Error("AI định bỏ quá nửa sổ bài học — giữ sổ cũ");
  const seen = new Set(h.fixPhrases.map(([f]) => String(f).toLowerCase()));
  // chỉ nhận cụm sửa chữ mà chính góp ý có ghi (AI hay tự đoán thêm từ lời thoại -> dễ sửa nhầm chữ đúng)
  const said = String(g.text ?? "").normalize("NFC").toLowerCase();
  const fixNew = (Array.isArray(out.fixPhrases) ? out.fixPhrases : []).filter((p) => Array.isArray(p) && p.length === 2 && String(p[0]).trim() && String(p[1]).trim() && String(p[0]).trim().toLowerCase() !== String(p[1]).trim().toLowerCase())
    .map(([f, t]) => [String(f).trim().normalize("NFC").toLowerCase().slice(0, 60), String(t).trim().normalize("NFC").slice(0, 60)]).filter(([f]) => said.includes(f) && !seen.has(f) && seen.add(f));
  // tái phạm: bài cũ chủ kênh phải nhắc lại -> tăng đếm, lên đầu prompt các video sau
  const tp = new Set((Array.isArray(out.tai_pham) ? out.tai_pham : []).map(String));
  for (const l of lessons) if (tp.has(l.id)) { l.taiPham = (l.taiPham ?? 0) + 1; l.lanCuoi = { at: Date.now(), project: g.project ?? "", loi: String(g.text ?? "").slice(0, 200) }; }
  // dạy chung mà AI không thêm/sửa/ghi tái phạm bài nào = chưa học -> báo lỗi để chủ kênh thấy (không im lặng)
  if (g.chung && !added && !changed && !tp.size && !fixNew.length) throw new Error("AI chưa biến góp ý này thành bài học chung — anh ghi lại thành quy tắc rõ hơn (vd \"tem giá hiện đúng lúc nói giá\")");
  const next = { lessons: [...lessons, ...h.lessons.filter((l) => l.on === false)], fixPhrases: [...h.fixPhrases, ...fixNew].slice(-MAX_FIX) };
  return { next, added, changed, removed, fixNew, taiPham: tp.size, rutRa: String(out.rut_ra ?? "").slice(0, 600) };
}

// ---------- AI tự soát video mới theo sổ bài học (gọi từ vk new, trước khi dựng) ----------
export const APPLY_TASK = `## YÊU CẦU
Đây là bản dựng TỰ ĐỘNG vừa tạo. Hãy áp các BÀI HỌC ở trên vào bản này để chủ kênh không phải góp ý lại những điều đó.
- Chỉ đổi những gì bài học yêu cầu VÀ áp được cho video này; bài không liên quan thì bỏ qua. Không tự thêm thay đổi khác.
- Mảng chữ phụ đề đã được rút gọn thành chuỗi "(… giữ nguyên)": để nguyên chuỗi đó.
- Không có bài nào áp được thì trả lại nguyên edit.json.
- Dưới khối json: mỗi điều ĐÃ ĐỔI viết 1 dòng bắt đầu bằng "- " (ngắn, nói đổi gì). Không đổi gì thì chỉ viết đúng 1 dòng "KHÔNG". Không giải thích bài không áp.`;
