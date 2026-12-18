// Test ngat-dong.mjs trên lời thật (projects/*/edit.json captions.words): in số chỗ cắt đôi từ ghép trước/sau.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ngatDong, pagesForSmart, doNgat } from "../ngat-dong.mjs";
import { sentences, pagesFor } from "./_vk-cu.mjs";

const KIT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../..");
const PROJ = path.join(KIT, "projects");
const capOf = (p) => { try { const r = JSON.parse(fs.readFileSync(path.join(PROJ, p, "edit.json"), "utf8")); return r.layers.find((l) => l.type === "captions" && l.words?.length) ?? null; } catch { return null; } };
const all = fs.existsSync(PROJ) ? fs.readdirSync(PROJ).map((p) => [p, capOf(p)]).filter(([, c]) => c) : [];
const cfg = (c) => ({ per: c.wordsPerPage ?? 3, maxChars: c.maxChars ?? Math.floor(1000 / ((c.size ?? 86) * 0.8)) });
// 3 dự án bị cắt đôi từ ghép nhiều nhất với cách ngắt cũ (hoà thì lấy dự án nhiều lời hơn)
const catCu = ([, c]) => { const { per, maxChars } = cfg(c); return doNgat(c.words, pagesFor(sentences(c.words), per, maxChars)).catTuGhep; };
const top3 = [...all].sort((a, b) => catCu(b) - catCu(a) || b[1].words.length - a[1].words.length).slice(0, 3);

test("định dạng: tổng số chữ = words.length, mỗi trang ≥1", () => {
  const w = "chúng ta sẽ lựa chọn sản phẩm tốt nhất cho gia đình mình nha".split(" ").map((x, i) => ({ w: x, s: i * 0.3, e: i * 0.3 + 0.28 }));
  const p = ngatDong(w, { maxChars: 14 });
  assert.equal(p.reduce((a, b) => a + b, 0), w.length);
  assert.ok(p.every((n) => n >= 1));
  const r = doNgat(w, p);
  assert.equal(r.catTuGhep, 0, "không cắt đôi chúng ta / lựa chọn / sản phẩm / gia đình");
  assert.deepEqual(ngatDong([]), []);
});

test("ngắt cứng ở dấu kết câu và chỗ lặng dài", () => {
  const w = [{ w: "Mẹ", s: 0, e: 0.2 }, { w: "nè?", s: 0.2, e: 0.4 }, { w: "Mẹ", s: 0.5, e: 0.7 }, { w: "xinh!", s: 0.7, e: 0.9 }, { w: "Ba", s: 2, e: 2.2 }, { w: "nè", s: 2.2, e: 2.4 }];
  assert.deepEqual(ngatDong(w, { target: 3, min: 2, max: 5 }), [2, 2, 2]);
});

test(`lời thật — 3 dự án bị cắt từ ghép nhiều nhất (${top3.map(([p]) => p).join(", ")})`, { skip: top3.length < 3 && "thiếu dự án" }, () => {
  const tong = { truoc: 0, sau: 0, truocGoc: 0, sauGoc: 0, huTuTruoc: 0, huTuSau: 0, le1Truoc: 0, le1Sau: 0 };
  for (const [p, c] of top3) {
    const { per, maxChars } = cfg(c);
    const sents = sentences(c.words);
    const cu = pagesFor(sents, per, maxChars), moi = pagesForSmart(sents, per, maxChars);
    assert.equal(moi.reduce((a, b) => a + b, 0), c.words.length, p);
    const a = doNgat(c.words, cu, { maxChars }), b = doNgat(c.words, moi, { maxChars });
    console.log(`  ${p}: ${c.words.length} chữ, per=${per}, maxChars=${maxChars}`);
    console.log(`    TRƯỚC: ${a.trang} trang (tb ${a.tbChu}), cắt từ ghép ${a.catTuGhep} (ds gốc ${a.catTuGhepGoc}), kết hư từ ${a.ketHuTu}, lẻ 1 chữ ${a.le1Chu}, quá dài ${a.quaDai}  ${a.viDu.join(" · ")}`);
    console.log(`    SAU:   ${b.trang} trang (tb ${b.tbChu}), cắt từ ghép ${b.catTuGhep} (ds gốc ${b.catTuGhepGoc}), kết hư từ ${b.ketHuTu}, lẻ 1 chữ ${b.le1Chu}, quá dài ${b.quaDai}  ${b.viDu.join(" · ")}`);
    tong.truoc += a.catTuGhep; tong.sau += b.catTuGhep; tong.truocGoc += a.catTuGhepGoc; tong.sauGoc += b.catTuGhepGoc;
    tong.huTuTruoc += a.ketHuTu; tong.huTuSau += b.ketHuTu; tong.le1Truoc += a.le1Chu; tong.le1Sau += b.le1Chu;
    assert.equal(b.quaDai, 0, "không trang nào vượt maxChars");
  }
  console.log(`  TỔNG 3 dự án: cắt từ ghép ${tong.truoc} → ${tong.sau} (ds gốc captions.py: ${tong.truocGoc} → ${tong.sauGoc}); kết hư từ ${tong.huTuTruoc} → ${tong.huTuSau}; lẻ 1 chữ ${tong.le1Truoc} → ${tong.le1Sau}`);
  assert.ok(tong.sau <= tong.truoc);
});

test(`toàn bộ ${all.length} dự án có phụ đề`, { skip: !all.length && "không có dự án" }, () => {
  let t = 0, s = 0, h0 = 0, h1 = 0, l0 = 0, l1 = 0, n = 0;
  for (const [, c] of all) {
    const { per, maxChars } = cfg(c);
    const sents = sentences(c.words);
    const a = doNgat(c.words, pagesFor(sents, per, maxChars), { maxChars }), b = doNgat(c.words, pagesForSmart(sents, per, maxChars), { maxChars });
    t += a.catTuGhep; s += b.catTuGhep; h0 += a.ketHuTu; h1 += b.ketHuTu; l0 += a.le1Chu; l1 += b.le1Chu; n += c.words.length;
  }
  console.log(`  ${all.length} dự án, ${n} chữ: cắt từ ghép ${t} → ${s}; kết hư từ ${h0} → ${h1}; trang lẻ 1 chữ ${l0} → ${l1}`);
  assert.ok(s <= t);
});
