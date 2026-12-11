// "Guess the movie", the daily game: the date math and rules (logic/daily-game.js), then a
// whole game played in the real built page, and the privacy wording.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { JSDOM, VirtualConsole } from "jsdom";
import { CATALOG } from "../src/data/movies.js";
import {
  MAX_GUESSES, POOL_SIZE, SKIP, gamePool, playable, dayNumber, dayLabel, msToNext, clock, dailyOrder, dailyMovie,
  titleMask, cluesFor, cluesOpen, compare, emptySave, cleanSave, gameState, playTurn, liveStreak, gameStats, shareText,
} from "../src/logic/daily-game.js";
import { privacyView } from "../src/ui/privacy.js";

const pool = gamePool(CATALOG);
const byId = new Map(CATALOG.map((m) => [m.id, m]));
const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime();

// ---- which movie, which day ------------------------------------------------------------
test("game: the pool is the best-known movies, and every one can give all six clues", () => {
  assert.equal(pool.length, POOL_SIZE);
  assert.equal(new Set(pool.map((m) => m.id)).size, POOL_SIZE, "no movie twice");
  for (const m of pool) {
    assert.ok(playable(m), m.id);
    const clues = cluesFor(m);
    assert.equal(clues.length, MAX_GUESSES);
    for (const c of clues) assert.ok(c.value && !/undefined|null|NaN/.test(c.value), `${m.id}: ${c.key} clue is "${c.value}"`);
  }
  assert.equal(pool[0].id, "the-godfather-1972", "it starts at the top of the catalog");
  assert.equal(playable({ title: "x", year: 2000, director: "d", runtime: 90, genres: ["Drama"], cast: ["a", "b"] }), false, "two actors isn't enough for the cast clues");
});

test("game: adding movies to the end of the catalog never changes the pool", () => {
  const more = [...CATALOG, { ...CATALOG[0], id: "new-movie-2027", title: "New Movie" }];
  assert.deepEqual(gamePool(more).map((m) => m.id), pool.map((m) => m.id));
});

test("game: days count from December 11, 2026 on your own calendar", () => {
  assert.equal(dayNumber(at(2026, 12, 11, 0)), 1);
  assert.equal(dayNumber(at(2026, 12, 11, 23)), 1, "late evening is still the same day");
  assert.equal(dayNumber(at(2026, 12, 12, 0)), 2, "midnight brings the next one");
  assert.equal(dayNumber(at(2027, 1, 1)), 22);
  assert.equal(dayNumber(at(2027, 12, 11)), 366);
  assert.equal(dayNumber(at(2027, 3, 14, 3)) - dayNumber(at(2027, 3, 13, 3)), 1, "a clock change doesn't skip or repeat a day");
  assert.equal(dayLabel(1), "Friday, December 11");
  assert.equal(dayLabel(2), "Saturday, December 12");
});

test("game: the countdown runs to your next midnight", () => {
  assert.equal(msToNext(at(2026, 12, 11, 23)), 3600000);
  assert.equal(clock(3723000), "1:02:03");
  assert.equal(clock(0), "0:00:00");
  assert.equal(clock(-5), "0:00:00");
});

test("game: the same day always gives the same movie, and no movie repeats until all have had a day", () => {
  assert.equal(dailyMovie(pool, 7).id, dailyMovie(pool, 7).id);
  const first = new Set();
  for (let day = 1; day <= pool.length; day++) first.add(dailyMovie(pool, day).id);
  assert.equal(first.size, pool.length, "one trip through the pool uses every movie once");
  const round1 = Array.from({ length: 30 }, (_, i) => dailyMovie(pool, 1 + i).id);
  const round2 = Array.from({ length: 30 }, (_, i) => dailyMovie(pool, pool.length + 1 + i).id);
  assert.notDeepEqual(round1, round2, "the second trip is shuffled a new way");
  assert.ok(dailyMovie(pool, 0), "a clock set before the game opened still gets a movie");
  assert.ok(dailyMovie(pool, -40));
  assert.equal(dailyMovie([], 3), null);
  assert.deepEqual([...dailyOrder(50, 0)].sort((a, b) => a - b), Array.from({ length: 50 }, (_, i) => i), "the shuffle keeps every position");
});

