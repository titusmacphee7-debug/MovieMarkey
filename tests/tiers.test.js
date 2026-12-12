// Tier list maker (#tiers): the rules (logic/tiers.js), then the real built page.
// Dragging itself needs a real screen (where is the pointer? what's under it?), which the
// pretend browser here doesn't have, so the page tests use the tap and keyboard ways of
// moving a movie. The "where does a dragged poster land" math is tested on its own.
import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { JSDOM as RealJSDOM, VirtualConsole } from "jsdom";
import { TIERS, TIER_KEYS, MAX_LISTS, MAX_MOVIES, TITLE_MAX, DEFAULT_TITLE, newList, emptySave, cleanSave, currentList, addList, putList, removeList,
  selectList, renameList, freeTitle, whereIs, countRanked, place, nudge, shiftTier, clearTiers, prune, tierForRating, autoFill, poolOf, poolGenres,
  dropIndex, asText, fileName, pictureLayout } from "../src/logic/tiers.js";
import { privacyView } from "../src/ui/privacy.js";

// Every page a test opens is closed when that test ends, pass or fail (an open page keeps
// the test run alive until GitHub gives up).
const openPages = [];
class JSDOM extends RealJSDOM {
  constructor(...args) { super(...args); openPages.push(this.window); }
}
afterEach(() => { for (const w of openPages.splice(0)) w.close(); });

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(check, what) {
  for (const end = Date.now() + 10_000; Date.now() < end; await wait(20)) {
    try { const v = check(); if (v) return v; } catch { /* not there yet */ }
  }
  assert.fail(`never happened: ${what}`);
}

const list = (tiers = {}) => ({ ...newList("Test", 1, () => 0.5), tiers: { S: [], A: [], B: [], C: [], D: [], ...tiers } });
const W = (id, r, at = 0, more = {}) => ({ movie: { id, title: id, year: 2000, genres: ["Drama"], director: "X", ...more }, e: { s: "watched", r, at } });

// ---- rules ----------------------------------------------------------------------------
test("tiers: five rows, S to D, each with its own colour", () => {
  assert.deepEqual(TIER_KEYS, ["S", "A", "B", "C", "D"]);
  assert.equal(new Set(TIERS.map((t) => t.colour)).size, 5);
});

test("tiers: placing a movie puts it in one row only, at the spot asked for", () => {
  let l = list();
  l = place(l, "a", "S");
  l = place(l, "b", "S");
  l = place(l, "c", "S", 0);
  assert.deepEqual(l.tiers.S, ["c", "a", "b"]);
  l = place(l, "a", "B");
  assert.deepEqual(l.tiers, { S: ["c", "b"], A: [], B: ["a"], C: [], D: [] });
  assert.deepEqual(whereIs(l, "a"), { tier: "B", index: 0 });
  assert.equal(countRanked(l), 3);
  // moving within a row: the spot is counted without the movie itself
  l = place(l, "c", "S", 1);
  assert.deepEqual(l.tiers.S, ["b", "c"]);
  // taking it off
  l = place(l, "b", null);
  assert.equal(whereIs(l, "b"), null);
});

test("tiers: a move that changes nothing hands back the very same list (so Undo isn't wasted)", () => {
  const l = list({ S: ["a", "b"] });
  assert.equal(place(l, "a", "S", 0), l);
  assert.equal(place(l, "zzz", null), l);
  assert.equal(place(l, "a", "Q"), l, "no such row");
  assert.equal(nudge(l, "a", -1), l, "already first");
  assert.equal(nudge(l, "b", 1), l, "already last");
  assert.equal(shiftTier(l, "a", -1), l, "already in the top row");
  assert.equal(prune(l, () => true), l);
});

test("tiers: the old list is never changed in place", () => {
  const l = list({ S: ["a"] });
  const copy = JSON.stringify(l);
  place(l, "b", "S"); nudge(l, "a", 1); clearTiers(l); autoFill(l, [W("z", 5)]); prune(l, () => false);
  assert.equal(JSON.stringify(l), copy);
});

