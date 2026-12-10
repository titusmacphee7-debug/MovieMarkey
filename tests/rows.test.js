// The extra Home rows: "Because you loved X" and "Your top <genre> picks" (src/logic/rows.js).
import test from "node:test";
import assert from "node:assert/strict";
import { similarity, becauseRows, genreRows, bestReason } from "../src/logic/rows.js";

const m = (id, { director = "D" + id, cast = [], genres = ["Drama"], year = 2000 } = {}) => ({ id, title: id, director, cast, genres, year });
const ranked = (movies) => movies.map((movie, i) => ({ movie, score: 5 - i * 0.05, reasons: [] }));

test("same director and shared actors count more than genre alone", () => {
  const seed = m("seed", { director: "Nolan", cast: ["Bale"], genres: ["Thriller"], year: 2006 });
  const sameDirector = m("a", { director: "Nolan", genres: ["Sci-Fi"], year: 2014 });
  const sameGenre = m("b", { genres: ["Thriller"], year: 1990 });
  assert.ok(similarity(seed, sameDirector) >= 3);
  assert.ok(similarity(seed, sameDirector) > similarity(seed, sameGenre));
  assert.equal(similarity(seed, seed), 0, "a movie isn't similar to itself");
});

test("Because you loved: one row per loved movie, only close matches, no repeats", () => {
  const seed = m("seed", { director: "Fincher", genres: ["Crime", "Thriller"] });
  const close = Array.from({ length: 6 }, (_, i) => m(`c${i}`, { genres: ["Crime", "Thriller"] }));
  const far = Array.from({ length: 6 }, (_, i) => m(`f${i}`, { genres: ["Comedy"], year: 1960 }));
  const used = new Set(["c0"]);
  const rows = becauseRows({ loved: [{ movie: seed, rating: 5, at: 1 }], ranked: ranked([...far, ...close]), used, min: 3 });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].seed.id, "seed");
  const ids = rows[0].items.map((r) => r.movie.id);
  assert.ok(ids.every((id) => id.startsWith("c")), "only movies like the loved one");
  assert.ok(!ids.includes("c0"), "movies already on the page are skipped");
  assert.ok(ids.every((id) => used.has(id)), "the row's movies are marked as used");
});

test("Because you loved: movies rated under 4 stars don't get a row, and thin rows are dropped", () => {
  const seed = m("seed", { genres: ["Crime"] });
  const close = Array.from({ length: 6 }, (_, i) => m(`c${i}`, { genres: ["Crime"] }));
  assert.equal(becauseRows({ loved: [{ movie: seed, rating: 3.5 }], ranked: ranked(close), min: 3 }).length, 0);
  assert.equal(becauseRows({ loved: [{ movie: seed, rating: 5 }], ranked: ranked(close.slice(0, 2)), min: 3 }).length, 0);
});

test("genre rows only use genres you rate above your average", () => {
  const movies = [...Array.from({ length: 6 }, (_, i) => m(`h${i}`, { genres: ["Horror"] })), ...Array.from({ length: 6 }, (_, i) => m(`r${i}`, { genres: ["Romance"] }))];
  const genres = [{ name: "Horror", avg: 4.6 }, { name: "Romance", avg: 2.5 }];
  const rows = genreRows({ genres, avg: 3.8, ranked: ranked(movies), min: 3 });
  assert.deepEqual(rows.map((r) => r.genre), ["Horror"]);
  // taste.js's score wins when there is one: above 0 means liked more than usual
  const scored = genreRows({ genres: [{ name: "Horror", avg: 3, score: 0.4 }, { name: "Romance", avg: 4.9, score: -0.2 }], avg: 3.8, ranked: ranked(movies), min: 3 });
  assert.deepEqual(scored.map((r) => r.genre), ["Horror"]);
});

test("the shown reason is the most personal one", () => {
  assert.equal(bestReason([{ type: "genre" }, { type: "friend" }]).type, "friend");
  assert.equal(bestReason([{ type: "starter" }, { type: "director" }]).type, "director");
  assert.equal(bestReason([]), null);
});
