import { KEYBOARD_ROWS, createEngine, formatCode } from "./engine.js";
import {
  DEFAULT_CUSTOM,
  MODE_LABEL,
  PASSAGES,
  WORDS,
  freqChars,
  sampleChars,
} from "./lessons.js";
import { alignPage, present, reduce, startSession, summarize, tokenize } from "./session.js";
import { createStorage } from "./storage.js";
import { formatDuration, formatWhen } from "./stats.js";

const app = document.querySelector("#app");

let engine = null;
let storage = null;
let state = null;
let lastSpec = null;
let decodeOpen = false;
let draft = DEFAULT_CUSTOM;
let customError = "";
let lastPaint = "";

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[c]);
}

function keyboardOn() {
  const setting = storage.read().settings.showKeyboard;
  if (setting === true || setting === false) return setting;
  return !window.matchMedia("(min-width: 960px)").matches;
}

function parseHash() {
  const raw = decodeURIComponent(location.hash.replace(/^#/, "") || "/");
  const q = raw.indexOf("?");
  const path = (q >= 0 ? raw.slice(0, q) : raw) || "/";
  const params = new URLSearchParams(q >= 0 ? raw.slice(q + 1) : "");
  return { path: path.startsWith("/") ? path : `/${path}`, params };
}

function go(hash) {
  if (location.hash === hash) render();
  else location.hash = hash;
}

function launch(spec) {
  lastSpec = spec;
  decodeOpen = false;
  state = alignPage(
    startSession({ ...spec, revealLock: storage.read().settings.revealLock }, Date.now()),
    engine,
  );
  if (spec.info) state = { ...state, toast: { kind: "info", text: spec.info } };
  go("#/play");
}

function startMode(mode) {
  const freq = freqChars(engine);
  const pool = freq.slice(0, 200);
  if (mode === "char") {
    launch({
      mode,
      title: "單字 · 高頻",
      subtitle: "高頻字",
      items: freq.slice(0, 50).map((ch) => ({ ch })),
    });
  } else if (mode === "freq") {
    launch({
      mode,
      title: "字頻練習",
      subtitle: "最高頻幾百字",
      items: freq.slice(0, 300).map((ch) => ({ ch })),
    });
  } else if (mode === "word") {
    const all = WORDS.filter((word) => [...word].every((ch) => engine.has(ch)));
    const size = Math.min(20, all.length);
    const cursor = storage.read().settings.wordCursor % all.length;
    const picked = Array.from({ length: size }, (_, i) => all[(cursor + i) % all.length]);
    storage.updateSettings({ wordCursor: (cursor + size) % all.length });
    const items = [];
    for (const word of picked) {
      [...word].forEach((ch, at) => items.push({ ch, ctx: word, ctxAt: at }));
    }
    launch({ mode, title: "詞語", subtitle: "二字詞為主", items });
  } else if (mode === "essay") {
    const usable = PASSAGES.filter((text) => tokenize(text, engine, { typePunct: false }).items.length);
    const cursor = storage.read().settings.essayCursor % usable.length;
    storage.updateSettings({ essayCursor: (cursor + 1) % usable.length });
    startText("essay", "短文", usable[cursor]);
  } else if (mode === "challenge") {
    launch({
      mode,
      title: "60 秒挑戰",
      subtitle: "高頻單字",
      items: sampleChars(pool, 400).map((ch) => ({ ch })),
      limitMs: 60_000,
    });
  } else if (mode === "streak") {
    launch({
      mode,
      title: "連對",
      subtitle: "答錯即結束",
      items: sampleChars(pool, 400).map((ch) => ({ ch })),
      endOnMistake: true,
    });
  } else if (mode === "custom") {
    go("#/custom");
  } else if (mode === "scores") {
    go("#/scores");
  }
}

function startText(mode, title, text) {
  const typePunct = storage.read().settings.typePunct;
  const { items, glyphs, missing } = tokenize(text, engine, { typePunct });
  if (!items.length) return null;
  const uniqueMissing = [...new Set(missing)];
  launch({
    mode,
    title,
    subtitle: typePunct ? "標點要打" : "標點略過",
    items,
    glyphs,
    passage: text,
    info: uniqueMissing.length ? `已略過未收錄：${uniqueMissing.slice(0, 8).join("")}` : "",
  });
  return true;
}

function startCustom() {
  const typePunct = storage.read().settings.typePunct;
  const prepared = tokenize(draft, engine, { typePunct });
  if (!prepared.items.length) {
    customError = "沒有可練習的字。標點預設略過；若全文都不在三代速成字表，也不會開始。";
    render();
    return;
  }
  customError = "";
  startText("custom", "自訂貼上", draft);
}

function wrongChars(result) {
  const seen = new Set();
  const out = [];
  for (const row of result?.wrongs || []) {
    if (!row?.ch || seen.has(row.ch) || !engine.has(row.ch)) continue;
    seen.add(row.ch);
    out.push(row.ch);
  }
  return out;
}

function startRetry(chars, subtitle) {
  const items = chars.filter((ch) => engine.has(ch)).map((ch) => ({ ch }));
  if (!items.length) return;
  launch({ mode: "retry", title: "錯字再練", subtitle, items });
}

function replay() {
  const last = storage.read().lastResult;
  if (lastSpec && (!last || lastSpec.mode === last.mode)) {
    launch(lastSpec);
    return;
  }
  if (!last) {
    go("#/");
    return;
  }
  if (last.mode === "custom") {
    go("#/custom");
    return;
  }
  if (last.mode === "retry") {
    startRetry(wrongChars(last), "本回合錯字");
    return;
  }
  startMode(last.mode);
}

function conclude() {
  if (!state || state.saved) return;
  state.saved = true;
  const summary = summarize(state, Date.now());
  decodeOpen = false;
  const show = summary.total > 0 || summary.endReason === "time";
  if (show) storage.addSession(summary);
  go(show ? "#/result" : "#/");
}

function dispatch(action) {
  if (!state || state.ended) return;
  const res = reduce(state, action, engine, Date.now());
  state = res.state;
  if (res.committed) {
    if (res.committed.ok) storage.noteCorrect(res.committed.ch);
    else storage.noteWrong(res.committed);
  }
  if (state.ended) conclude();
  else render();
}

function paintKey() {
  if (!state) return "";
  const view = present(state, engine, Date.now());
  return [
    state.index,
    state.buffer,
    state.page,
    state.peek,
    state.revealLock,
    view.stats.cpm,
    view.stats.accuracy,
    view.stats.streak,
    view.stats.remaining == null ? "" : Math.ceil(view.stats.remaining / 1000),
    state.toast?.kind || "",
    state.toast?.text || "",
  ].join("|");
}

function tick() {
  if (!state || state.ended) return;
  if (!state.limitMs && state.startedAt == null) return;
  const res = reduce(state, { type: "tick" }, engine, Date.now());
  state = res.state;
  if (state.ended) conclude();
  else if (paintKey() !== lastPaint) render();
}

function typedLabel(row) {
  const code = formatCode(row.typed);
  if (row.picked && row.picked !== row.ch && row.typed && row.typed === row.expected) {
    return `${code} · ${row.picked}`;
  }
  return code;
}

function slotsHtml(slots) {
  if (!slots.length) return "";
  return `<div class="slots">${slots
    .map(
      (slot) => `<div class="slot ${slot.state}">
        <span class="slot-name">${esc(slot.name)}</span>
        <span class="slot-key">${esc(slot.letter)}</span>
      </div>`,
    )
    .join("")}</div>`;
}

function candidatesHtml(view) {
  if (!view.candidates.length) {
    return `<div class="cand-card"><div class="cand-empty">${esc(view.hint || "輸入首碼")}</div></div>`;
  }
  const buttons = view.candidates
    .map((cand) => {
      const cls = [cand.first ? "first" : "", cand.target ? "target" : ""].filter(Boolean).join(" ");
      const act = view.selectable ? "pick" : "preview";
      return `<button type="button" class="cand ${cls}" data-act="${act}" data-n="${cand.n}">
        <span class="n">${cand.n}</span><span class="ch">${esc(cand.ch)}</span>
      </button>`;
    })
    .join("");
  const next =
    view.pages > 1
      ? `<button type="button" class="next-page" data-act="page" data-dir="1">下一頁</button>`
      : "";
  const prev =
    view.page > 0
      ? `<button type="button" class="text-btn" data-act="page" data-dir="-1">上一頁</button>`
      : "";
  const note =
    view.pages > 1 ? `<p class="page-note">${prev}<span>第 ${view.page + 1}／${view.pages} 頁</span></p>` : "";
  return `<div class="cand-card"><div class="cand-row">${buttons}</div>${next}</div>${note}`;
}

function keyboardHtml(view) {
  if (!keyboardOn()) return "";
  const rows = KEYBOARD_ROWS.map((row, index) => {
    const keys = row
      .map((letter) => {
        const on = view.pressedKey === letter ? "on" : "";
        const next = view.nextKey === letter ? "next" : "";
        const name = engine.radical(letter);
        return `<button type="button" class="keycap ${on} ${next}" data-act="key" data-key="${letter}" aria-label="${name} ${letter}">
          <span class="rk">${name}</span><span class="lk">${letter}</span>
        </button>`;
      })
      .join("");
    return `<div class="kb-row r${index + 1}">${keys}</div>`;
  }).join("");
  return `<section class="kb">
    <p class="kb-caption">字根鍵盤提示 · 點按或實體鍵</p>
    ${rows}
  </section>`;
}

function toastHtml(toast) {
  if (!toast) return "";
  if (toast.kind === "wrong") {
    return `<p class="toast" role="status">不對。你輸入 ${esc(typedLabel(toast))}，正確是 ${esc(formatCode(toast.expected))}</p>`;
  }
  return `<p class="toast info" role="status">${esc(toast.text || "")}</p>`;
}

function glyphHtml(glyphs, index) {
  return glyphs
    .map((glyph) => {
      let cls = "skip";
      if (glyph.kind === "han" || glyph.kind === "literal") {
        if (glyph.itemIndex < index) cls = "done";
        else if (glyph.itemIndex === index) cls = "now";
        else cls = "todo";
      }
      const ch = glyph.kind === "space" ? " " : glyph.ch;
      return `<span class="${cls}">${esc(ch)}</span>`;
    })
    .join("");
}

function wordHtml(item) {
  if (!item?.ctx) return "";
  return `<div class="word-ctx">${[...item.ctx]
    .map((ch, i) => {
      const cls = i === item.ctxAt ? "now" : i < item.ctxAt ? "done" : "todo";
      return `<span class="${cls}">${esc(ch)}</span>`;
    })
    .join("")}</div>`;
}

function toggles(showAnswer) {
  const kb = keyboardOn();
  return `<div class="toggles">
    <button type="button" class="pill-btn ${kb ? "on" : ""}" data-act="keyboard" aria-pressed="${kb}">字根鍵</button>
    <button type="button" class="pill-btn ${showAnswer ? "on" : ""}" data-act="reveal" aria-pressed="${showAnswer}">顯示答案</button>
    <button type="button" class="pill-btn ${decodeOpen ? "on" : ""}" data-act="decode" aria-pressed="${decodeOpen}">拆碼</button>
  </div>`;
}

function renderPlay() {
  if (!state || state.ended) {
    go("#/");
    return;
  }
  const now = Date.now();
  const view = present(state, engine, now);
  const daily = storage.display();
  const wide = Boolean(state.glyphs && (state.mode === "essay" || state.mode === "custom"));
  const item = view.item;
  const shown = Math.min(state.index + 1, state.items.length);
  const progress = `第 ${shown}／${state.items.length} · 今日 ${daily.count}`;
  const clock =
    state.mode === "challenge"
      ? `<div class="clock" data-testid="timer">${formatDuration(view.stats.remaining ?? state.limitMs)}</div>`
      : state.mode === "streak"
        ? `<div class="clock" data-testid="streak">${view.stats.streak}</div>`
        : "";
  const sub =
    state.mode === "challenge" || state.mode === "streak" ? state.subtitle : progress;
  const meters =
    state.mode === "challenge" || state.mode === "streak"
      ? `<div class="mini-stats">
          <div class="mini"><span>已打</span><b>${view.stats.total}</b></div>
          <div class="mini"><span>連對</span><b class="teal">${view.stats.streak}</b></div>
          <div class="mini"><span>準確</span><b>${view.stats.accuracy}%</b></div>
        </div>`
      : `<div class="pills">
          <span class="pill">速度 <b>${view.stats.cpm}</b> 字／分</span>
          <span class="pill">準確 <b>${view.stats.accuracy}%</b></span>
        </div>`;
  const passage = state.glyphs && state.items.length > 1
    ? `<div class="passage" data-testid="passage">${glyphHtml(state.glyphs, state.index)}</div>
       <div class="hints">
         <span>1–9 選字</span><span>空白／下頁 翻頁</span><span>Backspace 改碼</span><span>Enter 看答案</span>
       </div>`
    : wordHtml(item);
  const hint = state.mode === "challenge" ? "倒數結束自動進入統計" : view.hint;
  const big = item
    ? `<div class="target-char" data-testid="target">${esc(item.ch)}</div><p class="hint">${esc(hint)}</p>`
    : "";
  const sideTarget = item
    ? `<section class="side-target side-card">
        <p class="side-label">當前目標</p>
        <div class="side-char">${esc(item.ch)}</div>
        <p class="hint">${esc(state.mode === "essay" ? "短文中高亮字" : "目前要打的字")}</p>
      </section>`
    : "";

  app.innerHTML = `<main class="shell ${wide ? "wide practice layout-essay" : "practice"}">
    <header class="play-head">
      <button type="button" class="text-btn stop" data-act="stop">結束</button>
      <span class="brand">速成練習</span>
      <span class="badge">三代速成</span>
      <h1>${esc(state.title)}</h1>
      <p class="sub">${esc(sub)}</p>
      <div class="live-line"><span>${esc(progress)}</span><span aria-hidden="true">·</span><b>${view.stats.cpm} 字／分 · ${view.stats.accuracy}%</b></div>
      ${clock}
      ${toggles(state.peek || state.revealLock)}
    </header>
    ${meters}
    <div class="stage">
      <section class="passage-card target-card ${view.toast?.kind === "wrong" ? "bad" : ""}">
        ${passage}
        <div class="narrow-focus">${big}</div>
      </section>
      <div class="side">
        <section class="side-card slots-card">
          <p class="side-label">首尾碼</p>
          ${slotsHtml(view.slots)}
        </section>
        <section>
          <p class="side-label">候選</p>
          ${candidatesHtml(view)}
          <p class="order-note">候選順序對照微軟速成三代</p>
        </section>
        ${toastHtml(view.toast)}
        ${sideTarget}
      </div>
    </div>
    ${keyboardHtml(view)}
    ${decodeOpen ? decodeHtml(item) : ""}
  </main>`;
  document.body.classList.toggle("lock", decodeOpen);
}

function decodeHtml(item) {
  if (!item || item.literal) {
    return `<div class="sheet-back" data-act="close-decode"></div>
      <div class="sheet" role="dialog" aria-label="拆碼圖解">
        <div class="sheet-grip"></div>
        <h2>拆碼圖解</h2>
        <p class="sheet-note">這個符號不用速成碼，直接鍵入即可。</p>
        <button type="button" class="btn primary" data-act="close-decode">繼續練習</button>
      </div>`;
  }
  const info = engine.explain(item.ch);
  if (!info) return "";
  const box = (part, label) => `<div class="dbox">
      <b>${esc(part.name)}</b><span class="lk">${esc(part.letter)}</span><small>${label}</small>
    </div>`;
  let flow = "";
  if (info.parts.length === 1) {
    flow = box(info.first, "字根");
  } else {
    const midTitle = info.middle.length ? info.middle.map((p) => p.name).join("") : "…";
    flow = `${box(info.first, "首碼")}
      <span class="arrow">→</span>
      <div class="dbox mid"><b>${esc(midTitle)}</b><small>中間略</small><small>全碼不取</small></div>
      <span class="arrow">→</span>
      ${box(info.last, "尾碼")}`;
  }
  return `<div class="sheet-back" data-act="close-decode"></div>
    <div class="sheet" role="dialog" aria-label="拆碼圖解">
      <div class="sheet-grip"></div>
      <div class="sheet-head">
        <div class="sheet-char">${esc(item.ch)}</div>
        <div>
          <h2>拆碼圖解</h2>
          <p>速成只取倉頡碼的首碼與尾碼。</p>
        </div>
      </div>
      <div class="flow">${flow}</div>
      <p class="sheet-note">${esc(info.blurb)}</p>
      <div class="sheet-actions">
        <button type="button" class="btn ghost" data-act="close-decode">關閉</button>
        <button type="button" class="btn primary" data-act="close-decode">繼續練習</button>
      </div>
    </div>`;
}

function renderHome() {
  document.body.classList.remove("lock");
  const daily = storage.display();
  const pct = Math.max(0, Math.min(100, (daily.count / daily.goal) * 100));
  const streak =
    daily.streak > 0 ? `<p class="streak-line">連續 ${daily.streak} 日打滿 100 字</p>` : "";
  const reached = daily.count >= daily.goal ? `<p class="streak-line">今日已達標</p>` : "";
  app.innerHTML = `<main class="shell">
    <header class="top">
      <h1 class="brand">速成練習</h1>
      <span class="badge">三代速成</span>
    </header>
    <section class="card daily">
      <div class="daily-row">
        <span>今日進度 · 每日 100 字</span>
        <strong data-testid="daily">${daily.count}／${daily.goal}</strong>
      </div>
      <div class="track" aria-hidden="true"><i style="width:${pct}%"></i></div>
      ${reached}
      ${streak}
    </section>
    <h2 class="section">練習階梯</h2>
    ${ladder("1", "char", "單字", "高頻字 · 取碼與候選位置")}
    ${ladder("2", "word", "詞語", "二字詞為主 · 整詞節奏")}
    ${ladder("3", "essay", "短文", "連續打字 · 標點預設略過")}
    <h2 class="section">更多</h2>
    <div class="more-grid">
      ${more("freq", "字頻練習", "最高頻幾百字先練")}
      ${more("challenge", "60 秒挑戰", "限時保準確率")}
      ${more("streak", "連對", "連續答對不停")}
      ${more("custom", "自訂貼上", "貼自己的文字")}
      ${more("scores", "本機成績", "最近 CPM 曲線與錯字本 · 僅存此裝置", true)}
    </div>
    <p class="foot-note">候選順序對照微軟速成三代。成績只存在這部裝置，沒有帳號，也沒有雲端同步。</p>
  </main>`;
}

function ladder(n, goName, title, sub) {
  return `<button type="button" class="ladder" data-act="go" data-go="${goName}">
    <span class="step-no">${n}</span>
    <span class="ladder-text"><strong>${title}</strong><small>${sub}</small></span>
    <span class="chev" aria-hidden="true">›</span>
  </button>`;
}

function more(goName, title, sub, span) {
  return `<button type="button" class="more ${span ? "span" : ""}" data-act="go" data-go="${goName}">
    <span class="more-text"><strong>${title}</strong><small>${sub}</small></span>
  </button>`;
}

function renderCustom() {
  document.body.classList.remove("lock");
  const typePunct = storage.read().settings.typePunct;
  app.innerHTML = `<main class="shell">
    <header class="top">
      <h1>自訂貼上</h1>
      <span class="badge">三代速成</span>
    </header>
    <textarea data-draft aria-label="練習文字" spellcheck="false" autocapitalize="off"></textarea>
    <p class="note">標點與空白預設略過，可改為要打。開始後進入短文練習流程。</p>
    <div class="seg">
      <button type="button" data-act="punct" data-on="0" class="${typePunct ? "" : "on"}">略過標點</button>
      <button type="button" data-act="punct" data-on="1" class="${typePunct ? "on" : ""}">要打標點</button>
    </div>
    ${customError ? `<p class="form-error">${esc(customError)}</p>` : ""}
    <div class="stack">
      <button type="button" class="btn primary" data-act="start-custom">開始練習</button>
      <button type="button" class="btn ghost" data-act="home">回首頁</button>
    </div>
  </main>`;
  const area = app.querySelector("[data-draft]");
  if (area) area.value = draft;
}

function renderResult() {
  document.body.classList.remove("lock");
  const row = storage.read().lastResult;
  if (!row) {
    app.innerHTML = `<main class="shell">
      <h1>本回合結果</h1>
      <p class="note">沒有剛結束的回合。</p>
      <button type="button" class="btn ghost" data-act="home">回首頁</button>
    </main>`;
    return;
  }
  const wrongs = row.wrongs || [];
  const rows = wrongs
    .map(
      (w) => `<div class="wrow">
        <b class="wch">${esc(w.ch)}</b>
        <span class="okc">${esc(formatCode(w.expected))}</span>
        <span class="badc">${esc(typedLabel(w))}</span>
      </div>`,
    )
    .join("");
  const extra =
    row.mode === "streak"
      ? `<p class="extra-line">連續答對 ${row.correct} 字</p>`
      : row.mode === "challenge"
        ? `<p class="extra-line">最高連對 ${row.maxStreak || 0}</p>`
        : "";
  app.innerHTML = `<main class="shell">
    <header class="top">
      <h1>本回合結果</h1>
      <span class="badge">${esc(row.title || MODE_LABEL[row.mode] || "")}</span>
    </header>
    <section class="card">
      <div class="statgrid">
        <div><span>速度</span><strong data-testid="result-cpm">${row.cpm}</strong><em>字／分</em></div>
        <div><span>準確率</span><strong class="ok">${row.accuracy}%</strong><em>${row.correct}／${row.total}</em></div>
        <div><span>耗時</span><strong>${formatDuration(row.elapsed)}</strong><em>分鐘</em></div>
      </div>
    </section>
    ${extra}
    <section class="card block">
      <h2>錯字表</h2>
      ${
        wrongs.length
          ? `<div class="whead"><span>字</span><span>正確碼</span><span>你輸入</span></div>${rows}`
          : `<p class="empty-line">這回合沒有錯字。</p>`
      }
    </section>
    <div class="stack" style="margin-top:12px">
      ${wrongs.length ? `<button type="button" class="btn primary" data-act="retry">錯字再練</button>` : ""}
      <button type="button" class="btn ${wrongs.length ? "ghost" : "primary"}" data-act="replay">再來一次</button>
      <button type="button" class="btn ghost" data-act="home">回首頁</button>
    </div>
  </main>`;
}

function renderScores() {
  document.body.classList.remove("lock");
  const data = storage.read();
  const sessions = data.sessions || [];
  const bars = sessions.slice(0, 7).slice().reverse();
  let best = -1;
  let bestI = -1;
  bars.forEach((row, i) => {
    if (row.cpm >= best) {
      best = row.cpm;
      bestI = i;
    }
  });
  const max = Math.max(best, 1);
  const chart = bars.length
    ? `<section class="card">
        <p class="chart-title">最近 ${bars.length} 次 · 字／分（CPM）</p>
        <div class="bars">${bars
          .map((row, i) => {
            const h = Math.max(8, Math.round((row.cpm / max) * 100));
            return `<div class="bar-col"><i class="bar ${i === bestI ? "best" : ""}" style="height:${h}%"></i><span>${row.cpm}</span></div>`;
          })
          .join("")}</div>
      </section>`
    : `<section class="card pad"><p class="empty-line" style="padding-left:0">還沒有成績。完成一回合練習後，會記在這部裝置上。</p></section>`;
  const list = sessions
    .slice(0, 12)
    .map((row) => {
      const when = formatWhen(row.at);
      const label = MODE_LABEL[row.mode] || row.title || "";
      const left = when.startsWith("昨天") ? `昨天 · ${label}` : `${when} · ${label}`;
      return `<div class="rec"><span>${esc(left)}</span><b>${row.cpm} 字／分 · ${row.accuracy}%</b></div>`;
    })
    .join("");
  const book = storage.wrongBookList();
  app.innerHTML = `<main class="shell">
    <header class="top">
      <h1>本機成績</h1>
      <span class="badge">僅此裝置</span>
    </header>
    ${chart}
    <h2 class="section">最近紀錄</h2>
    ${list || `<p class="note">尚無紀錄。</p>`}
    ${
      book.length
        ? `<div class="stack" style="margin-top:16px"><button type="button" class="btn primary" data-act="retry-book">錯字再練 · ${book.length}</button></div>`
        : `<p class="note">錯字本是空的。打錯的字會留在這部裝置上。</p>`
    }
    <p class="foot-note">成績存於本機瀏覽器。清除網站資料即消失；首版無雲端同步。</p>
    <div class="stack" style="margin-top:16px">
      <button type="button" class="btn ghost" data-act="home">回首頁</button>
    </div>
  </main>`;
}

function render() {
  const { path } = parseHash();
  if (path === "/play") renderPlay();
  else if (path === "/custom") renderCustom();
  else if (path === "/result") renderResult();
  else if (path === "/scores") renderScores();
  else renderHome();
  lastPaint = paintKey();
}

function onClick(event) {
  const el = event.target.closest("[data-act]");
  if (!el || !app.contains(el)) return;
  const act = el.dataset.act;
  if (act === "go") startMode(el.dataset.go);
  else if (act === "home") go("#/");
  else if (act === "stop") dispatch({ type: "finish" });
  else if (act === "keyboard") {
    storage.updateSettings({ showKeyboard: !keyboardOn() });
    render();
  }   else if (act === "reveal") {
    if (!state) return;
    const on = !state.revealLock;
    storage.updateSettings({ revealLock: on });
    const res = reduce(state, { type: "reveal", on }, engine, Date.now());
    state = { ...res.state, peek: on ? state.peek : false };
    render();
  } else if (act === "decode") {
    decodeOpen = !decodeOpen;
    render();
  } else if (act === "close-decode") {
    decodeOpen = false;
    render();
  } else if (act === "key") dispatch({ type: "key", key: el.dataset.key });
  else if (act === "pick") dispatch({ type: "key", key: el.dataset.n });
  else if (act === "page") dispatch({ type: "key", key: el.dataset.dir === "-1" ? "PageUp" : "PageDown" });
  else if (act === "preview") {
    if (state) {
      state = { ...state, toast: { kind: "info", text: "請輸入字根碼，再按數字選字" } };
      render();
    }
  } else if (act === "punct") {
    storage.updateSettings({ typePunct: el.dataset.on === "1" });
    render();
  } else if (act === "start-custom") startCustom();
  else if (act === "replay") replay();
  else if (act === "retry") startRetry(wrongChars(storage.read().lastResult), "本回合錯字");
  else if (act === "retry-book") {
    startRetry(
      storage.wrongBookList().slice(0, 40).map((row) => row.ch),
      "錯字本",
    );
  }
}

function onInput(event) {
  if (event.target.matches("[data-draft]")) {
    draft = event.target.value;
    customError = "";
  }
}

function onKeyDown(event) {
  if (!state || state.ended || parseHash().path !== "/play") return;
  if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
  const tag = event.target?.tagName;
  if (tag === "TEXTAREA" || tag === "INPUT") return;
  let key = null;
  if (event.key === " " || event.key === "Backspace" || event.key === "Enter") key = event.key;
  else if (event.key === "PageDown" || event.key === "PageUp" || event.key === "]" || event.key === "[") {
    key = event.key;
  } else if (/^[a-zA-Z]$/.test(event.key) || /^[1-9]$/.test(event.key) || "１２３４５６７８９".includes(event.key)) {
    key = event.key;
  }
  if (!key) return;
  event.preventDefault();
  dispatch({ type: "key", key });
}

async function main() {
  try {
    const res = await fetch(new URL("./data/table.json", import.meta.url));
    if (!res.ok) throw new Error(String(res.status));
    engine = createEngine(await res.json());
  } catch {
    app.innerHTML = `<p class="load-error">字表載入失敗。請重新整理。</p>`;
    return;
  }
  storage = createStorage(localStorage);
  window.__sucheng = { engine, storage, tokenize };
  app.addEventListener("click", onClick);
  app.addEventListener("input", onInput);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("hashchange", render);
  setInterval(tick, 250);
  render();
}

main();
