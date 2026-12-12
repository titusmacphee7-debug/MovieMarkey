// Challenges (NOD-442): the counting and the leaderboard (logic/challenges.js), saving
// through the Supabase adapter with a pretend database, Copy my data and Delete my data,
// the badges they earn, and what the page draws.
// The database rules themselves (who can see a challenge) are in tests/sql.test.js.
import test from "node:test";
import assert from "node:assert/strict";
import {
  progressOf, standings, challengeStats, sortChallenges, checkChallenge, validateChallenge, phaseOf, daysLeft,
  ruleText, windowText, titleOf, quickStarts, counts, dayOf, addDays, validDay, endOf,
} from "../src/logic/challenges.js";
import { achievementStats, evaluateAchievements, byAchievementId, ACHIEVEMENTS } from "../src/logic/achievements.js";
import { createSupabaseAdapter } from "../src/store/adapters/supabase.js";
import { createStore } from "../src/store/store.js";
import { challengesView, challengesStrip } from "../src/ui/views/challenges.js";
import { privacyView } from "../src/ui/privacy.js";
import { readFile } from "node:fs/promises";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const DAY = 86400000;
const NOW = new Date(2026, 9, 15, 12, 0).getTime(); // Oct 15, 2026, noon on this machine
const ME = "00000000-0000-0000-0000-00000000000a";
const SAM = "00000000-0000-0000-0000-00000000000b";
const ANA = "00000000-0000-0000-0000-00000000000c";
const ATTACK = `<img src=x onerror="window.__pwned=1"><script>window.__pwned=1</script>`;

const MOVIES = [
  { id: "halloween-1978", title: "Halloween", year: 1978, genres: ["Horror"] },
  { id: "scream-1996", title: "Scream", year: 1996, genres: ["Horror", "Mystery"] },
  { id: "alien-1979", title: "Alien", year: 1979, genres: ["Horror", "Sci-Fi"] },
  { id: "up-2009", title: "Up", year: 2009, genres: ["Animation"] },
  { id: "heat-1995", title: "Heat", year: 1995, genres: ["Crime"] },
];
const byId = new Map(MOVIES.map((m) => [m.id, m]));
const at = (month, day) => new Date(2026, month - 1, day, 20).getTime();
const HORROR = { id: "c1", host: ME, name: "", kind: "genre", target: "Horror", goal: 2, start: "2026-10-01", end: "2026-10-31", members: [] };

// ---- the counting -----------------------------------------------------------------
test("counting: only movies that fit, marked Watched between the first and last day", () => {
  const entries = {
    "halloween-1978": { s: "watched", at: at(10, 3) },
    "scream-1996": { s: "watched", at: at(9, 30) },   // the day before: doesn't count
    "alien-1979": { s: "watched", at: at(10, 31) },   // the last day counts in full
    "up-2009": { s: "watched", at: at(10, 5) },       // not Horror
    "heat-1995": { s: "want", at: at(10, 6) },        // only Marked
  };
  const p = progressOf(HORROR, entries, byId);
  assert.equal(p.count, 2);
  assert.deepEqual(p.ids, ["halloween-1978", "alien-1979"]);
  assert.equal(p.finishedAt, at(10, 31), "finished when the goal-th movie was marked");
  assert.equal(progressOf({ ...HORROR, goal: 3 }, entries, byId).finishedAt, null);
  // The day after the last day doesn't count either.
  const late = { "scream-1996": { s: "watched", at: endOf("2026-10-31") } };
  assert.equal(progressOf(HORROR, late, byId).count, 0);
});

test("counting: each kind of challenge", () => {
  assert.equal(counts({ kind: "any" }, "x", undefined), true, "any movie, even one the page doesn't know");
  assert.equal(counts({ kind: "genre", target: "Horror" }, "up-2009", byId.get("up-2009")), false);
  assert.equal(counts({ kind: "decade", target: "1970s" }, "alien-1979", byId.get("alien-1979")), true);
  assert.equal(counts({ kind: "decade", target: "1970s" }, "heat-1995", byId.get("heat-1995")), false);
  assert.equal(counts({ kind: "genre", target: "Horror" }, "nope-2022", undefined), false, "unknown movie: no genre to check");
});

