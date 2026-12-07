// The "For you" recommendation algorithm.
//
// For every movie you haven't watched it guesses the stars you'd give it:
//
//   guess = your average rating
//         + how much more (or less) you like its genres, director and decade   ("content")
//         + how much friends with similar taste liked it                        ("social")
//         + a bonus if a friend sent it to you
//
// Then it sorts by the guess and explains each pick ("Because you loved Heat").
import { decadeOf } from "./catalog.js";
import { rated, average } from "./taste.js";

// How much each signal counts. Change these to tune the recommendations.
export const WEIGHTS = {
  starterLove: 1.0,   // a genre you said you love counts like one movie rated 1 star above your average
  starterSkip: -1.5,  // a genre you said you skip counts like one movie rated 1.5 stars below
  starterEra: 0.8,    // same idea for "newer movies" or "classics"
  genre: 0.6,
  director: 0.8,
  decade: 0.3,
  social: 1.2,
  sentByFriend: 0.5,
  unknownFriend: 0.25, // weight for a friend whose taste match we can't work out yet
};

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

// "How much do I like X compared with my average?" for every genre/director/decade.
// Dividing by (count + 1) keeps one lucky movie from counting too much.
// "seed" holds the taste starter answers as pretend ratings: { key: amount }.
// They count like one rated movie each, so they fade as real ratings pile up.
function affinity(list, keysOf, myAvg, seed = {}) {
  const acc = new Map();
  for (const [key, amount] of Object.entries(seed)) acc.set(key, { sum: amount, count: 1 });
  for (const item of list) {
    for (const key of keysOf(item.movie)) {
      const a = acc.get(key) || { sum: 0, count: 0 };
      a.sum += item.rating - myAvg;
      a.count += 1;
      acc.set(key, a);
    }
  }
  const out = new Map();
  for (const [key, a] of acc) out.set(key, a.sum / (a.count + 1));
  return out;
}

// Turns the optional taste starter ({ love: [genres], skip: [genres], era }) into seeds.
export function starterSeeds(starter) {
  const genres = {};
  for (const g of starter?.love || []) genres[g] = WEIGHTS.starterLove;
  for (const g of starter?.skip || []) genres[g] = WEIGHTS.starterSkip;
  const decades = {};
  const eras = { new: ["2010s", "2020s"], classic: ["1940s", "1950s", "1960s", "1970s", "1980s"] }[starter?.era] || [];
  for (const d of eras) decades[d] = WEIGHTS.starterEra;
  return { genres, decades };
}

export function recommend({ myEntries, friends = [], movies, inbox = [], limit = 12, from = "unwatched", starter = null }) {
  const byId = new Map(movies.map((m) => [m.id, m]));
  const mine = rated(myEntries)
    .map((x) => ({ ...x, movie: byId.get(x.movieId) }))
    .filter((x) => x.movie);
  const myAvg = average(mine.map((x) => x.rating)) ?? 3;

  const seeds = starterSeeds(starter);
  const genreAff = affinity(mine, (m) => m.genres, myAvg, seeds.genres);
  const directorAff = affinity(mine, (m) => [m.director], myAvg);
  const decadeAff = affinity(mine, (m) => [decadeOf(m.year)], myAvg, seeds.decades);
  const loved = mine.filter((x) => x.rating >= 4).sort((a, b) => b.rating - a.rating);

  const friendData = friends.map((f) => {
    const fr = rated(f.entries);
    return {
      id: f.id,
      weight: f.match?.score != null ? (f.match.score / 100) ** 2 : WEIGHTS.unknownFriend,
      avg: average(fr.map((x) => x.rating)) ?? 3,
      ratings: new Map(fr.map((x) => [x.movieId, x.rating])),
    };
  });
  const sentBy = new Map();
  for (const r of inbox) if (!sentBy.has(r.movieId)) sentBy.set(r.movieId, r.from);

  const candidates = movies.filter((m) => {
    const s = myEntries?.[m.id]?.s;
    return from === "want" ? s === "want" : s !== "watched" && s !== "want";
  });

  const results = candidates.map((movie, index) => {
    const g = average(movie.genres.map((x) => genreAff.get(x) || 0)) || 0;
    const d = directorAff.get(movie.director) || 0;
    const dec = decadeAff.get(decadeOf(movie.year)) || 0;
    const content = WEIGHTS.genre * g + WEIGHTS.director * d + WEIGHTS.decade * dec;

    let num = 0;
    let den = 0;
    let fan = null; // the friend who liked it most, weighted by taste match
    for (const f of friendData) {
      const r = f.ratings.get(movie.id);
      if (r == null) continue;
      num += f.weight * (r - f.avg);
      den += f.weight;
      if (r >= 4 && (!fan || f.weight * r > fan.weight * fan.rating)) fan = { who: f.id, rating: r, weight: f.weight };
    }
    const social = den ? num / (den + 0.25) : 0;
    const sender = sentBy.get(movie.id);
    const score = clamp(myAvg + content + WEIGHTS.social * social + (sender ? WEIGHTS.sentByFriend : 0), 0.5, 5);

    return { movie, score, reasons: explain({ movie, loved, genreAff, sender, fan, starter }), index };
  });

  // Ties (for example a brand new user) keep catalog order, which starts with classics.
  results.sort((a, b) => b.score - a.score || a.index - b.index);
  return results.slice(0, limit).map(({ index, ...r }) => r);
}

// Up to two short reasons per pick, strongest first. The page turns them into words.
function explain({ movie, loved, genreAff, sender, fan, starter }) {
  const reasons = [];
  if (sender) reasons.push({ type: "sent", who: sender });
  const sameDirector = loved.find((x) => x.movie.director === movie.director && x.movie.id !== movie.id);
  if (sameDirector) reasons.push({ type: "director", movieId: sameDirector.movieId, director: movie.director });
  if (fan) reasons.push({ type: "friend", who: fan.who, rating: fan.rating });
  if (!sameDirector) {
    let best = null;
    for (const x of loved) {
      const overlap = x.movie.genres.filter((g) => movie.genres.includes(g)).length;
      if (overlap >= 2 && (!best || overlap > best.overlap)) best = { movieId: x.movieId, overlap };
    }
    if (best) reasons.push({ type: "similar", movieId: best.movieId });
  }
  if (!reasons.length) {
    const said = movie.genres.find((g) => starter?.love?.includes(g));
    if (said && loved.length < 3) reasons.push({ type: "starter", genre: said });
  }
  if (!reasons.length) {
    const top = [...movie.genres].sort((a, b) => (genreAff.get(b) || 0) - (genreAff.get(a) || 0))[0];
    if ((genreAff.get(top) || 0) > 0.1) reasons.push({ type: "genre", genre: top });
  }
  return reasons.slice(0, 2);
}
