// Test hoc-chinh-tay.mjs: so sánh tổng hợp + dữ liệu thật (projects/*/.edit.prev.json | .edit.truoc-bai-hoc.json vs edit.json), ghi vào sổ TẠM.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { soSanhEdit, chonBanGoc, ghiChinhTay, docChinhTay, deXuatBaiHoc } from "../hoc-chinh-tay.mjs";

const KIT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../..");
const PROJ = path.join(KIT, "projects");

const goc = { tuyen: "meo", duration: 10, layers: [
  { type: "video", src: "main.mp4", from: 0, to: 10, zooms: [{ from: 0, to: 10, scale: 1.1 }] },
  { type: "hook", from: 0, to: 2, line2: "MẸO HAY", top: 210, size: 80 },
  { type: "captions", top: 1130, size: 86, words: [{ w: "kho", s: 0, e: 1 }, { w: "sĩ", s: 1, e: 2 }], pages: [2] },
  { type: "emoji", from: 8, to: 10 },
  { type: "music", src: "a.m4a", volume: 0.4 },
], gate: { fixed: [] } };
const sua = (f) => { const x = JSON.parse(JSON.stringify(goc)); f(x); return x; };

test("so sánh: cỡ/vị trí/xoá lớp/nhạc/âm lượng/zoom/chữ phụ đề; bỏ qua khoá máy tự ghi", () => {
  const sau = sua((x) => {
    x.layers[1].size = 64; x.layers[1].top = 260; x.layers[1].line2 = "MẸO GIẶT ÁO";
    x.layers[2].words[1].w = "sỉ"; x.layers[3].enabled = false;
    x.layers[4].src = "b.m4a"; x.layers[4].volume = 0.25; x.layers[0].zooms = [{ from: 0, to: 10, scale: 1.3 }];
    x.gate = { fixed: ["abc"] }; x.matSang = 1;
  });
  const t = soSanhEdit(goc, sau);
  const k = t.map((x) => `${x.kieu}:${x.lop}:${x.truong ?? ""}:${x.huong ?? ""}`).sort();
  assert.deepEqual(k, ["doi_am_luong:music:volume:giam", "doi_co:hook:size:giam", "doi_nhac:music::", "doi_vi_tri:hook:top:xuong", "doi_zoom:video::tang", "sua_chu:hook:line2:", "sua_chu_phu_de:captions::", "tat_lop:emoji::"].sort());
  assert.deepEqual(t.find((x) => x.kieu === "sua_chu_phu_de").viDu, [["sĩ", "sỉ"]]);
  assert.deepEqual(soSanhEdit(goc, sua((x) => { x.layers[1].top = 212; })), [], "lệch < 4px không tính");
});

test("gom ≥3 dự án cùng kiểu → đề xuất; <3 thì không; nguồn AI bị loại mặc định", () => {
  const rec = (p, n = "nguoi_luu_ui") => ({ project: p, tuyen: "meo", nguon: n, thay_doi: soSanhEdit(goc, sua((x) => { x.layers[1].size = 60 + p.length; x.layers[3].enabled = false; })) });
  assert.equal(deXuatBaiHoc([rec("a"), rec("bb")]).length, 0);
  const d = deXuatBaiHoc([rec("a"), rec("bb"), rec("ccc"), rec("dddd", "ai_ap_bai_hoc")]);
  const co = d.find((x) => x.kieu === "doi_co");
  assert.ok(co && co.tuyen === "meo" && co.so_du_an === 3);
  assert.deepEqual(co.bang_chung, ["a", "bb", "ccc"]);
  assert.match(co.text, /GIẢM cỡ hook\.size ở 3 video \(TB 80 → 62\)/);
  assert.ok(d.some((x) => x.kieu === "tat_lop" && /emoji/.test(x.text)));
  assert.equal(deXuatBaiHoc([rec("a"), rec("bb"), rec("ccc"), rec("dddd", "ai_ap_bai_hoc")], { caMay: true }).find((x) => x.kieu === "doi_co").so_du_an, 4);
});

const that = fs.existsSync(PROJ) ? fs.readdirSync(PROJ).filter((p) => fs.existsSync(path.join(PROJ, p, "edit.json")) && chonBanGoc(path.join(PROJ, p))) : [];
test(`dữ liệu thật: ${that.length} dự án có bản máy dựng`, { skip: !that.length && "không có dự án" }, () => {
  const hoc = fs.mkdtempSync(path.join(os.tmpdir(), "hoc-ct-"));
  const nguon = {};
  let n = 0;
  for (const p of that) {
    const r = ghiChinhTay(path.join(PROJ, p), { hocDir: hoc });
    if (r) { n++; nguon[r.nguon] = (nguon[r.nguon] ?? 0) + 1; }
  }
  assert.ok(n > 0);
  // ghi lại lần 2: trùng hash → không ghi thêm
  for (const p of that) assert.equal(ghiChinhTay(path.join(PROJ, p), { hocDir: hoc }), null);
  const recs = docChinhTay(hoc);
  assert.equal(recs.length, n);
  const tb = Math.round(recs.reduce((a, r) => a + r.thay_doi.length, 0) / recs.length);
  const nguoi = deXuatBaiHoc(recs), caMay = deXuatBaiHoc(recs, { caMay: true });
  console.log(`  ${n} dự án ghi sổ (nguồn: ${JSON.stringify(nguon)}), TB ${tb} thay đổi/dự án`);
  console.log(`  đề xuất (chỉ người sửa): ${nguoi.length} · (tính cả AI tự soát): ${caMay.length}`);
  for (const d of caMay.slice(0, 5)) console.log(`   - [${d.so_du_an}] ${d.text}`);
  for (const d of caMay) { assert.ok(d.so_du_an >= 3 && d.bang_chung.length === d.so_du_an); assert.ok(d.text.length > 20); }
  assert.ok(!fs.existsSync(path.join(hoc, "bai-hoc.json")), "không tự ghi bai-hoc.json");
  fs.rmSync(hoc, { recursive: true, force: true });
});
