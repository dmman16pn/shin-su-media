// Test xuat-kem.mjs: SRT (giờ, chia cụm), điểm khung bìa, gói đăng với claude giả; + chạy thật trên projects/family-mf-0046 (nếu có).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { srtTime, cumPhuDe, taoSrt, diemKhung, doNet, promptDang, taoDang, xuatKem } from "../xuat-kem.mjs";

const KIT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../..");
const mau = path.join(KIT, "projects/family-mf-0046");

test("giờ SRT", () => {
  assert.equal(srtTime(0), "00:00:00,000");
  assert.equal(srtTime(3723.4567), "01:02:03,457");
});

test("cụm phụ đề theo pages, không chồng giờ, đúng giờ tuyệt đối", () => {
  const words = [["Mẹ", 0.5, 0.7], ["nè?", 0.7, 0.9], ["Ba", 1.0, 1.2], ["đẹp", 1.2, 1.4], ["trai!", 1.4, 1.7]].map(([w, s, e]) => ({ w, s, e }));
  const rec = { duration: 2, layers: [{ type: "captions", from: 1, to: 2, words, pages: [2, 3] }] };
  const c = cumPhuDe(rec);
  assert.deepEqual(c, [{ start: 0.5, end: 1, text: "Mẹ nè?" }, { start: 1, end: 2, text: "Ba đẹp trai!" }]);
  assert.equal(cumPhuDe(rec, { chiHien: true }).length, 1);
  assert.match(taoSrt(c), /^1\n00:00:00,500 --> 00:00:01,000\nMẹ nè\?\n\n2\n/);
  // pages sai tổng → tự ngắt lại
  assert.equal(cumPhuDe({ duration: 2, layers: [{ type: "captions", words, pages: [9] }] }).map((x) => x.text).join(" "), "Mẹ nè? Ba đẹp trai!");
});

test("điểm khung: nét + mặt to, tối thì bị trừ, mặt ngoài khung không tính", () => {
  const mat = [{ x: 300, y: 600, w: 400, h: 400 }];
  assert.ok(diemKhung({ net: 100, sang: 120, mats: mat }, 100) > diemKhung({ net: 100, sang: 120, mats: [] }, 100));
  assert.ok(diemKhung({ net: 100, sang: 30, mats: mat }, 100) < diemKhung({ net: 100, sang: 120, mats: mat }, 100));
  assert.equal(diemKhung({ net: 0, sang: 120, mats: [{ x: -900, y: 0, w: 400, h: 400 }] }, 100), 0);
  const flat = new Uint8Array(100).fill(80), sharp = Uint8Array.from({ length: 100 }, (_, i) => (i % 2 ? 255 : 0));
  assert.ok(doNet(sharp, 10, 10) > doNet(flat, 10, 10));
});

test("gói đăng với claude giả (không tốn tiền)", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "xk-"));
  fs.writeFileSync(path.join(dir, "loi-thoai.txt"), "[0.29–1.42] Ai dễ thương nhất nhà thì giơ tay nha!\n");
  const rec = { tuyen: "family", duration: 15.8, layers: [{ type: "hook", line2: "Bầu chọn: tới tên Dâu thì…" }] };
  assert.match(promptDang({ loiThoai: "x", rec }), /Bầu chọn: tới tên Dâu thì…[\s\S]*"tiktok"[\s\S]*"youtube"/);
  let seen = null;
  const run = (bin, args, o) => { seen = { args, input: o.input }; return { status: 0, stdout: JSON.stringify({ result: 'Đây: {"tiktok":{"caption":"Ai dễ thương nhất?","hashtags":["giadinh","#be dau"]},"youtube":{"title":"Bầu chọn #Shorts","hashtags":[]}}', total_cost_usd: 0.01 }) }; };
  const doc = await taoDang(dir, { rec, run });
  assert.ok(seen.args.includes("--allowedTools") && seen.args[seen.args.indexOf("--allowedTools") + 1] === "Read");
  assert.match(seen.input, /giơ tay nha/);
  assert.deepEqual(doc.platforms.tiktok.hashtags, ["#giadinh", "#bedau"]);
  assert.equal(doc.platforms.youtube.title, "Bầu chọn #Shorts");
  await assert.rejects(taoDang(dir, { rec, run: () => ({ status: 1, stdout: "", stderr: "not logged in" }) }), /không trả JSON/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("chạy thật trên family-mf-0046: out.srt + cover.jpg 1080×1920", { skip: !fs.existsSync(path.join(mau, "out.mp4")) && "thiếu dự án mẫu" }, async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "xk-that-"));
  const k = await xuatKem(mau, { out });
  const srt = fs.readFileSync(k.srt, "utf8");
  const rec = JSON.parse(fs.readFileSync(path.join(mau, "edit.json"), "utf8"));
  const words = rec.layers.find((l) => l.type === "captions").words;
  const chu = srt.split("\n\n").map((b) => b.split("\n").slice(2).join(" ")).join(" ").split(/\s+/).filter(Boolean);
  assert.equal(chu.length, words.length, "SRT có đủ mọi chữ");
  assert.ok(srt.startsWith(`1\n${srtTime(words[0].s)} -->`), "cụm đầu đúng giờ chữ đầu");
  const wh = execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", k.cover]).toString().trim();
  assert.equal(wh, "1080,1920");
  assert.ok(k.bia.t >= 0 && k.bia.t <= 3.2 && k.bia.diem > 0.45, JSON.stringify(k.bia));
  console.log(`  family-mf-0046: ${k.soCum} cụm SRT, bìa t=${k.bia.t}s điểm ${k.bia.diem} (${k.bia.nguon}), cảnh báo: ${k.canhBao.join("; ") || "không"}`);
  fs.rmSync(out, { recursive: true, force: true });
});
