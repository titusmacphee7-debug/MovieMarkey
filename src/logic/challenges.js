// Movie challenges (NOD-442): the thinking behind them. No page code and nothing saved here.
//
// A challenge is a goal with a deadline, like "10 Horror movies in October", that you take
// on alone or with friends. Everyone's count comes from the movies they mark Watched
// between its first and last day, so there's nothing extra to tap: watch, mark, climb.
//
// A challenge (after validateChallenge) is:
//   { id, host, name, kind, target, goal, start, end, members: [{ person, status, progress, finishedAt }] }
//     kind     "any" | "genre" | "decade" | "series"
//     target   "" for any, a genre ("Horror"), a decade ("1980s") or a series id ("the-matrix")
//     start    first day, "2026-10-01" (days, not times: each person's own midnight)
//     end      last day, counted in full
//     members  everyone in it, the host too. status "invited" (hasn't answered) or "joined".
//              progress and finishedAt are what each person's own app last reported.
//
// If you do this: count a movie by when it CAME OUT instead of when you marked it Watched
// Then this happens: everyone who's seen a lot of movies "wins" on day one. Only watches
// during the challenge count, so the race starts level.
import { GENRES } from "../data/genres.js";
import { decadeOf } from "./catalog.js";
import { franchiseById, franchiseOf } from "./franchises.js";
import { isSafeId, text } from "./validate.js";

export const KINDS = { any: "Any movie", genre: "Genre", decade: "Decade", series: "Series" };
export const DECADES = ["1920s", "1930s", "1940s", "1950s", "1960s", "1970s", "1980s", "1990s", "2000s", "2010s", "2020s"];
export const MAX_GOAL = 100;      // the database refuses more (0013_challenges.sql)
export const MAX_DAYS = 366;      // a challenge lasts a year at most
export const BACKDATE_DAYS = 31;  // a challenge may start up to a month ago ("October" made on Oct 10)
export const MAX_FRIENDS = 20;
export const MAX_HOSTED = 50;     // challenges one person can host at once (the database checks too)
export const NAME_MAX = 60;
export const STATUSES = new Set(["invited", "joined"]);

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const pad = (n) => String(n).padStart(2, "0");
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ---- days ------------------------------------------------------------------------
// Days are "YYYY-MM-DD" in this device's time zone. Midnight to midnight, your own.
export const dayOf = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const parts = (day) => day.split("-").map(Number);
export const startOf = (day) => { const [y, m, d] = parts(day); return new Date(y, m - 1, d).getTime(); };
// The moment the day after it starts (so the last day counts in full, daylight saving and all).
export const endOf = (day) => { const [y, m, d] = parts(day); return new Date(y, m - 1, d + 1).getTime(); };
export const addDays = (day, n) => { const [y, m, d] = parts(day); return dayOf(new Date(y, m - 1, d + n).getTime()); };
export function validDay(day) {
  return typeof day === "string" && DAY_RE.test(day) && dayOf(startOf(day)) === day; // "2026-02-31" is refused
}
// Whole days from a to b ("2026-10-01" to "2026-10-31" is 30).
export const daysBetween = (a, b) => Math.round((startOf(b) - startOf(a)) / 86400000);

// ---- what counts ------------------------------------------------------------------
export function seriesName(id) {
  return franchiseById(id)?.name || "a series";
}
// Does this movie count towards the challenge?
export function counts(c, movieId, movie) {
  if (c.kind === "any") return true;
  if (c.kind === "series") return franchiseOf(movieId)?.id === c.target;
  if (!movie) return false; // an unknown movie has no genre or year to check
  if (c.kind === "genre") return (movie.genres || []).includes(c.target);
  if (c.kind === "decade") return Boolean(movie.year) && decadeOf(movie.year) === c.target;
  return false;
}

// One person's progress, worked out from their saved movies.
//   count       movies that count, watched between the first and last day
//   finishedAt  when the goal-th one was marked (ms), or null
//   ids         the movies that counted, oldest first
export function progressOf(c, entries, byId) {
  const from = startOf(c.start);
  const to = endOf(c.end);
  const hits = Object.entries(entries || {})
    .filter(([id, e]) => e?.s === "watched" && typeof e.at === "number" && e.at >= from && e.at < to && counts(c, id, byId?.get(id)))
    .map(([id, e]) => ({ id, at: e.at }))
    .sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
  return { count: Math.min(hits.length, MAX_GOAL), finishedAt: hits.length >= c.goal ? hits[c.goal - 1].at : null, ids: hits.map((h) => h.id) };
}