test("tiers: left, right, up a row and down a row", () => {
  let l = list({ A: ["a", "b", "c"], B: ["x"] });
  l = nudge(l, "a", 1);
  assert.deepEqual(l.tiers.A, ["b", "a", "c"]);
  l = nudge(l, "c", -1);
  assert.deepEqual(l.tiers.A, ["b", "c", "a"]);
  l = shiftTier(l, "c", 1);
  assert.deepEqual(l.tiers.B, ["x", "c"]);
  l = shiftTier(l, "c", -1);
  l = shiftTier(l, "c", -1);
  assert.deepEqual(l.tiers.S, ["c"]);
  l = shiftTier(place(l, "c", "D"), "c", 1);
  assert.deepEqual(l.tiers.D, ["c"], "nothing below D");
});

test("tiers: a list holds no more than its limit", () => {
  let l = list({ S: Array.from({ length: MAX_MOVIES }, (_, i) => `m${i}`) });
  assert.equal(place(l, "extra", "A"), l, "full: a new movie is refused");
  l = place(l, "m0", "A");
  assert.equal(l.tiers.A[0], "m0", "but moving one that's already on it still works");
});

test("tiers: movies you un-watched drop off", () => {
  const l = prune(list({ S: ["a", "gone"], C: ["gone2", "b"] }), (id) => !id.startsWith("gone"));
  assert.deepEqual([l.tiers.S, l.tiers.C], [["a"], ["b"]]);
});

test("tiers: fill from your stars sorts unranked rated movies, and leaves hand-placed ones alone", () => {
  assert.deepEqual([5, 4.5, 4, 3.5, 3, 2.5, 2, 1.5, 0.5].map(tierForRating), ["S", "A", "A", "B", "B", "C", "C", "D", "D"]);
  assert.equal(tierForRating(undefined), null);
  assert.equal(tierForRating(0), null);
  const watched = [W("five-old", 5, 1), W("five-new", 5, 9), W("four", 4), W("half", 0.5), W("unrated", undefined), W("mine", 5)];
  const { list: l, added } = autoFill(list({ D: ["mine"] }), watched);
  assert.equal(added, 4);
  assert.deepEqual(l.tiers, { S: ["five-new", "five-old"], A: ["four"], B: [], C: [], D: ["mine", "half"] });
  assert.equal(autoFill(l, watched).added, 0, "a second press has nothing left to do");
});

test("tiers: Not ranked yet leaves out ranked movies, and follows the find box, genre and order", () => {
  const watched = [W("heat", 4, 5, { title: "Heat", genres: ["Crime"], director: "Michael Mann", year: 1995 }),
    W("up", 3, 9, { title: "Up", genres: ["Animation"], year: 2009 }), W("the-alien", 5, 1, { title: "The Alien", genres: ["Horror", "Crime"], year: 1979 }), W("placed", 5)];
  const l = list({ S: ["placed"] });
  const ids = (o) => poolOf(l, watched, o).map((x) => x.movie.id);
  assert.deepEqual(ids(), ["the-alien", "heat", "up"], "highest rated first");
  assert.deepEqual(ids({ sort: "recent" }), ["up", "heat", "the-alien"]);
  assert.deepEqual(ids({ sort: "title" }), ["the-alien", "heat", "up"], "A to Z skips a leading The");
  assert.deepEqual(ids({ sort: "year" }), ["up", "heat", "the-alien"]);
  assert.deepEqual(ids({ genre: "Crime" }), ["the-alien", "heat"]);
  assert.deepEqual(ids({ q: "mann" }), ["heat"]);
  assert.deepEqual(ids({ q: "  ALIEN 1979 " }), ["the-alien"]);
  assert.deepEqual(poolGenres(l, watched), [["Crime", 2], ["Animation", 1], ["Horror", 1]]);
});

