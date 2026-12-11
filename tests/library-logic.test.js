// The Library tab's rules (logic/library.js): sorting, the find box, quick filters,
// "Did you watch it?" check-ins and the small bits of wording.
import test from "node:test";
import assert from "node:assert/strict";
import { SORTS, sortFor, sortList, titleKey, findIn, applyFilter, filterCounts, hoursOf, checkIns, agoText, lengthText, CHECKIN_AFTER } from "../src/logic/library.js";

const DAY = 86400000;
const NOW = Date.UTC(2026, 11, 11);
const mk = (id, title, more = {}, e = {}) => ({ movie: { id, title, year: 2000, runtime: 100, director: "Someone", cast: [], ...more }, e: { s: "watched", at: 1, ...e } });
const ids = (list) => list.map((x) => x.movie.id);

test("library sort: titles ignore The, A and An", () => {
  assert.equal(titleKey("The Godfather"), "godfather");
  assert.equal(titleKey("A Quiet Place"), "quiet place");
  assert.equal(titleKey("An Education"), "education");
  assert.equal(titleKey("A"), "a", "a title that is only the word keeps it");
  assert.equal(titleKey("Them"), "them", "only whole words are dropped");
  const list = [mk("t", "The Matrix"), mk("a", "Alien"), mk("z", "Zodiac"), mk("q", "A Quiet Place")];
  assert.deepEqual(ids(sortList(list, "title")), ["a", "t", "q", "z"]);
});

test("library sort: ties come out the same way every time, newest first", () => {
  const list = [mk("old", "B", {}, { r: 4, at: 10 }), mk("new", "A", {}, { r: 4, at: 20 }), mk("top", "C", {}, { r: 5, at: 5 }), mk("none", "D", {}, { at: 30 })];
  assert.deepEqual(ids(sortList(list, "rating")), ["top", "new", "old", "none"]);
  assert.deepEqual(ids(sortList(list, "rating-low")), ["new", "old", "top", "none"], "unrated movies go last both ways");
  assert.deepEqual(ids(sortList(list, "oldest")), ["top", "old", "new", "none"]);
  assert.deepEqual(ids(list), ["old", "new", "top", "none"], "the list passed in is left alone");
});

test("library sort: shortest first puts unknown lengths last, and Markey's guess ranks Marked", () => {
  const list = [mk("long", "L", { runtime: 180 }), mk("unknown", "U", { runtime: null }), mk("short", "S", { runtime: 80 })];
  assert.deepEqual(ids(sortList(list, "short")), ["short", "long", "unknown"]);
  const guess = { long: 4.5, short: 3 };
  assert.deepEqual(ids(sortList(list, "guess", (id) => guess[id] ?? null)), ["long", "short", "unknown"]);
});

test("library sort: each list only offers orders that make sense for it", () => {
  assert.equal(SORTS.want.rating, undefined, "you can't sort unwatched movies by your stars");
  assert.equal(SORTS.watched.guess, undefined);
  assert.equal(sortFor("want", "rating"), "recent");
  assert.equal(sortFor("watched", "rating"), "rating");
  assert.equal(sortFor("watched", "__proto__"), "recent");
});

test("library find: every word must match the title, director or cast; accents don't matter", () => {
  const list = [mk("am", "Amélie", { director: "Jean-Pierre Jeunet", cast: ["Audrey Tautou"] }), mk("al", "Alien", { director: "Ridley Scott" })];
  assert.deepEqual(ids(findIn(list, "amelie")), ["am"]);
  assert.deepEqual(ids(findIn(list, "ridley")), ["al"]);
  assert.deepEqual(ids(findIn(list, "audrey amelie")), ["am"]);
  assert.deepEqual(ids(findIn(list, "alien tautou")), []);
  assert.equal(findIn(list, "   ").length, 2, "an empty box shows everything");
});

test("library filters: Loved, Reviewed, Not rated yet, This year", () => {
  const list = [mk("five", "A", {}, { r: 5, at: NOW - DAY }), mk("four", "B", {}, { r: 4, at: NOW - 500 * DAY }), mk("none", "C", {}, { at: NOW - 400 * DAY })];
  const opts = { reviews: { four: { text: "ok" } }, now: NOW };
  assert.deepEqual(filterCounts(list, opts), { all: 3, loved: 1, reviewed: 1, unrated: 1, year: 1 });
  assert.deepEqual(ids(applyFilter(list, "loved", opts)), ["five"]);
  assert.deepEqual(ids(applyFilter(list, "reviewed", opts)), ["four"]);
  assert.deepEqual(ids(applyFilter(list, "unrated", opts)), ["none"]);
  assert.equal(applyFilter(list, "nonsense", opts).length, 3);
});

test("library check-ins: only movies Marked 3+ weeks ago, oldest first, three at most, minus Not yet", () => {
  const want = (id, daysAgo) => mk(id, id, {}, { s: "want", at: NOW - daysAgo * DAY });
  const list = [want("fresh", 20), want("edge", 21), want("b", 40), want("a", 90), want("c", 30), mk("seen", "seen", {}, { at: NOW - 99 * DAY })];
  assert.equal(CHECKIN_AFTER, 21 * DAY);
  assert.deepEqual(ids(checkIns(list, { now: NOW })), ["a", "b", "c"]);
  assert.deepEqual(ids(checkIns(list, { now: NOW, skipped: { a: true } })), ["b", "c", "edge"]);
  assert.deepEqual(checkIns([want("nodate", 0), { ...want("zero", 0), e: { s: "want" } }], { now: NOW }), [], "no date saved, no question");
});

test("library wording: how long ago, and movie lengths", () => {
  assert.equal(agoText(NOW - 21 * DAY, NOW), "3 weeks ago");
  assert.equal(agoText(NOW - 59 * DAY, NOW), "8 weeks ago");
  assert.equal(agoText(NOW - 75 * DAY, NOW), "2 months ago");
  assert.equal(agoText(NOW - 800 * DAY, NOW), "over a year ago");
  assert.equal(lengthText(112), "1h 52m");
  assert.equal(lengthText(120), "2h");
  assert.equal(lengthText(45), "45m");
  assert.equal(lengthText(null), "");
  assert.equal(hoursOf([mk("a", "A", { runtime: 90 }), mk("b", "B", { runtime: 150 }), mk("c", "C", { runtime: null })]), 4);
});