// ---- the leaderboard ----------------------------------------------------------------
test("leaderboard: first to finish wins; then most movies; ties share a place; invites wait at the side", () => {
  const c = { ...HORROR, goal: 2, members: [
    { person: ME, status: "joined", progress: 0, finishedAt: null },
    { person: SAM, status: "joined", progress: 0, finishedAt: null },
    { person: ANA, status: "joined", progress: 2, finishedAt: at(10, 2) }, // not a friend: her reported count
    { person: "dee", status: "joined", progress: 1, finishedAt: null },
    { person: "eve", status: "invited", progress: 0, finishedAt: null },
  ] };
  const entries = {
    [ME]: { "halloween-1978": { s: "watched", at: at(10, 3) }, "alien-1979": { s: "watched", at: at(10, 4) } },
    [SAM]: { "scream-1996": { s: "watched", at: at(10, 6) } },
  };
  const s = standings(c, { meId: ME, entriesOf: (id) => entries[id] || null, byId });
  assert.deepEqual(s.joined.map((r) => [r.person, r.rank, r.count, r.done]), [
    [ANA, 1, 2, true], [ME, 2, 2, true], [SAM, 3, 1, false], ["dee", 3, 1, false],
  ]);
  assert.equal(s.winner, ANA);
  assert.deepEqual(s.invited.map((r) => r.person), ["eve"]);
  assert.equal(s.me.rank, 2);
  // Alone in a challenge, finishing isn't "winning".
  const solo = standings({ ...HORROR, members: [{ person: ME, status: "joined", progress: 0, finishedAt: null }] }, { meId: ME, entriesOf: (id) => entries[id], byId });
  assert.equal(solo.me.done, true);
  assert.equal(solo.winner, null);
  assert.deepEqual(challengeStats([c], { meId: ME, entriesOf: (id) => entries[id] || null, byId }), { done: 1, won: 0 });
});

test("leaderboard: a friend's count comes from their movies, so it's never stale", () => {
  const c = { ...HORROR, members: [{ person: SAM, status: "joined", progress: 0, finishedAt: null }] };
  const s = standings(c, { meId: ME, entriesOf: () => ({ "scream-1996": { s: "watched", at: at(10, 6) } }), byId });
  assert.equal(s.joined[0].count, 1, "the 0 Sam's app last reported is ignored");
});

test("sorting: invites, running, starting soon and finished, each in a sensible order", () => {
  const mk = (id, start, end, status = "joined") => ({ ...HORROR, id, start, end, members: [{ person: ME, status, progress: 0, finishedAt: null }] });
  const list = [
    mk("over", "2026-09-01", "2026-09-30"),
    mk("later", "2026-10-01", "2026-12-31"),
    mk("sooner", "2026-10-10", "2026-10-20"),
    mk("soon", "2026-11-01", "2026-11-30"),
    mk("asked", "2026-10-01", "2026-10-31", "invited"),
    mk("asked-over", "2026-09-01", "2026-09-30", "invited"),
    { ...mk("left", "2026-10-01", "2026-10-31"), members: [] },
  ];
  const s = sortChallenges(list, ME, NOW);
  assert.deepEqual(Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.map((c) => c.id)])), {
    invites: ["asked"], on: ["sooner", "later"], soon: ["soon"], over: ["over"],
  });
  assert.equal(phaseOf(list[1], NOW), "on");
  assert.equal(daysLeft({ end: "2026-10-15" }, NOW), 1, "the last day is still a day left");
});

// ---- words ------------------------------------------------------------------------
test("words: the rule, the dates and the title read like a person wrote them", () => {
  assert.equal(ruleText({ kind: "genre", target: "Horror", goal: 10 }), "Watch 10 Horror movies");
  assert.equal(ruleText({ kind: "decade", target: "1980s", goal: 1 }), "Watch 1 movie from the 1980s");
  assert.equal(ruleText({ kind: "any", goal: 15 }), "Watch 15 movies");
  assert.equal(windowText(HORROR, NOW), "in October");
  assert.equal(titleOf({ ...HORROR, goal: 10 }, NOW), "10 Horror movies in October");
  assert.equal(titleOf({ ...HORROR, name: "Spooky season" }, NOW), "Spooky season");
  assert.equal(titleOf({ kind: "any", goal: 15, start: "2026-10-15", end: "2027-01-10" }, NOW), "15 movies by Jan 10, 2027");
  assert.equal(windowText({ start: "2026-10-15", end: "2026-11-13" }, NOW), "Oct 15 – Nov 13");
});