// "soon" (hasn't started), "on" (running) or "over" (last day has passed).
export function phaseOf(c, now = Date.now()) {
  if (now < startOf(c.start)) return "soon";
  if (now >= endOf(c.end)) return "over";
  return "on";
}
// Days left, counting today ("1 day left" on the last day).
export const daysLeft = (c, now = Date.now()) => Math.max(0, Math.ceil((endOf(c.end) - now) / 86400000));
export const daysToStart = (c, now = Date.now()) => Math.max(0, Math.ceil((startOf(c.start) - now) / 86400000));

// ---- the leaderboard --------------------------------------------------------------
// entriesOf(personId) gives that person's saved movies when this page can see them (you,
// and your friends), or null. For anyone else (a friend's friend in the same challenge)
// the number their own app reported is used instead.
//
// If you do this: always use the reported numbers, even for friends
// Then this happens: a friend who watched three movies last night but hasn't opened
// MovieMarkey since stays stuck on yesterday's count on your screen.
export function standings(c, { meId, entriesOf = () => null, byId } = {}) {
  const rows = c.members.map((m) => {
    const entries = m.status === "joined" ? entriesOf(m.person) : null;
    const p = entries ? progressOf(c, entries, byId) : { count: m.status === "joined" ? m.progress : 0, finishedAt: m.finishedAt };
    const done = m.status === "joined" && p.count >= c.goal;
    return { person: m.person, status: m.status, count: p.count, done, finishedAt: done ? p.finishedAt ?? Infinity : null, me: m.person === meId, host: m.person === c.host };
  });
  // Finished first beats finished later; then more movies; then by id so the order never jumps.
  const joined = rows.filter((r) => r.status === "joined").sort((a, b) =>
    (b.done - a.done) || (a.done && b.done ? a.finishedAt - b.finishedAt : 0) || b.count - a.count || (a.person < b.person ? -1 : 1));
  let rank = 0;
  joined.forEach((r, i) => {
    const prev = joined[i - 1];
    // Two people on the same count (neither finished) share a place.
    rank = prev && !r.done && !prev.done && prev.count === r.count ? rank : i + 1;
    r.rank = rank;
  });
  const invited = rows.filter((r) => r.status === "invited");
  // A winner needs someone to beat: the first to finish, out of two or more who joined.
  const winner = joined.length >= 2 && joined[0].done ? joined[0].person : null;
  return { joined, invited, winner, me: rows.find((r) => r.me) || null };
}

// For badges: how many challenges you've finished, and how many you won.
export function challengeStats(list, { meId, entriesOf, byId } = {}) {
  let done = 0;
  let won = 0;
  for (const c of list || []) {
    const s = standings(c, { meId, entriesOf, byId });
    if (s.me?.done) done += 1;
    if (s.winner && s.winner === meId) won += 1;
  }
  return { done, won };
}

// The challenges to show me, sorted into the page's sections.
//   invites  asked to join, hasn't ended
//   on       joined and running, the ones ending soonest first
//   soon     joined, starts later
//   over     joined and ended, newest first
export function sortChallenges(list, meId, now = Date.now()) {
  const out = { invites: [], on: [], soon: [], over: [] };
  for (const c of list || []) {
    const mine = c.members.find((m) => m.person === meId);
    if (!mine) continue; // left it (the live update hasn't caught up yet)
    const phase = phaseOf(c, now);
    if (mine.status === "invited") { if (phase !== "over") out.invites.push(c); continue; }
    out[phase].push(c);
  }
  out.on.sort((a, b) => endOf(a.end) - endOf(b.end) || (a.id < b.id ? -1 : 1));
  out.soon.sort((a, b) => startOf(a.start) - startOf(b.start) || (a.id < b.id ? -1 : 1));
  out.over.sort((a, b) => endOf(b.end) - endOf(a.end) || (a.id < b.id ? -1 : 1));
  out.invites.sort((a, b) => startOf(a.start) - startOf(b.start) || (a.id < b.id ? -1 : 1));
  return out;
}

