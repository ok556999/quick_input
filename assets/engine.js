/** Pure Sucheng engine. The table is built by scripts/build-table.mjs. */

export const RADICALS = {
  A: "日",
  B: "月",
  C: "金",
  D: "木",
  E: "水",
  F: "火",
  G: "土",
  H: "竹",
  I: "戈",
  J: "十",
  K: "大",
  L: "中",
  M: "一",
  N: "弓",
  O: "人",
  P: "心",
  Q: "手",
  R: "口",
  S: "尸",
  T: "廿",
  U: "山",
  V: "女",
  W: "田",
  X: "難",
  Y: "卜",
  Z: "重",
};

export const KEYBOARD_ROWS = [
  ["Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P"],
  ["A", "S", "D", "F", "G", "H", "J", "K", "L"],
  ["Z", "X", "C", "V", "B", "N", "M"],
];

export const PAGE_SIZE = 9;

export function suchengOf(full) {
  const c = String(full || "").toUpperCase();
  if (!/^[A-Z]+$/.test(c)) return "";
  if (c.length <= 1) return c;
  return c[0] + c[c.length - 1];
}

export function formatCode(code) {
  if (!code || !/^[A-Z]+$/.test(code)) return code ? String(code) : "—";
  const names = [...code].map((letter) => RADICALS[letter] || letter).join("");
  return `${names} ${code}`;
}

export function createEngine(table) {
  const byCode = new Map();
  const primary = new Map();
  const codesFor = new Map();
  for (const [code, chars] of table.rows || []) {
    const key = String(code).toUpperCase();
    const arr = [...chars];
    byCode.set(key, arr);
    for (const ch of arr) {
      if (!primary.has(ch)) primary.set(ch, key);
      if (!codesFor.has(ch)) codesFor.set(ch, []);
      const list = codesFor.get(ch);
      if (!list.includes(key)) list.push(key);
    }
  }
  const full = table.full || {};

  function explain(ch) {
    const sc = primary.get(ch);
    if (!sc) return null;
    const fullCode = full[ch] || null;
    const letters = fullCode ? [...fullCode] : [...sc];
    const parts = letters.map((letter) => ({
      letter,
      name: RADICALS[letter] || letter,
    }));
    const middle = parts.length > 2 ? parts.slice(1, -1) : [];
    const info = {
      ch,
      sucheng: sc,
      full: fullCode,
      parts,
      first: parts[0],
      last: parts[parts.length - 1],
      middle,
      knownFull: Boolean(fullCode),
    };
    info.blurb = blurb(info);
    return info;
  }

  return {
    radicals: RADICALS,
    size: primary.size,
    has(ch) {
      return primary.has(ch);
    },
    primaryCode(ch) {
      return primary.get(ch) || null;
    },
    codesFor(ch) {
      return codesFor.get(ch) || [];
    },
    candidates(code) {
      if (!code) return [];
      return byCode.get(String(code).toUpperCase()) || [];
    },
    fullCode(ch) {
      return full[ch] || null;
    },
    radical(letter) {
      return RADICALS[String(letter || "").toUpperCase()] || "";
    },
    explain,
  };
}

function blurb(info) {
  const { ch, sucheng, parts, middle, knownFull } = info;
  const seq = parts.map((p) => p.name).join("、");
  const letters = parts.map((p) => p.letter).join(" ");
  if (!knownFull) {
    const names = [...sucheng].map((l) => RADICALS[l] || l).join("、");
    return `「${ch}」的三代速成碼是 ${[...sucheng].join(" ")}（${names}）。取首尾碼後，再從候選選「${ch}」。`;
  }
  if (parts.length === 1) {
    return `「${ch}」是字根${parts[0].name}。速成按 ${parts[0].letter}，單碼字可再按空白上字。`;
  }
  if (!middle.length) {
    return `「${ch}」由${seq}組成。倉頡全碼就是 ${letters}。速成按 ${parts[0].letter} 再按 ${parts[parts.length - 1].letter}，再從候選選「${ch}」。`;
  }
  const midNames = middle.map((p) => p.name).join("、");
  return `「${ch}」倉頡全碼是${seq}（${letters}）。速成只取首碼 ${parts[0].letter} 與尾碼 ${parts[parts.length - 1].letter}，中間的${midNames}不取，再從候選選「${ch}」。`;
}
