// The watchlist bracket: the rules (logic/bracket.js), then a whole bracket played in
// the real built page.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { JSDOM, VirtualConsole } from "jsdom";
import { CATALOG } from "../src/data/movies.js";
import {
  SIZES, sizesFor, bestSize, eligible, seedOrder, draw, rematch, rounds, nextMatch, choose, undo,
  champion, runnerUp, beaten, roundName, totalMatches,
} from "../src/logic/bracket.js";

const mv = (id, runtime = 100) => ({ id, title: id, runtime, genres: ["Drama"] });
const ranked = (n, runtime) => Array.from({ length: n }, (_, i) => ({ movie: mv(`m${i + 1}`, runtime), score: 5 - i * 0.1 }));
// A number maker that gives the same "random" numbers every time.
const fixedRand = (seed = 7) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
// Plays every match left, always picking the movie `prefer` says (default: the first one).
function playOut(b, prefer = (m) => m.a) {
  for (let m = nextMatch(b); m; m = nextMatch(b)) b = choose(b, prefer(m));
  return b;
}

test("bracket: sizes offered depend on how many movies you have", () => {
  assert.deepEqual(SIZES, [4, 8, 16]);
  assert.deepEqual(sizesFor(3), []);
  assert.deepEqual(sizesFor(4), [4]);
  assert.deepEqual(sizesFor(15), [4, 8]);
  assert.deepEqual(sizesFor(40), [4, 8, 16]);
  assert.equal(bestSize(3), 0);
  assert.equal(bestSize(6), 4);
  assert.equal(bestSize(8), 8);
  assert.equal(bestSize(40), 8, "starts on 8, not the longest one");
});

test("bracket: only Marked movies you haven't watched or hidden, that fit the time, get in", () => {
  const marked = [...ranked(6), { movie: mv("long", 200), score: 1 }, { movie: mv("m1"), score: 1 }, null, { movie: null }];
  const entries = { m2: { s: "watched" } };
  const hidden = { m3: 1 };
  assert.deepEqual(eligible({ marked, entries, hidden }).map((r) => r.movie.id), ["m1", "m4", "m5", "m6", "long"], "no repeats, nothing watched or hidden");
  assert.deepEqual(eligible({ marked, entries, hidden, time: "two" }).map((r) => r.movie.id), ["m1", "m4", "m5", "m6"]);
  assert.deepEqual(eligible({}), []);
});

test("bracket: seeding keeps the favourites apart until the end", () => {
  assert.deepEqual(seedOrder(4), [1, 4, 2, 3]);
  assert.deepEqual(seedOrder(8), [1, 8, 4, 5, 2, 7, 3, 6]);
  for (const size of SIZES) {
    const order = seedOrder(size);
    assert.deepEqual([...order].sort((a, b) => a - b), Array.from({ length: size }, (_, i) => i + 1), "every seed once");
    for (let i = 0; i < size; i += 2) assert.equal(order[i] + order[i + 1], size + 1, "best plays worst in round one");
    // If the better seed always wins, 1 meets 2 in the final.
    const b = playOut(draw({ pool: ranked(size), size }), (m) => (Number(m.a.slice(1)) < Number(m.b.slice(1)) ? m.a : m.b));
    assert.equal(champion(b), "m1");
    assert.equal(runnerUp(b), "m2");
  }
});

test("bracket: best guesses takes the top of the list, luck of the draw takes any", () => {
  const pool = ranked(30);
  const best = draw({ pool, size: 8 });
  assert.deepEqual([...best.slots].sort(), ["m1", "m2", "m3", "m4", "m5", "m6", "m7", "m8"]);
  assert.equal(best.seeds.m1, 1);
  assert.equal(best.seeds.m8, 8);
  const luck = draw({ pool, size: 8, mode: "luck", rand: fixedRand() });
  assert.equal(luck.slots.length, 8);
  assert.equal(new Set(luck.slots).size, 8, "no movie twice");
  assert.ok(luck.slots.every((id) => pool.some((r) => r.movie.id === id)));
  assert.ok(luck.slots.some((id) => Number(id.slice(1)) > 8), "it reaches past the top 8");
  assert.equal(luck.seeds, null);
  assert.deepEqual(draw({ pool, size: 8, mode: "luck", rand: fixedRand() }).slots, luck.slots, "same numbers, same draw");
  assert.equal(draw({ pool: ranked(7), size: 8 }), null, "too few movies");
  assert.equal(draw({ pool, size: 6 }), null, "not a bracket size");
});