// ---- before saving ------------------------------------------------------------------
test("checks: what can and can't be started", () => {
  const ok = { kind: "genre", target: "Horror", goal: 10, start: "2026-10-01", end: "2026-10-31", invite: [SAM], friends: [SAM] };
  assert.equal(checkChallenge(ok, NOW), "");
  assert.match(checkChallenge({ ...ok, target: "Spooky" }, NOW), /Pick a genre/);
  assert.match(checkChallenge({ ...ok, kind: "decade", target: "1890s" }, NOW), /Pick a decade/);
  assert.match(checkChallenge({ ...ok, kind: "series", target: "nope" }, NOW), /Pick a series/);
  assert.match(checkChallenge({ ...ok, goal: 0 }, NOW), /at least 1/);
  assert.match(checkChallenge({ ...ok, goal: 101 }, NOW), /100 movies at most/);
  assert.match(checkChallenge({ ...ok, goal: 2.5 }, NOW), /at least 1/);
  assert.match(checkChallenge({ ...ok, end: "2026-09-30", start: "2026-09-01" }, NOW), /already be over/);
  assert.match(checkChallenge({ ...ok, end: "2026-09-30" }, NOW), /after the first day/);
  assert.match(checkChallenge({ ...ok, start: "2026-08-01" }, NOW), /up to a month ago/);
  assert.match(checkChallenge({ ...ok, end: "2027-12-31" }, NOW), /a year at most/);
  assert.match(checkChallenge({ ...ok, start: "2026-02-31" }, NOW), /first and last day/);
  assert.match(checkChallenge({ ...ok, invite: [ANA] }, NOW), /only invite friends/);
  assert.match(checkChallenge({ ...ok, name: "x".repeat(61) }, NOW), /60 letters/);
  assert.equal(checkChallenge({ ...ok, invite: [] }, NOW), "", "a challenge just for you is fine");
  assert.equal(validDay("2026-02-29"), false);
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
});

test("quick starts: every one passes the checks as it is", () => {
  for (const now of [NOW, new Date(2026, 11, 12).getTime(), new Date(2027, 0, 31).getTime()]) {
    const list = quickStarts(now, { going: [{ id: "the-matrix", name: "The Matrix", total: 4, seen: 1 }] });
    assert.ok(list.some((q) => q.key === "series"), "a series you're partway through is offered");
    for (const q of list) assert.equal(checkChallenge({ ...q, invite: [], friends: [] }, now), "", `${q.key} on ${dayOf(now)}`);
  }
  // One for the season, only when it's near: Horror in October, holiday movies in December.
  assert.equal(quickStarts(NOW)[0].key, "spooky");
  assert.equal(quickStarts(new Date(2026, 11, 12).getTime())[0].key, "holiday");
  assert.equal(quickStarts(new Date(2026, 3, 12).getTime()).some((q) => q.key === "spooky" || q.key === "holiday"), false);
});

test("reading: odd challenges from the database are dropped or cleaned", () => {
  const raw = { host: SAM, name: ` ${"n".repeat(80)}`, kind: "genre", target: "Horror", goal: 5, start: "2026-10-01", end: "2026-10-31",
    members: [{ person: ME, status: "joined", progress: 3, finishedAt: null }, { person: ME, status: "joined" }, { person: "__proto__" }, { person: SAM, status: "boss", progress: -4 }] };
  const c = validateChallenge(raw, "c1");
  assert.equal(c.name.length, 59, "trimmed to 60, then the space");
  assert.deepEqual(c.members, [{ person: ME, status: "joined", progress: 3, finishedAt: null }, { person: SAM, status: "invited", progress: 0, finishedAt: null }]);
  for (const bad of [{ kind: "cash" }, { goal: 0 }, { goal: 101 }, { start: "soon" }, { end: "2026-09-01" }, { target: "" }]) {
    assert.equal(validateChallenge({ ...raw, ...bad }, "c1"), null, JSON.stringify(bad));
  }
  assert.equal(validateChallenge(raw, "__proto__"), null);
});

