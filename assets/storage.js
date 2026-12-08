import { dateKey, daysBetween, displayStreak } from "./stats.js";

export const STORAGE_KEY = "sucheng.v1";
export const DAILY_GOAL = 100;

function empty() {
  return {
    v: 1,
    daily: { date: "", count: 0, streak: 0, goalDate: "" },
    wrongBook: {},
    sessions: [],
    lastResult: null,
    settings: {
      showKeyboard: null,
      revealLock: false,
      typePunct: false,
      essayCursor: 0,
      wordCursor: 0,
    },
  };
}

function normalize(raw) {
  const base = empty();
  if (!raw || typeof raw !== "object") return base;
  return {
    ...base,
    ...raw,
    daily: { ...base.daily, ...(raw.daily || {}) },
    wrongBook: raw.wrongBook && typeof raw.wrongBook === "object" ? raw.wrongBook : {},
    sessions: Array.isArray(raw.sessions) ? raw.sessions : [],
    settings: { ...base.settings, ...(raw.settings || {}) },
  };
}

export function createStorage(store, clock = () => new Date()) {
  function read() {
    try {
      return normalize(JSON.parse(store.getItem(STORAGE_KEY) || "null"));
    } catch {
      return empty();
    }
  }

  function write(data) {
    store.setItem(STORAGE_KEY, JSON.stringify(data));
    return data;
  }

  function rollDay(data, today) {
    if (data.daily.date !== today) {
      data.daily.date = today;
      data.daily.count = 0;
    }
  }

  return {
    read,
    display() {
      const data = read();
      const today = dateKey(clock());
      return {
        today,
        count: data.daily.date === today ? data.daily.count : 0,
        streak: displayStreak(data.daily, today),
        goal: DAILY_GOAL,
      };
    },
    noteCorrect(ch) {
      const data = read();
      const today = dateKey(clock());
      rollDay(data, today);
      data.daily.count += 1;
      if (data.daily.count >= DAILY_GOAL && data.daily.goalDate !== today) {
        const gap = data.daily.goalDate ? daysBetween(data.daily.goalDate, today) : null;
        data.daily.streak = gap === 1 ? data.daily.streak + 1 : 1;
        data.daily.goalDate = today;
      }
      if (ch && data.wrongBook[ch]) {
        data.wrongBook[ch].n -= 1;
        if (data.wrongBook[ch].n <= 0) delete data.wrongBook[ch];
      }
      write(data);
      return data;
    },
    noteWrong({ ch, expected, typed }) {
      if (!ch) return read();
      const data = read();
      const prev = data.wrongBook[ch] || { n: 0 };
      data.wrongBook[ch] = {
        n: prev.n + 1,
        expected: expected || "",
        typed: typed || "",
        at: clock().toISOString(),
      };
      write(data);
      return data;
    },
    wrongBookList() {
      const data = read();
      return Object.entries(data.wrongBook)
        .sort((a, b) => b[1].n - a[1].n || String(b[1].at).localeCompare(String(a[1].at)))
        .map(([ch, info]) => ({ ch, ...info }));
    },
    addSession(summary) {
      const data = read();
      const row = {
        ...summary,
        id: String(clock().getTime()),
        at: clock().toISOString(),
      };
      data.sessions = [row, ...data.sessions].slice(0, 40);
      data.lastResult = row;
      write(data);
      return row;
    },
    updateSettings(patch) {
      const data = read();
      data.settings = { ...data.settings, ...patch };
      write(data);
      return data.settings;
    },
  };
}
