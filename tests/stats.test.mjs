import assert from "node:assert/strict";
import test from "node:test";
import { accuracy, cpm, dateKey, daysBetween, displayStreak, formatDuration, formatWhen } from "../assets/stats.js";

test("CPM counts every committed character: 50 chars in 62 seconds is 48", () => {
  assert.equal(cpm(50, 62_000), 48);
  assert.equal(cpm(0, 62_000), 0);
  assert.equal(cpm(10, 0), 0);
  assert.equal(cpm(1, 3), 60);
});

test("accuracy is correct over attempted", () => {
  assert.equal(accuracy(47, 50), 94);
  assert.equal(accuracy(0, 0), 0);
  assert.equal(accuracy(3, 3), 100);
});

test("duration formatting matches the result and countdown mockups", () => {
  assert.equal(formatDuration(62_000), "1:02");
  assert.equal(formatDuration(41_000), "0:41");
  assert.equal(formatDuration(60_000), "1:00");
  assert.equal(formatDuration(3), "0:01");
  assert.equal(formatDuration(0), "0:00");
});

test("calendar helpers", () => {
  assert.equal(daysBetween("2026-12-08", "2026-12-09"), 1);
  assert.equal(daysBetween("2026-12-09", "2026-12-11"), 2);
  const today = new Date(2026, 11, 8, 21, 5);
  assert.equal(dateKey(today), "2026-12-08");
  assert.equal(formatWhen(new Date(2026, 11, 8, 21, 5).toISOString(), today), "今天 21:05");
  assert.equal(formatWhen(new Date(2026, 11, 7, 20, 40).toISOString(), today), "昨天");
  assert.equal(formatWhen(new Date(2026, 11, 6, 12, 0).toISOString(), today), "12/6");
  assert.equal(displayStreak({ goalDate: "2026-12-08", streak: 3 }, "2026-12-08"), 3);
  assert.equal(displayStreak({ goalDate: "2026-12-08", streak: 3 }, "2026-12-09"), 3);
  assert.equal(displayStreak({ goalDate: "2026-12-08", streak: 3 }, "2026-12-10"), 0);
});
