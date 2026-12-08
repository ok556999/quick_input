/**
 * Build assets/data/table.json from the vendored, MIT-licensed sources.
 *
 * Candidate order: third_party/rime-ms-quick/ms_quick.dict.yaml
 *   (Windows 10 傳統速成 fixed order, including HKSCS)
 * Full Cangjie for the decode sheet: third_party/cangjie3-plus/cj3-special.txt
 *   A full code is kept only when its first+last letters equal the Sucheng
 *   code we teach. Among matches, the longest code that does not start with
 *   X (難, often a variant) is kept so omitted middles can be shown.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dictPath = resolve(root, "third_party/rime-ms-quick/ms_quick.dict.yaml");
const cjPath = resolve(root, "third_party/cangjie3-plus/cj3-special.txt");
const outPath = resolve(root, "assets/data/table.json");

function sha256(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function suchengOf(full) {
  const c = full.toUpperCase();
  if (c.length <= 1) return c;
  return c[0] + c[c.length - 1];
}

const lists = new Map();
const primary = new Map();
const alts = new Map();
let started = false;
for (const raw of readFileSync(dictPath, "utf8").split(/\r?\n/)) {
  const line = raw.trimEnd();
  if (line.trim() === "...") {
    started = true;
    continue;
  }
  if (!started || !line || line.startsWith("#")) continue;
  const tab = line.indexOf("\t");
  if (tab < 1) continue;
  const ch = line.slice(0, tab);
  const code = line.slice(tab + 1).trim().toUpperCase();
  if (![...ch].length || !/^[A-Z]{1,2}$/.test(code)) continue;
  if (!lists.has(code)) lists.set(code, []);
  const bucket = lists.get(code);
  if (!bucket.includes(ch)) bucket.push(ch);
  if (!primary.has(ch)) primary.set(ch, code);
  if (!alts.has(ch)) alts.set(ch, []);
  const known = alts.get(ch);
  if (!known.includes(code)) known.push(code);
}

const fulls = new Map();
for (const raw of readFileSync(cjPath, "utf8").split(/\r?\n/)) {
  const line = raw.trim();
  if (!line || line.startsWith("#")) continue;
  const tab = line.indexOf("\t");
  if (tab < 1) continue;
  const code = line.slice(0, tab).trim().toUpperCase();
  const ch = line.slice(tab + 1).trim();
  if (!/^[A-Z]+$/.test(code) || !ch) continue;
  if (!fulls.has(ch)) fulls.set(ch, []);
  const arr = fulls.get(ch);
  if (!arr.includes(code)) arr.push(code);
}

function pickFull(ch) {
  const opts = fulls.get(ch) || [];
  for (const sc of alts.get(ch) || []) {
    const matches = opts.filter((f) => suchengOf(f) === sc);
    if (!matches.length) continue;
    const noX = matches.filter((f) => !f.startsWith("X"));
    const pool = (noX.length ? noX : matches).slice();
    pool.sort((a, b) => b.length - a.length || a.localeCompare(b));
    return pool[0];
  }
  return null;
}

const full = {};
let matched = 0;
let unmatched = 0;
for (const ch of primary.keys()) {
  const picked = pickFull(ch);
  if (picked) {
    full[ch] = picked;
    matched++;
  } else if (fulls.has(ch)) {
    unmatched++;
  }
}

const rows = [...lists.entries()];
const table = {
  v: 1,
  notice:
    "Sucheng codes and candidate order from rime-ms-quick ms_quick.dict.yaml (MIT, © 2026 philipposkhos), a Windows 10 傳統速成 recording including HKSCS. Full Cangjie decompositions from Cangjie3-Plus cj3-special.txt (MIT, © 2025 朱邦復／倉頡之友·馬來西亞／倉頡三代補完計劃), kept only when first+last matches the Sucheng code.",
  sources: {
    sucheng: {
      file: "third_party/rime-ms-quick/ms_quick.dict.yaml",
      sha256: sha256(dictPath),
      license: "MIT",
    },
    cangjie: {
      file: "third_party/cangjie3-plus/cj3-special.txt",
      sha256: sha256(cjPath),
      license: "MIT",
    },
  },
  rows,
  full,
};

mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, JSON.stringify(table));
const bytes = Buffer.byteLength(JSON.stringify(table));
console.log(
  JSON.stringify(
    {
      codes: rows.length,
      chars: primary.size,
      fullMatched: matched,
      fullUnmatched: unmatched,
      bytes,
    },
    null,
    2,
  ),
);