test("game: the order isn't just the catalog's order", () => {
  const days = Array.from({ length: 20 }, (_, i) => pool.indexOf(dailyMovie(pool, i + 1)));
  assert.notDeepEqual(days, [...days].sort((a, b) => a - b));
});

test("game: a movie you've excluded is never your answer", () => {
  const usual = dailyMovie(pool, 5);
  const other = dailyMovie(pool, 5, (m) => m.id !== usual.id);
  assert.notEqual(other.id, usual.id);
  assert.equal(dailyMovie(pool, 5, () => true).id, usual.id, "nothing excluded: the same movie as everyone");
  assert.equal(dailyMovie(pool, 5, () => false), null, "everything excluded: no game");
});

// ---- clues -------------------------------------------------------------------------------
test("game: the title's shape keeps first letters, word lengths and punctuation", () => {
  assert.equal(titleMask("The Dark Knight"), "T__ D___ K_____");
  assert.equal(titleMask("Se7en"), "S____");
  assert.equal(titleMask("WALL·E"), "W___·_");
  assert.equal(titleMask("Spider-Man: No Way Home"), "S_____-___: N_ W__ H___");
  assert.equal(titleMask("Amélie"), "A_____");
  assert.equal(titleMask("12 Angry Men"), "1_ A____ M__");
});

test("game: clues go from vague to exact, and none before the last gives the title away", () => {
  const m = byId.get("the-dark-knight-2008");
  const clues = cluesFor(m);
  assert.deepEqual(clues.map((c) => c.key), ["genre", "length", "year", "director", "cast", "star"]);
  assert.equal(clues[0].value, "Action, Crime, Drama · 2000s");
  assert.equal(clues[1].value, "2h 32m · Rated PG-13");
  assert.equal(clues[2].value, "2008");
  assert.equal(clues[3].value, "Christopher Nolan");
  assert.equal(clues[4].value, `${m.cast[2]} and ${m.cast[1]}`);
  assert.equal(clues[5].value, m.cast[0]);
  assert.equal(clues[5].mask, "T__ D___ K_____");
  assert.match(cluesFor({ ...m, rating: "NR" })[1].value, /Not rated/);
  assert.equal(cluesOpen(0), 1, "one clue is open before any guess");
  assert.equal(cluesOpen(3), 4);
  assert.equal(cluesOpen(9), MAX_GUESSES);
});

// ---- comparing -----------------------------------------------------------------------------
test("game: a wrong guess says what it shares with the answer", () => {
  const answer = byId.get("the-dark-knight-2008");
  assert.deepEqual(compare(answer, answer), { right: true });
  const inception = compare(byId.get("inception-2010"), answer);
  assert.equal(inception.right, false);
  assert.equal(inception.year, "earlier", "the answer came out before Inception");
  assert.equal(inception.near, true);
  assert.equal(inception.director, true);
  assert.equal(inception.close, true);
  assert.deepEqual(inception.genres, ["Action"]);
  const godfather = compare(byId.get("the-godfather-1972"), answer);
  assert.equal(godfather.year, "later");
  assert.equal(godfather.near, false);
  assert.equal(godfather.director, false);
  assert.deepEqual(godfather.genres, ["Crime", "Drama"]);
  assert.equal(godfather.close, false, "sharing a genre alone isn't close");
  assert.equal(compare({ id: "x", year: 2008, genres: [], cast: [], director: "" }, answer).close, true, "the same year is close");
  assert.equal(compare({ id: "x", year: 1950, genres: [], cast: [answer.cast[1].toUpperCase()], director: "" }, answer).cast.length, 1, "a shared actor, whatever the capitals");
  assert.equal(compare(null, answer), null);
});

