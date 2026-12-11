// v2 database rules (supabase/migrations/0001_init.sql), run in a real Postgres (PGlite).
// Three people sign up: Titus, Sam and a stranger. Then each one tries things they
// should and shouldn't be able to do.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const TITUS = "00000000-0000-0000-0000-00000000000a";
const SAM = "00000000-0000-0000-0000-00000000000b";
const STRANGER = "00000000-0000-0000-0000-00000000000c";

// Just enough of Supabase's own setup for the migration to run.
const SUPABASE_STUB = `
  create schema auth;
  create table auth.users (id uuid primary key, raw_user_meta_data jsonb not null default '{}');
  create role authenticated nologin;
  create role anon nologin;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create publication supabase_realtime;
`;
// Supabase's defaults: full access to every new table for both roles. The migration has
// to take these away itself, so the tests start from the same place a real project does.
const SUPABASE_DEFAULTS = `
  grant usage on schema public, auth to anon, authenticated;
  grant execute on all functions in schema auth to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
`;

async function setup() {
  const db = new PGlite();
  await db.exec(SUPABASE_STUB);
  await db.exec(SUPABASE_DEFAULTS);
  const dir = new URL("../supabase/migrations/", import.meta.url);
  for (const file of (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(await readFile(new URL(file, dir), "utf8"));
  }
  for (const [id, name] of [[TITUS, "Titus"], [SAM, "Sam"], [STRANGER, "Stranger"]]) {
    await db.query("insert into auth.users (id, raw_user_meta_data) values ($1, $2)", [id, { full_name: name, avatar_url: "javascript:alert(1)" }]);
  }
  await db.query(`update people set doc = $2 where id = $1`, [TITUS, { entries: { "heat-1995": { s: "watched", r: 5 } } }]);
  await db.query(`update people set doc = $2 where id = $1`, [SAM, { entries: { "heat-1995": { s: "watched", r: 4 }, "nope-2022": { s: "watched", r: 5 } } }]);
  await db.query(`insert into reviews (person_id, movie_id, text, at) values ($1, 'heat-1995', 'That diner scene', 1), ($1, 'nope-2022', 'SPOILER ending', 2)`, [SAM]);
  return db;
}

// Run SQL as a signed-in person.
async function as(db, userId, sql, params = [], role = "authenticated") {
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub', '${userId ?? ""}', false);`);
  try { return await db.query(sql, params); } finally { await db.exec("reset role;"); }
}
const fails = async (p) => { await assert.rejects(p); };

test("sign-up makes a profile and a record; unsafe avatar links are dropped", async () => {
  const db = await setup();
  const { rows } = await db.query("select display_name, avatar_url from profiles where id = $1", [SAM]);
  assert.deepEqual(rows[0], { display_name: "Sam", avatar_url: null });
});

test("strangers see names only; friends see movies after a request is accepted", async () => {
  const db = await setup();
  assert.equal((await as(db, TITUS, "select id from profiles")).rows.length, 3);
  assert.equal((await as(db, TITUS, "select id from people")).rows.length, 1); // only himself

  await as(db, TITUS, "insert into friendships (requester, addressee) values ($1, $2)", [TITUS, SAM]);
  await fails(as(db, TITUS, "insert into friendships (requester, addressee, status) values ($1, $2, 'accepted')", [TITUS, STRANGER]));
  // Titus can't accept his own request; only Sam can.
  await as(db, TITUS, "update friendships set status = 'accepted' where requester = $1", [TITUS]);
  assert.equal((await db.query("select status from friendships")).rows[0].status, "pending");
  await as(db, SAM, "update friendships set status = 'accepted' where requester = $1 and addressee = $2", [TITUS, SAM]);

  const seen = (await as(db, TITUS, "select id from people order by id")).rows.map((r) => r.id);
  assert.deepEqual(seen, [TITUS, SAM]);
  assert.equal((await as(db, STRANGER, "select id from people")).rows.length, 1);
});

test("the privacy gate is a database rule: reviews only for movies you've watched", async () => {
  const db = await setup();
  await db.query("insert into friendships values ($1, $2, 'accepted')", [TITUS, SAM]);
  const visible = (await as(db, TITUS, "select movie_id from reviews where person_id = $1", [SAM])).rows.map((r) => r.movie_id);
  assert.deepEqual(visible, ["heat-1995"]); // not nope-2022: Titus hasn't watched it
  assert.equal((await as(db, STRANGER, "select movie_id from reviews where person_id = $1", [SAM])).rows.length, 0);
});

test("nobody can change someone else's things", async () => {
  const db = await setup();
  await db.query("insert into friendships values ($1, $2, 'accepted')", [TITUS, SAM]);
  const r = await as(db, TITUS, "update people set doc = '{}' where id = $1", [SAM]);
  assert.equal(r.affectedRows, 0);
  await fails(as(db, TITUS, "insert into reviews (person_id, movie_id, text, at) values ($1, 'up-2009', 'fake', 1)", [SAM]));
  await fails(as(db, TITUS, "insert into markey_usage (user_id, used) values ($1, 0)", [TITUS]));
  await fails(as(db, TITUS, "insert into details (movie_id, doc) values ('heat-1995', '{}')"));
});

test("recommendations: only to friends, only seen by sender and receiver", async () => {
  const db = await setup();
  await db.query("insert into friendships values ($1, $2, 'accepted')", [TITUS, SAM]);
  await as(db, TITUS, "insert into recs (from_id, to_id, movie_id, note, at) values ($1, $2, 'up-2009', 'cry', 1)", [TITUS, SAM]);
  await fails(as(db, TITUS, "insert into recs (from_id, to_id, movie_id, at) values ($1, $2, 'up-2009', 1)", [TITUS, STRANGER]));
  await fails(as(db, TITUS, "insert into recs (from_id, to_id, movie_id, at) values ($1, $2, 'up-2009', 1)", [SAM, TITUS]));
  assert.equal((await as(db, SAM, "select id from recs")).rows.length, 1);
  assert.equal((await as(db, STRANGER, "select id from recs")).rows.length, 0);
});

test("movie notes: only the two people on a sent movie can read or reply, and only as friends", async () => {
  const db = await setup();
  await db.query("insert into friendships values ($1, $2, 'accepted')", [TITUS, SAM]);
  const rec = (await as(db, TITUS, "insert into recs (from_id, to_id, movie_id, note, at) values ($1, $2, 'up-2009', 'cry', 1) returning id", [TITUS, SAM])).rows[0].id;
  const reply = "insert into rec_replies (rec_id, from_id, text, at) values ($1, $2, $3, 2) returning id";

  // Both people on it can reply; each sees both replies.
  const samsReply = (await as(db, SAM, reply, [rec, SAM, "I did cry"])).rows[0].id;
  await as(db, TITUS, reply, [rec, TITUS, "Told you"]);
  assert.equal((await as(db, SAM, "select id from rec_replies")).rows.length, 2);
  assert.equal((await as(db, TITUS, "select id from rec_replies")).rows.length, 2);

  // A stranger can't read them, can't reply, and can't reply pretending to be Sam.
  assert.equal((await as(db, STRANGER, "select id from rec_replies")).rows.length, 0);
  await fails(as(db, STRANGER, reply, [rec, STRANGER, "hi"]));
  await fails(as(db, STRANGER, reply, [rec, SAM, "hi"]));
  await fails(as(db, TITUS, reply, [rec, SAM, "words in Sam's mouth"]));
  // Signed-out visitors get nothing at all.
  await fails(as(db, null, "select id from rec_replies", [], "anon"));

  // Empty, spaces-only and too-long replies are refused. Nobody can edit a reply.
  await fails(as(db, SAM, reply, [rec, SAM, ""]));
  await fails(as(db, SAM, reply, [rec, SAM, "   "]));
  await fails(as(db, SAM, reply, [rec, SAM, "x".repeat(281)]));
  await fails(as(db, SAM, "update rec_replies set text = 'changed' where id = $1", [samsReply]));

  // You can delete your own reply, not your friend's.
  await as(db, TITUS, "delete from rec_replies where id = $1", [samsReply]);
  assert.equal((await db.query("select id from rec_replies")).rows.length, 2);
  await as(db, SAM, "delete from rec_replies where id = $1", [samsReply]);
  assert.equal((await db.query("select id from rec_replies")).rows.length, 1);

  // Once they stop being friends, no new replies. The old ones can still be read and deleted.
  await db.query("delete from friendships");
  await fails(as(db, SAM, reply, [rec, SAM, "still there?"]));
  assert.equal((await as(db, SAM, "select id from rec_replies")).rows.length, 1);

  // Deleting the sent movie takes its replies with it.
  await as(db, TITUS, "delete from recs where id = $1", [rec]);
  assert.equal((await db.query("select id from rec_replies")).rows.length, 0);
});

test("bad data is refused by the database too", async () => {
  const db = await setup();
  await fails(as(db, TITUS, "insert into reviews (person_id, movie_id, text, at) values ($1, '__proto__/../x', 'hi', 1)", [TITUS]));
  await fails(as(db, TITUS, "insert into reviews (person_id, movie_id, text, at) values ($1, 'heat-1995', '', 1)", [TITUS]));
  await fails(as(db, TITUS, "insert into friendships (requester, addressee) values ($1, $1)", [TITUS]));
});

test("accepting a request can't swap who sent it (no forced friendships)", async () => {
  const db = await setup();
  await as(db, TITUS, "insert into friendships (requester, addressee) values ($1, $2)", [TITUS, SAM]);
  // Sam tries to turn Titus's request into an accepted friendship with the stranger.
  await fails(as(db, SAM, "update friendships set requester = $1, status = 'accepted' where requester = $2", [STRANGER, TITUS]));
  await fails(as(db, SAM, "update friendships set addressee = $1 where requester = $2", [SAM, TITUS]));
  const rows = (await db.query("select requester, status from friendships")).rows;
  assert.deepEqual(rows, [{ requester: TITUS, status: "pending" }]);
});

test("signed-out visitors can't read or write anything", async () => {
  const db = await setup();
  for (const table of ["profiles", "people", "friendships", "reviews", "recs", "movies", "details", "markey_usage"]) {
    await fails(as(db, null, `select * from ${table}`, [], "anon"));
  }
  await fails(as(db, null, "insert into movies (id, doc) values ('x-2000', '{}')", [], "anon"));
  // The one exception: the keep-awake row, which holds no one's data.
  assert.deepEqual((await as(db, null, "select id from heartbeat", [], "anon")).rows, [{ id: 1 }]);
  await fails(as(db, null, "update heartbeat set note = 'hacked'", [], "anon"));
  await fails(as(db, null, "insert into heartbeat (id) values (2)", [], "anon"));
});

test("the helper checks can't be called directly to snoop", async () => {
  const db = await setup();
  await db.query("insert into friendships values ($1, $2, 'accepted')", [TITUS, SAM]);
  // Stranger asking "has Sam watched Nope?" or "are Titus and Sam friends?"
  await fails(as(db, STRANGER, "select private.has_watched($1, 'nope-2022')", [SAM], "anon"));
  await fails(as(db, STRANGER, "select private.handle_new_user()"));
  // Nothing helper-like is left in the public schema, which is what the web API exposes.
  const { rows } = await db.query("select proname from pg_proc join pg_namespace n on n.oid = pronamespace where nspname = 'public'");
  assert.deepEqual(rows, []);
});

test("people can only change the parts of their profile the site edits", async () => {
  const db = await setup();
  await as(db, TITUS, "update profiles set display_name = 'T', profile_visibility = 'everyone' where id = $1", [TITUS]);
  await fails(as(db, TITUS, "update profiles set created_at = now() - interval '9 years' where id = $1", [TITUS]));
  await fails(as(db, TITUS, "update profiles set avatar_url = 'javascript:alert(1)' where id = $1", [TITUS]));
  await fails(as(db, TITUS, "insert into movies (id, doc, added_by) values ('huge-2000', $1, $2)", [{ junk: "x".repeat(40000) }, TITUS]));
});

test("people can add, change and delete their own reviews", async () => {
  const db = await setup();
  await as(db, TITUS, "insert into reviews (person_id, movie_id, text, at) values ($1, 'heat-1995', 'Great', 1)", [TITUS]);
  await as(db, TITUS, "insert into reviews (person_id, movie_id, text, at) values ($1, 'heat-1995', 'Even better', 2) on conflict (person_id, movie_id) do update set text = excluded.text, at = excluded.at", [TITUS]);
  assert.equal((await as(db, TITUS, "select text from reviews where person_id = $1", [TITUS])).rows[0].text, "Even better");
  await as(db, TITUS, "delete from reviews where person_id = $1 and movie_id = 'heat-1995'", [TITUS]);
  assert.equal((await as(db, TITUS, "select 1 from reviews where person_id = $1", [TITUS])).rows.length, 0);
  // and still can't delete Sam's
  const r = await as(db, TITUS, "delete from reviews where person_id = $1", [SAM]);
  assert.equal(r.affectedRows, 0);
});

test("triggers: only the server function can read or write them, not visitors or signed-in people", async () => {
  const db = await setup();
  for (const role of ["anon", "authenticated"]) {
    const who = role === "anon" ? null : TITUS;
    await fails(as(db, who, "select * from triggers", [], role));
    await fails(as(db, who, `insert into triggers (movie_id, doc) values ('heat-1995', '{"found":true,"topics":[]}')`, [], role));
  }
  // The server (no role switch) can save one, and odd ids are refused.
  await db.query(`insert into triggers (movie_id, doc) values ('heat-1995', '{"found":true,"topics":[]}')`);
  await assert.rejects(db.query(`insert into triggers (movie_id, doc) values ('../evil', '{}')`));
});
