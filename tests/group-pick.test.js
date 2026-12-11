// The group movie picker (NOD-394): the math (logic/group-pick.js) and what the Friends tab
// draws (ui/group-pick.js).
import test from "node:test";
import assert from "node:assert/strict";
import { groupPick, groupReason } from "../src/logic/group-pick.js";
import { recommend } from "../src/logic/recommend.js";
import { groupSection } from "../src/ui/group-pick.js";

const mv = (id, genres, director = `${id}-dir`) => ({ id, title: id, year: 2010, genres, director, cast: [`${id}-star`], runtime: 100 });
const MOVIES = [
  mv("h1", ["Horror"]), mv("h2", ["Horror"]), mv("h3", ["Horror"]),
  mv("c1", ["Comedy"]), mv("c2", ["Comedy"]), mv("c3", ["Comedy"]),
  mv("a1", ["Adventure"]),
  // not watched by anyone yet:
  mv("scream", ["Horror"]), mv("laughs", ["Comedy"]), mv("quest", ["Adventure"]), mv("drama", ["Drama"]),
];
const w = (r) => ({ s: "watched", r });
const want = { s: "want" };
// You love horror and can't stand comedy. Sam is the exact opposite. You both liked a1.
const ME = { id: "me", entries: { h1: w(5), h2: w(5), h3: w(5), c1: w(1), c2: w(1), c3: w(1), a1: w(4) } };
const SAM = { id: "sam", entries: { c1: w(5), c2: w(5), c3: w(5), h1: w(1), h2: w(1), h3: w(1), a1: w(4) } };

test("group pick: when tastes clash, the pick is one nobody hates, not one person's favourite", () => {
  // Alone, Markey would pick horror for you.
  const mine = recommend({ myEntries: ME.entries, movies: MOVIES, limit: 1 });
  assert.equal(mine[0].movie.id, "scream");

  const { fresh, marked } = groupPick({ people: [ME, SAM], movies: MOVIES });
  assert.deepEqual(marked, []);
  assert.equal(fresh[0].movie.id, "quest", "the adventure you'd both like wins");
  const order = fresh.map((r) => r.movie.id);
  assert.ok(order.indexOf("scream") > order.indexOf("drama"), "Sam's least favourite sinks below a neutral movie");
  assert.ok(order.indexOf("laughs") > order.indexOf("drama"), "and so does yours");
  // Only movies nobody has watched.
  assert.deepEqual([...order].sort(), ["drama", "laughs", "quest", "scream"]);
  // Each pick carries everyone's guess and the lowest one.
  assert.deepEqual(fresh[0].guesses.map((g) => g.id), ["me", "sam"]);
  assert.ok(fresh[0].low.score <= Math.max(...fresh[0].guesses.map((g) => g.score)));
});

test("group pick: three friends get a ranked list, movies marked by more of you first, each with its reason", () => {
  const ana = { id: "ana", entries: { a1: w(4), scream: want, quest: want, laughs: want } };
  const me = { ...ME, entries: { ...ME.entries, quest: want, scream: want } };
  const sam = { ...SAM, entries: { ...SAM.entries, quest: want } };
  const leo = { id: "leo", entries: { a1: w(3), drama: w(4) } }; // leo has seen drama, so nobody gets it
  const { marked, fresh } = groupPick({ people: [me, sam, ana, leo], movies: MOVIES });
  assert.deepEqual(marked.map((r) => r.movie.id), ["quest", "scream"]);
  assert.equal(groupReason(marked[0].reason, String), "3 of you marked this");
  assert.equal(groupReason(marked[1].reason, String), "2 of you marked this");
  assert.deepEqual(fresh.map((r) => r.movie.id), ["laughs"], "drama is out (Leo watched it), marked movies are in the first list");
  assert.equal(groupReason(fresh[0].reason, (id) => (id === "ana" ? "Ana" : id)), "On Ana's Marked list");
});

test("group pick: the reasons read well for two people, a whole group, and your own list", () => {
  assert.equal(groupReason({ type: "marked", count: 2, of: 2 }, String), "You both marked this");
  assert.equal(groupReason({ type: "marked", count: 4, of: 4 }, String), "All 4 of you marked this");
  assert.equal(groupReason({ type: "theirs", who: "me", mine: true }, String), "On your Marked list");
  assert.equal(groupReason({ type: "floor", stars: 3.5 }, String), "Everyone's guess is 3.5 stars or more");
});

test("group pick: no friends picked or nothing left means nothing to show, and Not interested is never picked", () => {
  assert.deepEqual(groupPick({ people: [ME], movies: MOVIES }), { marked: [], fresh: [] });
  const { fresh } = groupPick({ people: [ME, SAM], movies: MOVIES, hidden: { quest: true } });
  assert.equal(fresh.some((r) => r.movie.id === "quest"), false);
});

test("group pick on the Friends tab: chips first, then picks with everyone's stars; names are made safe", () => {
  const ATTACK = `<img src=x onerror="window.__pwned=1">`;
  const names = { sam: ATTACK };
  const ctx = (groupWho) => ({
    state: { meId: "me", me: { entries: ME.entries, hidden: {}, starter: null }, nightsOn: false, mode: "shared" },
    ui: { groupWho },
    friends: [{ id: "sam", entries: SAM.entries }],
    allMovies: MOVIES,
    isExcluded: () => false,
    nameOf: (id) => names[id] || "Someone",
    profileOf: (id) => ({ name: names[id] || "Someone", avatarUrl: "" }),
  });
  const closed = groupSection(ctx([]));
  assert.match(closed, /Pick for the group/);
  assert.match(closed, /data-group-who="sam" aria-pressed="false"/);
  assert.equal(closed.includes("gp-card"), false);
  const open = groupSection(ctx(["sam"]));
  assert.match(open, /None of you have seen these/);
  assert.match(open, /data-open="quest"/);
  assert.match(open, /You \d\.\d★ · /);
  assert.equal(open.includes("<img src=x"), false);
  // No friends: nothing at all.
  assert.equal(groupSection({ ...ctx([]), friends: [] }), "");
});
