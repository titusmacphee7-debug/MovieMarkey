// The extra Home rows: "Because you loved X" and "Your top <genre> picks", and the
// "More like this" row inside a movie's page (src/logic/rows.js).
import test from "node:test";
import assert from "node:assert/strict";
import { similarity, becauseRows, genreRows, bestReason, moreLikeThis, whyAlike } from "../src/logic/rows.js";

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

// ---- "More like this": the row inside a movie's page ---------------------------------
const ids = (list) => list.map((x) => x.movie.id);

test("More like this: closest first, and never the movie itself", () => {
  const seed = m("seed", { director: "Mann", cast: ["Pacino"], genres: ["Crime", "Thriller"], year: 1995 });
  const sameDirector = m("mann", { director: "Mann", genres: ["Crime", "Thriller"], year: 2004 });
  const sharedActor = m("pacino", { cast: ["Pacino"], genres: ["Crime", "Thriller"], year: 1993 });
  const sameGenres = m("genres", { genres: ["Crime", "Thriller"], year: 1997 });
  const halfGenres = m("half", { genres: ["Crime"], year: 1999 });
  const nothingAlike = m("far", { genres: ["Musical"], year: 1950 });
  const list = moreLikeThis(seed, [nothingAlike, halfGenres, sameGenres, seed, sharedActor, sameDirector]);
  assert.deepEqual(ids(list), ["mann", "pacino", "genres", "half"]);
  assert.deepEqual(list.map((x) => x.why.type), ["director", "actor", "genre", "genre"]);
});

test("More like this: a movie has to share a genre, even with the same director or actor", () => {
  const seed = m("seed", { director: "Spielberg", cast: ["Neill"], genres: ["Adventure", "Sci-Fi"], year: 1993 });
  const otherKind = m("war-drama", { director: "Spielberg", cast: ["Neill"], genres: ["Drama", "War"], year: 1993 });
  const sameKind = m("dinosaurs", { genres: ["Adventure", "Sci-Fi"], year: 2015 });
  assert.deepEqual(ids(moreLikeThis(seed, [otherKind, sameKind])), ["dinosaurs"]);
});

test("More like this: at most 4 from the same director, and never more than 12", () => {
  const seed = m("seed", { director: "Nolan", genres: ["Action", "Crime"] });
  const nolan = Array.from({ length: 9 }, (_, i) => m(`n${i}`, { director: "Nolan", genres: ["Action", "Crime"] }));
  const others = Array.from({ length: 20 }, (_, i) => m(`o${i}`, { genres: ["Action", "Crime"] }));
  const list = moreLikeThis(seed, [...nolan, ...others]);
  assert.equal(list.length, 12);
  assert.deepEqual(ids(list).slice(0, 4), ["n0", "n1", "n2", "n3"], "the same director's movies come first");
  assert.equal(list.filter((x) => x.movie.director === "Nolan").length, 4, "but only 4 of them");
  assert.equal(moreLikeThis(seed, others, { limit: 5 }).length, 5);
  assert.deepEqual(moreLikeThis(null, others), [], "no movie, no row");
});

test("More like this: Not interested and excluded movies never show", () => {
  const seed = m("seed", { director: "Mann", genres: ["Crime"] });
  const hidden = m("hidden", { director: "Mann", genres: ["Crime"] }); // would be first
  const excluded = m("excluded", { genres: ["Crime", "Horror"] });
  const fine = m("fine", { genres: ["Crime"] });
  const skip = (x) => x.id === "hidden" || x.genres.includes("Horror");
  assert.deepEqual(ids(moreLikeThis(seed, [hidden, excluded, fine], { skip })), ["fine"]);
});

test("More like this: your taste only settles ties, then the better-known movie goes first", () => {
  const seed = m("seed", { genres: ["Comedy"] });
  const a = m("a", { genres: ["Comedy"] });
  const b = m("b", { genres: ["Comedy"] });
  const c = m("c", { genres: ["Comedy"] });
  const closer = m("closer", { director: "Dseed", genres: ["Comedy"] });
  const liking = (id) => ({ b: 4.5, c: 4.5, a: 3, closer: 1 }[id]);
  // a, b and c are equally close. b and c are liked more; b is earlier in the list than c.
  assert.deepEqual(ids(moreLikeThis(seed, [a, b, c, closer], { liking })), ["closer", "b", "c", "a"]);
  assert.deepEqual(ids(moreLikeThis(seed, [c, a, b])), ["c", "a", "b"], "with no taste yet, list order decides");
});

test("why a movie is in the row: director first, then a shared actor, then genres", () => {
  const seed = m("seed", { director: "Fincher", cast: ["Pitt", "Freeman"], genres: ["Crime", "Mystery", "Thriller"] });
  assert.deepEqual(whyAlike(seed, m("x", { director: "Fincher", cast: ["Pitt"] })), { type: "director", director: "Fincher" });
  assert.deepEqual(whyAlike(seed, m("y", { cast: ["Someone", "Freeman"] })), { type: "actor", actor: "Freeman" });
  assert.deepEqual(whyAlike(seed, m("z", { genres: ["Thriller", "Horror", "Crime"] })), { type: "genre", genres: ["Crime", "Thriller"] });
});

test("movies added without a director don't count as the same director", () => {
  const a = m("a", { director: "Unknown", genres: ["Drama"] });
  const b = m("b", { director: "Unknown", genres: ["Drama"] });
  const named = m("c", { director: "Dc", genres: ["Drama"] });
  assert.equal(similarity(a, b), similarity(a, named), "two Unknowns are no closer than two strangers");
  assert.equal(whyAlike(a, b).type, "genre");
});