// ---- words ------------------------------------------------------------------------
// "Watch 10 Horror movies", "Watch 5 movies from the 1980s", "Watch all 4 Matrix movies".
export function ruleText(c) {
  const g = c.goal;
  if (c.kind === "genre") return `Watch ${plural(g, `${c.target} movie`)}`;
  if (c.kind === "decade") return `Watch ${plural(g, "movie")} from the ${c.target}`;
  if (c.kind === "series") {
    const f = franchiseById(c.target);
    return f && g >= f.movies.length ? `Watch all ${g} movies in ${f.name}` : `Watch ${plural(g, "movie")} from ${seriesName(c.target)}`;
  }
  return `Watch ${plural(g, "movie")}`;
}

const MONTH = (day, opts = {}) => new Date(startOf(day)).toLocaleDateString("en-US", { month: "short", day: "numeric", ...opts });
// "in October", "in October 2027", or "Dec 12 – Jan 10".
export function windowText(c, now = Date.now()) {
  const [y, m] = parts(c.start);
  const lastOfMonth = dayOf(new Date(y, m, 0).getTime());
  const thisYear = new Date(now).getFullYear();
  if (c.start.endsWith("-01") && c.end === lastOfMonth) {
    return `in ${new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "long", ...(y !== thisYear ? { year: "numeric" } : {}) })}`;
  }
  const yearToo = parts(c.end)[0] !== thisYear ? { year: "numeric" } : {};
  return `${MONTH(c.start)} – ${MONTH(c.end, yearToo)}`;
}

// What a challenge is called: its own name, or one made from the rule.
//   "10 Horror movies in October", "5 1980s movies by Jan 10", "The Matrix by Feb 9"
export function titleOf(c, now = Date.now()) {
  if (c.name) return c.name;
  const what = c.kind === "genre" ? plural(c.goal, `${c.target} movie`)
    : c.kind === "decade" ? `${plural(c.goal, `${c.target} movie`)}`
    : c.kind === "series" ? seriesName(c.target)
    : plural(c.goal, "movie");
  const when = windowText(c, now);
  return when.startsWith("in ") ? `${what} ${when}` : `${what} by ${MONTH(c.end, parts(c.end)[0] !== new Date(now).getFullYear() ? { year: "numeric" } : {})}`;
}

// ---- before saving ----------------------------------------------------------------
// Returns "" when it's fine, or what's wrong in plain words.
//   friends  ids of my friends (only they can be invited)
export function checkChallenge({ kind, target = "", goal, start, end, invite = [], friends = [], name = "" }, now = Date.now()) {
  if (!Object.hasOwn(KINDS, kind)) return "Pick what kind of movies count.";
  if (kind === "genre" && !GENRES.includes(target)) return "Pick a genre.";
  if (kind === "decade" && !DECADES.includes(target)) return "Pick a decade.";
  if (kind === "series" && !franchiseById(target)) return "Pick a series.";
  if (!Number.isInteger(goal) || goal < 1) return "The goal needs to be at least 1 movie.";
  if (goal > MAX_GOAL) return `The goal can be ${MAX_GOAL} movies at most.`;
  if (kind === "series" && goal > franchiseById(target).movies.length) return `${seriesName(target)} only has ${franchiseById(target).movies.length} movies.`;
  if (!validDay(start) || !validDay(end)) return "Pick a first and last day.";
  const today = dayOf(now);
  if (end < start) return "The last day has to come after the first day.";
  if (end < today) return "That challenge would already be over. Pick a later last day.";
  if (daysBetween(today, start) < -BACKDATE_DAYS) return "A challenge can start up to a month ago, not further back.";
  if (daysBetween(today, start) > MAX_DAYS) return "That's more than a year away. Pick a closer first day.";
  if (daysBetween(start, end) + 1 > MAX_DAYS) return "A challenge can last a year at most.";
  if (String(name).length > NAME_MAX) return `Keep the name to ${NAME_MAX} letters.`;
  const list = [...new Set(invite)];
  if (list.length > MAX_FRIENDS) return `You can invite up to ${MAX_FRIENDS} friends.`;
  const mine = new Set(friends);
  if (!list.every((id) => mine.has(id))) return "You can only invite friends.";
  return "";
}