test("bracket: a whole bracket, match by match", () => {
  let b = draw({ pool: ranked(8), size: 8 });
  assert.equal(totalMatches(8), 7);
  assert.deepEqual([0, 1, 2].map((r) => roundName(8, r)), ["Quarter-finals", "Semi-finals", "Final"]);
  assert.equal(roundName(16, 0), "Round of 16");
  assert.equal(roundName(4, 0), "Semi-finals");

  let m = nextMatch(b);
  assert.deepEqual([m.a, m.b, m.number, m.total, m.name, m.inRound], ["m1", "m8", 1, 7, "Quarter-finals", 4]);
  assert.equal(choose(b, "m5"), b, "a movie that isn't in this match changes nothing");
  b = choose(b, "m8"); // an upset
  m = nextMatch(b);
  assert.deepEqual([m.a, m.b, m.number, m.match], ["m4", "m5", 2, 1]);
  b = choose(choose(choose(b, "m4"), "m2"), "m3");
  m = nextMatch(b);
  assert.deepEqual([m.name, m.a, m.b, m.number], ["Semi-finals", "m8", "m4", 5]);
  assert.equal(champion(b), null);
  assert.equal(runnerUp(b), null);
  b = choose(choose(b, "m8"), "m3");
  m = nextMatch(b);
  assert.deepEqual([m.name, m.a, m.b, m.inRound], ["Final", "m8", "m3", 1]);
  b = choose(b, "m8");
  assert.equal(nextMatch(b), null);
  assert.equal(champion(b), "m8");
  assert.equal(runnerUp(b), "m3");
  assert.deepEqual(beaten(b, "m8"), ["m1", "m4", "m3"]);
  assert.equal(choose(b, "m3"), b, "no picks after the final");

  const tree = rounds(b);
  assert.deepEqual(tree.map((r) => r.length), [4, 2, 1]);
  assert.deepEqual(tree[2][0], { a: "m8", b: "m3", winner: "m8" });

  // Undo steps back one pick at a time, right to the start.
  b = undo(b);
  assert.equal(champion(b), null);
  assert.equal(nextMatch(b).name, "Final");
  for (let i = 0; i < 10; i++) b = undo(b);
  assert.deepEqual(b.picks, []);
  assert.equal(nextMatch(b).number, 1);
});

test("bracket: every size ends with one champion after size - 1 picks", () => {
  for (const size of SIZES) for (const mode of ["best", "luck"]) {
    const start = draw({ pool: ranked(20), size, mode, rand: fixedRand(size) });
    const rand = fixedRand(size + 1);
    const b = playOut(start, (m) => (rand() < 0.5 ? m.a : m.b));
    assert.equal(b.picks.length, size - 1);
    assert.ok(start.slots.includes(champion(b)));
    assert.equal(beaten(b, champion(b)).length, Math.log2(size), "the champion won every round");
    const again = rematch(b, fixedRand(3));
    assert.deepEqual(again.picks, []);
    assert.deepEqual([...again.slots].sort(), [...start.slots].sort(), "a rematch has the same movies");
    if (mode === "best") assert.deepEqual(again.slots, start.slots);
  }
});

// ---- the real page ----
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const WATCHED = CATALOG.slice(0, 30);
const MARKED = CATALOG.slice(30, 70);

