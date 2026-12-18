// KẾ HOẠCH DỰNG + DUYỆT KẾ HOẠCH (Sếp chốt 01/12/2026):
// "Trước khi edit/tạo bất kỳ video nào phải có kế hoạch: cắt cảnh, nhạc nền, nhịp độ, hiệu ứng âm thanh, hiệu ứng hình,
//  chữ, thoại. Chuyên gia edit xem và DUYỆT kế hoạch thì mới được làm. Kế hoạch không đạt thì không được dựng."
// lapKeHoach(rec) đọc công thức dựng (edit.json sau sàn pro) → kế hoạch đầy đủ; duyetKeHoach(plan) chấm theo luật Sếp.
// vk render ghi ke-hoach-dung.json + KE-HOACH-DUNG.md; chưa duyệt → KHÔNG render.
import fs from "node:fs";
import path from "node:path";
import { PHONG_VIET, demDe, kiemSan } from "./san-pro.mjs";

const r2 = (x) => Math.round(x * 100) / 100;
const LOP_HIEN = new Set(["text", "sticker", "gif", "image", "chip", "hook", "kinetic", "lowerThird", "cta"]);

function matTai(rec, t) {
  const fr = rec.faces?.frames; if (!fr?.length) return [];
  const step = rec.faces.step || 0.25, sx = 1080 / (rec.faces.w || 1080), sy = 1920 / (rec.faces.h || 1920);
  return fr.filter((f) => Math.abs(f.t - t) <= step).flatMap((f) => f.faces.map(([a, b, c, d]) => [a * sx, b * sy, c * sx, d * sy]));
}
const giao = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

export function lapKeHoach(rec) {
  const L = rec.layers || [], dur = Number(rec.duration) || Math.max(...L.map((l) => Number(l.to) || 0));
  const vids = L.filter((l) => l.type === "video" && l.enabled !== false).sort((a, b) => a.from - b.from);
  const giong = L.filter((l) => l.type === "audio" && l.enabled !== false);
  const cap = L.find((l) => l.type === "captions" && l.enabled !== false);
  const music = L.filter((l) => l.type === "music" && l.enabled !== false);
  const sfx = L.filter((l) => l.type === "sfx").sort((a, b) => a.at - b.at);
  const trans = L.filter((l) => l.type === "transition").sort((a, b) => (a.at ?? a.from) - (b.at ?? b.from));
  const chu = L.filter((l) => l.type === "text").sort((a, b) => a.from - b.from);
  const nhan = L.filter((l) => ["sticker", "gif"].includes(l.type)).sort((a, b) => a.from - b.from);
  const coSfx = (t) => sfx.some((s) => Math.abs(s.at - t) < 0.35);
  return {
    version: 1, lap_luc: new Date().toISOString(), thoi_luong: r2(dur),
    thoai: { co_loi: !!rec.san_pro?.co_loi, nguon: giong.length ? giong.map((g) => g.src).join(", ") : vids.some((v) => !v.muted && (v.volume ?? 1) > 0) ? "tiếng video chính" : "KHÔNG CÓ", phu_de: cap ? { kieu: cap.style, phong: cap.font, so_chu: cap.words?.length || 0, top: cap.top } : null },
    nhac_nen: music.map((m) => ({ file: m.src, am_luong: m.volume, khi_noi: m.duck ?? null })),
    nhip_do: (() => { const k = kiemSan(rec).so; return { so_shot: vids.length, so_zoom: k.zoom, giay_moi_nhip: r2(dur / Math.max(1, k.nhip)), dung_yen_lau_nhat: k.dung_yen, cach: rec.san_pro?.lam?.find((x) => /cắt lặng|dựng dồn/.test(x)) || "theo công thức" }; })(),
    zoom: (rec.san_pro_zoom || []).map((z) => ({ vao: z.from, ra: z.to, giu: r2(z.to - z.from), san_pham: z.san_pham, co: z.scale, vao_ra_em: z.ease, tam: [z.x, z.y] })),
    loi_chuyen_dong: kiemSan(rec).thieu.filter((x) => /giật|đứng yên/.test(x)),
    loi_bo_cuc: kiemSan(rec).thieu.filter((x) => /đè lên|không cố định|nhãn dán có chữ/.test(x)),
    b_roll: { da_chen: L.filter((l) => l.broll).map((l) => ({ luc: r2(l.from), den: r2(l.to), san_pham: l.broll_san_pham, nguon: l.broll_nguon === "kho" ? "kho cảnh quay" : `video nguồn ${l.start}s` })), ung_vien: rec.san_pro_broll?.ung_vien ?? 0, san_pham_nhac: rec.san_pro_broll?.san_pham || [] },
    cat_canh: vids.map((v) => ({ tu: r2(v.from), den: r2(v.to), nguon_tu: r2(v.start ?? 0), zoom: v.zooms?.[0] ? `${v.zooms[0].scale}→${v.zooms[0].scaleEnd}` : "-" })),
    canh_that: rec.san_pro?.canh_that || [],
    hieu_ung_hinh: trans.map((t) => ({ luc: r2(t.at ?? t.from), kieu: t.kind, o_canh_that: !!t.canh_that || (t.at ?? t.from) >= dur - 0.6, co_sfx: coSfx(t.at ?? t.from) })),
    hieu_ung_am_thanh: sfx.map((s) => ({ luc: r2(s.at), file: path.basename(s.src), am_luong: s.volume })),
    chu: chu.map((c) => ({ luc: r2(c.from), den: r2(c.to), chu: c.text, phong: c.font, mau: c.color, nen: c.bg, hieu_ung: c.anim, co_sfx: coSfx(c.from), de_mat: matTai(rec, c.from).some((m) => giao([c.x ?? 60, c.y ?? 300, (c.x ?? 60) + (c.w ?? 960), (c.y ?? 300) + (c.size ?? 60) * 1.4], m)) })),
    nhan_dan: nhan.map((n) => ({ luc: r2(n.from), file: path.basename(n.src), x: n.x, y: n.y, hieu_ung: n.anim, co_sfx: coSfx(n.from), de_mat: matTai(rec, n.from).some((m) => giao([n.x - (n.w ?? 300) / 2, n.y - (n.w ?? 300) / 2, n.x + (n.w ?? 300) / 2, n.y + (n.w ?? 300) / 2], m)) })),
    mau_sac: rec.color_grade ? { ten: rec.color_grade.name || rec.color_grade.id, bat: rec.color_grade.enabled !== false } : null,
    chu_de_nhau: demDe(L),
  };
}

