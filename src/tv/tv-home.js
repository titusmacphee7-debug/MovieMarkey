// The TV app's Home, worked out on the server (supabase/functions/tv) with the SAME logic as
// the website's Home (ui/derive.js + ui/views/home.js), so Markey picks the same movies on both.
// Pure: no database, no network. Tested in tests/tv.test.js.
//
// If you do this: change how the website picks movies (recommend.js, rows.js)
// Then this happens: the TV follows automatically after `npm run v2:tv` and a redeploy of `tv`.
import { computeTaste, tasteMatch } from "../logic/taste.js";
import { recommend, diversify } from "../logic/recommend.js";
import { isExcluded } from "../logic/exclude.js";
import { becauseRows, genreRows, bestReason } from "../logic/rows.js";
import { reasonText } from "../ui/dom.js";

const half = (x) => Math.round(x * 2) / 2;

// What the TV gets for one movie. Small on purpose: TVs have little memory.
function item(r, byId, nameOf) {
  const m = r.movie;
  const b = bestReason(r.reasons);
  return {
    id: m.id,
    title: m.title,
    year: m.year || null,
    runtime: m.runtime || null,
    genres: (m.genres || []).slice(0, 3),
    director: m.director || "",
    cast: (m.cast || []).slice(0, 4),
    score: half(r.score),
    why: b ? reasonText(b, (id) => byId.get(id)?.title || "a favourite", nameOf) : "",
  };
}

// catalog: every movie (built-in + added). me: your people doc. friends: [{ id, name, doc }] of
// accepted friends only. inbox: [{ id, from, movieId, at }] sent to you.
// Returns { hero, rows: [{ title, items }], rated, marked }.
export function tvHome({ catalog, me, friends = [], inbox = [] }) {
  const byId = new Map(catalog.map((m) => [m.id, m]));
  const entries = me?.entries || {};
  const settings = me?.settings || {};
  const taste = computeTaste(entries, byId);
  const names = new Map(friends.map((f) => [f.id, f.name || "A friend"]));
  const nameOf = (id) => names.get(id) || "A friend";
  const fr = friends.map((f) => ({ id: f.id, entries: f.doc?.entries || {}, match: tasteMatch(entries, f.doc?.entries || {}) }));
  const allowed = catalog.filter((m) => !isExcluded(m, settings));
  const box = inbox.filter((r) => !me?.seen?.[r.id] && byId.has(r.movieId) && entries[r.movieId]?.s !== "watched");
  const base = { myEntries: entries, friends: fr, movies: allowed, inbox: box, starter: me?.starter || null, hidden: me?.hidden || {} };

  const unwatched = recommend({ ...base, limit: 1e6 });
  const upNext = recommend({ ...base, from: "want", limit: 1e6 });
  const ready = taste.ratedCount >= 3;
  const recs = taste.ratedCount || me?.starter?.love?.length ? diversify(unwatched, 15) : unwatched.slice(0, 15);
  const it = (r) => item(r, byId, nameOf);

  const rows = [];
  const [top, ...rest] = recs;
  if (rest.length) rows.push({ title: "Top picks for you", items: rest.map(it) });
  if (upNext.length) rows.push({ title: "Up next from your list", items: upNext.slice(0, 30).map(it) });
  if (ready) {
    const used = new Set(recs.map((r) => r.movie.id));
    const loved = Object.entries(entries)
      .filter(([, e]) => e.s === "watched" && e.r)
      .map(([id, e]) => ({ movie: byId.get(id), rating: e.r, at: e.at }))
      .filter((x) => x.movie);
    for (const row of becauseRows({ loved, ranked: unwatched, used })) rows.push({ title: `Because you loved ${row.seed.title}`, items: row.items.map(it) });
    const friendsLoved = unwatched.filter((r) => !used.has(r.movie.id) && r.reasons.some((x) => x.type === "friend")).slice(0, 14);
    if (friendsLoved.length >= 4) {
      friendsLoved.forEach((r) => used.add(r.movie.id));
      rows.push({ title: "Your friends loved these", items: friendsLoved.map(it) });
    }
    for (const row of genreRows({ genres: taste.genres, avg: taste.avg, ranked: unwatched, used })) rows.push({ title: `Your top ${row.genre} picks`, items: row.items.map(it) });
  }
  return { hero: top ? it(top) : null, rows, rated: taste.ratedCount, marked: taste.wantCount };
}

// Mark it / Unmark from the TV. Returns the new entries, or null if nothing changes.
// Never touches a movie you've watched: its rating and review stay as they are.
export function markFromTv(entries, movieId, on, now = Date.now()) {
  const cur = entries?.[movieId];
  if (cur?.s === "watched") return null;
  if (on && cur?.s === "want") return null;
  if (!on && cur?.s !== "want") return null;
  const next = { ...(entries || {}) };
  if (on) next[movieId] = { s: "want", r: null, at: now };
  else delete next[movieId];
  return next;
}

// The 6-letter code the TV shows. No 0/O, 1/I/L: they're easy to mix up on a TV screen.
export const CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function makeCode(randomBytes) {
  return [...randomBytes.slice(0, 6)].map((b) => CODE_LETTERS[b % CODE_LETTERS.length]).join("");
}
export const cleanCode = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
