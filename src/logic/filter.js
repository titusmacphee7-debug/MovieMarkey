// The Search tab's filters: several genres (any or all), actors and directors,
// decades, and your status. Pure functions, tested in tests/filter.test.js.
import { decadeOf, searchMovies } from "./catalog.js";

export const EMPTY_FILTERS = Object.freeze({ genres: [], genreMode: "any", people: [], decades: [], status: "all" });
export const SORTS = { newest: "Newest", oldest: "Oldest", title: "Title", guess: "Markey's guess" };

const lower = (s) => String(s || "").toLowerCase();

// Is this person in the movie, as cast or (one of the) directors?
export function hasPerson(movie, name) {
  const n = lower(name);
  return (movie.cast || []).some((c) => lower(c) === n) || lower(movie.director).split(/\s*(?:&|,| and )\s*/).includes(n)
    || lower(movie.director) === n;
}

export function activeCount(f) {
  return f.genres.length + f.people.length + f.decades.length + (f.status !== "all" ? 1 : 0);
}

export function matches(movie, f, entries) {
  if (f.genres.length) {
    const has = (g) => movie.genres.includes(g);
    if (f.genreMode === "all" ? !f.genres.every(has) : !f.genres.some(has)) return false;
  }
  if (f.people.length && !f.people.every((p) => hasPerson(movie, p))) return false;
  if (f.decades.length && !f.decades.includes(decadeOf(movie.year))) return false;
  const s = entries?.[movie.id]?.s;
  if (f.status === "unseen" && s === "watched") return false;
  if (f.status === "want" && s !== "want") return false;
  if (f.status === "watched" && s !== "watched") return false;
  return true;
}

// Search text first (ranked by relevance), then filters, then sort.
// With search text, "relevance" order is kept unless another sort is picked.
export function filterMovies(movies, { q = "", filters = EMPTY_FILTERS, sort = "newest", entries = {}, guessFor = () => null } = {}) {
  const text = q.trim();
  let list = text ? searchMovies(movies, text, 500) : movies.slice();
  list = list.filter((m) => matches(m, filters, entries));
  if (text && sort === "relevance") return list;
  const by = {
    newest: (a, b) => (b.year || 0) - (a.year || 0) || a.title.localeCompare(b.title),
    oldest: (a, b) => (a.year || 9999) - (b.year || 9999) || a.title.localeCompare(b.title),
    title: (a, b) => a.title.localeCompare(b.title),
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
