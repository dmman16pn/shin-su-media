// Test kiem-template.mjs: hàm đo trên ảnh tổng hợp (không dựng) + 1 lần chạy thật nhanh (VK_TEST_DUNG=1 để chạy).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chonThoiDiem, lumaStats, timKhoiPhu, kiemVungAnToan, matTaiThoiDiem, kiemDeMat, kiemKhungDen, chamDiem, kiemTemplate, KIT } from "../kiem-template.mjs";

// ảnh giả 108×192 (= 1080×1920 thu 0.1): nền xám có vân, "chữ" = ô trắng viền đen
const fw = 108, fh = 192;
const nen = () => { const b = Buffer.alloc(fw * fh * 3); for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) { const i = (y * fw + x) * 3, v = 90 + ((x * 7 + y * 3) % 20); b[i] = b[i + 1] = b[i + 2] = v; } return b; };
const ve = (b, x0, y0, w, h) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) { const i = (y * fw + x) * 3, v = (x + y) % 2 ? 255 : 0; b[i] = b[i + 1] = b[i + 2] = v; } };

test("chọn thời điểm", () => {
  assert.deepEqual(chonThoiDiem(16, true), [1, 8, 15.4]);
  const t = chonThoiDiem(16);
  assert.ok(t.length <= 8 && t[0] === 0.3 && t.at(-1) <= 15.8);
});

test("tách lớp chữ + vùng an toàn + đè mặt", () => {
  const base = nen(), full = nen();
  ve(full, 30, 5, 40, 8);    // chữ ở y 50–130 (lên quá cao)
  ve(full, 40, 110, 20, 10); // chữ giữa màn hình y 1100–1200 (an toàn) đè mặt
  // lớp làm tối (không có nét mới) → không được tính là chữ
  for (let y = 150; y < 190; y++) for (let x = 0; x < fw; x++) { const i = (y * fw + x) * 3; full[i] = full[i + 1] = full[i + 2] = Math.round(base[i] * 0.5); }
  const m = timKhoiPhu(full, base, fw, 0, fw, fh, { cell: 2, minPx: 1, minCells: 1 });
  const chu = m.comps.filter((c) => c.loai === "chu");
  assert.equal(chu.length, 2, JSON.stringify(m.comps));
  const loi = kiemVungAnToan(m.comps);
  assert.ok(loi.some((x) => x.canh === "tren" && x.muc === "loi"));
  assert.ok(!loi.some((x) => x.canh === "day"), "lớp làm tối ở đáy không bị tính là chữ");
  const mats = [{ x: 400, y: 1080, w: 200, h: 150 }];
  const de = kiemDeMat(m, mats);
  assert.equal(de.length, 1);
  assert.ok(de[0].phanTram >= 40);
});

test("mặt theo zoom lớp video", () => {
  const faces = { w: 1080, h: 1920, frames: [{ t: 0, faces: [[440, 860, 640, 1060]] }] };
  const rec = { layers: [{ type: "video", from: 0, to: 10, zooms: [{ from: 0, to: 10, scale: 2, scaleEnd: 2, x: 0.5, y: 0.5 }] }] };
  assert.deepEqual(matTaiThoiDiem(faces, 0, rec)[0], { x: 340, y: 760, w: 400, h: 400 });
  assert.deepEqual(matTaiThoiDiem(faces, 5, null), []); // xa khung có dữ liệu > 1s
});

test("khung đen / trống / điểm", () => {
  const b = Buffer.alloc(fw * fh * 3, 5);
  assert.equal(kiemKhungDen(lumaStats(b, fw, 0, fw, fh))[0].loai, "khung_den");
  assert.equal(kiemKhungDen({ mean: 120, std: 3 })[0].loai, "khung_trong");
  assert.deepEqual(kiemKhungDen({ mean: 120, std: 40 }), []);
  assert.deepEqual(chamDiem({ khung: [{ issues: [{ muc: "loi" }, { muc: "canh_bao" }] }] }), { soLoi: 1, soCanhBao: 1, diem: 90 });
  assert.equal(chamDiem({ loiDung: "x", khung: [] }).diem, 75);
});

const mau = path.join(KIT, "projects/family-mf-0046");
test("chạy thật 1 tuyến (--nhanh)", { skip: (process.env.VK_TEST_DUNG !== "1" || !fs.existsSync(mau)) && "đặt VK_TEST_DUNG=1 để dựng thật (~20s)", timeout: 300e3 }, () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "kt-test-"));
  const r = kiemTemplate({ duAn: mau, tuyen: ["family"], nhanh: true, out, lichSu: false, log: () => {} });
  assert.equal(r.ketQua.length, 1);
  assert.equal(r.ketQua[0].loiDung, null);
  assert.equal(r.ketQua[0].khung.length, 3);
  assert.ok(fs.existsSync(path.join(out, "family.jpg")) && fs.existsSync(path.join(out, "report.json")));
  fs.rmSync(out, { recursive: true, force: true });
});
