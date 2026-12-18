// SÀN EDITOR CHUYÊN NGHIỆP (Sếp chốt 01/12/2026).
// v1: clone-1796103929145 "không nhạc, không hiệu ứng, rất tệ" → luôn nhạc nền, SFX chữ/nhãn, SFX + hiệu ứng chuyển cảnh, nhịp nhanh.
// v2 (cùng ngày): bản v1 MẤT GIỌNG NÓI vì chỉ tìm lời trong lớp phụ đề → giờ đo lời bằng CHÍNH ÂM THANH (VAD/Whisper do vk truyền vào).
//   Có lời: GIỮ NGUYÊN tiếng nói, cắt khoảng lặng (jump cut), zoom dồn theo nhịp nói, phụ đề karaoke, nhạc nhỏ + tự hạ khi nói.
//   Không lời: dựng dồn shot 1–1.6s tăng tốc.
// Module chỉ BỔ SUNG phần còn thiếu. Bản người dùng tự sửa trong Studio và chế độ tiếng gốc nguyên vẹn không đi qua đây.
// kiemDauRa(): cổng TỰ CHẤM trên file MP4 thật (nghe lại lời, đo tiếng/nét/nhịp) — thiếu yếu tố bắt buộc thì không giao.
import fs from "node:fs";
import path from "node:path";

const copy = (o) => JSON.parse(JSON.stringify(o));
const r3 = (x) => Math.round(x * 1000) / 1000;
export const SAN_PRO_VERSION = 6; // v6 (Sếp 01/12 tối): B-roll cận sản phẩm từ nguồn/kho; nhãn dán dạng hình không chữ; phụ đề cố định dải dưới, chữ không đè phụ đề
// v5: // v5 (Sếp 01/12 khuya): bỏ punch-in giật 1.3s → ZOOM CÓ LÝ DO: nhắc sản phẩm thì zoom vào êm, giữ suốt lúc nói, nói xong zoom ra toàn cảnh êm
// v4: // v4 (Sếp 01/12 tối): hiệu ứng chuyển cảnh CHỈ khi đổi cảnh thật; nhạc nghe rõ dưới giọng; chữ Nunito mềm, né mặt; nhãn dán theo nội dung
// v3: // v3: giọng nguồn được xử lý (voice-pro.wav, -16 LUFS) và đặt thành lớp giọng riêng — nhạc không lấn giọng

const NHAC = [ // file trong KIT/assets/music, chọn theo không khí
  { f: "soi-dong-124.m4a", mood: /khuyến mãi|sale|giá|sỉ|combo|kho|hàng|tết/i },
  { f: "vui-ve-120.m4a", mood: /review|mua|sắm|vui/i },
  { f: "nhe-nhang-92.m4a", mood: /kể|chia sẻ|nhẹ/i },
];
const SFX_CHU = ["pop.wav", "click.wav", "pop.wav", "ding.wav", "sparkle.wav"];
const SFX_CUT = ["whoosh.wav", "swoosh.wav", "whoosh.wav", "impact.wav"];
const KIEU_CUT = ["zoom", "flash", "glitch", "zoom", "leak", "flash"]; // bỏ shutter (2 thanh đen trông như hỏng hình — 01/12/2026)
const LOP_HIEN = new Set(["text", "sticker", "gif", "image", "chip", "hook", "kinetic", "lowerThird", "cta"]);

function datFile(dir, kit, sub, f) {
  const from = path.join(kit, "assets", sub, f), rel = path.join("assets", "pro", f), to = path.join(dir, rel);
  if (!fs.existsSync(from)) return null;
  if (!fs.existsSync(to)) { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); }
  return rel;
}
const dur0 = (r) => Math.max(...(r.layers || []).map((l) => Number(l.to) || 0));
const mainVideos = (rec) => rec.layers.filter((l) => l.type === "video" && l.enabled !== false && l.src === "main.mp4");
// Tiếng nói nằm ở đâu: lớp audio riêng (voice) hay tiếng trong video chính
const voiceInVideo = (rec) => !rec.layers.some((l) => l.type === "audio" && l.enabled !== false);


// Chữ/nhãn trùng giờ + trùng vùng → đẩy dòng sau xuống (chạy lại SAU khi cắt nhịp vì thời gian đã dời)
const caoChu = (l) => Math.max(1, Math.ceil(String(l.text || "").length * (l.size || 60) * 0.76 / Math.max(1, (l.w || 960) - (l.bg ? 40 : 0)))) * (l.size || 60) * 1.25 + (l.bg ? 28 : 8); // chữ in hoa đậm ~0.76 cỡ/ký tự + khung nền
const deNhau = (a, b) => a.from < b.to && b.from < a.to && (a.x ?? 60) < (b.x ?? 60) + (b.w ?? 960) && (b.x ?? 60) < (a.x ?? 60) + (a.w ?? 960) && (a.y ?? 300) < (b.y ?? 300) + caoChu(b) && (b.y ?? 300) < (a.y ?? 300) + caoChu(a);
export function danChu(layers) {
  const placed = [], txt = layers.filter((l) => l.type === "text" && typeof l.y === "number").sort((a, b) => a.from - b.from);
  for (const l of txt) { for (let k = 0; k < 14; k++) { const hit = placed.find((o) => deNhau(o, l)); if (!hit) break; l.y = Math.min(1250, Math.round(hit.y + caoChu(hit) + 14)); } placed.push(l); }
  return layers;
}
export function demDe(layers) { const t = layers.filter((l) => l.type === "text" && typeof l.y === "number"); let n = 0; for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) if (deNhau(t[i], t[j])) n++; return n; }

// Ánh xạ thời gian nguồn → thời gian ra sau khi bỏ đoạn
function mapper(keep) {
  return (t) => { let out = 0; for (const [a, b] of keep) { if (t < a) return r3(out); if (t <= b) return r3(out + t - a); out += b - a; } return r3(out); };
}
function remapLayers(rec, skip, f) {
  for (const l of rec.layers) {
    if (skip.has(l)) continue;
    if (typeof l.from === "number" && typeof l.to === "number") { const a = f(l.from), b = f(l.to); l.from = a; l.to = Math.max(b, a + 0.4); }
    else for (const key of ["from", "to"]) if (typeof l[key] === "number") l[key] = f(l[key]);
    if (typeof l.at === "number") l.at = f(l.at);
    if (Array.isArray(l.words)) l.words = l.words.map((w) => ({ ...w, s: f(w.s), e: f(w.e) }));
    if (Array.isArray(l.zooms) && !l.san_pro) l.zooms = [];
  }
}

