// What the sidebar section knows about mcc, with no Herdr or GPUI in it, so the
// tests can load it in plain Node. Ported from the Herdr TUI plugin's panel.js.

// Numbers older than this are stale: their row shows them faded, with their age
// (staleAge) beside the name.
export const STALE = 3600000;

const clean = (text) => String(text ?? "").replace(/[\x00-\x1f\x7f-\x9f\u200b-\u200f\u2028\u2029\ufeff]+/g, " ").trim();
const usageWindow = (w) => (w && typeof w.percent === "number" ? { percent: w.percent, resetsAt: w.resets_at ?? null } : null);
const usd = (v) => (Number.isFinite(v) ? v : null);

// `mcc usage --json-v2` → one row per profile. Devin (`provider: "devin"`) has a
// daily window instead of a 5-hour one, and an overage balance. An API-key profile
// (`auth: "api_key"`) has no window at all, but its estimated spend this month on
// this machine and the budget set for it; each is left out when unknown.
export function parse(stdout) {
  const doc = JSON.parse(stdout);
  if (doc?.schema !== 2 || !Array.isArray(doc.profiles)) throw new Error(`unexpected mcc output (schema ${doc?.schema ?? "?"}); update mcc`);
  return doc.profiles.map((p) => ({
    name: clean(p.name),
    isDefault: Boolean(p.is_default),
    status: p.usage?.status ?? "unavailable",
    reason: p.usage?.reason ?? null,
    five: usageWindow(p.usage?.five_hour),
    week: usageWindow(p.usage?.weekly),
    updatedAt: p.usage?.updated_at ?? null,
    loginWarning: Boolean(p.login_warning),
    loginExpiresAt: p.login_expires_at ?? null,
    provider: p.provider === "devin" ? "devin" : "claude",
    day: usageWindow(p.usage?.daily),
    overage: usd(p.usage?.overage_usd),
    apiKey: p.auth === "api_key",
    cost: usd(p.usage?.est_cost_usd),
    budget: usd(p.usage?.budget_usd),
  }));
}

// The order `mcc usage` shows by default: accounts with a weekly window by their
// weekly use, least first; then those without one; then API-key profiles. Ties keep
// mcc's order.
export function ordered(profiles) {
  const rank = (p) => (p.apiKey ? 2 : p.week ? 0 : 1);
  return profiles
    .map((p, i) => [p, i])
    .sort(([a, i], [b, j]) => rank(a) - rank(b) || (rank(a) === 0 ? a.week.percent - b.week.percent : 0) || i - j)
    .map(([p]) => p);
}

// The window a row shows first: the 5-hour one, or Devin's daily one.
export const firstWindow = (p) => (p.provider === "devin" ? ["1d", p.day] : ["5h", p.five]);

// An API-key profile has no Claude login: mcc gives it the status a profile without
// one has only so older readers still understand it. Nothing is wrong with it.
export const hasIssue = (p) => !p.apiKey && p.status !== "ok";
// What a refresh found wrong, by account name.
export const liveIssues = (live) => Object.fromEntries(live.filter(hasIssue).map((p) => [p.name, p.reason]));

export const dollars = (v) => `$${v.toFixed(2)}`;
// An API-key profile's spend against its budget, in percent, when it has both.
export const spendPercent = (p) => (p.cost != null && p.budget > 0 ? (p.cost / p.budget) * 100 : null);
// Its spend, short: $4.60 of $50.00 (9%!), $4.60, or "no cost yet".
export function spendText(p) {
  if (p.reason === "disabled") return reasonText(p.reason);
  if (p.cost == null) return "no cost yet";
  const pct = spendPercent(p);
  if (pct == null) return dollars(p.cost);
  const r = Math.round(pct);
  return `${dollars(p.cost)} of ${dollars(p.budget)} (${r}%${flag(r)})`;
}
// The row's form, without the budget (the tooltip has it), so the percent and its
// !/!! fit the row's box and the warning isn't colour alone: $4.60 (9%), $48.50 (97%!!).
export function spendShort(p) {
  const pct = spendPercent(p);
  if (pct == null || p.reason === "disabled") return spendText(p);
  const r = Math.round(pct);
  return `${dollars(p.cost)} (${r}%${flag(r)})`;
}

// The first line of mcc's stderr that isn't its --all risk notice.
export const firstError = (stderr) => (stderr || "").split("\n").map((l) => l.trim()).find((l) => l && !l.startsWith("⚠")) ?? "";

const REASONS = {
  not_logged_in: "not logged in", token_expired: "login expired", unauthorized: "login rejected", rate_limited: "rate limited",
  network: "network error", http_error: "server error", parse_error: "bad response", disabled: "usage off (MCC_NO_USAGE)", no_data: "no usage cached",
};
const NEEDS_LOGIN = new Set(["not_logged_in", "token_expired", "unauthorized"]);
export const reasonText = (r) => REASONS[r] ?? (r ? String(r).replace(/_/g, " ") : "unavailable");
// Devin keeps its own login, which mcc never touches: its CLI signs in again.
export const loginCommand = (p) => (p.provider === "devin" ? "devin auth login" : `mcc login ${p.isDefault ? "default" : p.name}`);

