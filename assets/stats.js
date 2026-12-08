/** Scoring formulas. CPM counts every committed character, matching 50 字 / 1:02 → 48. */

export function cpm(total, elapsedMs) {
  if (!total || total <= 0 || !elapsedMs || elapsedMs <= 0) return 0;
  // A sub-second round is not a meaningful rate; floor the divisor at 1s
  // so one instant character cannot report tens of thousands of 字／分.
  const basis = Math.max(elapsedMs, 1000);
  return Math.round(total / (basis / 60000));
}

export function accuracy(correct, total) {
  if (!total || total <= 0) return 0;
  return Math.round((correct / total) * 100);
}

export function formatDuration(ms) {
  const safe = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  const s = safe > 0 && safe < 500 ? 1 : Math.round(safe / 1000);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

export function dateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function daysBetween(a, b) {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  const ua = Date.UTC(ay, am - 1, ad);
  const ub = Date.UTC(by, bm - 1, bd);
  return Math.round((ub - ua) / 86400000);
}

/** Streak stays alive through today and yesterday. A missed day shows 0. */
export function displayStreak(daily, today) {
  if (!daily?.goalDate || !daily.streak) return 0;
  const gap = daysBetween(daily.goalDate, today);
  if (gap === 0 || gap === 1) return daily.streak;
  return 0;
}

export function formatWhen(iso, now = new Date()) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const start = (dt) => new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime();
  const diff = Math.round((start(now) - start(d)) / 86400000);
  const hm = `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
  if (diff <= 0) return `今天 ${hm}`;
  if (diff === 1) return "昨天";
  return `${d.getMonth() + 1}/${d.getDate()}`;
}