// CÓ LỜI: cắt khoảng lặng > 0.35s (jump cut), giữ tiếng nguyên tốc độ; zoom dồn đổi cỡ mỗi ~1.3s
function jumpCut(rec, segs, log) {
  const vs = mainVideos(rec); if (vs.length !== 1) return null;
  const v = vs[0]; if ((Number(v.speed) || 1) !== 1 || Number(v.from || 0) > 0.05) return null;
  const dur = Number(rec.duration) || Number(v.to);
  const keep = [];
  for (const [s, e] of segs) { const a = Math.max(0, s - 0.1), b = Math.min(dur, e + 0.14); if (keep.length && a - keep.at(-1)[1] < 0.35) keep.at(-1)[1] = b; else keep.push([a, b]); }
  if (!keep.length) return null;
  const removed = dur - keep.reduce((n, [a, b]) => n + b - a, 0);
  const f = mapper(keep), off = Number(v.start || 0);
  // v5: mỗi đoạn giữ = 1 shot liền (KHÔNG chặt nhỏ đổi khung — Sếp: giật màn hình); chuyển động do zoom theo sản phẩm lo
  const shots = keep.map(([a, b]) => [a, b, true]);
  const layers = shots.map(([a, b, dau]) => ({ ...copy(v), from: f(a), to: f(b), start: r3(off + a), speed: 1, muted: false, volume: v.volume ?? 1, zooms: [], motion_source: "san-pro-v5", san_pro: true, cat_dau: dau }));
  const skip = new Set([v]); remapLayers(rec, skip, f);
  rec.layers.splice(rec.layers.indexOf(v), 1, ...layers);
  rec.duration = r3(keep.reduce((n, [a, b]) => n + b - a, 0));
  log?.(`🎬 Sàn pro: có lời → giữ nguyên giọng, cắt ${removed.toFixed(1)}s khoảng lặng (${keep.length} đoạn liền), còn ${rec.duration}s`);
  return { cuts: layers.filter((l) => l.from > 0.2).map((l) => ({ at: l.from, src: l.start })), shots: layers.length, keep, f };
}

// KHÔNG LỜI: dựng dồn shot 1.0–1.6s, tăng tốc 1.3x, rút còn ~65% (12–35s)
function montage(rec, log) {
  const vs = mainVideos(rec); if (vs.length !== 1) return null;
  const v = vs[0], oldDur = Number(rec.duration) || Number(v.to) - Number(v.from || 0);
  if (!(oldDur >= 12)) return null;
  const newDur = r3(Math.min(35, Math.max(12, oldDur * 0.65))), speed = 1.3, lens = [1.2, 1.0, 1.4, 1.1, 1.6, 1.0, 1.3];
  const shots = []; let t = 0, k = 0;
  while (t < newDur - 0.3) { const len = Math.min(lens[k % lens.length], newDur - t); shots.push([t, t + len]); t += len; k++; }
  const srcStart = Number(v.start || 0), srcSpan = oldDur * (Number(v.speed) || 1), scale = newDur / oldDur;
  const layers = shots.map(([a, b], i) => { const s = srcStart + Math.min(srcSpan - (b - a) * speed, (a / newDur) * srcSpan), z = i % 2 === 0 ? [1, 1.05] : [1.08, 1.03];
    return { ...copy(v), from: r3(a), to: r3(b), start: r3(Math.max(0, s)), speed, volume: 0, muted: true, zooms: [{ from: r3(a), to: r3(b), scale: z[0], scaleEnd: z[1], x: 0.5, y: i % 3 === 1 ? 0.42 : 0.5 }], motion_source: "san-pro-v2", san_pro: true }; });
  remapLayers(rec, new Set([v]), (x) => r3(x * scale));
  rec.layers.splice(rec.layers.indexOf(v), 1, ...layers);
  rec.duration = newDur;
  log?.(`🎬 Sàn pro: nguồn liền ${oldDur.toFixed(1)}s KHÔNG lời (đã nghe kiểm) → dựng dồn ${shots.length} shot, tốc độ ${speed}x, còn ${newDur}s`);
  return { cuts: layers.slice(1).map((l) => ({ at: l.from, src: l.start, tu: l.start - (layers[layers.indexOf(l) - 1].start + (l.from - layers[layers.indexOf(l) - 1].from) * speed) })), shots: shots.length, f: (x) => r3(x * scale) };
}

