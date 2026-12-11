// "Guess the movie": one mystery movie a day, the same one for everybody. Six guesses.
// Every guess that misses opens the next clue. Math only, no AI, and nothing is sent
// anywhere: your guesses and streak are kept in this browser (ui/game-events.js saves them).
// Pure functions, tested in tests/daily-game.test.js.
//
// How the day's movie is chosen ("date math"):
//   1. The pool is the best-known movies at the top of the catalog (gamePool).
//   2. Days are counted from the day the game opened (dayNumber), by YOUR calendar, so a
//      new movie arrives at your midnight.
//   3. The pool is shuffled the same way on every device (dailyOrder), and day N takes the
//      Nth movie. Once every movie has had a day, it is shuffled a new way and starts again.
//
// If you do this: pick with Math.random()
// Then this happens: you and your friends get different movies, a reload changes yours,
// and "I got it in 3" means nothing.

export const MAX_GUESSES = 6;
export const POOL_SIZE = 400;
export const SKIP = "";            // a skipped turn, in the list of guesses
const START = Date.UTC(2026, 11, 11); // day 1: December 11, 2026

// ---- which movie, which day ----------------------------------------------------------

// A movie can be a day's answer only when every clue can be written for it.
export const playable = (m) => Boolean(m && m.title && m.year && m.director && m.runtime > 0 && m.genres?.length && m.cast?.length >= 3);

// The answers come from the top of the catalog: the starter movies and the first waves,
// which are the ones most people have heard of. New waves are added at the END of the
// catalog, so adding movies never changes which movie a day gets.
//
// If you do this: use the whole catalog (about 10,000 movies)
// Then this happens: most days the answer is a movie nobody has heard of, and the game
// stops being fun.
export function gamePool(catalog, size = POOL_SIZE) {
  const pool = [];
  for (const m of catalog) {
    if (playable(m)) pool.push(m);
    if (pool.length === size) break;
  }
  return pool;
}

// The game's day number, from your own calendar date (not UTC), so everyone's movie
// changes at their own midnight. December 11, 2026 is day 1.
export function dayNumber(now = Date.now()) {
  const d = new Date(now);
  return Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - START) / 86400000) + 1;
}

// The calendar date a day number stands for, as text: "Friday, December 11".
export function dayLabel(day) {
  return new Date(START + (day - 1) * 86400000).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
}

// How long until your next midnight, in milliseconds.
export function msToNext(now = Date.now()) {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() - now;
}

// 3723000 -> "1:02:03"
export function clock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const two = (n) => String(n).padStart(2, "0");
  return `${Math.floor(s / 3600)}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}`;
}