function fakeClaude(entries) {
  const rows = { people: [{ id: "u_me", data: { joinedAt: 1, welcomed: true, friends: [], entries } }] };
  const snap = (list) => ({ docs: list.map((r) => ({ id: r.id, data: () => r.data, exists: true })), metadata: { fromCache: false, hasPendingWrites: false } });
  const doc = () => ({ set: async () => {}, delete: async () => {}, get: async () => ({ exists: false, data: () => undefined }) });
  const collection = (path) => ({ where() { return this; }, onSnapshot(n) { setTimeout(() => n(snap(rows[path] || [])), 0); return () => {}; }, add: async () => ({}), doc });
  const user = { id: async () => "u_me", can: async () => true, profiles: async () => ({}) };
  const sample = Object.assign(async () => ({ text: "" }), { json: async () => ({}) });
  return { use: async (name) => ({ db: { collection, doc }, user, sample }[name] ?? null) };
}

// Waits until check() is true instead of a fixed pause, so a slow machine can't fail it.
async function until(check, what, ms = 8000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (check()) return;
    await wait(25);
  }
  assert.fail(`timed out waiting for: ${what}`);
}

async function page(marked) {
  const entries = {};
  WATCHED.forEach((m, i) => { entries[m.id] = { s: "watched", r: [4, 5, 3, 2.5][i % 4], at: 1000 + i }; });
  marked.forEach((m, i) => { entries[m.id] = { s: "want", at: 5000 + i }; });
  const html = await readFile(new URL("../dist/index.html", import.meta.url), "utf8");
  const errors = [];
  const vc = new VirtualConsole();
  vc.on("jsdomError", (e) => { if (!/Could not parse CSS|Not implemented/.test(e.message)) errors.push(e.message); });
  const dom = new JSDOM(html, { url: "https://moviemarkey.test/#library", runScripts: "dangerously", pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) { w.claude = fakeClaude(entries); } });
  const doc = dom.window.document;
  await until(() => doc.querySelector('[data-bk="open"]') && doc.querySelector(".lib-count"), "the Library to load");
  return { window: dom.window, doc, errors, entries };
}
const shownMatch = (doc) => doc.querySelector(".bk-duel")?.dataset.bkMatch;
const sides = (doc) => [...doc.querySelectorAll("#bk [data-bk-pick]")].map((b) => b.dataset.bkPick);
// Tap a side and wait for the next match (or the winner) to arrive.
async function pickSide(doc, at) {
  const before = shownMatch(doc);
  doc.querySelectorAll("#bk [data-bk-pick]")[at].click();
  await until(() => shownMatch(doc) !== before, "the next match");
}