// Phông mềm mại, đủ dấu tiếng Việt (Sếp 01/12: chữ phải đúng tiếng Việt, mềm mại, đẹp, sinh động — không khô khan)
export const PHONG_VIET = ["Nunito", "Be Vietnam Pro"];
const MAU_NHAN = [["#FFFFFF", "#FF6B3D"], ["#FFFFFF", "#7048E8"], ["#1B1B1B", "#FFD43B"], ["#FFFFFF", "#0CA678"], ["#FFFFFF", "#E64980"], ["#FFFFFF", "#1C7ED6"]];
function lamDepChu(rec) {
  let k = 0;
  for (const l of rec.layers) {
    if (l.type === "text" && !/^\p{Extended_Pictographic}/u.test(String(l.text || ""))) {
      const [c, bg] = MAU_NHAN[k++ % MAU_NHAN.length];
      Object.assign(l, { font: "Nunito", weight: 900, color: c, bg, anim: k % 3 === 0 ? "up" : "pop", size: Math.max(52, Math.min(78, Number(l.size) || 60)) });
      if (String(l.text).length <= 14) l.size = Math.max(l.size, 66);
    }
    // phụ đề LUÔN ở dải dưới cố định (1380), không tự nhảy lên né mặt — mẫu cũ đặt top 360 làm phụ đề đè nhãn chữ (Sếp 01/12)
    if (l.type === "captions") Object.assign(l, { font: "Nunito", color: "#FFFFFF", activeColor: "#FFE14D", style: "karaoke", uppercase: false, size: 62, top: 1380, avoidFaces: false });
  }
  { let seen = false; rec.layers = rec.layers.filter((l) => l.type !== "captions" || (!seen && (seen = true))); }
  // nhãn emoji rời rạc của mẫu cũ thay bằng nhãn dán vẽ sẵn
  rec.layers = rec.layers.filter((l) => !(l.type === "text" && /^\p{Extended_Pictographic}/u.test(String(l.text || ""))));
}
// Mặt người (faces.json, thời gian nguồn) → ánh xạ sang thời gian ra, nới xuống vai để chữ không đè người
function anhXaMat(faces, f, keepOrScale) {
  if (!faces?.frames?.length) return null;
  const frames = [];
  for (const fr of faces.frames) { const t = f(fr.t); if (keepOrScale && !keepOrScale.some(([a, b]) => fr.t >= a && fr.t <= b)) continue; frames.push({ t, faces: fr.faces.map(([x0, y0, x1, y1]) => [x0 - (x1 - x0) * 0.15, y0, x1 + (x1 - x0) * 0.15, y1]) }); /* bộ dựng tự nới tóc/cằm; KHÔNG nới xuống thân (phụ đề dưới sẽ bị đẩy lên — pro7) */ }
  return { ...faces, frames };
}
// Nhãn dán theo nội dung lời: tối đa 1 nhãn / 5s, đặt BÊN CẠNH người (ngược phía mặt), có SFX khi hiện
function themNhanDan(rec, { dir, kit, words, f, faces }) {
  let lib = null; try { lib = JSON.parse(fs.readFileSync(path.join(kit, "assets/stickers/nhan-dan.json"), "utf8")); } catch { return 0; }
  const out = [], used = new Set(), dur = Number(rec.duration);
  const text = (words || []).map((w, i) => ({ ...w, i })), anims = ["pop", "drop", "spin"];
  const pickAt = (tSrc) => { // tìm mặt gần thời điểm để đặt nhãn phía đối diện
    const fr = faces?.frames?.reduce((a, b) => (Math.abs(b.t - tSrc) < Math.abs((a?.t ?? 1e9) - tSrc) ? b : a), null);
    const cx = fr?.faces?.[0] ? (fr.faces[0][0] + fr.faces[0][2]) / 2 : 540;
    return cx < 540 ? 830 : 250;
  };
  const add = (file, tOut, tSrc) => {
    if (tOut < 0 || tOut > dur - 1 || out.some((x) => Math.abs(x.from - tOut) < 5)) return;
    const rel = datFile(dir, kit, "stickers", file); if (!rel) return;
    out.push({ type: "sticker", src: rel, from: r3(tOut), to: r3(Math.min(dur, tOut + 2.2)), x: pickAt(tSrc), y: 1080, w: 330, anim: anims[out.length % 3], outline: 0, san_pro: true, avoidFaces: true });
    used.add(file);
  };
  for (const w of text) {
    const win = text.slice(w.i, w.i + 4).map((x) => x.w).join(" ").toLowerCase();
    for (const tp of lib.nhan) if (!used.has(tp.file) && new RegExp(tp.kw, "i").test(win)) { add(tp.file, f(w.s), w.s); break; }
  }
  if (!out.length) add(lib.nhan[0].file, 0.4, 0.4);
  rec.layers.push(...out);
  return out.length;
}


