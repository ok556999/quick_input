import { PAGE_SIZE } from "./engine.js";
import { accuracy, cpm } from "./stats.js";

const PUNCT_EQUIV = {
  ",": "，",
  ".": "。",
  "!": "！",
  "?": "？",
  ";": "；",
  ":": "：",
  "(": "（",
  ")": "）",
  "[": "【",
  "]": "】",
  "<": "〈",
  ">": "〉",
  "~": "～",
  "-": "－",
};

export function isSpaceChar(ch) {
  return /\s/.test(ch) || ch === "\u3000";
}

export function sameChar(input, target) {
  if (input === target) return true;
  if (PUNCT_EQUIV[input] === target) return true;
  if (PUNCT_EQUIV[target] === input) return true;
  return false;
}

export function tokenize(text, engine, { typePunct = false } = {}) {
  const glyphs = [];
  const items = [];
  const missing = [];
  for (const ch of String(text || "")) {
    if (isSpaceChar(ch)) {
      glyphs.push({ ch, kind: "space" });
      continue;
    }
    if (/\p{Script=Han}/u.test(ch)) {
      if (!engine.has(ch)) {
        glyphs.push({ ch, kind: "missing" });
        missing.push(ch);
        continue;
      }
      const itemIndex = items.length;
      items.push({ ch, glyph: glyphs.length });
      glyphs.push({ ch, kind: "han", itemIndex });
      continue;
    }
    if (!typePunct) {
      glyphs.push({ ch, kind: "skip" });
      continue;
    }
    const itemIndex = items.length;
    items.push({ ch, glyph: glyphs.length, literal: true });
    glyphs.push({ ch, kind: "literal", itemIndex });
  }
  return { items, glyphs, missing };
}

export function startSession(opts, now) {
  const items = opts.items || [];
  const empty = items.length === 0;
  return {
    mode: opts.mode,
    title: opts.title || "",
    subtitle: opts.subtitle || "",
    items,
    glyphs: opts.glyphs || null,
    passage: opts.passage || "",
    index: 0,
    buffer: "",
    page: 0,
    peek: false,
    revealLock: Boolean(opts.revealLock),
    correct: 0,
    wrong: 0,
    streak: 0,
    maxStreak: 0,
    wrongs: [],
    startedAt: opts.limitMs ? now : null,
    endedAt: empty ? now : null,
    ended: empty,
    endReason: empty ? "empty" : null,
    limitMs: opts.limitMs || 0,
    endOnMistake: Boolean(opts.endOnMistake),
    toast: null,
    saved: false,
  };
}

export function alignPage(state, engine) {
  if (!state || state.ended || state.buffer) return state;
  if (!(state.peek || state.revealLock)) return state;
  const item = state.items[state.index];
  if (!item || item.literal) return state;
  const code = engine.primaryCode(item.ch);
  if (!code) return state;
  const list = engine.candidates(code);
  const idx = list.indexOf(item.ch);
  if (idx < 0) return state;
  return { ...state, page: Math.floor(idx / PAGE_SIZE) };
}

function finish(state, now, reason) {
  return {
    state: { ...state, ended: true, endReason: reason, endedAt: now },
    committed: null,
  };
}

function commit(state, picked, engine, now, typedCode) {
  const item = state.items[state.index];
  const expected = item.literal ? item.ch : engine.primaryCode(item.ch) || "";
  const ok = picked === item.ch;
  const wrongs = ok
    ? state.wrongs
    : [...state.wrongs, { ch: item.ch, expected, typed: typedCode, picked }];
  const correct = state.correct + (ok ? 1 : 0);
  const wrong = state.wrong + (ok ? 0 : 1);
  const streak = ok ? state.streak + 1 : 0;
  const index = state.index + 1;
  let ended = index >= state.items.length;
  let endReason = ended ? "complete" : null;
  if (!ok && state.endOnMistake) {
    ended = true;
    endReason = "mistake";
  }
  const startedAt = state.startedAt == null ? now : state.startedAt;
  let page = 0;
  const next = state.items[index];
  if (!ended && state.revealLock && next && !next.literal) {
    const code = engine.primaryCode(next.ch);
    const list = code ? engine.candidates(code) : [];
    const idx = list.indexOf(next.ch);
    if (idx >= 0) page = Math.floor(idx / PAGE_SIZE);
  }
  return {
    state: {
      ...state,
      index,
      buffer: "",
      page,
      peek: false,
      correct,
      wrong,
      streak,
      maxStreak: Math.max(state.maxStreak, streak),
      wrongs,
      startedAt,
      ended,
      endReason,
      endedAt: ended ? now : null,
      toast: ok
        ? null
        : { kind: "wrong", ch: item.ch, expected, typed: typedCode, picked },
    },
    committed: { ok, ch: item.ch, expected, typed: typedCode, picked },
  };
}

