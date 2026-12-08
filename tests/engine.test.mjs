import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createEngine, formatCode, suchengOf } from "../assets/engine.js";

const table = JSON.parse(readFileSync(new URL("../assets/data/table.json", import.meta.url), "utf8"));
const engine = createEngine(table);

test("sucheng code is the first and last Cangjie letter", () => {
  assert.equal(suchengOf("AB"), "AB");
  assert.equal(suchengOf("EOWY"), "EY");
  assert.equal(suchengOf("ETCU"), "EU");
  assert.equal(suchengOf("A"), "A");
  assert.equal(suchengOf("ybySP"), "YP");
});

test("Microsoft Sucheng sample: 明 is AB candidate 1, radicals 日 and 月", () => {
  assert.equal(engine.primaryCode("明"), "AB");
  const list = engine.candidates("AB");
  assert.deepEqual(list.slice(0, 9), ["明", "晞", "晴", "閒", "昺", "晡", "暠", "暪", "曘"]);
  const info = engine.explain("明");
  assert.equal(info.full, "AB");
  assert.equal(info.first.name, "日");
  assert.equal(info.first.letter, "A");
  assert.equal(info.last.name, "月");
  assert.equal(info.last.letter, "B");
  assert.equal(info.middle.length, 0);
  assert.match(info.blurb, /日/);
  assert.match(info.blurb, /月/);
});

test("single-code radicals commit with one key: 日 then 曰", () => {
  assert.deepEqual(engine.candidates("A"), ["日", "曰"]);
  assert.equal(engine.primaryCode("日"), "A");
  assert.equal(engine.primaryCode("水"), "E");
  assert.deepEqual(engine.candidates("E"), ["水"]);
  assert.equal(engine.primaryCode("人"), "O");
  assert.equal(engine.primaryCode("月"), "B");
});

test("common-character codes and candidate slots against the Windows 10 table", () => {
  const expectPos = (ch, code, index) => {
    assert.equal(engine.primaryCode(ch), code, ch);
    assert.equal(engine.candidates(code).indexOf(ch), index, ch);
  };
  expectPos("海", "EY", 1);
  expectPos("港", "EU", 15);
  expectPos("的", "HI", 8);
  expectPos("我", "HI", 6);
  expectPos("你", "OF", 1);
  expectPos("是", "AO", 0);
  expectPos("不", "MF", 0);
  expectPos("灣", "EN", 13);
  expectPos("處", "YN", 8);
  expectPos("龍", "YP", 12);
  expectPos("國", "WM", 0);
  assert.equal(formatCode("EY"), "水卜 EY");
  assert.equal(formatCode("EN"), "水弓 EN");
  assert.equal(formatCode("YP"), "卜心 YP");
  assert.equal(formatCode("AB"), "日月 AB");
});

test("海 keeps the full code whose first and last letters are the Sucheng code", () => {
  const info = engine.explain("海");
  assert.equal(info.sucheng, "EY");
  assert.equal(info.full, "EOWY");
  assert.deepEqual(
    info.middle.map((part) => part.name),
    ["人", "田"],
  );
  assert.match(info.blurb, /中間的人、田不取/);
});

test("candidate lists keep Microsoft order and do not repeat a character", () => {
  for (const [code, chars] of table.rows) {
    const arr = [...chars];
    assert.equal(new Set(arr).size, arr.length, code);
    assert.deepEqual(engine.candidates(code), arr);
  }
  assert.equal(engine.size, 21013);
});