// A small, repeatable random-number maker: the same seed always gives the same numbers.
function seeded(seed) {
  let a = (seed * 2654435761 + 0x9e3779b9) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The pool's positions, shuffled for one trip through it ("round"). Same on every device.
const orders = new Map();
export function dailyOrder(length, round = 0) {
  const key = `${length}:${round}`;
  if (orders.has(key)) return orders.get(key);
  const rand = seeded(round + 1);
  const order = Array.from({ length }, (_, i) => i);
  for (let i = length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  if (orders.size > 8) orders.clear();
  orders.set(key, order);
  return order;
}

// The movie for a day.
//   ok   optional: a test each movie must pass. Your exclude settings use it, so a movie
//        you've excluded is never your answer: you get the next one in the day's order.
//        (That one day your movie differs from your friends'.)
export function dailyMovie(pool, day, ok = null) {
  const n = pool.length;
  if (!n) return null;
  const at = (((Math.trunc(day) - 1) % n) + n) % n;
  const round = Math.floor((Math.trunc(day) - 1) / n);
  const order = dailyOrder(n, round);
  for (let step = 0; step < n; step++) {
    const m = pool[order[(at + step) % n]];
    if (!ok || ok(m)) return m;
  }
  return null;
}

// ---- clues ---------------------------------------------------------------------------

const lengthText = (min) => (min >= 60 ? `${Math.floor(min / 60)}h${min % 60 ? ` ${min % 60}m` : ""}` : `${min}m`);

// "The Dark Knight" -> "T__ D___ K_____": the first letter of each word, and how long
// each word is. Punctuation stays, so "WALL·E" keeps its dot.
export function titleMask(title) {
  return String(title).split(" ").map((word) => {
    let first = true;
    return [...word].map((ch) => {
      if (!/[\p{L}\p{N}]/u.test(ch)) return ch;
      if (first) { first = false; return ch.toUpperCase(); }
      return "_";
    }).join("");
  }).join(" ");
}

// The six clues, vaguest first. Clue 1 is open from the start; each miss opens the next.
//
// If you do this: put the director or the lead actor first
// Then this happens: most movies are solved on the first guess and the streak means little.
export function cluesFor(m) {
  const decade = `${Math.floor(m.year / 10) * 10}s`;
  return [
    { key: "genre", label: "Genre and decade", value: `${m.genres.join(", ")} · ${decade}` },
    { key: "length", label: "Length and age rating", value: `${lengthText(m.runtime)} · ${m.rating && m.rating !== "NR" ? `Rated ${m.rating}` : "Not rated"}` },
    { key: "year", label: "Year", value: String(m.year) },
    { key: "director", label: "Directed by", value: m.director },
    { key: "cast", label: "Also starring", value: `${m.cast[2]} and ${m.cast[1]}` },
    { key: "star", label: "The star, and the title's shape", value: m.cast[0], mask: titleMask(m.title) },
  ];
}

// How many clues are open after this many guesses (while still playing).
export const cluesOpen = (guessCount) => Math.min(MAX_GUESSES, Math.max(0, guessCount) + 1);

// ---- comparing a guess to the answer --------------------------------------------------

const same = (a, b) => String(a || "").toLowerCase() === String(b || "").toLowerCase();

// What a wrong guess still tells you.
//   year      "same" | "earlier" | "later": where the ANSWER is, compared with your guess
//   near      the answer is within 5 years of your guess
//   genres    genres the two share
//   director  same director
//   cast      main cast the two share
//   close     true when it shares a director, an actor or the year (a yellow square when shared)
export function compare(guess, answer) {
  if (!guess || !answer) return null;
  if (guess.id === answer.id) return { right: true };
  const gap = guess.year && answer.year ? answer.year - guess.year : null;
  const genres = (guess.genres || []).filter((g) => answer.genres.includes(g));
  const director = Boolean(guess.director) && same(guess.director, answer.director);
  const cast = (guess.cast || []).filter((c) => answer.cast.some((x) => same(x, c)));
  const year = gap == null ? null : gap === 0 ? "same" : gap < 0 ? "earlier" : "later";
  return { right: false, year, near: gap != null && Math.abs(gap) <= 5, genres, director, cast, close: director || cast.length > 0 || year === "same" };
}

// ---- your saved game (this browser only) ----------------------------------------------
// {
//   days:   { "12": { g: ["inception-2010", "", ...], won: true | false | null, a: "the answer's id" } }  the last 30 days played
//   played, wins, streak, best, lastWin (a day number), dist: [n, n, n, n, n, n]   your totals
// }
const KEEP_DAYS = 30;
export const emptySave = () => ({ days: {}, played: 0, wins: 0, streak: 0, best: 0, lastWin: 0, dist: [0, 0, 0, 0, 0, 0] });

const count = (v, max = 1e6) => (Number.isInteger(v) && v >= 0 && v <= max ? v : 0);

// Whatever was found in the browser's storage, made safe: storage can be edited by hand
// (or by another script), so nothing from it is trusted.
export function cleanSave(raw) {
  const out = emptySave();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const k of ["played", "wins", "streak", "best"]) out[k] = count(raw[k]);
  out.lastWin = Number.isInteger(raw.lastWin) ? raw.lastWin : 0;
  if (Array.isArray(raw.dist)) out.dist = out.dist.map((_, i) => count(raw.dist[i]));
  out.wins = Math.min(out.wins, out.played);
  out.best = Math.max(out.best, out.streak);
  if (raw.days && typeof raw.days === "object" && !Array.isArray(raw.days)) {
    const keys = Object.keys(raw.days).filter((k) => /^-?\d{1,7}$/.test(k)).sort((a, b) => b - a).slice(0, KEEP_DAYS);
    for (const k of keys) {
      const d = raw.days[k];
      if (!d || !Array.isArray(d.g)) continue;
      const g = d.g.filter((x) => typeof x === "string" && x.length <= 120).slice(0, MAX_GUESSES);
      out.days[k] = { g, won: d.won === true ? true : d.won === false ? false : null, a: typeof d.a === "string" && d.a.length <= 120 ? d.a : "" };
    }
  }
  return out;
}

// Where one day's game stands.
export function gameState(save, day) {
  const rec = save?.days?.[String(day)];
  const guesses = rec?.g || [];
  const won = rec?.won === true;
  const lost = rec?.won === false;
  // answerId: the movie this day's game was started with. It is remembered so that changing
  // your exclude settings halfway through can't swap the answer under your guesses.
  return { guesses, won, lost, over: won || lost, left: won || lost ? 0 : MAX_GUESSES - guesses.length, started: guesses.length > 0, answerId: rec?.a || "" };
}

// One turn: a guess (a movie id) or a skip (SKIP). Returns the new save; the old one is
// left alone. Nothing changes if the day is finished or the movie was already guessed.
export function playTurn(save, day, guessId, answerId) {
  const now = gameState(save, day);
  if (now.over || typeof guessId !== "string") return save;
  if (guessId !== SKIP && now.guesses.includes(guessId)) return save;
  const g = [...now.guesses, guessId];
  const won = guessId !== SKIP && guessId === answerId;
  const lost = !won && g.length >= MAX_GUESSES;
  const next = { ...save, days: { ...save.days, [String(day)]: { g, won: won ? true : lost ? false : null, a: answerId } }, dist: [...save.dist] };
  if (won) {
    next.played += 1;
    next.wins += 1;
    next.dist[g.length - 1] += 1;
    // Yesterday's win keeps the streak going; a gap starts it again at 1.
    next.streak = save.lastWin === day - 1 ? save.streak + 1 : 1;
    next.best = Math.max(save.best, next.streak);
    next.lastWin = day;
  } else if (lost) {
    next.played += 1;
    next.streak = 0;
  }
  // Only the last 30 days are kept, so the saved text never grows.
  const keys = Object.keys(next.days).sort((a, b) => b - a);
  for (const k of keys.slice(KEEP_DAYS)) delete next.days[k];
  return next;
}

// Your streak as of today: still alive if you won today or yesterday. Miss a day and it's gone.
export const liveStreak = (save, today) => (save.lastWin >= today - 1 && save.lastWin <= today ? save.streak : 0);

export function gameStats(save, today) {
  return {
    played: save.played,
    wins: save.wins,
    winRate: save.played ? Math.round((save.wins / save.played) * 100) : 0,
    streak: liveStreak(save, today),
    best: save.best,
    dist: save.dist,
    most: Math.max(1, ...save.dist),
  };
}

// ---- sharing ---------------------------------------------------------------------------

// The text you send a friend. It never names the movie or your guesses: only squares.
//   🟩 got it   🟨 close (same director, a shared actor, or the same year)   🟥 miss   ⬜ skipped   ⬛ not used
export function shareText({ day, guesses, answer, byId, won, streak = 0, link = "" }) {
  const squares = guesses.map((id) => {
    if (id === SKIP) return "⬜";
    if (id === answer.id) return "🟩";
    return compare(byId.get(id), answer)?.close ? "🟨" : "🟥";
  });
  while (squares.length < MAX_GUESSES) squares.push("⬛");
  return [
    `MovieMarkey · Guess the movie #${day}`,
    `${squares.join("")} ${won ? guesses.length : "X"}/${MAX_GUESSES}`,
    streak > 1 ? `🔥 ${streak} days in a row` : "",
    link,
  ].filter(Boolean).join("\n");
}

// One line for the end of the game, by how many guesses it took.
export const VERDICTS = ["First guess. Unbelievable.", "Two guesses. Sharp.", "Got it in three. Nice.", "Got it in four.", "Got it in five. Close one.", "Last guess. Phew."];