// ---- badges -------------------------------------------------------------------------
test("badges: finishing and winning challenges earn the new Challenges badges", () => {
  const ids = ACHIEVEMENTS.map((a) => a.id);
  assert.equal(new Set(ids).size, ids.length, "ids are all different");
  const names = ACHIEVEMENTS.map((a) => a.name);
  assert.equal(new Set(names).size, names.length, "names are all different");
  const earned = (challenges) => evaluateAchievements(achievementStats({ entries: {} }, byId, { challenges })).filter((a) => a.done).map((a) => a.id);
  assert.deepEqual(earned({ done: 3, won: 1 }).filter((id) => id.startsWith("challenges-")).sort(), ["challenges-done-1", "challenges-done-3", "challenges-won-1"]);
  assert.deepEqual(earned(undefined).filter((id) => id.startsWith("challenges-")), [], "no challenges, no badges");
  assert.equal(byAchievementId.get("challenges-won-1").name, "Front Runner");
});

// ---- saving, through a pretend Supabase -----------------------------------------------
function fakeSupabase(tables, { userId = ME, missing = [] } = {}) {
  const writes = [];
  const from = (table) => {
    const q = { filters: [], op: "select", payload: null };
    const match = (r) => q.filters.every(([k, v]) => (Array.isArray(v) ? v.includes(r[k]) : r[k] === v));
    const run = () => {
      if (missing.includes(table)) return { data: null, error: { code: "PGRST205", message: `Could not find the table 'public.${table}'` } };
      const list = (tables[table] ||= []);
      if (q.op === "select") return { data: list.filter(match), error: null };
      writes.push({ table, op: q.op, payload: q.payload, filters: q.filters });
      if (q.op === "insert") list.push(...[].concat(q.payload).map((r) => ({ progress: 0, finished_at: null, ...r })));
      if (q.op === "update") for (const r of list.filter(match)) Object.assign(r, q.payload);
      if (q.op === "delete") tables[table] = list.filter((r) => !match(r));
      return { data: null, error: null };
    };
    const api = {
      select: () => api, order: () => api, range: () => api,
      eq: (k, v) => { q.filters.push([k, v]); return api; },
      in: (k, v) => { q.filters.push([k, v]); return api; },
      insert: (p) => { q.op = "insert"; q.payload = p; return api; },
      update: (p) => { q.op = "update"; q.payload = p; return api; },
      upsert: (p) => { q.op = "insert"; q.payload = p; return api; },
      delete: () => { q.op = "delete"; return api; },
      maybeSingle: async () => ({ data: (tables[table] || []).filter(match)[0] ?? null, error: null }),
      then: (ok, bad) => Promise.resolve(run()).then(ok, bad),
    };
    return api;
  };
  return {
    tables, writes, from,
    auth: { getUser: async () => ({ data: { user: { id: userId, email: "me@example.com", identities: [] } }, error: null }) },
    functions: { invoke: async () => ({ data: { count: 0 }, error: null }) },
    channel: () => ({ on() { return this; }, subscribe() { return this; } }),
  };
}

async function started(extra = {}, opts = {}) {
  const sb = fakeSupabase({
    people: [{ id: ME, doc: { joinedAt: 1 } }, { id: SAM, doc: { joinedAt: 1 } }, { id: ANA, doc: { joinedAt: 1 } }],
    profiles: [{ id: ME, display_name: "Titus" }],
    friendships: [{ requester: ME, addressee: SAM, status: "accepted" }, { requester: ME, addressee: ANA, status: "pending" }],
    ...extra,
  }, opts);
  const store = createStore(async () => createSupabaseAdapter(sb));
  await store.start();
  await wait(250);
  return { sb, store };
}
const today = () => dayOf(Date.now());
const plan = (extra = {}) => ({ kind: "genre", target: "Horror", goal: 10, start: today(), end: addDays(today(), 30), name: "", invite: [SAM], ...extra });

