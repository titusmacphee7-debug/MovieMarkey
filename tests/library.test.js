// The Library tab, laid out like Home and Search: the same poster cards, 48 at a time.
// Tested in the real built page (dist/index.html) with a pretend database holding a
// library of 500 watched movies and 60 Marked ones.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { JSDOM, VirtualConsole } from "jsdom";
import { CATALOG } from "../src/data/movies.js";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const WATCHED = CATALOG.slice(0, 500);
const MARKED = CATALOG.slice(500, 560);
const RATINGS = [4, 3.5, 5, 2.5, 4.5, 3];
const REVIEWED = WATCHED[499].id; // the newest watched movie, so it's on the first page

function library() {
  const entries = {};
  WATCHED.forEach((m, i) => { entries[m.id] = { s: "watched", r: RATINGS[i % RATINGS.length], at: 1000 + i }; });
  MARKED.forEach((m, i) => { entries[m.id] = { s: "want", at: 5000 + i }; });
  return entries;
}

function fakeClaude(entries) {
  const rows = {
    people: [{ id: "u_me", data: { joinedAt: 1, welcomed: true, friends: [], entries } }],
    "people/u_me/reviews": [{ id: REVIEWED, data: { text: "Loved it.", at: 9 } }],
  };
  const snap = (list) => ({ docs: list.map((r) => ({ id: r.id, data: () => r.data, exists: true })), metadata: { fromCache: false, hasPendingWrites: false } });
  const doc = () => ({ set: async () => {}, delete: async () => {}, get: async () => ({ exists: false, data: () => undefined }) });
  const collection = (path) => ({ where() { return this; }, onSnapshot(n) { setTimeout(() => n(snap(rows[path] || [])), 0); return () => {}; }, add: async () => ({}), doc });
  const user = { id: async () => "u_me", can: async () => true, profiles: async () => ({}) };
  const sample = Object.assign(async () => ({ text: "" }), { json: async () => ({}) });
  return { use: async (name) => ({ db: { collection, doc }, user, sample }[name] ?? null) };
}

async function page(entries = library()) {
  const html = await readFile(new URL("../dist/index.html", import.meta.url), "utf8");
  const errors = [];
  const vc = new VirtualConsole();
  vc.on("jsdomError", (e) => { if (!/Could not parse CSS|Not implemented/.test(e.message)) errors.push(e.message); });
  const dom = new JSDOM(html, { url: "https://moviemarkey.test/#library", runScripts: "dangerously", pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) { w.claude = fakeClaude(entries); } });
  await wait(500);
  return { window: dom.window, doc: dom.window.document, errors };
}
const cards = (doc) => [...doc.querySelectorAll("#view .grid.cards .card")];
const firstId = (doc) => cards(doc)[0].querySelector(".poster").dataset.open;
const sortBy = async (window, value) => {
  const sel = window.document.querySelector("#sort");
  sel.value = value;
  sel.dispatchEvent(new window.Event("change", { bubbles: true }));
  await wait(80);
};

test("Library: a library of 500 movies draws 48 Home-style cards, then Show more", async () => {
  const { window, doc, errors } = await page();
  assert.equal(cards(doc).length, 48, "the first page is 48 cards, not all 500");
  assert.equal(doc.querySelectorAll("#view .poster").length, 48, "nothing else draws posters");
  assert.match(doc.querySelector('[data-lib="watched"]').textContent, /500/);
  assert.match(doc.querySelector('[data-lib="want"]').textContent, /60/);

  // Your rating is on every Watched card, and each has a caption like Home and Search.
  for (const c of cards(doc)) {
    assert.match(c.querySelector(".pb")?.textContent || "", /★/, "your stars show on the poster");
    assert.ok(c.querySelector(".cap"), "a caption under the poster");
  }
  // The movie you reviewed carries the pen.
  assert.equal(firstId(doc), REVIEWED, "newest first");
  assert.ok(cards(doc)[0].querySelector(".cap .rvd"), "a reviewed movie shows the pen");
  assert.equal(doc.querySelectorAll("#view .cap .rvd").length, 1, "only reviewed movies show it");

  const more = doc.querySelector('[data-action="lib-more"]');
  assert.match(more.textContent, /452 left/);
  more.click();
  await wait(80);
  assert.equal(cards(doc).length, 96, "Show more adds 48");
  assert.match(doc.querySelector('[data-action="lib-more"]').textContent, /404 left/);
  assert.deepEqual(errors, []);
  window.close();
});

test("Library: sorting still works, and a new order starts back at one page", async () => {
  const { window, doc, errors } = await page();
  doc.querySelector('[data-action="lib-more"]').click();
  await wait(80);
  assert.equal(cards(doc).length, 96);

  await sortBy(window, "rating");
  assert.equal(cards(doc).length, 48, "a new order starts over at 48");
  assert.equal(cards(doc)[0].querySelector(".pb").textContent, "★★★★★", "best rated first");
  assert.ok(cards(doc).every((c) => c.querySelector(".pb").textContent === "★★★★★"), "500 movies hold more than 48 five-star ones");

  await sortBy(window, "title");
  const az = WATCHED.slice().sort((a, b) => a.title.localeCompare(b.title));
  assert.equal(cards(doc)[0].querySelector(".poster").getAttribute("aria-label"), az[0].title, "A to Z");

  await sortBy(window, "year");
  const newest = Math.max(...WATCHED.map((m) => m.year || 0));
  assert.equal(WATCHED.find((m) => m.id === firstId(doc)).year, newest, "newest year first");

  await sortBy(window, "recent");
  assert.equal(firstId(doc), WATCHED[499].id, "most recently added first");
  assert.deepEqual(errors, []);
  window.close();
});

test("Library: Marked uses the same cards, with no rating sort and no badge", async () => {
  const { window, doc, errors } = await page();
  doc.querySelector('[data-action="lib-more"]').click();
  await wait(80);
  doc.querySelector('[data-lib="want"]').click();
  await wait(80);
  assert.equal(cards(doc).length, 48, "switching lists starts back at one page");
  assert.equal(firstId(doc), MARKED[59].id, "most recently Marked first");
  assert.equal(doc.querySelectorAll("#view .pb").length, 0, "every card here is Marked, so no badge says so");
  assert.equal(doc.querySelector('#sort option[value="rating"]'), null, "you can't sort unwatched movies by your rating");
  assert.match(doc.querySelector('[data-action="lib-more"]').textContent, /12 left/);
  doc.querySelector('[data-action="lib-more"]').click();
  await wait(80);
  assert.equal(cards(doc).length, 60);
  assert.equal(doc.querySelector('[data-action="lib-more"]'), null, "no button once everything shows");
  assert.deepEqual(errors, []);
  window.close();
});

test("Library: an empty list has Markey pointing you to Search", async () => {
  const { window, doc, errors } = await page({});
  assert.equal(cards(doc).length, 0);
  assert.ok(doc.querySelector("#view .lib-empty .markey"), "Markey says it's empty");
  assert.match(doc.querySelector("#view .lib-empty").textContent, /Nothing here yet/);
  assert.equal(doc.querySelector("#view .lib-empty a.btn").getAttribute("href"), "#search");
  assert.equal(doc.querySelector("#sort"), null, "nothing to sort");
  assert.deepEqual(errors, []);
  window.close();
});