// ---- the saved game ------------------------------------------------------------------------
test("game: six misses lose, and the right guess wins on the turn it's made", () => {
  let save = emptySave();
  for (let i = 0; i < 5; i++) save = playTurn(save, 1, `wrong-${i}`, "right");
  assert.equal(gameState(save, 1).left, 1);
  assert.equal(gameState(save, 1).over, false);
  const lost = playTurn(save, 1, "wrong-5", "right");
  assert.equal(gameState(lost, 1).lost, true);
  assert.equal(lost.played, 1);
  assert.equal(lost.wins, 0);
  const won = playTurn(save, 1, "right", "right");
  assert.equal(gameState(won, 1).won, true);
  assert.deepEqual(won.dist, [0, 0, 0, 0, 0, 1]);
  assert.equal(playTurn(won, 1, "another", "right"), won, "a finished day takes no more guesses");
  assert.equal(gameState(won, 1).answerId, "right", "the day remembers its answer");
});

test("game: a skip uses a guess, the same movie can't be guessed twice, and old saves aren't changed", () => {
  const one = playTurn(emptySave(), 3, "a", "z");
  assert.equal(playTurn(one, 3, "a", "z"), one, "guessing it again changes nothing");
  const two = playTurn(playTurn(one, 3, SKIP, "z"), 3, SKIP, "z");
  assert.deepEqual(gameState(two, 3).guesses, ["a", "", ""], "skipping twice is allowed");
  assert.deepEqual(gameState(one, 3).guesses, ["a"], "the earlier save was left alone");
  assert.equal(playTurn(one, 3, 42, "z"), one, "junk isn't a guess");
  let save = emptySave();
  for (let i = 0; i < MAX_GUESSES; i++) save = playTurn(save, 4, SKIP, "z");
  assert.equal(gameState(save, 4).lost, true, "six skips is a loss, never a win");
});

test("game: the streak grows on back-to-back wins and ends on a loss or a missed day", () => {
  const win = (s, day) => playTurn(s, day, "right", "right");
  const lose = (s, day) => { for (let i = 0; i < MAX_GUESSES; i++) s = playTurn(s, day, `w${i}`, "right"); return s; };
  let s = win(win(win(emptySave(), 1), 2), 3);
  assert.equal(s.streak, 3);
  assert.equal(liveStreak(s, 3), 3);
  assert.equal(liveStreak(s, 4), 3, "the next day it's still alive, waiting for today's game");
  assert.equal(liveStreak(s, 5), 0, "a whole day missed: gone");
  s = win(s, 5);
  assert.equal(s.streak, 1, "starts again at 1");
  assert.equal(s.best, 3, "the best streak is remembered");
  s = lose(win(s, 6), 7);
  assert.equal(liveStreak(s, 7), 0);
  const stats = gameStats(s, 7);
  assert.deepEqual([stats.played, stats.wins, stats.winRate, stats.best], [6, 5, 83, 3]);
  assert.equal(stats.dist[0], 5);
  assert.equal(gameStats(emptySave(), 1).winRate, 0, "no games yet: no dividing by zero");
});

test("game: only the last 30 days of guesses are kept", () => {
  let s = emptySave();
  for (let day = 1; day <= 45; day++) s = playTurn(s, day, "right", "right");
  assert.equal(Object.keys(s.days).length, 30);
  assert.ok(s.days["45"] && s.days["16"] && !s.days["15"]);
  assert.equal(s.played, 45, "the totals still count every game");
});

