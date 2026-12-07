// Taste math: turns a person's ratings into a taste profile and compares two people.
// "entries" is one person's map of { movieId: { s: "watched" | "want", r: 0.5..5 | null, at } }.
import { decadeOf } from "./catalog.js";

export function rated(entries) {
  return Object.entries(entries || {})
    .filter(([, e]) => e && e.s === "watched" && typeof e.r === "number")
    .map(([movieId, e]) => ({ movieId, rating: e.r }));
}

export function average(nums) {
  return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
}

// Groups rated movies by a key (genre, decade, director) and ranks the groups.
// The score is a "shrunk" average: a group with one 5-star movie doesn't beat a
// group with ten 4.5-star movies. PRIOR = how many average-rated movies we pretend
// every group already has.
const PRIOR = 2;
function rankGroups(list, keysOf, overallAvg) {
  const groups = new Map();
  for (const item of list) {
    for (const key of keysOf(item)) {
      const g = groups.get(key) || { name: key, count: 0, sum: 0 };
      g.count += 1;
      g.sum += item.rating;
      groups.set(key, g);
    }
  }
  return [...groups.values()]
    .map((g) => ({
      name: g.name,
      count: g.count,
      avg: g.sum / g.count,
      score: (g.sum + PRIOR * overallAvg) / (g.count + PRIOR),
    }))
    .sort((a, b) => b.score - a.score || b.count - a.count);
}

export function criticStyle(avg, spread) {
  if (avg == null) return { label: "Just getting started", note: "Rate a few movies to see your style." };
  if (spread >= 1.3) return { label: "All or nothing", note: "You either love it or you don't." };
  if (avg >= 4) return { label: "Generous critic", note: "You find something to love in most movies." };
  if (avg <= 2.75) return { label: "Tough critic", note: "A high rating from you means something." };
  return { label: "Balanced critic", note: "You use the whole scale." };
}

export function computeTaste(entries, moviesById) {
  const all = Object.entries(entries || {});
  const watched = all.filter(([, e]) => e?.s === "watched").map(([id]) => id);
  const want = all.filter(([, e]) => e?.s === "want").map(([id]) => id);
  const list = rated(entries)
    .map((x) => ({ ...x, movie: moviesById.get(x.movieId) }))
    .filter((x) => x.movie);
  const ratings = list.map((x) => x.rating);
  const avg = average(ratings);
  const spread = ratings.length > 1
    ? Math.sqrt(average(ratings.map((r) => (r - avg) ** 2)))
    : 0;

  // Count of ratings per half star: index 0 = ½★ ... index 9 = 5★
  const histogram = Array(10).fill(0);
  for (const r of ratings) histogram[Math.round(r * 2) - 1] += 1;

  const base = avg ?? 3;
  const genres = rankGroups(list, (x) => x.movie.genres, base);
  const decades = rankGroups(list, (x) => [decadeOf(x.movie.year)], base);
  const directors = rankGroups(list, (x) => [x.movie.director], base).filter((d) => d.count >= 2);
  const minutes = watched.reduce((sum, id) => sum + (moviesById.get(id)?.runtime || 0), 0);
  const favourites = [...list].sort((a, b) => b.rating - a.rating).slice(0, 6).map((x) => ({ id: x.movieId, rating: x.rating }));

  return {
    watchedCount: watched.length,
    wantCount: want.length,
    ratedCount: ratings.length,
    avg,
    spread,
    histogram,
    style: criticStyle(avg, spread),
    genres,
    decades,
    directors,
    hours: Math.round(minutes / 60),
    favourites,
  };
}

// How close two people's taste is, from movies they've BOTH rated.
// Same stars on everything = 100%. Every star apart on average costs 25%.
// Fewer than 3 shared ratings isn't enough to judge, so score is null.
export function tasteMatch(entriesA, entriesB) {
  const a = new Map(rated(entriesA).map((x) => [x.movieId, x.rating]));
  const shared = rated(entriesB).filter((x) => a.has(x.movieId));
  if (shared.length < 3) return { score: null, shared: shared.length };
  const gap = average(shared.map((x) => Math.abs(x.rating - a.get(x.movieId))));
  const score = Math.max(0, Math.min(100, Math.round(100 - gap * 25)));
  return { score, shared: shared.length };
}
