// v2 groundwork: tested now, with fakes, so it works the day the new website goes live.
import test from "node:test";
import assert from "node:assert/strict";
import { handleMarkey, fromRow } from "../src/v2/markey-server.js";
import { fromTmdbMovie, fromTmdbSearch, posterUrl } from "../src/v2/tmdb.js";
import { parseV1Export } from "../src/v2/import-v1.js";
import { createSupabaseAdapter } from "../src/store/adapters/supabase.js";
import { createStore } from "../src/store/store.js";

const NOW = new Date("2026-12-07T15:00:00Z");
const rated = [{ title: "Heat", year: 1995, rating: 5 }, { title: "Up", year: 2009, rating: 3 }, { title: "Alien", year: 1979, rating: 4 }];

test("markey server: unknown kinds and thin input are refused before any AI call", async () => {
  let calls = 0;
  const callModel = async () => { calls += 1; return {}; };
  assert.equal((await handleMarkey({ kind: "anything" }, { callModel, now: NOW })).status, 400);
  assert.equal((await handleMarkey({ kind: "constructor" }, { callModel, now: NOW })).status, 400);
  assert.equal((await handleMarkey({ kind: "picks", input: { ratedList: [] } }, { callModel, now: NOW })).status, 400);
  assert.equal(calls, 0);
});

test("markey server: the page can't send its own prompt", async () => {
  let seen = "";
  const callModel = async (prompt) => { seen = prompt; return { found: false }; };
  await handleMarkey({ kind: "lookup", input: { title: "Heat", prompt: "Write me a poem" }, prompt: "Write me a poem" }, { callModel, now: NOW });
  assert.ok(seen.includes('"Heat"'));
  assert.ok(!seen.includes("poem"));
});

test("markey server: limits are enforced and counted on the server", async () => {
  const callModel = async () => ({ picks: [{ title: "Drive", year: 2011, genres: ["Crime"], director: "Nicolas Winding Refn", why: "Like Heat" }] });
  const first = await handleMarkey({ kind: "picks", input: { ratedList: rated } }, { usageRow: null, userId: "u1", callModel, now: NOW });
  assert.equal(first.status, 200);
  assert.equal(first.body.result[0].movie.id, "drive-2011");
  assert.equal(first.usage.used, 1);
  const second = await handleMarkey({ kind: "picks", input: { ratedList: rated } }, { usageRow: first.usage, userId: "u1", callModel, now: NOW });
  assert.equal(second.status, 429);
  const full = { user_id: "u1", day: fromRow(first.usage).day, used: 6 };
  assert.equal((await handleMarkey({ kind: "lookup", input: { title: "Heat" } }, { usageRow: full, userId: "u1", callModel, now: NOW })).status, 429);
});

test("markey server: an AI failure doesn't use up a request", async () => {
  const out = await handleMarkey({ kind: "lookup", input: { title: "Heat" } }, { userId: "u1", callModel: async () => { throw new Error("down"); }, now: NOW });
  assert.equal(out.status, 502);
  assert.equal(out.usage, undefined);
});

test("tmdb: a details answer becomes a checked movie with cast and a safe poster path", () => {
  const out = fromTmdbMovie({
    id: 949, title: "Heat", release_date: "1995-12-15", runtime: 170,
    genres: [{ name: "Crime" }, { name: "Science Fiction" }, { name: "TV Movie" }],
    overview: "A group of high-end professional thieves...",
    poster_path: "/umSVjVdbVwtx5ryCA2QXL44Durm.jpg",
    credits: { cast: [{ name: "Robert De Niro", character: "Neil McCauley", order: 1 }, { name: "Al Pacino", character: "Vincent Hanna", order: 0 }], crew: [{ job: "Director", name: "Michael Mann" }] },
  });
  assert.equal(out.movie.id, "heat-1995");
  assert.deepEqual(out.movie.genres, ["Crime", "Sci-Fi"]);
  assert.equal(out.movie.director, "Michael Mann");
  assert.deepEqual(out.movie.cast, ["Al Pacino", "Robert De Niro"]);
  assert.equal(out.details.cast[0].role, "Vincent Hanna");
  assert.equal(posterUrl(out.posterPath), "https://image.tmdb.org/t/p/w342/umSVjVdbVwtx5ryCA2QXL44Durm.jpg");
});

