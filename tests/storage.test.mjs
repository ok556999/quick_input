import assert from "node:assert/strict";
import test from "node:test";
import { createStorage } from "../assets/storage.js";

function memoryStore() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
}

test("daily 100 goal and the check-in streak", () => {
  let now = new Date(2026, 11, 8, 21, 0, 0);
  const storage = createStorage(memoryStore(), () => now);
  assert.equal(storage.display().count, 0);
  assert.equal(storage.display().streak, 0);
  for (let i = 0; i < 99; i++) storage.noteCorrect("的");
  assert.equal(storage.display().count, 99);
  assert.equal(storage.display().streak, 0);
  storage.noteCorrect("的");
  assert.equal(storage.display().count, 100);
  assert.equal(storage.display().streak, 1);

  now = new Date(2026, 11, 9, 9, 0, 0);
  assert.equal(storage.display().count, 0);
  assert.equal(storage.display().streak, 1);
  for (let i = 0; i < 100; i++) storage.noteCorrect("明");
  assert.equal(storage.display().streak, 2);

  now = new Date(2026, 11, 11, 9, 0, 0);
  assert.equal(storage.display().streak, 0);
  for (let i = 0; i < 100; i++) storage.noteCorrect("日");
  assert.equal(storage.display().streak, 1);
});

test("wrong book counts mistakes and clears after a correct retry", () => {
  const storage = createStorage(memoryStore(), () => new Date(2026, 11, 8));
  storage.noteWrong({ ch: "灣", expected: "EN", typed: "EL" });
  storage.noteWrong({ ch: "灣", expected: "EN", typed: "EY" });
  storage.noteWrong({ ch: "龍", expected: "YP", typed: "BP" });
  const book = storage.wrongBookList();
  assert.equal(book[0].ch, "灣");
  assert.equal(book[0].n, 2);
  assert.equal(book[1].ch, "龍");
  storage.noteCorrect("灣");
  assert.equal(storage.wrongBookList().find((row) => row.ch === "灣").n, 1);
  storage.noteCorrect("灣");
  assert.equal(storage.wrongBookList().some((row) => row.ch === "灣"), false);
  assert.equal(storage.display().count, 2);
});

test("sessions keep the newest 40 and remember the last result", () => {
  let t = new Date(2026, 11, 8, 12, 0, 0).getTime();
  const storage = createStorage(memoryStore(), () => new Date(t));
  for (let i = 0; i < 45; i++) {
    t += 1000;
    storage.addSession({ mode: "char", title: "單字 · 高頻", cpm: i, accuracy: 90, correct: 9, total: 10, elapsed: 60_000, wrongs: [] });
  }
  const data = storage.read();
  assert.equal(data.sessions.length, 40);
  assert.equal(data.sessions[0].cpm, 44);
  assert.equal(data.lastResult.cpm, 44);
  storage.updateSettings({ typePunct: true });
  assert.equal(storage.read().settings.typePunct, true);
});