function pageBy(state, engine, dir) {
  const item = state.items[state.index];
  if (!item || item.literal) return { state, committed: null };
  const code =
    state.buffer ||
    (state.peek || state.revealLock ? engine.primaryCode(item.ch) || "" : "");
  if (!code) return { state, committed: null };
  const list = engine.candidates(code);
  if (list.length <= PAGE_SIZE) return { state: { ...state, toast: null }, committed: null };
  const pages = Math.ceil(list.length / PAGE_SIZE);
  const page = (state.page + dir + pages) % pages;
  return { state: { ...state, page, toast: null }, committed: null };
}

function applyKey(state, key, engine, now) {
  if (state.ended) return { state, committed: null };
  const item = state.items[state.index];
  if (!item) return finish(state, now, "complete");

  if (key === "Enter") {
    const peek = !state.peek;
    const next = alignPage({ ...state, peek, toast: null }, engine);
    return { state: next, committed: null };
  }

  if (item.literal) {
    if (key === "Backspace") return { state: { ...state, toast: null }, committed: null };
    if (key.length !== 1) return { state, committed: null };
    if (sameChar(key, item.ch)) return commit(state, item.ch, engine, now, key);
    return commit(state, key, engine, now, key);
  }

  if (key === "Backspace") {
    if (!state.buffer) return { state: { ...state, toast: null }, committed: null };
    return {
      state: { ...state, buffer: state.buffer.slice(0, -1), page: 0, toast: null },
      committed: null,
    };
  }

  if (/^[a-zA-Z]$/.test(key)) {
    if (state.buffer.length >= 2) {
      return {
        state: { ...state, toast: { kind: "info", text: "最多兩碼，請選字或退格" } },
        committed: null,
      };
    }
    const letter = key.toUpperCase();
    return {
      state: {
        ...state,
        buffer: state.buffer + letter,
        page: 0,
        peek: false,
        toast: null,
        startedAt: state.startedAt == null ? now : state.startedAt,
      },
      committed: null,
    };
  }

  if (/^[1-9]$/.test(key) || "１２３４５６７８９".includes(key)) {
    const n = /^[1-9]$/.test(key) ? Number(key) : "１２３４５６７８９".indexOf(key) + 1;
    if (!state.buffer) {
      return {
        state: { ...state, toast: { kind: "info", text: "請先輸入字根碼" } },
        committed: null,
      };
    }
    const list = engine.candidates(state.buffer);
    if (!list.length) {
      return {
        state: { ...state, toast: { kind: "info", text: "沒有這個碼" } },
        committed: null,
      };
    }
    const idx = state.page * PAGE_SIZE + (n - 1);
    if (idx < 0 || idx >= list.length) {
      return {
        state: { ...state, toast: { kind: "info", text: "這個位置沒有候選" } },
        committed: null,
      };
    }
    return commit(state, list[idx], engine, now, state.buffer);
  }

  if (key === " " || key === "PageDown" || key === "]" || key === "PageUp" || key === "[") {
    const dir = key === "PageUp" || key === "[" ? -1 : 1;
    if (key === " " && state.buffer.length === 1) {
      const expected = engine.primaryCode(item.ch) || "";
      const list = engine.candidates(state.buffer);
      if (expected.length === 1 && list.length) {
        return commit(state, list[0], engine, now, state.buffer);
      }
    }
    if (key === " " && !state.buffer && !(state.peek || state.revealLock)) {
      return { state, committed: null };
    }
    return pageBy(state, engine, dir);
  }

  return { state, committed: null };
}

export function reduce(state, action, engine, now) {
  if (!state) return { state, committed: null };
  if (action.type === "tick") {
    if (state.ended || !state.limitMs || state.startedAt == null) return { state, committed: null };
    if (now - state.startedAt >= state.limitMs) return finish(state, now, "time");
    return { state, committed: null };
  }
  if (action.type === "finish") {
    if (state.ended) return { state, committed: null };
    return finish(state, now, "stop");
  }
  if (action.type === "reveal") {
    const next = alignPage({ ...state, revealLock: Boolean(action.on) }, engine);
    return { state: next, committed: null };
  }
  if (action.type === "key") return applyKey(state, action.key, engine, now);
  return { state, committed: null };
}

