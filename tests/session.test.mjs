import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createEngine } from "../assets/engine.js";
import { present, reduce, startSession, summarize, tokenize } from "../assets/session.js";

const engine = createEngine(JSON.parse(readFileSync(new URL("../assets/data/table.json", import.meta.url), "utf8")));

function play(items, keys, extra = {}) {
  let state = startSession({ mode: "char", title: "單字", items: items.map((ch) => ({ ch })), ...extra }, 0);
  const committed = [];
  let now = 0;
  for (const key of keys) {
    now += 100;
    const res = reduce(state, { type: "key", key }, engine, now);
    state = res.state;
    if (res.committed) committed.push(res.committed);
  }
  return { state, committed };
}

test("typing 日月 then 1 commits 明", () => {
  const { state, committed } = play(["明"], ["a", "b", "1"]);
  assert.equal(committed[0].ok, true);
  assert.equal(committed[0].picked, "明");
  assert.equal(state.ended, true);
  assert.equal(state.endReason, "complete");
  assert.equal(summarize(state, 1000).cpm > 0, true);
});

test("a wrong candidate records the code that was typed", () => {
  const { state, committed } = play(["明"], ["b", "1"]);
  assert.equal(committed[0].ok, false);
  assert.equal(committed[0].picked, "月");
  assert.equal(state.wrongs[0].expected, "AB");
  assert.equal(state.wrongs[0].typed, "B");
  assert.equal(state.correct, 0);
  assert.equal(state.wrong, 1);
});

test("space commits a single-code character and pages a two-code list", () => {
  const radical = play(["日"], ["a", " "]);
  assert.equal(radical.committed[0].ok, true);
  assert.equal(radical.committed[0].picked, "日");

  const partial = play(["明"], ["a", " "]);
  assert.equal(partial.committed.length, 0);
  assert.equal(partial.state.buffer, "A");
  assert.equal(partial.state.index, 0);

  const paging = play(["明"], ["a", "b", " "]);
  assert.equal(paging.state.page, 1);
  assert.equal(paging.state.buffer, "AB");
  const view = present(paging.state, engine, 1000);
  assert.equal(view.page, 1);
  assert.equal(view.candidates[0].n, 1);
  assert.notEqual(view.candidates[0].ch, "明");
});

test("backspace edits the buffer and Enter reveals the code without committing", () => {
  const typed = play(["海"], ["e", "y", "Backspace"]);
  assert.equal(typed.state.buffer, "E");
  const peeked = play(["海"], ["Enter"]);
  assert.equal(peeked.state.peek, true);
  assert.equal(peeked.committed.length, 0);
  const view = present(peeked.state, engine, 500);
  assert.equal(view.slots[0].letter, "E");
  assert.equal(view.slots[0].name, "水");
  assert.equal(view.slots[1].letter, "Y");
  assert.equal(view.slots[1].name, "卜");
  assert.equal(view.candidates.find((cand) => cand.ch === "海").target, true);
});

test("streak mode ends on the first mistake and the clock ends a 60 second round", () => {
  const streak = play(["日", "月"], ["b", "1"], { endOnMistake: true });
  assert.equal(streak.state.ended, true);
  assert.equal(streak.state.endReason, "mistake");
  assert.equal(streak.state.correct, 0);

  let state = startSession({ mode: "challenge", title: "60 秒挑戰", items: [{ ch: "日" }], limitMs: 1000 }, 0);
  assert.equal(state.startedAt, 0);
  state = reduce(state, { type: "tick" }, engine, 999).state;
  assert.equal(state.ended, false);
  state = reduce(state, { type: "tick" }, engine, 1000).state;
  assert.equal(state.ended, true);
  assert.equal(state.endReason, "time");
});

test("punctuation is skipped unless the round asks for it, and unknown characters are dropped", () => {
  const skipped = tokenize("今天，好。", engine, { typePunct: false });
  assert.deepEqual(skipped.items.map((item) => item.ch), ["今", "天", "好"]);
  const typed = tokenize("今天，好。", engine, { typePunct: true });
  assert.deepEqual(typed.items.map((item) => item.ch), ["今", "天", "，", "好", "。"]);
  assert.equal(typed.items[2].literal, true);
  const missing = tokenize("今天𪚥好", engine, { typePunct: false });
  assert.deepEqual(missing.items.map((item) => item.ch), ["今", "天", "好"]);
  assert.deepEqual(missing.missing, ["𪚥"]);
});

test("a literal punctuation mark is committed by its own key", () => {
  let state = startSession({
    mode: "custom",
    title: "自訂",
    items: [{ ch: "，", literal: true }],
  }, 0);
  const wrong = reduce(state, { type: "key", key: "a" }, engine, 10);
  assert.equal(wrong.committed.ok, false);
  state = startSession({
    mode: "custom",
    title: "自訂",
    items: [{ ch: "，", literal: true }],
  }, 0);
  const right = reduce(state, { type: "key", key: "," }, engine, 10);
  assert.equal(right.committed.ok, true);
  assert.equal(right.state.ended, true);
});