// Luật duyệt — tất cả đều là luật Sếp đã đặt (01/12/2026). Không đạt mục nào thì KHÔNG dựng.
export function duyetKeHoach(k) {
  const loi = [];
  if (k.thoai.co_loi && k.thoai.nguon === "KHÔNG CÓ") loi.push("Thoại: video có lời nhưng kế hoạch không có tiếng nói");
  if (k.thoai.co_loi && !k.thoai.phu_de) loi.push("Thoại: có lời nhưng không có phụ đề");
  if (!k.nhac_nen.length) loi.push("Nhạc nền: chưa có");
  for (const m of k.nhac_nen) if ((k.thoai.co_loi ? (m.khi_noi ?? m.am_luong) : m.am_luong) < (k.thoai.co_loi ? 0.2 : 0.5)) loi.push(`Nhạc nền: quá nhỏ (${m.khi_noi ?? m.am_luong}) — sẽ không nghe thấy`);
  if (k.nhip_do.giay_moi_nhip > 3.2) loi.push(`Nhịp độ: chậm ${k.nhip_do.giay_moi_nhip}s mỗi nhịp hình (cắt/zoom), cần ≤3.2s`);
  for (const x of k.loi_chuyen_dong) loi.push(`Chuyển động: ${x}`);
  // 15/12/2026: video dựng từ kịch bản là 1 lớp montage đã ghép sẵn nhiều cảnh sản phẩm, mỗi cảnh có zoom đẩy vào trên lớp (rec.layers[].zooms),
  // không qua zoomTheoSanPham (chỉ dành cho video người nói). Đếm cả zoom trên lớp; trước đây mọi video kịch bản bị chặn ở 76% từ 01/12.
  if (k.thoai.co_loi && k.cat_canh.length <= 3 && !k.zoom.length && !(k.nhip_do.so_zoom > 0)) loi.push("Chuyển động: video có lời nhưng không có zoom vào sản phẩm nào");
  const bua = k.hieu_ung_hinh.filter((h) => !h.o_canh_that);
  if (bua.length) loi.push(`Hiệu ứng hình: ${bua.length} hiệu ứng chuyển cảnh chèn giữa cảnh liên tục (chỉ được đặt ở chỗ đổi cảnh thật)`);
  if (k.canh_that.length && !k.hieu_ung_hinh.some((h) => h.o_canh_that)) loi.push("Hiệu ứng hình: có đổi cảnh thật nhưng không có chuyển cảnh");
  const transKhongTieng = k.hieu_ung_hinh.filter((h) => !h.co_sfx && h.o_canh_that && h.kieu !== "dip");
  if (transKhongTieng.length) loi.push(`Âm thanh: ${transKhongTieng.length} chuyển cảnh không có tiếng hiệu ứng`);
  const chuKhongTieng = k.chu.filter((c) => !c.co_sfx).length, nhanKhongTieng = k.nhan_dan.filter((c) => !c.co_sfx).length;
  if (chuKhongTieng > Math.max(1, k.chu.length * 0.15)) loi.push(`Âm thanh: ${chuKhongTieng}/${k.chu.length} chữ hiện ra không có tiếng hiệu ứng`);
  if (nhanKhongTieng) loi.push(`Âm thanh: ${nhanKhongTieng} nhãn dán hiện ra không có tiếng`);
  if (!k.nhan_dan.length) loi.push("Nhãn dán: chưa có nhãn dán phù hợp nội dung");
  const phong = k.chu.filter((c) => !PHONG_VIET.includes(c.phong)).length + (k.thoai.phu_de && !PHONG_VIET.includes(k.thoai.phu_de.phong) ? 1 : 0);
  if (phong) loi.push(`Phông chữ: ${phong} lớp chưa dùng phông tiếng Việt mềm mại (Nunito / Be Vietnam Pro)`);
  const khongHieuUng = k.chu.filter((c) => !c.hieu_ung || c.hieu_ung === "none").length;
  if (khongHieuUng) loi.push(`Hiệu ứng chữ: ${khongHieuUng} chữ hiện ra không có hiệu ứng`);
  const deMat = k.nhan_dan.filter((n) => n.de_mat).length;
  if (deMat) loi.push(`Bố cục: ${deMat} nhãn dán đè mặt người`);
  if (k.chu_de_nhau) loi.push(`Bố cục: ${k.chu_de_nhau} cặp chữ đè nhau`);
  if (!k.mau_sac?.bat) loi.push("Màu sắc: chưa chỉnh màu");
  for (const x of k.loi_bo_cuc) loi.push(`Bố cục: ${x}`);
  if (k.b_roll.ung_vien > 0 && !k.b_roll.da_chen.length) loi.push("B-roll: nguồn/kho có cảnh cận sản phẩm nhưng chưa chèn");
  return { duyet: !loi.length, loi, luc: new Date().toISOString(), ghi_chu: "Chữ thường được bộ dựng tự dời khỏi mặt (avoidFaces); nhãn dán đặt cạnh người, đè mặt là lỗi." };
}