export function liveStats(state, now) {
  const elapsed = state.startedAt == null ? 0 : Math.max(0, now - state.startedAt);
  const total = state.correct + state.wrong;
  const remaining = state.limitMs ? Math.max(0, state.limitMs - elapsed) : null;
  return {
    elapsed,
    remaining,
    total,
    correct: state.correct,
    wrong: state.wrong,
    streak: state.streak,
    maxStreak: state.maxStreak,
    cpm: cpm(total, elapsed),
    accuracy: accuracy(state.correct, total),
  };
}

export function present(state, engine, now) {
  const stats = liveStats(state, now);
  const item = state.ended ? null : state.items[state.index] || null;
  const showAnswer = Boolean(item) && (state.peek || state.revealLock);
  const expected = item && !item.literal ? engine.primaryCode(item.ch) || "" : "";
  const query = item && !item.literal ? state.buffer || (showAnswer ? expected : "") : "";
  const list = query ? engine.candidates(query) : [];
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const page = Math.min(state.page, pages - 1);
  const slice = list.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);
  const preview = Boolean(showAnswer && !state.buffer && query);
  const selectable = Boolean(state.buffer && query === state.buffer && list.length);
  const highlightTarget = Boolean(
    showAnswer && item && (preview || state.buffer === expected) && list.includes(item.ch),
  );
  const candidates = slice.map((ch, i) => {
    const isTarget = highlightTarget && ch === item.ch;
    return {
      n: i + 1,
      ch,
      first: !highlightTarget && i === 0,
      target: isTarget,
    };
  });
  const slots = [];
  if (item && !item.literal) {
    const n = Math.max(expected.length, 1);
    for (let i = 0; i < n; i++) {
      const typed = state.buffer[i];
      if (typed) {
        slots.push({
          name: engine.radical(typed),
          letter: typed,
          state: showAnswer && expected[i] && typed !== expected[i] ? "bad" : "filled",
        });
      } else if (showAnswer && expected[i]) {
        slots.push({
          name: engine.radical(expected[i]),
          letter: expected[i],
          state: "hint",
        });
      } else {
        slots.push({
          name: i === 0 ? "首碼" : "尾碼",
          letter: "–",
          state: "empty",
        });
      }
    }
  }
  let nextKey = "";
  if (showAnswer && expected && state.buffer.length < expected.length) {
    if (expected.startsWith(state.buffer)) nextKey = expected[state.buffer.length];
  }
  let hint = "輸入首尾碼後，以 1–9 選字";
  if (!item) hint = "";
  else if (item.literal) hint = `直接輸入「${item.ch}」`;
  else if (!state.buffer && expected.length === 1) hint = "輸入字根後，按 1 或空白上字";
  else if (state.buffer.length === 1 && expected.length === 2) hint = "再輸入尾碼，然後按 1–9";
  else if (state.buffer && state.buffer.length === expected.length && expected.length === 1) {
    hint = "按 1 或空白上字";
  } else if (state.buffer.length === 2) hint = "按 1–9 選字，空白翻頁";
  const answerPage =
    item && expected ? Math.floor(Math.max(0, engine.candidates(expected).indexOf(item.ch)) / PAGE_SIZE) + 1 : 0;
  return {
    item,
    showAnswer,
    expected,
    query,
    preview,
    selectable,
    slots,
    candidates,
    page,
    pages,
    listLength: list.length,
    answerPage,
    nextKey,
    pressedKey: state.buffer.slice(-1),
    hint,
    stats,
    toast: state.toast,
  };
}

export function summarize(state, now) {
  const endedAt = state.endedAt || now;
  const elapsed = state.startedAt == null ? 0 : Math.max(0, endedAt - state.startedAt);
  const total = state.correct + state.wrong;
  return {
    mode: state.mode,
    title: state.title,
    correct: state.correct,
    wrong: state.wrong,
    total,
    maxStreak: state.maxStreak,
    elapsed,
    cpm: cpm(total, elapsed),
    accuracy: accuracy(state.correct, total),
    wrongs: state.wrongs,
    endReason: state.endReason,
  };
}
