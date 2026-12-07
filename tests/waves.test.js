// The movie-adding process (src/logic/movie-check.js, scripts/add-wave.mjs).
// The whole catalog, starter list and every wave, is held to the same standard.
import test from "node:test";
import assert from "node:assert/strict";
import { checkMovie, checkWave, findDuplicate, titleKey } from "../src/logic/movie-check.js";
import { CATALOG } from "../src/data/movies.js";
import { WAVES } from "../src/data/waves/index.js";

test("every movie in the catalog passes the full check", () => {
  const failures = CATALOG.map((m) => ({ m, r: checkMovie(m, { level: "wave" }) })).filter(({ r }) => r.errors.length);
  assert.deepEqual(failures.map(({ m, r }) => `${m.title}: ${r.errors.join(" ")}`), []);
});

test("no movie is in the catalog twice", () => {
  const seen = [];
  for (const m of CATALOG) {
    const dupe = findDuplicate(m, seen);
    assert.equal(dupe, null, `${m.title} (${m.year}) duplicates ${dupe?.title}`);
    seen.push(m);
  }
});

test("wave files are well formed", () => {
  for (const w of WAVES) {
    assert.match(w.name, /^\d{3}-[a-z0-9-]+$/);
    assert.match(w.addedAt, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(Array.isArray(w.movies) && w.movies.length > 0);
  }
});

test("titles match despite 'The', punctuation and case", () => {
  assert.equal(titleKey("The Dark Knight"), titleKey("dark knight"));
  assert.equal(titleKey("Amélie"), "amelie");
  assert.ok(findDuplicate({ id: "x", title: "the matrix", year: 1999 }, CATALOG));
  assert.equal(findDuplicate({ id: "x", title: "The Matrix", year: 2021 }, CATALOG), null); // a different film
});

test("a wave with mistakes adds nothing and says what's wrong", () => {
  const r = checkWave([
    { title: "Heat", year: 1995, genres: ["Crime"], director: "Michael Mann", runtime: 170, cast: ["Al Pacino"] },
    { title: "New Film", year: 2020, genres: ["SciFi"], director: "X", runtime: 90, cast: ["Y"] },
    { title: "Good Film", year: 2020, genres: ["Drama"], director: "X", runtime: 90, cast: ["Y"] },
  ], CATALOG);
  assert.equal(r.ok.length, 1);
  assert.match(r.problems[0].errors[0], /Already in the list/);
  assert.match(r.problems[1].errors[0], /Unknown genre: SciFi/);
  assert.equal(checkWave({ not: "a list" }, CATALOG).problems.length, 1);
});

test("the site's form only needs a title and a genre", () => {
  const r = checkMovie({ title: "Some Film", genres: ["Comedy"] }, { level: "form" });
  assert.ok(r.movie);
  assert.ok(r.warnings.length >= 3);
  assert.equal(checkMovie({ title: "Some Film", genres: ["Comedy"] }, { level: "wave" }).movie, null);
});
