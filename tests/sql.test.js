// v2 database rules (supabase/migrations/0001_init.sql), run in a real Postgres (PGlite).
// Three people sign up: Titus, Sam and a stranger. Then each one tries things they
// should and shouldn't be able to do.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const TITUS = "00000000-0000-0000-0000-00000000000a";
const SAM = "00000000-0000-0000-0000-00000000000b";
const STRANGER = "00000000-0000-0000-0000-00000000000c";

// Just enough of Supabase's own setup for the migration to run.
const SUPABASE_STUB = `
  create schema auth;
  create table auth.users (id uuid primary key, raw_user_meta_data jsonb not null default '{}');
  create role authenticated nologin;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create publication supabase_realtime;
`;
const GRANTS = `
  grant usage on schema public, auth to authenticated;
  grant select, insert, update, delete on all tables in schema public to authenticated;
  grant execute on all functions in schema public, auth to authenticated;
`;

async function setup() {
  const db = new PGlite();
  await db.exec(SUPABASE_STUB);
  await db.exec(await readFile(new URL("../supabase/migrations/0001_init.sql", import.meta.url), "utf8"));
  await db.exec(GRANTS);
  for (const [id, name] of [[TITUS, "Titus"], [SAM, "Sam"], [STRANGER, "Stranger"]]) {
    await db.query("insert into auth.users (id, raw_user_meta_data) values ($1, $2)", [id, { full_name: name, avatar_url: "javascript:alert(1)" }]);
  }
  await db.query(`update people set doc = $2 where id = $1`, [TITUS, { entries: { "heat-1995": { s: "watched", r: 5 } } }]);
  await db.query(`update people set doc = $2 where id = $1`, [SAM, { entries: { "heat-1995": { s: "watched", r: 4 }, "nope-2022": { s: "watched", r: 5 } } }]);
  await db.query(`insert into reviews (person_id, movie_id, text, at) values ($1, 'heat-1995', 'That diner scene', 1), ($1, 'nope-2022', 'SPOILER ending', 2)`, [SAM]);
  return db;
}

// Run SQL as a signed-in person.
async function as(db, userId, sql, params = []) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${userId}', false);`);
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

test("bad data is refused by the database too", async () => {
  const db = await setup();
  await fails(as(db, TITUS, "insert into reviews (person_id, movie_id, text, at) values ($1, '__proto__/../x', 'hi', 1)", [TITUS]));
  await fails(as(db, TITUS, "insert into reviews (person_id, movie_id, text, at) values ($1, 'heat-1995', '', 1)", [TITUS]));
  await fails(as(db, TITUS, "insert into friendships (requester, addressee) values ($1, $1)", [TITUS]));
});