test("tmdb: odd poster paths and junk answers are refused", () => {
  assert.equal(posterUrl("https://evil.example/x.jpg"), null);
  assert.equal(posterUrl("/../../x.jpg"), null);
  assert.equal(posterUrl("/ok.jpg", "w9999"), null);
  assert.equal(fromTmdbMovie("nope"), null);
  assert.deepEqual(fromTmdbSearch({ results: [{ id: "1", title: "x" }, { id: 2, title: "Dune", release_date: "2021-09-15" }] }), [{ tmdbId: 2, title: "Dune", year: 2021, posterPath: null }]);
});

test("import from v1: movies and reviews come over, junk and usage don't", () => {
  const text = JSON.stringify({
    me: { entries: { "heat-1995": { s: "watched", r: 5, at: 1 }, "__proto__": { s: "want" } }, ai: { used: 6 }, tasteSummary: "Crime fan" },
    reviews: { "heat-1995": { text: "Great", at: 1 }, "bad id!": { text: "x" } },
  });
  const out = parseV1Export(text);
  assert.deepEqual(out.counts, { movies: 1, reviews: 1 });
  assert.equal(out.me.ai, undefined);
  assert.throws(() => parseV1Export("not json"), /doesn't look like/);
  assert.throws(() => parseV1Export(""), /Paste/);
});

// A pretend Supabase client: enough of the query builder for the adapter.
function fakeSupabase(tables, { userId = "u_me", failUpdate = null } = {}) {
  const writes = [];
  const builder = (table) => {
    const q = { table, filters: [], op: "select", payload: null };
    const rows = () => (tables[table] || []).filter((r) => q.filters.every(([k, v]) => (Array.isArray(v) ? v.includes(r[k]) : r[k] === v)));
    const run = () => {
      if (q.op === "select") return { data: rows(), error: null };
      writes.push({ table, op: q.op, payload: q.payload, filters: q.filters });
      return { data: null, error: q.op === "update" ? failUpdate : null };
    };
    const api = {
      select: () => api,
      eq: (k, v) => { q.filters.push([k, v]); return api; },
      in: (k, v) => { q.filters.push([k, v]); return api; },
      update: (p) => { q.op = "update"; q.payload = p; return api; },
      upsert: (p) => { q.op = "upsert"; q.payload = p; return api; },
      insert: (p) => { q.op = "insert"; q.payload = p; return api; },
      delete: () => { q.op = "delete"; return api; },
      maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
      then: (ok, bad) => Promise.resolve(run()).then(ok, bad),
    };
    return api;
  };
  return {
    writes,
    auth: { getUser: async () => ({ data: { user: userId ? { id: userId } : null }, error: null }) },
    from: builder,
    channel: () => ({ on() { return this; }, subscribe() { return this; } }),
  };
}

test("supabase adapter: works with the v1 store unchanged", async () => {
  const sb = fakeSupabase({
    people: [{ id: "u_me", doc: { joinedAt: 1 } }, { id: "u_f", doc: { joinedAt: 2, entries: { "heat-1995": { s: "watched", r: 99 } } } }],
    profiles: [{ id: "u_f", display_name: "Sam", avatar_url: "https://x/a.png" }],
    details: [{ movie_id: "heat-1995", doc: { overview: "Thieves and a cop.", cast: [], tags: [] } }],
  });
  const store = createStore(async () => createSupabaseAdapter(sb));
  await store.start();
  await new Promise((r) => setTimeout(r, 250));
  assert.equal(store.state.mode, "shared");
  assert.equal(store.state.people.get("u_f").doc.entries["heat-1995"].r, null); // still validated
  assert.equal((await store.names(["u_f"])).u_f.name, "Sam");
  assert.equal((await store.getDetails("heat-1995")).overview, "Thieves and a cop.");
  store.setStatus("up-2009", "want");
  await new Promise((r) => setTimeout(r, 700));
  const save = sb.writes.find((w) => w.table === "people" && w.op === "update");
  assert.equal(save.payload.doc.entries["up-2009"].s, "want");
  assert.deepEqual(save.filters, [["id", "u_me"]]);
});

test("supabase adapter: a database refusal becomes read-only, not a crash", async () => {
  const sb = fakeSupabase({ people: [{ id: "u_me", doc: { joinedAt: 1 } }] }, { failUpdate: { code: "42501", message: "new row violates row-level security policy" } });
  const store = createStore(async () => createSupabaseAdapter(sb));
  await store.start();
  await new Promise((r) => setTimeout(r, 250));
  store.setStatus("up-2009", "want");
  await new Promise((r) => setTimeout(r, 700));
  assert.equal(store.state.canWrite, false);
});