test("saving: starting one saves the challenge, then the host (joined) and each friend (invited)", async () => {
  const { sb, store } = await started();
  assert.equal(store.state.challengesOn, true);
  assert.equal(await store.startChallenge(plan({ name: `  ${ATTACK}  `, invite: [SAM, SAM] })), "");
  const saved = sb.writes.filter((w) => w.table.startsWith("challenge"));
  assert.deepEqual(saved.map((w) => [w.table, w.op]), [["challenges", "insert"], ["challenge_members", "insert"]]);
  assert.equal(saved[0].payload.host_id, ME);
  assert.equal(saved[0].payload.kind, "genre");
  assert.equal(saved[0].payload.name, ATTACK.slice(0, 58), "cut to 60 (the two spaces too), then trimmed");
  assert.deepEqual(saved[1].payload.map((r) => [r.person_id, r.status]), [[ME, "joined"], [SAM, "invited"]]);
  await wait(250);
  assert.equal(store.state.challenges.length, 1);
});

test("saving: nothing is sent for a bad challenge or someone who isn't a friend yet", async () => {
  const { sb, store } = await started();
  assert.match(await store.startChallenge(plan({ invite: [ANA] })), /only invite friends/, "Ana hasn't accepted yet");
  assert.match(await store.startChallenge(plan({ goal: 500 })), /100 movies at most/);
  assert.match(await store.startChallenge(plan({ kind: "decade", target: "Horror" })), /Pick a decade/);
  assert.equal(sb.writes.filter((w) => w.table.startsWith("challenge")).length, 0);
});

test("saving: joining, reporting my count, leaving, and deleting one I host", async () => {
  const { sb, store } = await started({
    challenges: [
      { id: "c-sam", host_id: SAM, name: "", kind: "any", target: "", goal: 3, starts_on: today(), ends_on: addDays(today(), 5) },
      { id: "c-me", host_id: ME, name: "Mine", kind: "any", target: "", goal: 3, starts_on: today(), ends_on: addDays(today(), 5) },
    ],
    challenge_members: [
      { challenge_id: "c-sam", person_id: SAM, status: "joined", progress: 2, finished_at: null },
      { challenge_id: "c-sam", person_id: ME, status: "invited", progress: 0, finished_at: null },
      { challenge_id: "c-me", person_id: ME, status: "joined", progress: 0, finished_at: null },
    ],
  });
  assert.equal(store.state.challenges.length, 2);
  assert.equal(await store.reportChallenge("c-sam", { progress: 1 }), false, "not joined yet: nothing to report");
  assert.equal(await store.joinChallenge("c-sam"), true);
  assert.equal(sb.tables.challenge_members.find((m) => m.challenge_id === "c-sam" && m.person_id === ME).status, "joined");
  const done = Date.now();
  assert.equal(await store.reportChallenge("c-sam", { progress: 3, finishedAt: done }), true);
  const row = sb.tables.challenge_members.find((m) => m.challenge_id === "c-sam" && m.person_id === ME);
  assert.equal(row.progress, 3);
  assert.equal(row.finished_at, new Date(done).toISOString());
  assert.equal(await store.reportChallenge("c-sam", { progress: -1 }), false);

  assert.equal(await store.deleteChallenge("c-sam"), false, "only the host deletes");
  assert.equal(await store.leaveChallenge("c-me"), false, "the host deletes rather than leaves");
  assert.equal(await store.leaveChallenge("c-sam"), true);
  assert.equal(sb.tables.challenge_members.some((m) => m.challenge_id === "c-sam" && m.person_id === ME), false);
  assert.equal(await store.deleteChallenge("c-me"), true);
  assert.deepEqual(sb.tables.challenges.map((c) => c.id), ["c-sam"]);
});