test("tiers: a dragged poster lands where the pointer is, reading the row like text", () => {
  // two lines of three posters, each 90 wide and 135 tall, 10 apart
  const rects = [0, 1, 2, 3, 4, 5].map((i) => ({ left: (i % 3) * 100, top: Math.floor(i / 3) * 145, width: 90, height: 135 }));
  assert.equal(dropIndex(rects, 10, 50), 0, "left half of the first poster: before it");
  assert.equal(dropIndex(rects, 60, 50), 1, "right half of the first poster: after it");
  assert.equal(dropIndex(rects, 400, 50), 3, "past the end of line one: start of line two");
  assert.equal(dropIndex(rects, 130, 200), 4);
  assert.equal(dropIndex(rects, 500, 400), 6, "below everything: the end");
  assert.equal(dropIndex([], 5, 5), 0, "an empty row");
});

test("tiers: lists on the device can be added, switched, renamed and removed", () => {
  let save = emptySave();
  assert.equal(currentList(save), null);
  const a = newList("One", 1, () => 0.1);
  const b = newList("Two", 2, () => 0.2);
  save = addList(addList(save, a), b);
  assert.equal(currentList(save).title, "Two", "a new list becomes the one on screen");
  save = selectList(save, a.id);
  assert.equal(currentList(save).id, a.id);
  assert.equal(selectList(save, "nope"), save);
  save = putList(save, renameList(a, "   Scary    movies   "));
  assert.equal(currentList(save).title, "Scary movies");
  assert.equal(renameList(a, "").title, DEFAULT_TITLE);
  assert.equal(renameList(a, "x".repeat(99)).title.length, TITLE_MAX);
  assert.equal(freeTitle(save, "two"), "two 2");
  assert.equal(freeTitle(save, "Three"), "Three");
  save = removeList(save, a.id);
  assert.deepEqual([save.lists.length, save.current], [1, b.id]);
  for (let i = 0; i < 30; i++) save = addList(save, newList(`L${i}`, i, () => i / 100));
  assert.equal(save.lists.length, MAX_LISTS);
});

test("tiers: junk found in the browser's storage is made safe", () => {
  for (const junk of [null, 7, "x", [], { lists: "no" }]) assert.deepEqual(cleanSave(junk), emptySave());
  const save = cleanSave({ current: "ghost", lists: [
    null, { id: 5 }, { id: "ok", title: "<b>x</b>".repeat(40), at: "soon", tiers: { S: ["a", "a", 7, "", "b"], A: "nope", B: ["a", "c"], Z: ["zz"] } },
    { id: "ok", title: "same id again" },
  ] });
  assert.equal(save.lists.length, 1);
  assert.equal(save.current, "ok");
  assert.deepEqual(save.lists[0].tiers, { S: ["a", "b"], A: [], B: ["c"], C: [], D: [] });
  assert.equal(save.lists[0].title.length, TITLE_MAX);
  assert.equal(save.lists[0].at, 0);
  assert.equal(cleanSave({ lists: Array.from({ length: 40 }, (_, i) => ({ id: `l${i}` })) }).lists.length, MAX_LISTS);
  // what the page writes reads back the same
  const good = addList(emptySave(), place(newList("Mine", 3, () => 0.3), "heat-1995", "S"));
  assert.deepEqual(cleanSave(JSON.parse(JSON.stringify(good))), good);
});

test("tiers: as text and as a file name", () => {
  const l = { ...list({ S: ["a", "b"], C: ["c"] }), title: "Best Ever!" };
  assert.equal(asText(l, (id) => id.toUpperCase()), "Best Ever!\nS: A, B\nC: C");
  assert.equal(fileName("Best Ever!"), "moviemarkey-best-ever.png");
  assert.equal(fileName("???"), "moviemarkey-tier-list.png");
});

