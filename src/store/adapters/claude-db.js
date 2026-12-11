// Adapter: Claude's artifact database (v1, shared with friends).
//
// Layout (each person writes only inside their own people/<id>):
//   people/<id>                    statuses, ratings, starter, AI usage, saved picks
//   people/<id>/reviews/<movieId>  { text, at }
//   people/<id>/sent/<autoId>      { to, movieId, note, at }
//   movies/<movieId>               movies people added
//   details/<movieId>              { overview, cast, tags, at } written once
//
// Every adapter has the same functions. Data handed to callbacks is RAW: the store
// validates it. rows look like [{ id, data }].
const rowsOf = (snap) => snap.docs.map((d) => ({ id: d.id, data: d.data() }));
const quiet = () => {};

export async function createClaudeAdapter() {
  const cl = typeof window !== "undefined" ? window.claude : null;
  if (!cl?.use) return null;
  const [db, user] = await Promise.all([cl.use("db").catch(() => null), cl.use("user").catch(() => null)]);
  if (!db || !user) return null;
  const meId = await user.id();
  if (!meId) return null;

  return {
    kind: "shared",
    async connect() {
      return { meId, canWrite: (await user.can("data.write")) !== false };
    },
    watchPeople(cb, onError) {
      db.collection("people").onSnapshot((snap) => cb(rowsOf(snap), { confirmed: !snap.metadata.fromCache }), onError);
    },
    watchReviews(personId, cb) {
      db.collection(`people/${personId}/reviews`).onSnapshot((snap) => cb(rowsOf(snap)), quiet);
    },
    watchSentTo(personId, toId, cb) {
      db.collection(`people/${personId}/sent`).where("to", "==", toId).onSnapshot((snap) => cb(rowsOf(snap)), quiet);
    },
    watchMovies(cb) {
      db.collection("movies").onSnapshot((snap) => cb(rowsOf(snap)), quiet);
    },
    saveMe: (id, doc) => db.doc(`people/${id}`).set(doc),
    saveReview(id, movieId, review) {
      const ref = db.doc(`people/${id}/reviews/${movieId}`);
      return review ? ref.set(review) : ref.delete();
    },
    sendRec: (id, rec) => db.collection(`people/${id}/sent`).add(rec),
    saveMovie: (movie) => db.doc(`movies/${movie.id}`).set(movie),
    async getDetails(movieId) {
      const snap = await db.doc(`details/${movieId}`).get();
      return snap.exists ? snap.data() : null;
    },
    saveDetails: (movieId, d) => db.doc(`details/${movieId}`).set(d),
    async deleteAllMine(id) {
      for (const sub of ["reviews", "sent"]) {
        const snap = await db.collection(`people/${id}/${sub}`).get();
        for (const d of snap.docs) await db.doc(`people/${id}/${sub}/${d.id}`).delete();
      }
      await db.doc(`people/${id}`).delete();
    },
    // "Copy my data": what's saved about you besides your record and reviews.
    async exportExtras(id) {
      const snap = await db.collection(`people/${id}/sent`).get();
      return { recommendationsSent: snap.docs.map((d) => d.data()) };
    },
    // Names come from sign-in each time and are never saved.
    names: (ids) => (ids.length ? user.profiles(ids) : Promise.resolve({})),
  };
}
