import { test } from "node:test";
import assert from "node:assert/strict";
import { q, appleScript, thongBao, baoLoi } from "../thong-bao.mjs";

test("thoát ký tự AppleScript", () => {
  assert.equal(q('a"b\\c\nd'), 'a\\"b\\\\c d');
  assert.equal(q("x".repeat(500)).length, 220);
  const s = appleScript('dự án "A"', "lỗi\nrender", { loi: true });
  assert.match(s, /^display notification "lỗi render" with title "Video Kit" subtitle "⚠️ dự án \\"A\\"" sound name "Basso"$/);
  assert.doesNotMatch(appleScript("x", "y", { sound: false }), /sound/);
});

test("không bao giờ throw, tắt được bằng VK_NO_NOTIFY", async () => {
  process.env.VK_NO_NOTIFY = "1";
  assert.equal(await thongBao("t", "m"), false);
  assert.equal(await baoLoi(undefined, null), false);
  assert.equal(await thongBao({ toString() { throw new Error("x"); } }), false);
  delete process.env.VK_NO_NOTIFY;
});
