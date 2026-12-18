import { test } from "node:test";
import assert from "node:assert/strict";
import { styleNotes, listStyles, vuaKhung, MAX } from "../style-notes.mjs";

test("mỗi style có ghi chú ≤ 1500 ký tự, có số đo", () => {
  assert.deepEqual(listStyles(), ["hype-cam", "bubble", "slate"]);
  for (const s of listStyles()) {
    const n = styleNotes(s);
    console.log(`  ${s}: ${n.length} ký tự`);
    assert.ok(n.length > 400 && n.length <= MAX, `${s} dài ${n.length}`);
    assert.match(n, /\d+ px/);
    assert.doesNotMatch(n, /rút gọn/, "bản tóm tắt vừa khung, không phải cắt");
  }
  assert.match(styleNotes("hype"), /HYPE CAM/);
  assert.match(styleNotes("Slate-Grid"), /SLATE GRID/);
});

test("null → danh sách; tên lạ → rỗng; rút gọn theo câu và ghi rõ", () => {
  const l = styleNotes(null);
  assert.ok(l.length <= MAX && listStyles().every((s) => l.includes(`- ${s}:`)));
  assert.equal(styleNotes("khong-co"), "");
  const r = vuaKhung("Câu một dài dài. ".repeat(200), 100);
  assert.ok(r.length <= 100 && /rút gọn/.test(r) && /\.\s\(rút gọn/.test(r));
});