test("game: junk found in the browser's storage is made safe", () => {
  assert.deepEqual(cleanSave(null), emptySave());
  assert.deepEqual(cleanSave("hello"), emptySave());
  assert.deepEqual(cleanSave([1, 2]), emptySave());
  const s = cleanSave({
    played: 3, wins: 99, streak: -4, best: "lots", lastWin: 2, dist: [1, "x", 2],
    days: { 2: { g: ["ok", 7, "<img src=x onerror=alert(1)>", "x".repeat(500), "a", "b", "c", "d", "e"], won: "yes", a: 5 }, nope: { g: [] }, 3: "junk", __proto__: { g: ["x"] } },
  });
  assert.equal(s.wins, 3, "never more wins than games");
  assert.equal(s.streak, 0);
  assert.equal(s.best, 0);
  assert.deepEqual(s.dist, [1, 0, 2, 0, 0, 0]);
  assert.deepEqual(Object.keys(s.days), ["2"]);
  assert.equal(s.days["2"].g.length, MAX_GUESSES, "never more than six guesses");
  assert.ok(s.days["2"].g.every((x) => typeof x === "string" && x.length <= 120));
  assert.equal(s.days["2"].won, null);
  assert.equal(s.days["2"].a, "");
});

// ---- sharing ---------------------------------------------------------------------------------
test("game: the share text shows squares only, never the movie or your guesses", () => {
  const answer = byId.get("the-dark-knight-2008");
  const guesses = ["the-godfather-1972", "inception-2010", SKIP, answer.id];
  const text = shareText({ day: 12, guesses, answer, byId, won: true, streak: 4, link: "https://moviemarkey.com/#game" });
  assert.deepEqual(text.split("\n"), ["MovieMarkey · Guess the movie #12", "🟥🟨⬜🟩⬛⬛ 4/6", "🔥 4 days in a row", "https://moviemarkey.com/#game"]);
  for (const id of guesses.filter(Boolean)) assert.ok(!text.includes(byId.get(id).title), "no titles");
  assert.ok(!/Nolan|Bale|2008/.test(text), "no clues");
  const lost = shareText({ day: 3, guesses: ["a", "b", "c", "d", "e", "f"], answer, byId, won: false });
  assert.deepEqual(lost.split("\n"), ["MovieMarkey · Guess the movie #3", "🟥🟥🟥🟥🟥🟥 X/6"], "a loss: X, no streak line, no link when there isn't one");
});

// ---- the real page ----------------------------------------------------------------------------
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Waits until something is true on the page, instead of guessing how long a redraw takes.
async function until(check, what, ms = 4000) {
  const end = Date.now() + ms;
  for (;;) {
    let v;
    try { v = check(); } catch { v = null; }
    if (v) return v;
    if (Date.now() > end) throw new Error(`waited ${ms}ms for: ${what}`);
    await wait(20);
  }
}
const KEY = "moviemarkey:daily-game";

// The page saved on this device only (no database). hash: where it opens.
//   stored   what's already in the browser for the game
//   settings the person's settings (exclude lists)
async function page({ hash = "#game", stored = null, settings = null, rated = 0 } = {}) {
  const html = await readFile(new URL("../dist/index.html", import.meta.url), "utf8");
  const errors = [];
  const vc = new VirtualConsole();
  vc.on("jsdomError", (e) => { if (!/Could not parse CSS|Not implemented/.test(e.message)) errors.push(e.message); });
  const entries = {};
  CATALOG.slice(0, rated).forEach((m, i) => { entries[m.id] = { s: "watched", r: [5, 4, 3, 4.5][i % 4], at: 1000 + i }; });
  const dom = new JSDOM(html, { url: `https://moviemarkey.test/${hash}`, runScripts: "dangerously", pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.localStorage.setItem("moviemarkey:v1", JSON.stringify({ me: { joinedAt: 1, welcomed: true, friendTipDone: true, entries, ...(settings ? { settings } : {}) }, reviews: {} }));
      if (stored) w.localStorage.setItem(KEY, typeof stored === "string" ? stored : JSON.stringify(stored));
      let copied = "";
      Object.defineProperty(w.navigator, "clipboard", { value: { writeText: async (t) => { copied = t; } }, configurable: true });
      w.__copied = () => copied;
    } });
  const doc = dom.window.document;
  await until(() => doc.querySelector(hash === "#game" ? ".gm, .oops" : "#view > section"), "the page to draw");
  const type = async (text) => {
    const box = doc.querySelector("#game-q");
    box.focus();
    box.value = text;
    box.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    await wait(10);
  };
  const key = (k) => doc.querySelector("#game-q").dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
  const guesses = () => doc.querySelectorAll(".gm-gs > li").length;
  // Type a title, pick that exact movie from the list, press Guess.
  const guess = async (movie) => {
    const before = guesses();
    await type(movie.title);
    await until(() => doc.querySelector(`[data-game-pick="${movie.id}"]`), `${movie.title} in the list`).then((el) => el.click());
    await until(() => !doc.querySelector("#game-go").disabled, "Guess to wake up");
    doc.querySelector("#game-go").click();
    await until(() => guesses() === before + 1, "the guess to show");
  };
  return { window: dom.window, doc, errors, type, key, guess, guesses, stored: () => JSON.parse(dom.window.localStorage.getItem(KEY) || "null") };
}