test("Copy my data and Delete my data both cover challenges, and only my part of them", async () => {
  const s = today();
  const e = addDays(s, 5);
  const { sb, store } = await started({
    challenges: [
      { id: "c-me", host_id: ME, name: "Mine", kind: "genre", target: "Horror", goal: 3, starts_on: s, ends_on: e, created_at: "2026-10-01T00:00:00Z" },
      { id: "c-sam", host_id: SAM, name: "Sam's secret name", kind: "any", target: "", goal: 5, starts_on: s, ends_on: e },
    ],
    challenge_members: [
      { challenge_id: "c-me", person_id: ME, status: "joined", progress: 1, finished_at: null },
      { challenge_id: "c-me", person_id: SAM, status: "invited", progress: 0, finished_at: null },
      { challenge_id: "c-sam", person_id: SAM, status: "joined", progress: 4, finished_at: null },
      { challenge_id: "c-sam", person_id: ME, status: "joined", progress: 2, finished_at: null },
    ],
  });
  const out = (await store.exportMine()).challenges;
  assert.deepEqual(out.hosting, [{ id: "c-me", name: "Mine", kind: "genre", target: "Horror", goal: 3, firstDay: s, lastDay: e, madeAt: "2026-10-01T00:00:00Z", people: [{ person: SAM, status: "invited" }] }]);
  assert.deepEqual(out.myPlaces.map((p) => [p.challenge, p.status, p.count]).sort(), [["c-me", "joined", 1], ["c-sam", "joined", 2]]);
  assert.ok(!JSON.stringify(out).includes("Sam's secret name"), "not a friend's challenge details");

  assert.equal(await store.deleteMine(), true);
  assert.deepEqual(sb.tables.challenges.map((c) => c.id), ["c-sam"], "mine is gone, Sam's stays");
  // (The real database also erases everyone's rows in a deleted challenge: tested in sql.test.js.)
  assert.deepEqual(sb.tables.challenge_members.filter((m) => m.challenge_id === "c-sam").map((m) => m.person_id), [SAM], "I've left Sam's");
});