export function ghiKeHoach(dir, k, d) {
  fs.writeFileSync(path.join(dir, "ke-hoach-dung.json"), JSON.stringify({ ke_hoach: k, duyet: d }, null, 1));
  const md = [
    `# Kế hoạch dựng — ${path.basename(dir)}`, ``,
    `**Duyệt:** ${d.duyet ? "✅ ĐÃ DUYỆT" : "⛔ CHƯA DUYỆT"}${d.loi.length ? "\n- " + d.loi.join("\n- ") : ""}`, ``,
    `## Thoại`, `- Có lời: ${k.thoai.co_loi ? "có" : "không"} · nguồn: ${k.thoai.nguon}`, `- Phụ đề: ${k.thoai.phu_de ? `${k.thoai.phu_de.kieu}, phông ${k.thoai.phu_de.phong}, ${k.thoai.phu_de.so_chu} chữ` : "không"}`,
    `## Nhạc nền`, ...k.nhac_nen.map((m) => `- ${m.file} · âm lượng ${m.am_luong} · khi nói ${m.khi_noi}`),
    `## Nhịp độ & cắt cảnh`, `- ${k.nhip_do.so_shot} đoạn · ${k.nhip_do.so_zoom} zoom · ${k.nhip_do.giay_moi_nhip}s mỗi nhịp hình · đứng yên lâu nhất ${k.nhip_do.dung_yen_lau_nhat}s · ${k.nhip_do.cach}`,
    `## Zoom theo sản phẩm (${k.zoom.length})`, ...k.zoom.map((z) => `- ${z.vao}s→${z.ra}s (giữ ${z.giu}s) "${z.san_pham}" · ×${z.co} · vào/ra êm ${z.vao_ra_em}s · tâm ${z.tam.join(',')}`), `- Đổi cảnh thật: ${k.canh_that.length ? k.canh_that.join("s, ") + "s" : "không (cảnh liên tục → cắt gọn, không hiệu ứng chuyển cảnh)"}`,
    `## B-roll (${k.b_roll.da_chen.length})`, ...(k.b_roll.da_chen.length ? k.b_roll.da_chen.map((b) => `- ${b.luc}s→${b.den}s cận "${b.san_pham}" · ${b.nguon}`) : [`- không có cảnh cận phù hợp (sản phẩm nhắc: ${k.b_roll.san_pham_nhac.join(', ') || 'không'})`]),
    `## Hiệu ứng hình`, ...(k.hieu_ung_hinh.length ? k.hieu_ung_hinh.map((h) => `- ${h.luc}s ${h.kieu}${h.co_sfx ? " + tiếng" : ""}`) : ["- (không chèn — cảnh liên tục)"]),
    `## Chữ (${k.chu.length})`, ...k.chu.map((c) => `- ${c.luc}s "${c.chu}" · ${c.phong} · ${c.mau}/${c.nen} · ${c.hieu_ung}${c.co_sfx ? " + tiếng" : ""}`),
    `## Nhãn dán (${k.nhan_dan.length})`, ...k.nhan_dan.map((n) => `- ${n.luc}s ${n.file} · ${n.hieu_ung}${n.co_sfx ? " + tiếng" : ""}${n.de_mat ? " ⚠ đè mặt" : ""}`),
    `## Hiệu ứng âm thanh`, `- ${k.hieu_ung_am_thanh.length} tiếng: ${[...new Set(k.hieu_ung_am_thanh.map((s) => s.file))].join(", ")}`,
    `## Màu sắc`, `- ${k.mau_sac ? `${k.mau_sac.ten} (${k.mau_sac.bat ? "bật" : "tắt"})` : "chưa có"}`,
  ].join("\n");
  fs.writeFileSync(path.join(dir, "KE-HOACH-DUNG.md"), md + "\n");
}