// ZOOM CÓ LÝ DO (Sếp 01/12/2026): nhắc tới sản phẩm → zoom VÀO êm (0.6s) về phía người + sản phẩm, GIỮ suốt lúc nói về nó,
// nói xong → zoom RA êm về toàn cảnh. Không đổi cỡ khung giữa chừng, không lửng lơ.
const SAN_PHAM = /^(nồi|chảo|bàn|ghế|tủ|kệ|hộp|ly|cốc|giỏ|quà|son|kem|nước|dầu|máy|quạt|đèn|thùng|combo|set|bộ|áo|quần|giày|dép|túi|ví|đồng|serum|sữa|bánh|kẹo|trà|cà|chăn|gối|nệm|thảm|rổ|xô|chậu|thau|muỗng|đũa|dao|kéo|sản|mẫu|hàng)$/i;
const KHONG_PHAI = /^(hàng)$/i; // "hàng hóa/hàng về" là nói chung, không phải 1 sản phẩm cụ thể
// Cụm tên sản phẩm được nhắc trong lời (nguồn thời gian gốc) — cho B-roll
const DUNG = /^(nè|ha|thì|là|như|rất|và|cho|luôn|này|kia|đó|nha|ạ|ơi|mình|em|anh|chị|bên|đang|về|có|một|cái|các|những|với)$/i;
const CUM = /(nồi chiên(?: không dầu)?|nồi cơm(?: điện)?|nồi (?:inox|lẩu|áp suất)|nồi|chảo(?: chống dính)?|bàn (?:hộp|gấp|học|chảo)|bàn|ghế(?: nhựa)?|tủ(?: nhựa)?|kệ|hộp(?: cơm)?|bình (?:giữ nhiệt|nước)|ấm(?: đun)?|quạt|máy \p{L}+|giỏ quà|giỏ|hộp quà|son|nước hoa|kem \p{L}+|dầu gội|sữa tắm|serum|chăn|gối|nệm|thảm|ly|cốc|thùng|đèn)/giu;
export function cumSanPham(words) {
  // tên sản phẩm = cụm từ trong DANH MỤC (nồi chiên không dầu, nồi cơm, bàn hộp…), thời điểm = chữ đầu cụm
  const W = (words || []).map((w) => ({ ...w, t: String(w.w).toLowerCase().replace(/[^\p{L}]/gu, "") })).filter((w) => w.t);
  const txt = W.map((w) => w.t).join(" "), pos = []; let c = 0; for (const w of W) { pos.push(c); c += w.t.length + 1; }
  const out = new Map();
  for (const m of txt.matchAll(CUM)) { const i = pos.findIndex((p, k) => p <= m.index && (pos[k + 1] ?? 1e9) > m.index); if (i < 0) continue; const ten = m[1]; if (!out.has(ten)) out.set(ten, { ten, luc: [] }); out.get(ten).luc.push(W[i].s); }
  return [...out.values()];
}
export function cumSanPhamCu(words) {
  const W = (words || []).map((w) => ({ ...w, t: String(w.w).toLowerCase().replace(/[^\p{L}]/gu, "") })), out = new Map();
  for (let i = 0; i < W.length; i++) {
    if (!SAN_PHAM.test(W[i].t) || KHONG_PHAI.test(W[i].t) || /^(sản|mẫu)$/.test(W[i].t)) continue;
    const cum = [W[i].t]; for (let j = i + 1; j < Math.min(W.length, i + 4) && !DUNG.test(W[j].t) && W[j].s - W[j - 1].e < 0.25 && !SAN_PHAM.test(W[j].t); j++) cum.push(W[j].t);
    const ten = cum.join(" ");
    if (!out.has(ten)) out.set(ten, { ten, luc: [] }); out.get(ten).luc.push(W[i].s);
  }
  return [...out.values()];
}
export function zoomTheoSanPham(words, f, faces, dur) {
  const W = (words || []).map((w) => ({ ...w, t: String(w.w).toLowerCase().replace(/[^\p{L}]/gu, "") }));
  const win = [];
  for (let i = 0; i < W.length; i++) {
    if (!SAN_PHAM.test(W[i].t) || KHONG_PHAI.test(W[i].t)) continue;
    // kết thúc ý: khoảng nghỉ > 0.3s hoặc dấu câu, tối thiểu 1.6s, tối đa 3.4s kể từ lúc nhắc
    let j = i; while (j + 1 < W.length && W[j + 1].s - W[j].e < 0.3 && !/[.,!?]$/.test(W[j].w) && W[j + 1].s - W[i].s < 3.4) j++;
    const a = f(W[i].s) - 0.15, b = Math.max(f(W[j].e) + 0.35, a + 1.6);
    win.push([Math.max(0, a), Math.min(dur - 0.2, b), W[i].w]);
  }
  // gộp các lần nhắc sát nhau (vẫn đang nói về sản phẩm → giữ zoom, không ra-vào liên tục); tách nhau ít nhất 1.0s toàn cảnh
  const merged = [];
  for (const w of win) { const last = merged.at(-1); if (last && w[0] - last[1] < 1.6 && w[1] - last[0] <= 6.5) { last[1] = Math.max(last[1], w[1]); last[2] += " · " + w[2]; } else if (!last || w[0] - last[1] >= 1.6) merged.push([...w]); else { last[1] = Math.min(last[1], w[0] - 1.6); merged.push([...w]); } } // cùng mạch nói sản phẩm (cách <1.6s) → giữ zoom, không ra-vào lửng — tối đa 6.5s/lần zoom: luật kiểm cấm đứng yên >7s (sự cố 02/12/2026)
  const matTai = (a, b) => { const fr = faces?.frames?.filter((x) => x.t >= a && x.t <= b && x.faces.length) || []; if (!fr.length) return null; return [fr.reduce((n, x) => n + (x.faces[0][0] + x.faces[0][2]) / 2, 0) / fr.length / (faces.w || 1080), fr.reduce((n, x) => n + (x.faces[0][1] + x.faces[0][3]) / 2, 0) / fr.length / (faces.h || 1920)]; };
  const sp = merged.filter(([a, b]) => b - a >= 1.4).map(([a, b, ten], k) => {
    // tâm zoom: mặt người + hạ xuống phía tay cầm sản phẩm
    const fr = faces?.frames?.filter((x) => x.t >= a && x.t <= b && x.faces.length) || [];
    const cx = fr.length ? fr.reduce((n, x) => n + (x.faces[0][0] + x.faces[0][2]) / 2, 0) / fr.length / (faces.w || 1080) : 0.5;
    const cy = fr.length ? fr.reduce((n, x) => n + (x.faces[0][1] + x.faces[0][3]) / 2, 0) / fr.length / (faces.h || 1920) + 0.12 : 0.5;
    const sc = k % 2 ? 1.28 : 1.24;
    return { from: r3(a), to: r3(b), scale: sc, scaleEnd: r3(sc + 0.03), base: 1, ease: 0.6, x: r3(Math.min(0.68, Math.max(0.32, cx))), y: r3(Math.min(0.62, Math.max(0.35, cy))), san_pham: ten, san_pro: true };
  });
  // ĐOẠN NÓI DÀI KHÔNG CÓ SẢN PHẨM (>6s đứng yên): đẩy nhẹ vào người nói theo CÂU nhấn ý (vào êm 0.8s, ra êm) — câu kêu gọi (lấy sỉ, bình luận) ưu tiên
  const cau = []; let st = 0;
  for (let i = 1; i <= W.length; i++) if (i === W.length || W[i].s - W[i - 1].e > 0.25 || /[.!?]$/.test(W[i - 1].w) || (/^\p{Lu}/u.test(W[i].w) && !/^(Mỹ|Shin|Su|Sin)$/.test(W[i].w)) || W[i].e - W[st].s > 4.5) { cau.push([f(W[st].s), f(W[i - 1].e), W.slice(st, i).map((x) => x.w).join(" ")]); st = i; } // câu: nghỉ / dấu câu / chữ hoa đầu câu (Whisper) / tối đa 4.5s
  const all = [...sp];
  for (let lan = 0; lan < 14; lan++) {
    const moc = [[0, 0], ...all.map((z) => [z.from, z.to]).sort((a, b) => a[0] - b[0]), [dur, dur]];
    // khe >6s luôn lấp; nhịp chung còn chậm (>3.0s/nhịp, chuẩn ≤3.2) thì lấp cả khe ≥4s — sự cố 02/12/2026 cảnh liền 40s chỉ 5 zoom = 3.65s/nhịp
    const nguong = dur / (1 + 2 * all.length) > 3.0 ? 4 : 6;
    let gap = null; for (let i = 1; i < moc.length; i++) { const g = [moc[i - 1][1], moc[i][0]]; if (g[1] - g[0] > nguong && (!gap || g[1] - g[0] > gap[1] - gap[0])) gap = g; }
    if (!gap) break;
    const ung = cau.filter(([a, b]) => a >= gap[0] + 1 && b <= gap[1] - 0.8 && b - a >= 1.6).filter(([, , t]) => !/kho|toàn|trước tới sau|full|cả cửa hàng|xung quanh/i.test(t)).map(([a, b, t]) => ({ a, b: Math.min(b + 0.3, a + 4.5), t, cta: /lấy sỉ|bình luận|nhanh tay|inbox|để lại/i.test(t) })); // nói về cả kho → giữ toàn cảnh
    const pick = ung.find((u) => u.cta) || ung.sort((x, y) => Math.abs((x.a + x.b) / 2 - (gap[0] + gap[1]) / 2) - Math.abs((y.a + y.b) / 2 - (gap[0] + gap[1]) / 2))[0];
    const m = pick ? matTai(pick.a, pick.b) : null;
    if (!pick) { const L = Math.min(3, gap[1] - gap[0] - 1.2), a = gap[0] + (gap[1] - gap[0]) / 2 - L / 2; all.push({ from: r3(a), to: r3(a + L), scale: 1.1, scaleEnd: 1.12, base: 1, ease: 0.8, x: 0.5, y: 0.45, san_pham: "nhấn nhịp", san_pro: true }); continue; }
    all.push({ from: r3(pick.a - 0.1), to: r3(pick.b), scale: pick.cta ? 1.18 : 1.12, scaleEnd: pick.cta ? 1.2 : 1.14, base: 1, ease: 0.8, x: r3(Math.min(0.68, Math.max(0.32, m ? m[0] : 0.5))), y: r3(Math.min(0.55, Math.max(0.3, m ? m[1] : 0.42))), san_pham: (pick.cta ? "kêu gọi: " : "nhấn ý: ") + pick.t.slice(0, 40), san_pro: true });
  }
  return all.sort((a, b) => a.from - b.from);
}

