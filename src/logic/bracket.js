// The watchlist bracket: 4, 8 or 16 movies from your Marked list face off two at a time
// until one is left. Math only, no AI, and nothing is saved: the bracket lives on the
// screen and is gone when you close it.
// Pure functions, tested in tests/bracket.test.js. The screen is ui/views/bracket.js.
//
// A bracket is three plain things:
//   size   4, 8 or 16
//   slots  the movie ids in bracket order: slots[0] plays slots[1], slots[2] plays slots[3]...
//   picks  the winners you've chosen so far, in the order the matches are played
// Everything else (who plays next, the champion) is worked out from those, so Undo is
// just "forget the last pick".
//
// If you do this: keep "the current match" as its own saved value next to picks
// Then this happens: the two can disagree after an Undo, and the screen shows a match
// between movies that already lost.
import { fitsTime } from "./tonight.js";

export const SIZES = [4, 8, 16];

// Which sizes a list of this many movies can fill.
export const sizesFor = (count) => SIZES.filter((s) => s <= count);
// The size to start on: the biggest that fits, but 8 rather than 16 (15 matches is a lot
// to ask before you've seen how it plays).
export function bestSize(count) {
  const ok = sizesFor(count);
  return ok.includes(8) ? 8 : ok[ok.length - 1] || 0;
}

// The movies allowed in: Marked ones you haven't watched or hidden, that fit the time.
//   marked  your Marked list, ranked best first: [{ movie, score }]
export function eligible({ marked = [], time = "any", entries = {}, hidden = {} }) {
  const seen = new Set();
  return marked.filter((r) => {
    if (!r?.movie?.id || seen.has(r.movie.id)) return false;
    seen.add(r.movie.id);
    return entries?.[r.movie.id]?.s !== "watched" && !hidden?.[r.movie.id] && fitsTime(r.movie, time);
  });
}

// Where each seed sits so the best two can only meet in the final, the best four only in
// the semi-finals, and so on. For 8: [1, 8, 4, 5, 2, 7, 3, 6] (1 plays 8, 4 plays 5...).
export function seedOrder(size) {
  let order = [1];
  while (order.length < size) {
    const n = order.length * 2;
    order = order.flatMap((s) => [s, n + 1 - s]);
  }
  return order;
}

function shuffled(list, rand) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rand() * (i + 1)));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Fills the bracket.
//   pool  eligible(): ranked best first
//   mode  "best": Markey's top guesses, seeded so the favourites meet late
//         "luck": any of them, drawn and placed by chance
//   rand  a 0-to-1 number maker (Math.random on the page; a fixed one in tests)
// Returns a new bracket, or null when the pool can't fill that size.
export function draw({ pool = [], size, mode = "best", rand = Math.random }) {
  if (!SIZES.includes(size) || pool.length < size) return null;
  const ids = pool.map((r) => r.movie.id);
  let slots;
  let seeds = null;
  if (mode === "luck") {
    slots = shuffled(ids, rand).slice(0, size);
  } else {
    const top = ids.slice(0, size);
    slots = seedOrder(size).map((s) => top[s - 1]);
    seeds = Object.fromEntries(top.map((id, i) => [id, i + 1]));
  }
  return { size, mode: mode === "luck" ? "luck" : "best", slots, seeds, picks: [] };
}

// The same movies again, from the top. Luck-of-the-draw brackets are mixed up afresh.
export function rematch(b, rand = Math.random) {
  return { ...b, slots: b.mode === "luck" ? shuffled(b.slots, rand) : b.slots, picks: [] };
}

export const totalMatches = (size) => size - 1;
export const roundCount = (size) => Math.log2(size);

// "Final", "Semi-finals", "Quarter-finals", "Round of 16". round counts from 0.
export function roundName(size, round) {
  const left = size / 2 ** round; // movies still in when this round starts
  return left === 2 ? "Final" : left === 4 ? "Semi-finals" : left === 8 ? "Quarter-finals" : `Round of ${left}`;
}

// Every round, every match: [[{ a, b, winner }]]. a and b are movie ids, or null while
// the match before hasn't been played. winner is null until you pick.
export function rounds(b) {
  const out = [];
  let ids = b.slots;
  let at = 0; // how far through picks we are
  for (let r = 0; r < roundCount(b.size); r++) {
    const matches = [];
    for (let i = 0; i < ids.length; i += 2) {
      const a = ids[i] ?? null;
      const c = ids[i + 1] ?? null;
      const picked = a && c ? b.picks[at] : undefined;
      const winner = picked === a || picked === c ? picked : null;
      if (a && c) at++;
      matches.push({ a, b: c, winner });
    }
    out.push(matches);
    ids = matches.map((m) => m.winner);
  }
  return out;
}

// The match to play now: { round, match, a, b, number, total, name }, or null once
// there's a champion. number counts from 1 across the whole bracket.
export function nextMatch(b) {
  const all = rounds(b);
  let number = 0;
  for (let r = 0; r < all.length; r++) {
    for (let i = 0; i < all[r].length; i++) {
      number++;
      const m = all[r][i];
      if (!m.winner) {
        return { round: r, match: i, a: m.a, b: m.b, number, total: totalMatches(b.size), name: roundName(b.size, r), inRound: all[r].length };
      }
    }
  }
  return null;
}

// You picked a winner. A movie that isn't in the current match changes nothing.
export function choose(b, id) {
  const m = nextMatch(b);
  if (!m || (id !== m.a && id !== m.b)) return b;
  return { ...b, picks: [...b.picks, id] };
}

// Take back the last pick (it works on the champion too).
export const undo = (b) => (b.picks.length ? { ...b, picks: b.picks.slice(0, -1) } : b);

export function champion(b) {
  return b.picks.length === totalMatches(b.size) ? b.picks[b.picks.length - 1] : null;
}

// The movies one movie knocked out on its way, first round first.
export function beaten(b, id) {
  const out = [];
  for (const round of rounds(b)) {
    for (const m of round) if (m.winner === id) out.push(m.a === id ? m.b : m.a);
  }
  return out;
}

// The loser of the final, once it's been played.
export function runnerUp(b) {
  const champ = champion(b);
  if (!champ) return null;
  const final = rounds(b).at(-1)[0];
  return final.a === champ ? final.b : final.a;
}