test("tiers: in the picture nothing overlaps and nothing falls off the edge", () => {
  for (const n of [0, 1, 9, 10, 61, 141, MAX_MOVIES]) {
    const ids = Array.from({ length: n }, (_, i) => `m${i}`);
    const L = pictureLayout(list({ S: ids.slice(0, Math.ceil(n / 2)), B: ids.slice(Math.ceil(n / 2)) }));
    assert.equal(L.total, n);
    assert.equal(L.rows.length, 5, "empty rows are still drawn");
    let bottom = L.headH;
    for (const r of L.rows) {
      assert.ok(r.y >= bottom, `row ${r.key} starts below the one above (${n} movies)`);
      bottom = r.y + r.h;
      for (const [i, t] of r.tiles.entries()) {
        assert.ok(t.x >= r.x + r.label && t.x + t.w <= r.x + r.w, `a poster stays inside row ${r.key} (${n} movies)`);
        assert.ok(t.y >= r.y && t.y + t.h <= r.y + r.h);
        const prev = r.tiles[i - 1];
        if (prev && prev.y === t.y) assert.ok(t.x >= prev.x + prev.w, "posters on a line don't overlap");
        else if (prev) assert.ok(t.y >= prev.y + prev.h, "lines don't overlap");
        assert.equal(Math.round(t.w * 1.5), t.h, "poster shape");
      }
    }
    assert.ok(bottom + L.footH <= L.height + 1 && L.width === 1200);
  }
});

// ---- the real page ----------------------------------------------------------------------
const KEY = "moviemarkey:tiers";
function fakeClaude(entries) {
  const rows = { people: [{ id: "u_me", data: { joinedAt: 1, welcomed: true, friends: [], entries } }] };
  const snap = (l) => ({ docs: l.map((r) => ({ id: r.id, data: () => r.data, exists: true })), metadata: { fromCache: false, hasPendingWrites: false } });
  const doc = () => ({ set: async () => {}, delete: async () => {}, get: async () => ({ exists: false, data: () => undefined }) });
  const collection = (path) => ({ where() { return this; }, onSnapshot(n) { setTimeout(() => n(snap(rows[path] || [])), 0); return () => {}; }, add: async () => ({}), doc });
  const user = { id: async () => "u_me", can: async () => true, profiles: async (ids) => Object.fromEntries(ids.map((id) => [id, { id, name: "Titus" }])) };
  const sample = Object.assign(async () => ({ text: "" }), { json: async () => ({}) });
  return { use: async (name) => ({ db: { collection, doc }, user, sample }[name] ?? null) };
}
const ENTRIES = {
  "heat-1995": { s: "watched", r: 5, at: 5 }, "up-2009": { s: "watched", r: 3, at: 4 }, "alien-1979": { s: "watched", r: 4, at: 3 },
  "jaws-1975": { s: "watched", at: 2 }, "coco-2017": { s: "want", at: 1 },
};

async function page({ saved, entries = ENTRIES, hash = "#tiers" } = {}) {
  const html = await readFile(new URL("../dist/index.html", import.meta.url), "utf8");
  const errors = [];
  const vc = new VirtualConsole();
  vc.on("jsdomError", (e) => { if (!/Could not parse CSS|Not implemented/.test(e.message)) errors.push(e.message); });
  const dom = new JSDOM(html, { url: `https://moviemarkey.test/${hash}`, runScripts: "dangerously", pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) { w.claude = fakeClaude(entries); if (saved !== undefined) w.localStorage.setItem(KEY, typeof saved === "string" ? saved : JSON.stringify(saved)); } });
  const { window } = dom;
  const doc = window.document;
  const $ = (s) => doc.querySelector(s);
  const idsIn = (zone) => [...doc.querySelectorAll(`[data-tl-tiles="${zone}"] .tl-tile`)].map((t) => t.dataset.tlId);
  const tap = (el) => el.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }));
  const tapTile = (id) => tap(doc.querySelector(`.tl-tile[data-tl-id="${id}"] .poster`));
  const key = (k) => doc.body.dispatchEvent(new window.KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
  const stored = () => JSON.parse(window.localStorage.getItem(KEY));
  const tiers = () => stored()?.lists.find((l) => l.id === stored().current)?.tiers;
  return { window, doc, $, errors, idsIn, tap, tapTile, key, stored, tiers };
}

test("Tier list page: your watched movies wait in Not ranked yet, best rated first", async () => {
  const p = await page();
  await until(() => p.idsIn("").length === 4, "the four watched movies show");
  assert.deepEqual(p.idsIn(""), ["heat-1995", "alien-1979", "up-2009", "jaws-1975"], "Marked (not watched) movies are left out");
  assert.equal(p.doc.querySelectorAll(".tl-row").length, 5);
  assert.equal(p.doc.title, "Tier list · MovieMarkey");
  assert.equal(p.window.localStorage.getItem(KEY), null, "just looking saves nothing");
  assert.equal(p.$(".tl-bar"), null);
  assert.ok(p.$('[data-tl="picture"]').disabled, "no picture of an empty list");
  assert.deepEqual(p.errors, []);
});