// speech: [[s,e],...] đoạn có lời đo trên âm thanh THẬT của video chính (null = không đo được → coi như CÓ lời, an toàn cho giọng)
// words: [{w,s,e}] lời (thời gian nguồn) để làm phụ đề + chọn nhãn dán. scenes: mốc ĐỔI CẢNH THẬT trong nguồn (giây). faces: faces.json nguồn.
export function applyProFloor(recipe, { dir, kit, log, speech = null, words = null, voice = null, scenes = null, faces = null, broll = null } = {}) {
  const rec = copy(recipe);
  if (rec.san_pro?.materialized || rec.san_pro?.mode === "off" || (rec.original_audio_mode === true || rec.style?.original_audio_mode === true) && rec.san_pro?.mode !== "force") return rec;
  rec.layers = rec.layers || [];
  const lam = [];
  const hasCaption = rec.layers.some((l) => l.type === "captions" && l.words?.length);
  const voiceSeparate = !voiceInVideo(rec);
  const coLoi = voiceSeparate || hasCaption || speech === null || speech.reduce((n, [a, b]) => n + b - a, 0) > 2;
  if (coLoi && !hasCaption && Array.isArray(words) && words.length >= 4) {
    const per = 3, pages = []; for (let i = 0; i < words.length; i += per) pages.push(Math.min(per, words.length - i));
    rec.layers.push({ type: "captions", from: 0, to: Number(rec.duration), words: words.map((w) => ({ w: w.w, s: w.s, e: w.e })), pages, top: 1380, size: 64, uppercase: false, font: "Nunito", color: "#FFFFFF", activeColor: "#FFE14D", style: "karaoke", san_pro: true });
    lam.push(`phụ đề karaoke ${words.length} chữ (Nunito)`);
  }
  // 1) Nhịp
  let nhip = null;
  if (coLoi && !voiceSeparate && Array.isArray(speech) && speech.length) nhip = jumpCut(rec, speech, log);
  else if (!coLoi) nhip = montage(rec, log);
  if (nhip?.keep) lam.push(`giữ giọng, cắt lặng → ${nhip.shots} shot`); else if (nhip) lam.push(`dựng dồn ${nhip.shots} shot`);
  const f = nhip?.f || ((x) => x);
  if (coLoi && !voiceSeparate) {
    if (voice && fs.existsSync(path.join(dir, voice))) {
      const keep = nhip?.keep || [[0, Number(recipe.duration) || dur0(recipe)]], fm = mapper(keep);
      for (const l of mainVideos(rec)) { l.muted = true; l.volume = 0; }
      for (const [a, b] of keep) rec.layers.push({ type: "audio", src: voice, from: fm(a), to: fm(b), start: r3(a), volume: 1, san_pro: true, vai: "giong" });
      lam.push("giọng xử lý chuẩn -16 LUFS (lớp riêng)");
    } else for (const l of mainVideos(rec)) { l.muted = false; l.volume = 1; }
  }
  // 2) Chữ đẹp + né mặt
  lamDepChu(rec);
  const mat = anhXaMat(faces, f, nhip?.keep || null);
  if (mat) { rec.faces = mat; rec.theme = { ...(rec.theme || {}), avoidFaces: true }; lam.push("chữ/nhãn né mặt người"); }
  if (nhip?.keep && Array.isArray(words) && words.length) {
    const zs = zoomTheoSanPham(words, f, mat, Number(rec.duration) || dur0(rec));
    for (const l of mainVideos(rec)) l.zooms = zs.filter((z) => z.to > l.from && z.from < l.to);
    rec.san_pro_zoom = zs;
    lam.push(`${zs.length} lần zoom vào sản phẩm (vào êm 0.6s → giữ lúc nói → ra toàn cảnh)`);
    // B-ROLL: giữa lần zoom vào sản phẩm → cắt sang cận sản phẩm (nguồn: đoạn khác của chính video; hoặc kho cảnh quay) ~2s → về lại người
    const ung = [...(broll?.nguon || []).map((b) => ({ ...b, loai: "nguon" })), ...(broll?.kho || []).map((b) => ({ ...b, loai: "kho" }))];
    const daDung = new Set(), brs = [];
    const nguocSrc = (t) => { if (!nhip?.keep) return t; let o = 0; for (const [a, b] of nhip.keep) { if (t <= o + (b - a)) return a + (t - o); o += b - a; } return t; };
    for (const z of zs.filter((z) => !/^(nhấn|kêu gọi)/.test(z.san_pham))) {
      const ten = String(z.san_pham).toLowerCase();
      const c = ung.find((u) => !daDung.has(u.san_pham + u.tu) && String(u.san_pham).toLowerCase().split(" ")[0] && ten.includes(String(u.san_pham).toLowerCase().split(" ")[0]) && (u.loai === "kho" || Math.abs(+u.tu - nguocSrc(z.from + 1)) > 2.5));
      if (!c) continue;
      const a = r3(z.from + 0.9), d = Math.min(2.2, (c.loai === "kho" ? +c.giay : +c.den - +c.tu), z.to - 0.9 - a);
      if (d < 1.2) continue;
      daDung.add(c.san_pham + c.tu);
      brs.push({ type: "video", src: c.loai === "kho" ? c.file : "main.mp4", from: a, to: r3(a + d), start: c.loai === "kho" ? 0 : r3(+c.tu), speed: 1, muted: true, volume: 0, broll: true, broll_san_pham: c.san_pham, broll_nguon: c.loai, zooms: [{ from: a, to: r3(a + d), scale: 1.06, scaleEnd: 1.14, x: 0.5, y: 0.5, broll: true }], san_pro: true });
    }
    if (brs.length) { const last = Math.max(...rec.layers.map((l, i) => (l.type === "video" && !l.broll ? i : -1))); rec.layers.splice(last + 1, 0, ...brs); lam.push(`${brs.length} B-roll cận sản phẩm (${brs.map((b) => `${b.broll_san_pham} từ ${b.broll_nguon === "kho" ? "kho cảnh quay" : "nguồn " + b.start + "s"}`).join(", ")})`); }
    rec.san_pro_broll = { ung_vien: ung.length, da_chen: brs.length, san_pham: (broll?.san_pham || []).map((x) => x.ten) };
  }
  danChu(rec.layers);
  // 3) Chuyển cảnh CHỈ ở điểm ĐỔI CẢNH THẬT (cùng 1 cảnh quay liên tục thì cắt gọn, không chèn hiệu ứng)
  const dur = Number(rec.duration) || dur0(rec);
  const realSrc = (Array.isArray(scenes) ? scenes : []).filter(Number.isFinite);
  const cuts = (nhip?.cuts || []).filter((c) => realSrc.some((t) => Math.abs(t - c.src) < 0.6 || (c.tu > 0.8 && t > c.src - c.tu - 0.1 && t < c.src + 0.1)));
  if (!nhip && realSrc.length) for (const t of realSrc) cuts.push({ at: f(t), src: t });
  let nTrans = 0, nSfxCut = 0, nSfxChu = 0, nNhan = 0;
  const sfxAt = rec.layers.filter((l) => l.type === "sfx").map((l) => l.at), ganSfx = (at) => sfxAt.some((x) => Math.abs(x - at) < 0.28);
  const vCut = coLoi ? 0.3 : 0.45, vChu = coLoi ? 0.32 : 0.42;
  rec.layers = rec.layers.filter((l) => l.type !== "transition" || l.at >= dur - 0.6); // bỏ chuyển cảnh mẫu đặt bừa giữa cảnh liên tục (giữ fade kết)
  for (const c of cuts) {
    rec.layers.push({ type: "transition", at: r3(c.at - 0.12), from: r3(c.at - 0.12), to: r3(c.at + 0.2), kind: ["zoom", "flash", "leak"][nTrans % 3], san_pro: true, canh_that: true }); nTrans++;
    const t = r3(Math.max(0, c.at - 0.08));
    if (!ganSfx(t)) { const fl = datFile(dir, kit, "sfx", SFX_CUT[nSfxCut % SFX_CUT.length]); if (fl) { rec.layers.push({ type: "sfx", src: fl, at: t, volume: vCut, san_pro: true }); sfxAt.push(t); nSfxCut++; } }
  }
  for (const b of rec.layers.filter((l) => l.broll)) { const t = r3(Math.max(0, b.from - 0.05)); if (!ganSfx(t)) { const fl = datFile(dir, kit, "sfx", "swoosh.wav"); if (fl) { rec.layers.push({ type: "sfx", src: fl, at: t, volume: 0.22, san_pro: true }); sfxAt.push(t); } } }
  // 4) Nhãn dán theo nội dung
  nNhan = themNhanDan(rec, { dir, kit, words, f, faces });
  // 5) SFX khi MỖI chữ / nhãn dán xuất hiện (chữ: pop/click/ding; nhãn dán: boing)
  rec.layers.filter((l) => LOP_HIEN.has(l.type) && typeof l.from === "number").sort((a, b) => a.from - b.from).forEach((l, i) => {
    const t = r3(l.from + 0.02); if (ganSfx(t)) return;
    const fl = datFile(dir, kit, "sfx", l.type === "sticker" || l.type === "gif" ? "boing.wav" : SFX_CHU[i % SFX_CHU.length]);
    if (fl) { rec.layers.push({ type: "sfx", src: fl, at: t, volume: l.type === "sticker" ? vChu + 0.06 : vChu, san_pro: true }); sfxAt.push(t); nSfxChu++; }
  });
  // 6) Nhạc nền NGHE RÕ: có lời → nằm dưới giọng ~10 dB (≈ -26 LUFS), khoảng nghỉ lên ~-22; không lời → nhạc chính
  for (const l of rec.layers.filter((l) => l.type === "music")) if (coLoi && (l.volume ?? 0) < 0.4) { l.volume = 0.45; l.duck = 0.3; }
  if (!rec.layers.some((l) => l.type === "music" && l.enabled !== false)) {
    const chu = rec.layers.filter((l) => l.type === "text").map((l) => l.text).join(" ") + " " + (words || []).map((w) => w.w).join(" ");
    const pick = NHAC.find((n) => n.mood.test(chu)) || NHAC[0], fl = datFile(dir, kit, "music", pick.f);
    if (fl) { rec.layers.push({ type: "music", src: fl, from: 0, to: dur, volume: coLoi ? 0.45 : 0.85, duck: coLoi ? 0.3 : 0.85, loop: true, fadeIn: 0.3, fadeOut: 0.8, san_pro: true }); lam.push(`nhạc nền ${pick.f}${coLoi ? " (nằm dưới giọng ~10 dB, vẫn nghe rõ)" : ""}`); }
  }
  // 7) Màu
  if (rec.color_grade && rec.color_grade.enabled === false) { rec.color_grade.enabled = true; lam.push("bật lại chỉnh màu"); }
  lam.push(nTrans ? `${nTrans} chuyển cảnh ở đúng chỗ đổi cảnh thật` : "cảnh quay liên tục → cắt gọn, KHÔNG chèn hiệu ứng chuyển cảnh");
  if (nSfxCut) lam.push(`${nSfxCut} tiếng chuyển cảnh`);
  if (nNhan) lam.push(`${nNhan} nhãn dán theo nội dung`);
  if (nSfxChu) lam.push(`${nSfxChu} tiếng khi chữ/nhãn hiện`);
  rec.san_pro = { version: SAN_PRO_VERSION, materialized: true, at: new Date().toISOString(), co_loi: coLoi, giong: coLoi ? (voiceSeparate ? "lớp giọng riêng" : "tiếng trong video chính, giữ nguyên") : "không lời (đo âm thanh)", canh_that: realSrc.map(r3), lam, nhac: lam.find((x) => x.startsWith("nhạc")) || null };
  rec.san_pro.kiem = kiemSan(rec);
  if (lam.length) log?.(`🎬 Sàn editor chuyên nghiệp: ${lam.join(" · ")}`);
  for (const w of rec.san_pro.kiem.thieu) log?.(`⚠ Sàn pro còn thiếu: ${w}`);
  return rec;
}

