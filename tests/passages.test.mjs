import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createEngine } from "../assets/engine.js";
import { PASSAGES } from "../assets/lessons.js";
import { tokenize } from "../assets/session.js";

const engine = createEngine(JSON.parse(readFileSync(new URL("../assets/data/table.json", import.meta.url), "utf8")));

test("short-passage practice has the original five plus later Hong Kong scenes", () => {
  assert.equal(PASSAGES.length, 20);
  assert.equal(PASSAGES[0], "今天天氣不錯，我們去海邊走走。帶一本小書，找個安靜的地方坐下。");
  assert.equal(new Set(PASSAGES).size, PASSAGES.length);
  assert.ok(PASSAGES.some((text) => text.startsWith("早晨去茶餐廳")));
  assert.ok(PASSAGES.some((text) => text.includes("八達通餘額不夠")));
  assert.ok(PASSAGES.some((text) => text.includes("假期想去離島")));
});

test("every passage is typeable, and punctuation is skipped by default", () => {
  for (const text of PASSAGES) {
    const prepared = tokenize(text, engine, { typePunct: false });
    const han = [...text].filter((ch) => /\p{Script=Han}/u.test(ch));
    assert.ok(han.length >= 20, text);
    assert.deepEqual(prepared.items.map((item) => item.ch), han);
    assert.equal(prepared.missing.length, 0, text);
    assert.ok([...text].some((ch) => "，。、".includes(ch)), text);
    for (const ch of han) assert.equal(engine.has(ch), true, ch);
  }
});