test("Tier list page: tap a poster then a row, and it's saved in this browser only", async () => {
  const p = await page();
  await until(() => p.idsIn("").length === 4, "the page draws");
  p.tapTile("heat-1995");
  await until(() => p.$(".tl-bar"), "the bar shows for the picked movie");
  assert.equal(p.$("#sheet").innerHTML.trim(), "", "tapping a poster here picks it; it doesn't open the movie");
  assert.match(p.$(".tl-bar").textContent, /Heat/);
  p.tap(p.$('.tl-label[data-tl-to="S"]'));
  await until(() => p.idsIn("S").length === 1, "Heat lands in S");
  assert.deepEqual(p.tiers(), { S: ["heat-1995"], A: [], B: [], C: [], D: [] });
  // the next unranked movie is picked, so the keys can rank a pile quickly
  await until(() => p.$('.tl-tile.tl-sel[data-tl-id="alien-1979"]'), "the next movie gets picked");
  p.key("a");
  await until(() => p.idsIn("A").length === 1, "A sends it to row A");
  p.key("s");
  await until(() => p.idsIn("S").length === 2, "S sends Up to row S");
  assert.deepEqual(p.tiers().S, ["heat-1995", "up-2009"]);
  // pick a ranked one and shuffle it with the arrows
  p.key("Escape");
  await until(() => !p.$(".tl-bar"), "Esc lets go");
  p.tapTile("up-2009");
  await until(() => p.$(".tl-bar"), "picked");
  p.key("ArrowLeft");
  await until(() => p.tiers().S[0] === "up-2009", "left arrow moves it one spot left");
  p.key("ArrowDown");
  await until(() => p.tiers().A.includes("up-2009"), "down arrow moves it a row down");
  assert.ok(p.$('.tl-tile.tl-sel[data-tl-id="up-2009"]'), "a ranked movie stays picked while you move it");
  p.key("Backspace");
  await until(() => !p.tiers().A.includes("up-2009"), "Backspace takes it off");
  p.key("z");
  await until(() => p.tiers().A.includes("up-2009"), "Z undoes the last change");
  assert.deepEqual(p.errors, []);
});

test("Tier list page: fill from my stars, empty the rows, rename, and a second list", async () => {
  const p = await page();
  await until(() => p.idsIn("").length === 4, "the page draws");
  p.tap(p.$('[data-tl="fill"]'));
  await until(() => p.idsIn("S").length === 1, "filled");
  assert.deepEqual(p.tiers(), { S: ["heat-1995"], A: ["alien-1979"], B: ["up-2009"], C: [], D: [] });
  assert.deepEqual(p.idsIn(""), ["jaws-1975"], "the unrated movie waits for you");
  assert.equal(p.$('[data-tl="fill"]'), null, "nothing left to fill, so the button goes");
  assert.equal(p.$('[data-tl="picture"]').disabled, false);

  const title = p.$("#tl-title");
  title.value = "  Crime   night ";
  title.dispatchEvent(new p.window.Event("input", { bubbles: true }));
  assert.equal(p.stored().lists[0].title, "Crime night");

  p.tap(p.$('[data-tl="clear"]'));
  await until(() => p.$('[data-tl="clear-yes"]'), "it asks first");
  assert.equal(p.tiers().S.length, 1, "asking changes nothing");
  p.tap(p.$('[data-tl="clear-yes"]'));
  await until(() => p.idsIn("").length === 4, "emptied");
  p.tap(p.$('[data-tl="undo"]'));
  await until(() => p.idsIn("S").length === 1, "Undo brings the rows back");

  p.tap(p.$('[data-tl="new"]'));
  await until(() => p.stored().lists.length === 2, "a second list");
  await until(() => p.$("#tl-list") && p.idsIn("").length === 4, "the new list starts empty, with a menu to switch");
  const menu = p.$("#tl-list");
  menu.value = p.stored().lists[0].id;
  menu.dispatchEvent(new p.window.Event("change", { bubbles: true }));
  await until(() => p.idsIn("S").length === 1, "back on the first list");
  p.tap(p.$('[data-tl="delete"]'));
  await until(() => p.$('[data-tl="delete-yes"]'), "it asks first");
  p.tap(p.$('[data-tl="delete-yes"]'));
  await until(() => p.stored().lists.length === 1 && p.idsIn("S").length === 0, "deleted; the other list shows");
  assert.deepEqual(p.errors, []);
});