// ---- quick starts -----------------------------------------------------------------
// Ready-made challenges that fill the form in one tap. Worked out from today's date.
//   going  series you're partway through (logic/franchises.js allSeries().going)
export function quickStarts(now = Date.now(), { going = [] } = {}) {
  const today = dayOf(now);
  const y = new Date(now).getFullYear();
  const month = new Date(now).getMonth() + 1;
  const list = [];
  // One for the season, only when it's close: Horror from August to October, holiday
  // movies in November and December. (A challenge ten months away isn't much fun.)
  if (month >= 8 && month <= 10) {
    list.push({ key: "spooky", icon: "🎃", label: "Spooky season", name: "Spooky season", blurb: "10 Horror movies in October", kind: "genre", target: "Horror", goal: 10,
      start: `${y}-10-01`, end: `${y}-10-31` });
  } else if (month >= 11) {
    list.push({ key: "holiday", icon: "🎄", label: "Holiday season", name: "Holiday season", blurb: "6 Family movies in December", kind: "genre", target: "Family", goal: 6,
      start: `${y}-12-01`, end: `${y}-12-31` });
  }
  list.push(
    { key: "sprint", icon: "🏃", label: "30-day sprint", blurb: "15 movies in the next 30 days", kind: "any", target: "", goal: 15,
      start: today, end: addDays(today, 29) },
    { key: "decade", icon: "📼", label: "Decade dive", blurb: "5 movies from the 1980s this month", kind: "decade", target: "1980s", goal: 5,
      start: today, end: addDays(today, 29) },
    { key: "laughs", icon: "😂", label: "Laugh track", blurb: "8 comedies in 3 weeks", kind: "genre", target: "Comedy", goal: 8,
      start: today, end: addDays(today, 20) },
  );
  const s = going.find((x) => x && franchiseById(x.id) && x.total - x.seen >= 1);
  if (s) {
    const left = Math.min(MAX_GOAL, s.total - s.seen);
    list.push({ key: "series", icon: "🎞️", label: `Finish ${s.name}`, blurb: `${plural(left, "movie")} to go, in 2 months`, kind: "series", target: s.id, goal: left,
      start: today, end: addDays(today, 59) });
  }
  return list;
}

// What the "Make your own" form starts on.
export function blankForm(now = Date.now()) {
  const today = dayOf(now);
  return { kind: "genre", target: "Horror", goal: "5", start: today, end: addDays(today, 29), name: "", invite: [] };
}

// ---- reading what the database sent ----------------------------------------------
// Anything odd is dropped: a challenge can't be trusted just because it came back.
export function validateChallenge(raw, id) {
  if (!raw || typeof raw !== "object" || !isSafeId(id) || !isSafeId(raw.host) || !Object.hasOwn(KINDS, raw.kind)) return null;
  const goal = Number.isInteger(raw.goal) && raw.goal >= 1 && raw.goal <= MAX_GOAL ? raw.goal : null;
  if (!goal || !validDay(raw.start) || !validDay(raw.end) || raw.end < raw.start) return null;
  const target = raw.kind === "any" ? "" : text(raw.target, 60);
  if (raw.kind !== "any" && !target) return null;
  const seen = new Set();
  const members = (Array.isArray(raw.members) ? raw.members : []).slice(0, MAX_FRIENDS + 40)
    .filter((m) => m && isSafeId(m.person) && !seen.has(m.person) && seen.add(m.person))
    .map((m) => ({
      person: m.person,
      status: STATUSES.has(m.status) ? m.status : "invited",
      progress: Number.isInteger(m.progress) && m.progress >= 0 ? Math.min(m.progress, MAX_GOAL) : 0,
      finishedAt: typeof m.finishedAt === "number" && Number.isFinite(m.finishedAt) && m.finishedAt > 0 ? m.finishedAt : null,
    }));
  return { id, host: raw.host, name: text(raw.name, NAME_MAX).trim(), kind: raw.kind, target, goal, start: raw.start, end: raw.end, members };
}