const today = () => dailyMovie(pool, dayNumber());
const openClues = (doc) => doc.querySelectorAll(".gm-clue.gm-open").length;
// Wrong guesses that share nothing awkward with the answer.
const wrongOnes = (answer, n) => pool.filter((m) => m.id !== answer.id && !answer.title.includes(m.title) && !m.title.includes(answer.title)).slice(0, n);

test("the game page: opens at #game with one clue, and nothing on it names the answer", async () => {
  const answer = today();
  const p = await page();
  assert.equal(p.doc.title, "Guess the movie · MovieMarkey");
  assert.equal(openClues(p.doc), 1);
  assert.equal(p.doc.querySelectorAll(".gm-clue.gm-locked").length, 5);
  assert.equal(p.doc.querySelector("#game-go").disabled, true, "Guess sleeps until a movie is picked");
  const view = p.doc.querySelector("#view");
  assert.ok(!view.innerHTML.includes(answer.id), "the answer's id isn't in the page");
  assert.ok(!view.textContent.includes(answer.title), "nor its title");
  assert.ok(!view.textContent.includes(answer.director), "nor its director");
  assert.equal(view.querySelector(".gm-screen [data-open]"), null, "the mystery poster can't be opened");
  assert.equal(p.stored(), null, "nothing is saved until you play");
  assert.deepEqual(p.errors, []);
  p.window.close();
});

test("the game page: a miss opens the next clue and says what the guess shares; the right guess wins", async () => {
  const answer = today();
  const [w1, w2] = wrongOnes(answer, 2);
  const p = await page();
  await p.guess(w1);
  assert.equal(openClues(p.doc), 2, "one miss: the second clue");
  assert.equal(p.doc.querySelector(".gm-gtitle").textContent, w1.title);
  assert.ok(p.doc.querySelector(".gm-gs .gm-tag"), "the guess says what it shares");
  assert.deepEqual(p.stored().days[dayNumber()].g, [w1.id], "saved in this browser");
  assert.equal(p.stored().days[dayNumber()].won, null);

  p.doc.querySelector('[data-game="skip"]').click();
  await until(() => p.guesses() === 2, "the skip to show");
  assert.equal(openClues(p.doc), 3);
  assert.match(p.doc.querySelector(".gm-gs > li").textContent, /Skipped/);

  // The same movie twice: not offered again.
  await p.type(w1.title);
  assert.equal(p.doc.querySelector(`[data-game-pick="${w1.id}"]`), null, "a movie already guessed leaves the list");
  await p.guess(w2);
  assert.equal(p.doc.querySelector(".gm-end"), null);

  await p.guess(answer);
  const end = await until(() => p.doc.querySelector(".gm-end.gm-won"), "the win");
  assert.equal(end.querySelector(".gm-answer").textContent, answer.title);
  assert.equal(p.doc.querySelector("#game-q"), null, "no more guessing today");
  assert.equal(openClues(p.doc), MAX_GUESSES, "every clue is shown at the end");
  assert.ok(p.doc.querySelector(`.gm-screen [data-open="${answer.id}"]`), "the poster is revealed and opens the movie");
  assert.match(p.doc.querySelector("#game-next").textContent, /^\d+:\d\d:\d\d$/, "a countdown to the next movie");
  const saved = p.stored();
  assert.deepEqual([saved.played, saved.wins, saved.streak], [1, 1, 1]);
  assert.deepEqual(saved.dist, [0, 0, 0, 1, 0, 0]);
  assert.equal(p.doc.querySelector(".gm-streak b").textContent, "1");
  assert.equal(p.doc.querySelector(".gm-dist .gm-today .gm-dn").textContent, "4");

  // Share: squares only.
  p.doc.querySelector('[data-game="share"]').click();
  const text = await until(() => p.window.__copied(), "the share text to be copied");
  assert.match(text, new RegExp(`Guess the movie #${dayNumber()}`));
  assert.match(text, /⬜.*🟩⬛⬛ 4\/6/u);
  assert.ok(!text.includes(answer.title));
  assert.deepEqual(p.errors, []);
  p.window.close();
});