// Đo trên CÔNG THỨC: thiếu yếu tố nào thì nói rõ.
export function kiemSan(rec) {
  const L = rec.layers || [], dur = Number(rec.duration) || Math.max(1, ...L.map((l) => Number(l.to) || 0)), thieu = [];
  if (!L.some((l) => l.type === "music" && l.enabled !== false)) thieu.push("không có nhạc nền");
  const hien = L.filter((l) => LOP_HIEN.has(l.type) && typeof l.from === "number"), sfx = L.filter((l) => l.type === "sfx").map((l) => l.at);
  const chuKhongTieng = hien.filter((l) => !sfx.some((t) => Math.abs(t - l.from) < 0.35)).length;
  if (hien.length && chuKhongTieng > hien.length * 0.3) thieu.push(`${chuKhongTieng}/${hien.length} chữ/nhãn hiện ra không có tiếng hiệu ứng`);
  const trans = L.filter((l) => l.type === "transition").length;
  const bua = L.filter((l) => l.type === "transition" && l.san_pro && !l.canh_that).length;
  if (bua) thieu.push(`${bua} hiệu ứng chuyển cảnh chèn giữa cảnh liên tục`);
  const canh = rec.san_pro?.canh_that?.length || 0;
  if (canh && L.filter((l) => l.canh_that).length < Math.min(canh, 1)) thieu.push("đổi cảnh thật nhưng thiếu hiệu ứng chuyển cảnh");
  const nhan = L.filter((l) => ["sticker", "gif"].includes(l.type)).length;
  if (nhan < 1) thieu.push("không có nhãn dán");
  const mus = L.find((l) => l.type === "music" && l.enabled !== false);
  if (mus && rec.san_pro?.co_loi && (mus.duck ?? mus.volume ?? 0) < 0.2) thieu.push(`nhạc nền quá nhỏ dưới giọng (duck ${mus.duck})`);
  const kho = L.filter((l) => (l.type === "text" || l.type === "captions") && !PHONG_VIET.includes(l.font)).length;
  if (kho) thieu.push(`${kho} lớp chữ dùng phông chưa đạt (cần Nunito/Be Vietnam Pro)`);
  const vids = L.filter((l) => l.type === "video" && l.enabled !== false);
  // nhịp hình = mỗi lần cắt cảnh + mỗi lần zoom vào/ra; đoạn đứng yên dài nhất (không cắt, không zoom)
  const zs = [...new Map(vids.flatMap((l) => l.zooms || []).map((z) => [z.from + ":" + z.to, z])).values()];
  const moc = [0, dur, ...vids.map((l) => l.from), ...zs.flatMap((z) => [z.from, z.to])].filter((t) => t >= 0 && t <= dur).sort((a, b) => a - b);
  let dungYen = 0; for (let i = 1; i < moc.length; i++) dungYen = Math.max(dungYen, moc[i] - moc[i - 1]);
  if (dungYen > 7) thieu.push(`có đoạn đứng yên ${dungYen.toFixed(1)}s (không cắt, không zoom)`);
  const giat = zs.filter((z) => z.san_pro && !z.broll && !(z.ease >= 0.4 && z.base != null && z.to - z.from >= 1.4)).length;
  if (giat) thieu.push(`${giat} zoom giật (không vào/ra êm hoặc quá ngắn)`);
  // nhảy cỡ khung ở chỗ nối 2 đoạn của CÙNG cảnh (gây cảm giác giật)
  const scaleAt = (l, t) => { const z = (l.zooms || []).find((z) => t >= z.from && t < z.to); return z ? z.scale : 1; };
  let nhay = 0; for (let i = 1; i < vids.length; i++) { const a = vids[i - 1], b = vids[i]; if (Math.abs(b.from - a.to) < 0.05 && !L.some((t) => t.type === "transition" && Math.abs((t.at ?? t.from) - b.from) < 0.4) && Math.abs(scaleAt(a, a.to - 0.01) - scaleAt(b, b.from)) > 0.05) nhay++; }
  if (nhay) thieu.push(`${nhay} chỗ nối đổi cỡ khung đột ngột (giật)`);
  if (rec.san_pro?.co_loi && !L.some((l) => l.type === "captions" && l.words?.length)) thieu.push("có lời nhưng không có phụ đề");
  if (rec.san_pro?.co_loi && voiceInVideo(rec) && mainVideos(rec).every((l) => l.muted || !(Number(l.volume ?? 1) > 0))) thieu.push("CÓ LỜI NHƯNG TIẾNG BỊ TẮT");
  if (!rec.color_grade || rec.color_grade.enabled === false) thieu.push("không có chỉnh màu");
  const de = demDe(L); if (de) thieu.push(`${de} cặp chữ/nhãn đè nhau`);
  const capL = L.find((l) => l.type === "captions" && l.enabled !== false);
  if (capL) {
    if ((capL.top ?? 1130) < 1250 || capL.avoidFaces !== false) thieu.push(`phụ đề không cố định ở dải dưới (top ${capL.top}) — dễ bị đẩy lên đè chữ`);
    const band = [(capL.top ?? 1130) - 16, (capL.top ?? 1130) + (capL.size ?? 62) * 2.6 + 20];
    const deCap = L.filter((l) => (l.type === "text" && typeof l.y === "number" && l.y < band[1] && l.y + caoChu(l) > band[0]) || (l.type === "sticker" && (l.y ?? 900) + (l.w ?? 330) / 2 > band[0] && (l.y ?? 900) - (l.w ?? 330) / 2 < band[1])).length;
    if (deCap) thieu.push(`${deCap} chữ/nhãn dán đè lên vùng phụ đề`);
  }
  const nhanChu = L.filter((l) => l.type === "sticker" && /stickers\/(hang-moi-ve|gia-si|sieu-re|so-luong-lon|hot|chat-luong|binh-luan-ngay|yeu-thich|kho-full|lay-si-ngay)\.png/.test(String(l.src))).length;
  if (nhanChu) thieu.push(`${nhanChu} nhãn dán có chữ (chỉ dùng nhãn dán dạng hình)`);
  return { thieu, so: { nhac: L.filter((l) => l.type === "music").length, sfx: sfx.length, chuyen_canh: trans, shot: vids.length, zoom: zs.length, nhip: vids.length + zs.length * 2, dung_yen: r3(dungYen), chu_nhan: hien.length, phu_de: L.some((l) => l.type === "captions") } };
}