test("Library: the Bracket button runs a whole bracket from your Marked list", async () => {
  const { window, doc, errors, entries } = await page(MARKED);
  const bk = doc.querySelector("#bk");
  try {
    assert.equal(bk.hidden, true, "closed until you tap the button");
    doc.querySelector('[data-bk="open"]').click();
    await until(() => !bk.hidden && doc.querySelector('[data-bk="start"]'), "the bracket to open");
    assert.equal(doc.querySelector(".bk-size.on").dataset.bkSize, "8", "starts on 8");
    assert.equal(doc.querySelectorAll(".bk-strip li").length, 8);

    doc.querySelector('[data-bk-size="4"]').click();
    assert.equal(doc.querySelectorAll(".bk-strip li").length, 4);
    doc.querySelector('[data-bk-mode="luck"]').click();
    assert.ok(doc.querySelector('[data-bk="redraw"]'), "luck of the draw can be drawn again");
    doc.querySelector('[data-bk-mode="best"]').click();
    doc.querySelector('[data-bk-size="8"]').click();

    doc.querySelector('[data-bk="start"]').click();
    await until(() => shownMatch(doc) === "1", "match 1");
    assert.equal(doc.querySelector(".bk-rname").textContent, "Quarter-finals");
    const first = sides(doc);
    assert.equal(first.length, 2);
    for (const id of first) assert.equal(entries[id]?.s, "want", "both movies come from the Marked list");
    assert.equal(doc.querySelector("#sheet").children.length, 0, "picking a poster doesn't open the movie");

    // Pick, then take it back: the same two movies return.
    await pickSide(doc, 0);
    assert.equal(shownMatch(doc), "2");
    assert.equal(doc.querySelector("#sheet").children.length, 0);
    doc.querySelector('#bk [data-bk="undo"]').click();
    await until(() => shownMatch(doc) === "1", "match 1 again");
    assert.deepEqual(sides(doc), first);

    // The arrow keys pick too, and the page's own shortcuts stay quiet meanwhile.
    doc.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    await until(() => shownMatch(doc) === "2", "match 2 after the right arrow");
    doc.dispatchEvent(new window.KeyboardEvent("keydown", { key: "/", bubbles: true }));
    await wait(60);
    assert.equal(window.location.hash, "#library", "\"/\" doesn't jump to Search behind the bracket");

    // The whole bracket, as a tree.
    doc.querySelector('#bk [data-bk="tree"]').click();
    assert.equal(doc.querySelectorAll(".bk-tree .bk-col").length, 4, "three rounds and the winner");
    assert.equal(doc.querySelectorAll(".bk-tree .bk-now").length, 1);
    assert.equal(doc.querySelector(".bk-tree .bk-w span").textContent, CATALOG.find((m) => m.id === first[1]).title);
    doc.querySelector('#bk [data-bk="tree"]').click();

    let last = null;
    for (let n = 2; n <= 7; n++) {
      assert.equal(shownMatch(doc), String(n));
      if (n === 7) { assert.equal(doc.querySelector(".bk-rname").textContent, "Final"); last = sides(doc)[0]; }
      doc.querySelectorAll("#bk [data-bk-pick]")[0].click();
      if (n < 7) await until(() => shownMatch(doc) === String(n + 1), `match ${n + 1}`);
    }
    await until(() => doc.querySelector(".bk-done"), "the winner");
    const title = CATALOG.find((m) => m.id === last).title;
    assert.equal(doc.querySelector(".bk-ct").textContent, title);
    assert.match(doc.querySelector(".bk-road").textContent, /^Beat .+ to get here\./);
    assert.equal(doc.querySelector(".bk-cbox .bk-w").textContent, title);
    assert.equal(doc.querySelector("#bk-live").textContent, `${title} wins the bracket.`);

    // "Let's watch this" opens the movie on top; the bracket stays underneath.
    doc.querySelector('.bk-done .btn.pri[data-open]').click();
    await until(() => doc.querySelector("#sheet .sheet"), "the movie to open");
    assert.equal(bk.hidden, false);

    // Rematch starts the same movies again; Esc closes.
    doc.querySelector('#bk [data-bk="rematch"]').click();
    await until(() => shownMatch(doc) === "1", "the rematch");
    assert.deepEqual(sides(doc), first);
    assert.deepEqual(errors, []);
  } finally { window.close(); }
});

test("Library: Esc closes the bracket, and fewer than 4 Marked movies gets a plain explanation", async () => {
  const { window, doc, errors } = await page(MARKED.slice(0, 3));
  const bk = doc.querySelector("#bk");
  try {
    doc.querySelector('[data-bk="open"]').click();
    await until(() => !bk.hidden, "the bracket to open");
    assert.match(bk.textContent, /needs at least 4 Marked movies you haven't watched\. You have 3\./);
    assert.equal(doc.querySelector('[data-bk="start"]'), null);
    assert.ok(doc.body.classList.contains("bk-lock"));
    doc.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await until(() => bk.hidden, "Esc to close it");
    assert.ok(!doc.body.classList.contains("bk-lock"));
    assert.equal(doc.querySelector(".bk-body").innerHTML, "");
    assert.deepEqual(errors, []);
  } finally { window.close(); }
});

test("bracket: it sits under an open movie, so \"Let's watch this\" opens on top of it", async () => {
  const z = (css, sel) => Number(new RegExp(`${sel.replace(".", "\\.")}\\{[^}]*z-index:(\\d+)`).exec(css)?.[1]);
  const bracket = z(await readFile(new URL("../src/styles/bracket.css", import.meta.url), "utf8"), ".bk");
  const movie = z(await readFile(new URL("../src/styles/components.css", import.meta.url), "utf8"), ".sheet-bg");
  assert.ok(bracket > 30, "above the tab bar");
  assert.ok(bracket < movie, `the bracket (${bracket}) must be under an open movie (${movie})`);
});