test("the game page: the keyboard plays it (arrows, Enter to pick, Enter to guess, Esc to clear)", async () => {
  const answer = today();
  const [w1] = wrongOnes(answer, 1);
  const p = await page();
  await p.type(w1.title);
  const rows = () => [...p.doc.querySelectorAll(".gm-opt")];
  assert.ok(rows().length >= 1);
  assert.equal(rows()[0].getAttribute("aria-selected"), "true");
  if (rows().length > 1) {
    p.key("ArrowDown");
    assert.equal(rows()[1].getAttribute("aria-selected"), "true");
    assert.equal(p.doc.querySelector("#game-q").getAttribute("aria-activedescendant"), "gm-opt-1");
    p.key("ArrowUp");
    assert.equal(rows()[0].getAttribute("aria-selected"), "true");
  }
  const first = rows()[0].dataset.gamePick;
  p.key("Enter");
  await until(() => !p.doc.querySelector("#game-go").disabled, "the pick");
  assert.equal(p.guesses(), 0, "picking isn't guessing yet");
  p.key("Escape");
  await until(() => p.doc.querySelector("#game-go").disabled && p.doc.querySelector("#game-q").value === "", "Esc to clear the box");
  await p.type(w1.title);
  p.key("Enter");
  await until(() => !p.doc.querySelector("#game-go").disabled, "the pick again");
  p.key("Enter");
  await until(() => p.guesses() === 1, "Enter to guess");
  assert.deepEqual(p.stored().days[dayNumber()].g, [first]);
  assert.deepEqual(p.errors, []);
  p.window.close();
});

test("the game page: six misses end it, show the movie, and reset the streak", async () => {
  const answer = today();
  const day = dayNumber();
  const p = await page({ stored: { ...emptySave(), played: 2, wins: 2, streak: 2, best: 2, lastWin: day - 1, dist: [0, 2, 0, 0, 0, 0] } });
  assert.equal(p.doc.querySelector(".gm-streak b").textContent, "2", "yesterday's streak is still alive");
  for (let i = 0; i < MAX_GUESSES; i++) {
    const link = p.doc.querySelector('[data-game="skip"]');
    if (i === MAX_GUESSES - 1) assert.match(link.textContent, /Give up/, "the last skip says what it really does");
    link.click();
    await until(() => p.guesses() === i + 1, `skip ${i + 1}`);
  }
  const end = await until(() => p.doc.querySelector(".gm-end.gm-lost"), "the loss");
  assert.equal(end.querySelector(".gm-answer").textContent, answer.title);
  assert.deepEqual([p.stored().played, p.stored().wins, p.stored().streak, p.stored().best], [3, 2, 0, 2]);
  assert.equal(p.doc.querySelector(".gm-streak b").textContent, "0");
  assert.deepEqual(p.errors, []);
  p.window.close();
});

