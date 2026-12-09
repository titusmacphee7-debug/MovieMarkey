// The extra rows on Home, like a streaming site:
//   "Because you loved Se7en"     movies close to one you rated highly
//   "Your top Thriller picks"     your best-guess movies in a genre you rate high
// Pure functions: they only read the ranked list from recommend.js. Tested in tests/rows.test.js.
//
// If you do this: let every row pick freely
// Then this happens: the same few movies show up in three rows at once. So each row skips
// movies already shown higher on the page (the `used` set).
import { decadeOf } from "./catalog.js";

// How alike two movies are. Same director counts most, then shared actors, then genres.
//   Same director                      +3.5
//   Each shared main actor             +1.5 (up to 3)
//   Genre overlap (shared / all)       up to +2.5
//   Same decade                        +0.5
export function similarity(a, b) {
  if (!a || !b || a.id === b.id) return 0;
  let s = 0;
  if (a.director && a.director === b.director) s += 3.5;
  const castB = new Set(b.cast || []);
  s += Math.min(3, (a.cast || []).filter((c) => castB.has(c)).length * 1.5);
  const ga = new Set(a.genres || []);
  const shared = (b.genres || []).filter((g) => ga.has(g)).length;
  const union = new Set([...(a.genres || []), ...(b.genres || [])]).size;
  if (union) s += (shared / union) * 2.5;
  if (a.year && b.year && decadeOf(a.year) === decadeOf(b.year)) s += 0.5;
  return s;
}

const SIMILAR_ENOUGH = 2.5; // genre overlap alone (max 2.5) only passes when the genres match exactly
const LOOK_AT = 800;        // only the best-guess movies are considered, so rows stay good picks

// loved: [{ movie, rating, at }] you rated. ranked: recommend()'s list, best guess first.
// Returns [{ seed, items: [{ movie, score, reasons }] }], best seeds first.
export function becauseRows({ loved, ranked, used = new Set(), rows = 3, per = 14, min = 5 }) {
  const seeds = loved
    .filter((x) => x.rating >= 4)
    .sort((a, b) => b.rating - a.rating || (b.at || 0) - (a.at || 0));
  const pool = ranked.slice(0, LOOK_AT);
  const out = [];
  for (const seed of seeds) {
    if (out.length >= rows) break;
    const items = pool
      .filter((r) => !used.has(r.movie.id))
      .map((r) => ({ r, sim: similarity(seed.movie, r.movie) }))
      .filter((x) => x.sim >= SIMILAR_ENOUGH)
      .sort((a, b) => b.sim * 0.6 + b.r.score - (a.sim * 0.6 + a.r.score))
      .slice(0, per)
      .map((x) => x.r);
    if (items.length < min) continue;
    items.forEach((r) => used.add(r.movie.id));
    out.push({ seed: seed.movie, items });
  }
  return out;
}

// genres: computeTaste().genres (best first). Only genres you rate above your average count:
// taste.js gives each genre a score (above 0 = you like it more than usual); without one,
// the genre's average rating is compared with yours.
export function genreRows({ genres, avg, ranked, used = new Set(), rows = 2, per = 14, min = 5 }) {
  const out = [];
  for (const g of genres) {
    if (out.length >= rows) break;
    const liked = g.score != null ? g.score > 0 : avg == null || (g.avg ?? 0) >= avg;
    if (!liked) continue;
    const items = ranked.filter((r) => !used.has(r.movie.id) && r.movie.genres.includes(g.name)).slice(0, per);
    if (items.length < min) continue;
    items.forEach((r) => used.add(r.movie.id));
    out.push({ genre: g.name, items });
  }
  return out;
}

// The pick's reason to show, most personal first: a friend sent it, a friend loved it,
// same director, same actor, like a movie you loved, then genre.
const PRIORITY = ["sent", "friend", "director", "actor", "similar", "genre", "starter"];
export function bestReason(reasons = []) {
  return [...reasons].sort((a, b) => PRIORITY.indexOf(a.type) - PRIORITY.indexOf(b.type))[0] || null;
}
