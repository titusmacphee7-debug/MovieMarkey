// The group movie picker (NOD-394): you and one or more friends, and the movies that suit
// all of you. Math only, no AI. Pure functions, tested in tests/group-pick.test.js.
//
//   1. Movies more than one of you has Marked, most marks first ("3 of you marked this").
//   2. Movies none of you have seen, ranked so nobody hates it.
//
// For every movie nobody in the group has watched, it asks recommend() for each person's
// guess (the same stars For You shows), using only that person's own ratings. Then:
//
//   group score = WORST share x the lowest guess + the rest x the average guess
//
// If you do this: rank by the average guess alone (set WORST to 0)
// Then this happens: a horror movie that you'd give 5 stars and your friend 1 star scores
// 3, the same as a movie you'd both give 3. The picker starts choosing movies one of you
// hates. The lowest guess counting most is what keeps the night fair.
//
// It stores nothing and sends nothing: it reads the Marked and Watched lists friends can
// already see. Reviews are never read, so the no-spoilers rule can't be broken here.
import { recommend, diversify } from "./recommend.js";

export const GROUP = {
  worst: 0.6,     // how much the lowest guess counts (the rest is the average)
  oneMarked: 0.25, // a little lift for a movie one of you has already Marked
  maxFriends: 6,  // friends you can pick at once (plus you)
};

// people: [{ id, entries, starter?, hidden? }], you first. movies: the catalog to pick from.
// hidden: your "Not interested" movies, never picked.
export function groupPick({ people, movies, hidden = {}, limit = 12 }) {
  const empty = { marked: [], fresh: [] };
  if (!people || people.length < 2) return empty;

  // Movies nobody here has watched (and you haven't said no to), and who Marked each one.
  const pool = new Set();
  const markedBy = new Map();
  for (const m of movies) {
    if (hidden?.[m.id]) continue;
    if (people.some((p) => p.entries?.[m.id]?.s === "watched")) continue;
    pool.add(m.id);
    const who = people.filter((p) => p.entries?.[m.id]?.s === "want").map((p) => p.id);
    if (who.length) markedBy.set(m.id, who);
  }
  if (!pool.size) return empty;

  // Each person's guess for every movie in the pool.
  const guesses = people.map((p) => new Map(
    recommend({ myEntries: p.entries || {}, movies, limit: pool.size, starter: p.starter || null, hidden: p.hidden || {}, pool })
      .map((r) => [r.movie.id, r.score]),
  ));

  const scored = [];
  for (const [i, m] of movies.entries()) {
    if (!pool.has(m.id)) continue;
    const each = people.map((p, k) => ({ id: p.id, score: guesses[k].get(m.id) ?? 0 }));
    const low = each.reduce((a, b) => (b.score < a.score ? b : a));
    const avg = each.reduce((a, b) => a + b.score, 0) / each.length;
    const fair = GROUP.worst * low.score + (1 - GROUP.worst) * avg;
    const marks = markedBy.get(m.id) || [];
    scored.push({ movie: m, guesses: each, low, fair, markedBy: marks, index: i });
  }

  const n = people.length;
  const marked = scored
    .filter((r) => r.markedBy.length >= 2)
    .sort((a, b) => b.markedBy.length - a.markedBy.length || b.fair - a.fair || a.index - b.index)
    .slice(0, limit)
    .map((r) => done(r, { type: "marked", count: r.markedBy.length, of: n, who: r.markedBy }));

  const ranked = scored
    .filter((r) => r.markedBy.length < 2)
    .map((r) => ({ ...r, rank: r.fair + (r.markedBy.length ? GROUP.oneMarked : 0) }))
    .sort((a, b) => b.rank - a.rank || a.index - b.index);
  const fresh = diversify(ranked, limit).map((r) => done(r, r.markedBy.length
    ? { type: "theirs", who: r.markedBy[0], mine: r.markedBy[0] === people[0].id }
    : { type: "floor", stars: Math.floor(r.low.score * 2) / 2 }));

  return { marked, fresh };
}

const done = (r, reason) => ({ movie: r.movie, guesses: r.guesses, low: r.low, fair: r.fair, markedBy: r.markedBy, reason });

// The reason in words. nameOf turns an id into a name ("You" for you).
export function groupReason(reason, nameOf) {
  if (reason.type === "marked") {
    if (reason.count === reason.of) return reason.of === 2 ? "You both marked this" : `All ${reason.of} of you marked this`;
    return `${reason.count} of you marked this`;
  }
  if (reason.type === "theirs") return reason.mine ? "On your Marked list" : `On ${nameOf(reason.who)}'s Marked list`;
  return reason.stars >= 0.5 ? `Everyone's guess is ${reason.stars} stars or more` : "The fairest pick left";
}