test("the game page: a reload carries on where you stopped, and tampered storage can't break or inject", async () => {
  const answer = today();
  const day = dayNumber();
  const [w1] = wrongOnes(answer, 1);
  const p = await page({ stored: { ...emptySave(), days: { [day]: { g: [w1.id, "<img src=x onerror=window.__hacked=1>"], won: null, a: answer.id } } } });
  assert.equal(p.guesses(), 2);
  assert.equal(openClues(p.doc), 3);
  assert.equal(p.doc.querySelector(".gm-gs img"), null, "a made-up guess is shown as plain words");
  assert.equal(p.window.__hacked, undefined);
  assert.deepEqual(p.errors, []);
  p.window.close();

  const broken = await page({ stored: "{not json" });
  assert.equal(openClues(broken.doc), 1, "unreadable storage: a fresh game");
  assert.deepEqual(broken.errors, []);
  broken.window.close();
});

test("the game page: a movie you've excluded is never your answer", async () => {
  const answer = today();
  const p = await page({ settings: { exclude: { people: [], genres: [], movies: [answer.id] }, maxRating: "any", hideUnrated: false, excludeInSearch: false, profileVisibility: "friends" } });
  const other = dailyMovie(pool, dayNumber(), (m) => m.id !== answer.id);
  assert.equal(p.doc.querySelector(".gm-clue.gm-open .gm-v").textContent, cluesFor(other)[0].value, "the next movie in the day's order");
  assert.deepEqual(p.errors, []);
  p.window.close();
});

test("Home: the game's card shows once picks are ready, leads to the game, and follows your progress", async () => {
  const fresh = await page({ hash: "#home" });
  assert.equal(fresh.doc.querySelector(".gm-card"), null, "brand new people get the quick start first");
  fresh.window.close();

  const p = await page({ hash: "#home", rated: 8 });
  const card = await until(() => p.doc.querySelector(".gm-card"), "the card");
  assert.equal(card.getAttribute("href"), "#game");
  assert.match(card.textContent, /Play/);
  assert.ok(!card.textContent.includes(today().title));
  p.window.location.hash = "#game";
  await until(() => p.doc.querySelector(".gm"), "the game to open");
  assert.equal(p.doc.querySelector('nav [aria-current="page"]'), null, "no tab is lit: the game isn't one of the five");
  p.doc.querySelector('[data-game="skip"]').click();
  await until(() => p.guesses() === 1, "a skip");
  p.window.location.hash = "#home";
  const again = await until(() => p.doc.querySelector(".gm-card"), "Home again");
  assert.match(again.textContent, /1 guess in, 5 left/);
  assert.match(again.textContent, /Keep going/);
  assert.deepEqual(p.errors, []);
  p.window.close();
});

// ---- the privacy pages say so --------------------------------------------------------------------
test("what we store and the Privacy Policy both say the game stays on your device", async () => {
  for (const web of [true, false]) {
    const html = privacyView({}, web);
    const device = html.slice(html.indexOf("On this device only"), html.indexOf("Never saved"));
    assert.match(device, /Guess the movie/, `"On this device only" lists the game (${web ? "website" : "artifact"})`);
    assert.match(device, /streak/);
  }
  const policy = await readFile(new URL("../site/privacy.html", import.meta.url), "utf8");
  const section = policy.slice(policy.indexOf("Cookies and storage on your device"), policy.indexOf("Your data, your control"));
  assert.match(section, /Guess the movie/);
  assert.match(section, /streak/);
});

test("the game's code never talks to the database or to AI", async () => {
  for (const f of ["src/logic/daily-game.js", "src/ui/game-save.js", "src/ui/views/game.js"]) {
    const code = await readFile(new URL(`../${f}`, import.meta.url), "utf8");
    assert.ok(!/patchMe|supabase|\.\.\/ai\/|markey-actions|fetch\(/.test(code), `${f} only reads the catalog and this browser's storage`);
  }
});
