// Pure helpers for movie ids, search and genres. No page or database code here,
// so these can be tested on their own (see tests/).

export { GENRES } from "../data/genres.js";
import { GENRES } from "../data/genres.js";
import { validateMovie } from "./validate.js";

// "Spider-Man: Into the Spider-Verse", 2018 -> "spider-man-into-the-spider-verse-2018"
export function makeMovieId(title, year) {
  const slug = String(title)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return year ? `${slug}-${year}` : slug;
}

export function decadeOf(year) {
  return year ? `${Math.floor(year / 10) * 10}s` : "Unknown";
}

function norm(s) {
  return String(s || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

// Each movie's text, cleaned up once and remembered: searching ~10,000 movies on every
// key you type is quick when this work isn't redone each time.
//
// The text is remembered per movie OBJECT. A movie that changes arrives from the store
// as a new object (store.js builds one each time), so it gets fresh text by itself.
//
// If you do this: change a movie in place (movie.title = "New name")
// Then this happens: search keeps matching the old title, because this still holds the
// old text. Make a new object instead: { ...movie, title: "New name" }.
const texts = new WeakMap();
function textOf(m) {
  let t = texts.get(m);
  if (!t) {
    const title = norm(m.title);
    const director = norm(m.director);
    const cast = (m.cast || []).map(norm);
    t = { title, director, cast, hay: `${title} ${director} ${cast.join(" ")} ${norm(m.genres.join(" "))} ${m.year}` };
    texts.set(m, t);
  }
  return t;
}

// Does the text work for every movie ahead of time, so the first letter typed is quick too.
export function prepareSearch(movies) {
  for (const m of movies) textOf(m);
}

// Ranks movies for a search box. Title matches beat director or genre matches.
export function searchMovies(movies, query, limit = 40) {
  const q = norm(query).trim();
  if (!q) return [];
  const words = q.split(/\s+/);
  const scored = [];
  for (const m of movies) {
    const { title, director, cast, hay } = textOf(m);
    if (!words.every((w) => hay.includes(w))) continue;
    let score = 0;
    if (title === q) score += 100;
    else if (title.startsWith(q)) score += 60;
    else if (title.includes(q)) score += 40;
    if (director.includes(q)) score += 20;
    if (cast.some((c) => c.includes(q))) score += 20;
    scored.push({ m, score });
  }
  scored.sort((a, b) => b.score - a.score || b.m.year - a.m.year);
  return scored.slice(0, limit).map((s) => s.m);
}

// Cleans up movie info typed by a person or sent back by Claude, then runs it
// through the same checkpoint as shared data (logic/validate.js).
export function cleanMovie(raw) {
  const title = typeof raw?.title === "string" ? raw.title.trim() : "";
  if (!title) return null;
  const year = Number.parseInt(raw?.year, 10);
  const okYear = year >= 1880 && year <= 2100 ? year : null;
  const runtime = Number.parseInt(raw?.runtime, 10);
  const genres = (Array.isArray(raw?.genres) ? raw.genres : [])
    .map((g) => GENRES.find((x) => x.toLowerCase() === String(g).toLowerCase().trim()))
    .filter(Boolean);
  return validateMovie(
    { title, year: okYear, genres, director: typeof raw?.director === "string" ? raw.director : "", runtime: Number.isFinite(runtime) ? runtime : null },
    makeMovieId(title.slice(0, 120), okYear),
  );
}