test("Tier list page: a saved list comes back, minus a movie you've since un-watched, and attack text stays text", async () => {
  const ATTACK = '"><img src=x onerror="window.__pwned=1">';
  const p = await page({ saved: { v: 1, current: "l1", lists: [{ id: "l1", title: ATTACK, at: 1, tiers: { S: ["heat-1995", "coco-2017", "not-a-movie"], A: [ATTACK], B: ["up-2009"], C: [], D: [] } }] } });
  await until(() => p.idsIn("S").length === 1, "the saved list draws");
  assert.deepEqual([p.idsIn("S"), p.idsIn("A"), p.idsIn("B")], [["heat-1995"], [], ["up-2009"]]);
  assert.equal(p.$("#tl-title").value, ATTACK.slice(0, 40));
  assert.equal(p.window.__pwned, undefined);
  assert.equal(p.doc.querySelector("#view img[src=x]"), null);
  assert.deepEqual(p.errors, []);
});

test("Tier list page: broken storage doesn't break the page, and no watched movies gets a friendly note", async () => {
  const p = await page({ saved: "{not json", entries: {} });
  await until(() => p.$("#tiers-root .tl-blank"), "the note shows");
  assert.match(p.$("#tiers-root").textContent, /haven't marked any yet/);
  assert.deepEqual(p.errors, []);
});

test("Taste and Library link to the tier list", async () => {
  const p = await page({ hash: "#taste" });
  await until(() => p.$('#view a[href="#tiers"]'), "Taste has the link");
  p.window.location.hash = "#library";
  await until(() => p.$('#view[data-tab="library"] a[href="#tiers"]'), "Library's Watched list has the link");
  assert.deepEqual(p.errors, []);
});

// ---- the privacy pages say so -------------------------------------------------------------
test("what we store and the Privacy Policy both say tier lists stay on your device", async () => {
  for (const web of [true, false]) {
    const html = privacyView({}, web);
    const device = html.slice(html.indexOf("On this device only"), html.indexOf("Never saved"));
    assert.match(device, /Tier lists you make/, `"On this device only" lists them (${web ? "website" : "artifact"})`);
    assert.match(device, /never sent to us/);
  }
  const policy = await readFile(new URL("../site/privacy.html", import.meta.url), "utf8");
  const section = policy.slice(policy.indexOf("Cookies and storage on your device"), policy.indexOf("Your data, your control"));
  assert.match(section, /Tier lists you make/);
  assert.match(section, /signing out erases them/);
});

test("signing out, deleting your data and deleting your account all forget tier lists", async () => {
  const src = await readFile(new URL("../src/ui/settings-events.js", import.meta.url), "utf8");
  assert.equal(src.match(/forgetTiers\(\)/g)?.length, 3);
  for (const line of ['"sign-out"', "auth.deleteAccount()", "store.deleteMine()"]) {
    assert.match(src.split("\n").find((l) => l.includes(line)) || "", /forgetTiers\(\)/, `${line} forgets them`);
  }
});

test("tier lists never reach the database: the only place they're written is this browser", async () => {
  for (const f of ["src/ui/tiers-state.js", "src/ui/tiers-events.js", "src/ui/tiers-picture.js", "src/ui/views/tiers.js", "src/logic/tiers.js"]) {
    const src = await readFile(new URL(`../${f}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /store\.(set|save|update|add|send|write)|supabase|fetch\(/, `${f} saves nothing to the server`);
  }
});
