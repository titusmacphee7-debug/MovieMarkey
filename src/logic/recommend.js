// The "For you" recommendation algorithm.
//
// For every movie you haven't watched it guesses the stars you'd give it:
//
//   guess = your average rating
//         + how much more (or less) you like its genres, director, actors and decade   ("content")
//         + how much friends with similar taste liked it                                ("social")
//         + a bonus if a friend sent it to you
//
// Movies you marked "Not interested" count as mild dislikes, so similar ones sink.
// Then it sorts by the guess, explains each pick ("Because you like Keanu Reeves"),
// and diversify() keeps the top of the list from being one director or genre.
import { decadeOf } from "./catalog.js";
import { rated, average } from "./taste.js";

// How much each signal counts. Change these to tune the recommendations.
export const WEIGHTS = {
  starterLove: 1.0,     // a genre you said you love counts like one movie rated 1 star above your average
  starterSkip: -1.5,    // a genre you said you skip counts like one movie rated 1.5 stars below
  starterEra: 0.8,      // same idea for "newer movies" or "classics"
  genre: 0.6,
  director: 0.8,
  actor: 0.5,
  decade: 0.3,
  social: 1.2,
  sentByFriend: 0.5,
  notInterested: -1.0,  // a hidden movie counts like a rating 1 star below your average...
  notInterestedWeight: 0.5, // ...but only half as much as a real rating
  unknownFriend: 0.15,  // weight for a friend whose taste match we can't work out yet
  trustAfter: 5,        // shared ratings before a friend's match is half-trusted
};

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

// "How much do I like X compared with my average?" for every genre/director/actor/decade.
// Dividing by (count + 1) keeps one lucky movie from counting too much.
// "seed" holds the taste starter answers as pretend ratings: { key: amount }.
// Each item can carry a weight w (hidden movies count half).
function affinity(list, keysOf, myAvg, seed = {}) {
  const acc = new Map();
  for (const [key, amount] of Object.entries(seed)) acc.set(key, { sum: amount, count: 1 });
  for (const item of list) {
    const w = item.w ?? 1;
    for (const key of keysOf(item.movie)) {
      const a = acc.get(key) || { sum: 0, count: 0 };
      a.sum += w * (item.rating - myAvg);
      a.count += w;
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

// How much a friend's ratings count: closer taste AND more shared movies = more trust.
// 100% match from 20 shared movies -> 0.8. 100% from 3 -> 0.375. 60% from 3 -> 0.135.
export function friendWeight(match) {
  if (match?.score == null) return WEIGHTS.unknownFriend;
  const shared = match.shared ?? 0;
  return (match.score / 100) ** 2 * (shared / (shared + WEIGHTS.trustAfter));
}

export function recommend({ myEntries, friends = [], movies, inbox = [], limit = 12, from = "unwatched", starter = null, hidden = {} }) {
  const byId = new Map(movies.map((m) => [m.id, m]));
  const mine = rated(myEntries)
    .map((x) => ({ ...x, movie: byId.get(x.movieId) }))
    .filter((x) => x.movie);
  const myAvg = average(mine.map((x) => x.rating)) ?? 3;
  const dislikes = Object.keys(hidden || {})
    .map((id) => byId.get(id))
    .filter(Boolean)
    .map((movie) => ({ movie, rating: myAvg + WEIGHTS.notInterested, w: WEIGHTS.notInterestedWeight }));
  const signals = [...mine, ...dislikes];

  const seeds = starterSeeds(starter);
  const genreAff = affinity(signals, (m) => m.genres, myAvg, seeds.genres);
  const directorAff = affinity(signals, (m) => [m.director], myAvg);
  const actorAff = affinity(signals, (m) => m.cast || [], myAvg);
  const decadeAff = affinity(mine, (m) => [decadeOf(m.year)], myAvg, seeds.decades);
  const loved = mine.filter((x) => x.rating >= 4).sort((a, b) => b.rating - a.rating);

  const friendData = friends.map((f) => {
    const fr = rated(f.entries);
    return {
      id: f.id,
      weight: friendWeight(f.match),
      avg: average(fr.map((x) => x.rating)) ?? 3,
      ratings: new Map(fr.map((x) => [x.movieId, x.rating])),
    };
  });
  const sentBy = new Map();
  for (const r of inbox) if (!sentBy.has(r.movieId)) sentBy.set(r.movieId, r.from);

  const candidates = movies.filter((m) => {
    const s = myEntries?.[m.id]?.s;
    if (from === "want") return s === "want";
    return s !== "watched" && s !== "want" && !hidden?.[m.id];
  });

  const results = candidates.map((movie, index) => {
    const g = average(movie.genres.map((x) => genreAff.get(x) || 0)) || 0;
    const d = directorAff.get(movie.director) || 0;
    const known = (movie.cast || []).filter((c) => actorAff.has(c)).map((c) => actorAff.get(c));
    const a = average(known) || 0;
    const dec = decadeAff.get(decadeOf(movie.year)) || 0;
    const content = WEIGHTS.genre * g + WEIGHTS.director * d + WEIGHTS.actor * a + WEIGHTS.decade * dec;

    let num = 0;
    let den = 0;
    let fan = null; // the friend who liked it most, weighted by trust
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

// Picks `limit` from a ranked list, skipping ahead when the same director or main genre
// would repeat too much. Each repeat costs a little score, so a much better pick still wins.
export function diversify(ranked, limit, { director = 0.35, genre = 0.12 } = {}) {
  const pool = ranked.slice();
  const picked = [];
  const dirCount = new Map();
  const genreCount = new Map();
  while (picked.length < limit && pool.length) {
    let best = 0;
    let bestScore = -Infinity;
    for (let i = 0; i < Math.min(pool.length, 40); i++) {
      const m = pool[i].movie;
      const s = pool[i].score - director * (dirCount.get(m.director) || 0) - genre * (genreCount.get(m.genres[0]) || 0);
      if (s > bestScore) { bestScore = s; best = i; }
    }
    const [r] = pool.splice(best, 1);
    picked.push(r);
    dirCount.set(r.movie.director, (dirCount.get(r.movie.director) || 0) + 1);
    genreCount.set(r.movie.genres[0], (genreCount.get(r.movie.genres[0]) || 0) + 1);
  }
  return picked;
}

// Up to two short reasons per pick, strongest first. The page turns them into words.
function explain({ movie, loved, genreAff, sender, fan, starter }) {
  const reasons = [];
  if (sender) reasons.push({ type: "sent", who: sender });
  const sameDirector = loved.find((x) => x.movie.director === movie.director && x.movie.id !== movie.id);
  if (sameDirector) reasons.push({ type: "director", movieId: sameDirector.movieId, director: movie.director });
  if (!sameDirector) {
    // An actor who's in at least 2 movies you loved.
    const actor = (movie.cast || []).find((c) => loved.filter((x) => x.movie.id !== movie.id && (x.movie.cast || []).includes(c)).length >= 2);
    if (actor) reasons.push({ type: "actor", actor });
  }
  if (fan) reasons.push({ type: "friend", who: fan.who, rating: fan.rating });
  if (!reasons.length) {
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