test("before the database has challenges: the page says so, and Copy and Delete my data still work", async () => {
  const { store } = await started({}, { missing: ["challenges", "challenge_members"] });
  assert.equal(store.state.challengesOn, false);
  assert.match(await store.startChallenge(plan()), /can't be saved right now/);
  const out = await store.exportMine();
  assert.deepEqual(out.challenges, { hosting: [], myPlaces: [] });
  assert.equal(out.couldNotRead, undefined, "nothing was missed");
  assert.equal(await store.deleteMine(), true);
  const html = challengesView(ctxWith({ challengesOn: false }));
  assert.match(html, /aren't switched on here yet/);
  assert.equal(challengesStrip(ctxWith({ challengesOn: false })), "");
});

// ---- what the page draws ---------------------------------------------------------------
function ctxWith({ challenges = [], challengesOn = true, friends = [{ id: SAM }], ui = {}, names = {}, entries = {}, friendEntries = {}, mode = "shared" } = {}) {
  const nameOf = (id) => names[id] || "Someone";
  const entriesOf = (id) => (id === ME ? entries : friendEntries[id] || null);
  return {
    state: { challengesOn, mode, meId: ME, challenges, me: { entries } },
    ui: { ...ui },
    friends,
    rel: { friends: friends.map((f) => f.id) },
    byId,
    challenges: { ...sortChallenges(challenges, ME), entriesOf },
    nameOf,
    profileOf: (id) => ({ name: nameOf(id), avatarUrl: "" }),
  };
}
const running = (extra = {}) => ({ ...HORROR, goal: 3, start: today(), end: addDays(today(), 9), ...extra });

test("the page: empty, it offers quick starts that are keyboard buttons", () => {
  const html = challengesView(ctxWith());
  assert.match(html, /<h1 class="ch-t">Challenges<\/h1>/);
  assert.match(html, /Pick your first challenge/);
  assert.match(html, /<button class="ch-tile" data-ch="quick" data-v="sprint">/);
  assert.match(html, /Make your own/);
  assert.equal(html.includes("ch-card"), false);
});

test("the page: the form keeps what you typed, picks friends, and previews the rule", () => {
  const form = { kind: "genre", target: "Horror", goal: "10", start: "2026-10-01", end: "2026-10-31", name: "", invite: [SAM], error: "Pick a genre.", saving: false };
  const html = challengesView(ctxWith({ ui: { chal: { form } }, names: { [SAM]: "Sam" } }));
  assert.match(html, /id="ch-kind-genre"[^>]*aria-pressed="true"/);
  assert.match(html, /<option selected>Horror<\/option>/);
  assert.match(html, /data-ch-invite="[^"]+" checked/);
  assert.match(html, /Watch 10 Horror movies<\/b> in October · with 1 friend/);
  assert.match(html, /role="alert">Pick a genre\./);
  assert.equal(html.includes("ch-tile"), false, "quick starts hide while the form is open");
  // No friends: it still works, just you.
  assert.match(challengesView(ctxWith({ friends: [], ui: { chal: { form: { ...form, invite: [] } } } })), /Just you for now/);
});

test("the page: a running challenge shows your progress, the leaderboard, and what from your list counts", () => {
  const c = running({ members: [
    { person: ME, status: "joined", progress: 0, finishedAt: null },
    { person: SAM, status: "joined", progress: 0, finishedAt: null },
    { person: ANA, status: "invited", progress: 0, finishedAt: null },
  ] });
  const entries = { "halloween-1978": { s: "watched", at: Date.now() - 1000 }, "alien-1979": { s: "want", at: 1 }, "up-2009": { s: "want", at: 2 } };
  const friendEntries = { [SAM]: { "scream-1996": { s: "watched", at: Date.now() - 500 }, "alien-1979": { s: "watched", at: Date.now() - 400 } } };
  const html = challengesView(ctxWith({ challenges: [c], entries, friendEntries, names: { [SAM]: "Sam", [ANA]: "Ana" } }));
  assert.match(html, /Running now/);
  assert.match(html, /aria-valuenow="1" aria-valuetext="1 of 3 movies"/);
  assert.match(html, /2 movies to go\./);
  assert.match(html, /You're 2nd of 2\./);
  assert.match(html, /<ol class="ch-board" aria-label="Leaderboard">/);
  assert.ok(html.indexOf("<b>Sam</b>") < html.indexOf("<b>You</b>"), "Sam (2) is above me (1)");
  assert.match(html, /Waiting on Ana to join/);
  assert.match(html, /these count/);
  assert.match(html, /data-open="alien-1979"/, "Alien is Horror and on my Marked list");
  assert.equal(html.includes('data-open="up-2009"'), false, "Up isn't Horror");
  assert.match(html, /data-ch="ask"[^>]*>Delete challenge/, "I'm the host");
});

test("the page: an invite asks you to join; winning shows the trophy; names are plain text", () => {
  const invite = running({ id: "inv", host: SAM, members: [{ person: SAM, status: "joined", progress: 0, finishedAt: null }, { person: ME, status: "invited", progress: 0, finishedAt: null }] });
  const won = running({ id: "won", goal: 1, members: [{ person: ME, status: "joined", progress: 0, finishedAt: null }, { person: SAM, status: "joined", progress: 0, finishedAt: null }] });
  const entries = { "halloween-1978": { s: "watched", at: Date.now() - 1000 } };
  const html = challengesView(ctxWith({ challenges: [invite, won], entries, names: { [SAM]: ATTACK } }));
  assert.match(html, /Invites <span class="count">1<\/span>/);
  assert.match(html, /data-ch="join" data-id="inv">Join the challenge/);
  assert.match(html, /You won!/);
  assert.match(html, /aria-label="Winner">🏆/);
  assert.equal(html.includes("<script>"), false);
  assert.equal(html.includes("<img src=x"), false);
  // The Friends tab strip has the invite with Join, and the running one with my place.
  const strip = challengesStrip(ctxWith({ challenges: [invite, won], entries, names: { [SAM]: "Sam" } }));
  assert.match(strip, /Sam challenged you/);
  assert.match(strip, /data-ch="join" data-id="inv">Join/);
  assert.match(strip, /🏆 won/);
});

test("the page: asking before leaving or deleting", () => {
  const c = running({ host: SAM, members: [{ person: SAM, status: "joined", progress: 0, finishedAt: null }, { person: ME, status: "joined", progress: 0, finishedAt: null }] });
  const html = challengesView(ctxWith({ challenges: [c], ui: { chal: { confirm: c.id } } }));
  assert.match(html, /Leave this challenge\?/);
  assert.match(html, /data-ch="leave" data-id="c1">Yes, leave/);
});

test("privacy: What we store, the policy and the security notes all name challenges", async () => {
  assert.match(privacyView({}, true), /Challenges: what counts/);
  assert.match(privacyView({}, true), /A challenge and its leaderboard show only to its host and the friends invited/);
  assert.equal(privacyView({}, false).includes("Challenges:"), false, "the old Claude version has no challenges");
  const policy = await readFile(new URL("../site/privacy.html", import.meta.url), "utf8");
  assert.match(policy, /<tr><td>Challenges<\/td>/);
  assert.match(policy, /The host and invited friends of a challenge/);
  assert.match(policy, /the challenges you host and your place in other people's challenges are erased/);
});