// Time until `iso`: 42m, 3h05, 5d3h.
export function until(iso, now = Date.now()) {
  if (!iso) return "";
  const s = (Date.parse(iso) - now) / 1000;
  if (!Number.isFinite(s)) return "";
  if (s <= 0) return "now";
  const m = Math.ceil(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h${String(m % 60).padStart(2, "0")}`;
  return `${Math.floor(h / 24)}d${h % 24}h`;
}

export function ago(iso, now = Date.now()) {
  const s = Math.max(0, (now - Date.parse(iso)) / 1000);
  if (!Number.isFinite(s)) return "";
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

// mcc's thresholds: `!` at 80% or more, `!!` at 95% or more.
export const flag = (pct) => (pct >= 95 ? "!!" : pct >= 80 ? "!" : "");
export const level = (pct) => (pct >= 95 ? "high" : pct >= 80 ? "warn" : "ok");

export const isStale = (p, now = Date.now()) => Boolean(p.updatedAt) && now - Date.parse(p.updatedAt) > STALE;

// How old stale numbers are, short: 3h, 2d. Empty when they aren't stale.
export function staleAge(p, now = Date.now()) {
  if (!isStale(p, now)) return "";
  const h = Math.floor((now - Date.parse(p.updatedAt)) / 3600000);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

// The account can't be read at all: no numbers to show, only why. An API-key
// profile always has its spend to show.
export const unreadable = (p) => !p.apiKey && p.status !== "ok" && !firstWindow(p)[1] && !p.week;

// The account gets a ⚠: the last live refresh failed for it, it can't be read, or its
// login ends soon. Never an API-key profile for a missing login: it has none.
export const hasProblem = (p, issue) => (!p.apiKey && (Boolean(issue) || p.status !== "ok")) || Boolean(p.loginWarning);

// Lines under the rows: why an account couldn't be read, and what to run.
// `issues` holds the reasons the last live refresh gave, by account name.
export function notices(profiles, issues = {}, now = Date.now()) {
  const out = [];
  for (const p of profiles) {
    const reason = p.apiKey ? null : issues[p.name] ?? (hasIssue(p) ? p.reason : null);
    if (reason) out.push({ name: p.name, text: `${p.name}: ${reasonText(reason)}${NEEDS_LOGIN.has(reason) ? ` · ${loginCommand(p)}` : ""}` });
    else if (p.loginWarning) {
      const left = until(p.loginExpiresAt, now);
      const ends = left === "now" ? "login ended" : left ? `login ends in ${left}` : "login ends soon";
      out.push({ name: p.name, text: `${p.name}: ${ends} · ${loginCommand(p)}` });
    }
    // As mcc does, only a balance above zero.
    if (p.overage > 0) out.push({ name: p.name, text: `${p.name}: overage balance ${dollars(p.overage)}` });
  }
  return out;
}

// What a row's tooltip says: each window's percent and reset, and how old the numbers are.
export function details(p, issue, now = Date.now()) {
  const part = (label, w) => {
    if (!w) return `${label}: —`;
    const pct = Math.round(w.percent), left = until(w.resetsAt, now);
    return `${label}: ${pct}%${flag(pct)}${left ? `, resets in ${left}` : ""}`;
  };
  const lines = [`${p.name}${p.isDefault ? " (default)" : p.apiKey ? " (API key)" : ""}`];
  if (p.apiKey) {
    const pct = spendPercent(p), r = pct == null ? null : Math.round(pct);
    const share = r == null ? "" : ` (${r}%${flag(r)})`;
    lines.push(p.cost == null ? spendText(p) : `Est. ${dollars(p.cost)} this month${p.budget != null ? ` of ${dollars(p.budget)} budget${share}` : ""}`);
  }
  else if (unreadable(p)) lines.push(reasonText(issue ?? p.reason));
  else lines.push(part(p.provider === "devin" ? "Day" : "5 hours", firstWindow(p)[1]), part("Week", p.week));
  if (p.updatedAt) lines.push(`Updated ${ago(p.updatedAt, now)}`);
  if (issue && !unreadable(p) && !p.apiKey) lines.push(`Last refresh: ${reasonText(issue)}`);
  return lines.join("\n");
}

// The newest time any account's numbers were updated, as "updated 4m ago".
export function updatedLabel(profiles, lastLive, now = Date.now()) {
  if (lastLive && now - lastLive < 60000) return "updated just now";
  const times = profiles.map((p) => Date.parse(p.updatedAt ?? "")).filter(Number.isFinite);
  return times.length ? `updated ${ago(new Date(Math.max(...times)).toISOString(), now)}` : "";
}

// The block's height in px (at zoom 1). The section draws a header, then, when its
// values show, the machine's stats line (with `stats`), a column-label line, one line
// per account (or one for loading / empty), the notice lines and some room at the
// bottom. On the rail it draws only the eye button and, when its values show, three
// stats lines (with `stats`) and one line per account, with railPad above and below.
export const SIZES = { header: 41, stats: 20, labels: 20, row: 24, notice: 18, bottom: 10, railPad: 8, railStat: 20 };
export function blockHeight({ hidden, rows, notices: lines = 0, rail = false, stats = false }) {
  if (rail) return 2 * SIZES.railPad + SIZES.row + (hidden ? 0 : rows * SIZES.row + (stats ? 3 * SIZES.railStat : 0));
  if (hidden) return SIZES.header;
  return SIZES.header + (stats ? SIZES.stats : 0) + SIZES.labels + Math.max(1, rows) * SIZES.row + lines * SIZES.notice + SIZES.bottom;
}

// ── Row layout ──────────────────────────────────────────────────────────────

// Each window's cell, in px: an optional bar, the percent with mcc's !/!!, and an
// optional time until it resets. `name` is the least the account's name keeps;
// `pad` the list's and the row's padding, both sides.
export const CELL = { bar: 22, pct: 36, reset: 34, gap: 4, between: 8, name: 44, rowGap: 6, pad: 32 };
// One cell's width: `bars` adds the bar, `reset` the countdown.
export const cellWidth = (bars, reset) => (bars ? CELL.bar + CELL.gap : 0) + CELL.pct + (reset ? CELL.gap + CELL.reset : 0);
// Both cells and the gap between them, as a row lays them out.
export const cellsWidth = (l) => cellWidth(l.bars, l.reset) + CELL.between + cellWidth(l.bars, l.resetWeek);

// How a row is laid out in a section `width` px wide, as the terminal panel narrows
// its rows: the widest that fits, dropping the bars, then the 5-hour countdown, then
// the weekly one. So a narrow sidebar still shows when the week resets, and the
// narrowest rows are the name and the two percents. The column labels sit on a line
// of their own here and take no room from the rows, so they stay.
export function cellLayout(width) {
  const room = width - CELL.pad - CELL.name - CELL.rowGap;
  for (const l of [
    { bars: true, reset: true, resetWeek: true },
    { bars: false, reset: true, resetWeek: true },
    { bars: false, reset: false, resetWeek: true },
  ]) if (cellsWidth(l) <= room) return l;
  return { bars: false, reset: false, resetWeek: false };
}

// ── Claude Code's status ────────────────────────────────────────────────────

// Claude Code's own status: its component on status.claude.com, read again once the
// last answer is STATUS_POLL old, and given up on after STATUS_TIMEOUT. As in the
// terminal panel.
export const STATUS_URL = "https://status.claude.com/api/v2/components.json";
export const STATUS_COMPONENT = "claude code";
export const STATUS_POLL = 60000;
export const STATUS_TIMEOUT = 10000;
// A glyph of its own for each kind of state, so it reads without colour too; `tone`
// names the theme colour.
export const STATUS = {
  operational: { mark: "●", word: "Operational", tone: "ok" },
  degraded_performance: { mark: "▲", word: "Degraded", tone: "warn" },
  partial_outage: { mark: "✕", word: "Partial outage", tone: "error" },
  major_outage: { mark: "✕", word: "Outage", tone: "error" },
  under_maintenance: { mark: "◆", word: "Maintenance", tone: "accent" },
  unknown: { mark: "?", word: "Status unknown", tone: "dim" },
};

// The Claude Code component's state in a components.json answer: a STATUS key, or
// "unknown" when there's no such component or it names a state STATUS doesn't list.
export function statusState(json) {
  const list = json?.components;
  const c = Array.isArray(list) ? list.find((x) => typeof x?.name === "string" && x.name.trim().toLowerCase() === STATUS_COMPONENT) : null;
  return typeof c?.status === "string" && Object.hasOwn(STATUS, c.status) ? c.status : "unknown";
}

// Whether the status is due a read at `now`: none yet, or STATUS_POLL old.
export const statusDue = (status, now) => !status || now - status.at >= STATUS_POLL;

// The ways to say a status, longest first: it names Claude Code where there's room.
export const statusTexts = (s) => [`${s.mark} Claude Code ${s.word.toLowerCase()}`, `${s.mark} ${s.word}`, s.mark];
// About how wide a character of the header's 11.5 px text is, in px.
export const STATUS_CHAR = 6.4;
// The longest way to say `state` that fits `room` px; the mark alone at the least.
export function statusText(state, room) {
  const texts = statusTexts(STATUS[state] ?? STATUS.unknown);
  return texts.find((t) => [...t].length * STATUS_CHAR <= room) ?? texts.at(-1);
}