// ===== CỔNG TỰ CHẤM ĐẦU RA (trên file MP4 thật) =====
// dauVao: { nguonLoi: string (lời nghe được ở nguồn, đã nối), raLoi: string (Whisper nghe lại file ra), lufs, net, sceneChanges, dur, qcBlack }
const chuan = (s) => String(s || "").toLowerCase().normalize("NFC").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
export function tyLeLoiGiu(nguon, ra) {
  const a = chuan(nguon), b = chuan(ra); if (!a.length) return 1;
  const cnt = new Map(); for (const w of b) cnt.set(w, (cnt.get(w) || 0) + 1);
  let hit = 0; for (const w of a) if (cnt.get(w) > 0) { hit++; cnt.set(w, cnt.get(w) - 1); }
  return hit / a.length;
}
export function chamDauRa(rec, m) {
  const k = kiemSan(rec), loi = [], diem = { tong: 0 }, add = (ten, ok, w, ghi) => { diem[ten] = ok ? w : 0; diem.tong += ok ? w : 0; if (!ok) loi.push(ghi); };
  const coLoi = !!rec.san_pro?.co_loi || !!m.nguonLoi;
  const giu = coLoi ? tyLeLoiGiu(m.nguonLoi, m.raLoi) : 1;
  // Giọng: thước chính = năng lượng dải giọng (300–3400Hz) của file ra so với file giọng (mất giọng → tụt ~8 dB); Whisper chỉ đối chiếu
  // (nhạc nền làm Whisper viết sai chữ → so khớp chữ báo nhầm — sự cố 01/12/2026 pro7: 27% dù giọng đủ)
  const lechGiong = m.giongDo?.out != null && m.giongDo?.voice != null ? m.giongDo.out - m.giongDo.voice : null;
  const giongOk = !coLoi || (lechGiong != null ? lechGiong >= -2.5 && giu >= 0.15 : giu >= 0.45);
  add("giong_noi", giongOk, 25, `MẤT GIỌNG NÓI: ${lechGiong != null ? `dải giọng file ra lệch ${lechGiong.toFixed(1)} dB so với giọng, ` : ""}Whisper nghe được ${(giu * 100).toFixed(0)}% lời nguồn`);
  add("nhac_nen", k.so.nhac > 0 && m.nhacNghe !== false, 12, k.so.nhac > 0 ? `NHẠC NỀN KHÔNG NGHE THẤY trong file ra (dải trầm ${m.nhacDo?.outLow} so với giọng ${m.nhacDo?.voiceLow} dB)` : "không có nhạc nền");
  add("sfx_chu_nhan", !k.thieu.some((x) => /không có tiếng hiệu ứng/.test(x)), 12, "chữ/nhãn dán hiện ra không có tiếng hiệu ứng");
  add("chuyen_canh", !k.thieu.some((x) => /chuyển cảnh/.test(x)), 10, k.thieu.find((x) => /chuyển cảnh/.test(x)) || "chuyển cảnh sai chỗ");
  add("nhan_dan", !k.thieu.some((x) => /nhãn dán/.test(x)), 0, "không có nhãn dán");
  add("phong_chu", !k.thieu.some((x) => /phông/.test(x)), 0, k.thieu.find((x) => /phông/.test(x)) || "phông chữ");
  const shotTb = m.dur / Math.max(1, k.so.nhip ?? k.so.shot);
  add("nhip_do", shotTb <= 3.2 && !k.thieu.some((x) => /đứng yên|giật/.test(x)), 12, k.thieu.find((x) => /đứng yên|giật/.test(x)) || `nhịp chậm: ${shotTb.toFixed(1)}s mỗi nhịp hình (cắt/zoom), cần ≤3.2s`);
  add("phu_de", !coLoi || k.so.phu_de, 8, "có lời nhưng không có phụ đề");
  add("khong_de_chu", !k.thieu.some((x) => /đè nhau|đè lên|không cố định/.test(x)), 0, k.thieu.find((x) => /đè nhau|đè lên|không cố định/.test(x)) || "chữ đè");
  add("nhan_khong_chu", !k.thieu.some((x) => /nhãn dán có chữ/.test(x)), 0, "nhãn dán có chữ");
  add("mau_sac", !!rec.color_grade && rec.color_grade.enabled !== false, 6, "không có chỉnh màu");
  add("do_net", m.net == null || m.net <= 1.15, 8, `hình mờ hơn nguồn ${m.net ? Math.round((m.net - 1) * 100) : "?"}%`);
  add("am_luong", m.lufs == null || (m.lufs >= -19 && m.lufs <= -9), 7, `âm lượng ${m.lufs} LUFS (cần -19…-9)`);
  const batBuoc = loi.filter((x) => /MẤT GIỌNG|nhạc nền|NHẠC NỀN|tiếng hiệu ứng|phụ đề|mờ hơn|đè nhau|đè lên|chèn giữa|nhãn dán|phông|giật/i.test(x));
  // Video có lời mà bản ra còn < 1/2 nguồn = gần như chắc chắn cắt mất lời (sự cố 02/12/2026: nguồn 38.9s → ra 6.2s vẫn chấm 100)
  if (coLoi && m.nguonDur > 0 && m.dur > 0 && m.dur < m.nguonDur * 0.5) { const x = `CẮT MẤT THỜI LƯỢNG: nguồn có lời ${m.nguonDur.toFixed(1)}s → ra chỉ ${Number(m.dur).toFixed(1)}s (${Math.round(m.dur / m.nguonDur * 100)}%)`; loi.push(x); batBuoc.push(x); }
  return { diem: diem.tong, dat: diem.tong >= 85 && !batBuoc.length, loi, bat_buoc: batBuoc, chi_tiet: diem, giu_loi: r3(giu), shot_tb: r3(shotTb) };
}
// Nhạc nền có nghe thấy trong file ra không: dải trầm file ra phải to hơn rõ so với file giọng.
// Nguồn ĐÃ CÓ nhạc sẵn dưới giọng (dải trầm file giọng chỉ thấp hơn dải giọng ≤10 dB) thì file giọng đã lẫn nhạc → chỉ cần +1.5 dB;
// giọng sạch vẫn +4 dB (sự cố 02/12/2026 video DJI có nhạc gốc: -22.2 vs -24.6 bị chặn oan).
export function nhacNgheThay({ coLopNhac, outLow, voiceLow, voiceBand }) {
  if (!coLopNhac) return false;
  if (outLow == null) return null;
  if (voiceLow == null) return outLow > -48;
  const nguonCoNhac = voiceBand != null && voiceLow - voiceBand >= -10;
  return outLow - voiceLow >= (nguonCoNhac ? 1.5 : 4);
}
