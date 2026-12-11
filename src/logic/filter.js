// The Search tab's filters: several genres (any or all), actors and directors,
// decades, and your status. Pure functions, tested in tests/filter.test.js.
import { decadeOf, searchMovies } from "./catalog.js";
import { GEM_FROM, GEM_TO } from "./rows.js";

export const EMPTY_FILTERS = Object.freeze({ genres: [], genreMode: "any", people: [], decades: [], status: "all", extras: [] });
export const SORTS = { newest: "Newest", oldest: "Oldest", title: "Title", shortest: "Shortest", guess: "Markey's guess" };

// The two "extra" filters (the `extras` list holds their keys):
//   short   under 2 hours. A movie with no runtime on file is left out: we can't promise it.
//   gems    a hidden gem, by the SAME rule as Home's "Hidden gems" row (logic/rows.js):
//           less famous, places 3,000 to 6,500 of the catalog's order. `fame` is the map
//           of movie id -> place. Home adds "and Markey thinks you'd like it" on top;
//           here you sort by Markey's guess for that.
//
// If you do this: give this file its own numbers for what a gem is
// Then this happens: a movie is a "hidden gem" on Home but not in Search (or the other way
// round). So the numbers are imported from rows.js, never typed again here.
export const SHORT_UNDER_MIN = 120;
export const EXTRAS = { short: "Under 2 hours", gems: "Hidden gems" };
export const isShort = (m) => m.runtime > 0 && m.runtime < SHORT_UNDER_MIN;
export const isGem = (m, fame) => fame?.get(m.id) >= GEM_FROM && fame.get(m.id) < GEM_TO;

const lower = (s) => String(s || "").toLowerCase();

// Is this person in the movie, as cast or (one of the) directors?
export function hasPerson(movie, name) {
  const n = lower(name);
  return (movie.cast || []).some((c) => lower(c) === n) || lower(movie.director).split(/\s*(?:&|,| and )\s*/).includes(n)
    || lower(movie.director) === n;
}

export function activeCount(f) {
  return f.genres.length + f.people.length + f.decades.length + (f.status !== "all" ? 1 : 0) + (f.extras?.length || 0);
}

export function matches(movie, f, entries, fame) {
  if (f.genres.length) {
    const has = (g) => movie.genres.includes(g);
    if (f.genreMode === "all" ? !f.genres.every(has) : !f.genres.some(has)) return false;
  }
  if (f.people.length && !f.people.every((p) => hasPerson(movie, p))) return false;
  if (f.decades.length && !f.decades.includes(decadeOf(movie.year))) return false;
  if (f.extras?.includes("short") && !isShort(movie)) return false;
  if (f.extras?.includes("gems") && !isGem(movie, fame)) return false;
  const s = entries?.[movie.id]?.s;
  if (f.status === "unseen" && s === "watched") return false;
  if (f.status === "want" && s !== "want") return false;
  if (f.status === "watched" && s !== "watched") return false;
  return true;
}

// A title the way a shelf files it: "The Matrix" under M, "A Quiet Place" under Q.
//
// If you do this: sort by the title exactly as written (it used to)
// Then this happens: hundreds of movies pile up under T, just for starting with "The".
const sortTitles = new WeakMap();
function sortTitle(m) {
  let t = sortTitles.get(m);
  if (t === undefined) { t = String(m.title).replace(/^(the|an|a)\s+/i, ""); sortTitles.set(m, t); }
  return t;
}

// "1h 52m", "45m", or "" when the runtime isn't on file.
export function runtimeText(min) {
  if (!(min > 0)) return "";
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h}h${m ? ` ${m}m` : ""}` : `${m}m`;
}

// The closest name to what was typed in the Filters panel's name box: the exact name,
// else a name that starts with it, else one that has it inside. People with the most
// movies win ties (`people` is peopleIndex(), already in that order). Needs 3 letters.
export function closestPerson(people, typed) {
  const q = lower(typed).trim();
  if (q.length < 3) return null;
  return people.find((p) => lower(p.name) === q) || people.find((p) => lower(p.name).startsWith(q))
    || people.find((p) => lower(p.name).includes(q)) || null;
}

// Search text first (ranked by relevance), then filters, then sort.
// With search text, "relevance" order is kept unless another sort is picked.
export function filterMovies(movies, { q = "", filters = EMPTY_FILTERS, sort = "newest", entries = {}, guessFor = () => null, fame } = {}) {
  const text = q.trim();
  let list = text ? searchMovies(movies, text, 500) : movies.slice();
  list = list.filter((m) => matches(m, filters, entries, fame));
  if (text && sort === "relevance") return list;
  const by = {
    newest: (a, b) => (b.year || 0) - (a.year || 0) || a.title.localeCompare(b.title),
    oldest: (a, b) => (a.year || 9999) - (b.year || 9999) || a.title.localeCompare(b.title),
    title: (a, b) => sortTitle(a).localeCompare(sortTitle(b)),
    // No runtime on file goes last, not first.
    shortest: (a, b) => (a.runtime || 9999) - (b.runtime || 9999) || a.title.localeCompare(b.title),
    guess: (a, b) => (guessFor(b.id) ?? -1) - (guessFor(a.id) ?? -1) || (b.year || 0) - (a.year || 0),
  };
  return Object.hasOwn(by, sort) ? list.sort(by[sort]) : list;
}

// Every actor and director, most movies first: for the "actor or director" suggestions.
export function peopleIndex(movies) {
  const count = new Map();
  for (const m of movies) {
    for (const name of new Set([...(m.cast || []), m.director])) {
      if (name && name !== "Unknown") count.set(name, (count.get(name) || 0) + 1);
    }
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name, n]) => ({ name, n }));
}

// Decades that have at least one movie, newest first.
export function decadesIn(movies) {
  return [...new Set(movies.filter((m) => m.year).map((m) => decadeOf(m.year)))].sort().reverse();
}
