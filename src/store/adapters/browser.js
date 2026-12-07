// Adapter: this browser only (no sign-in, a preview, or the database is unreachable).
// Same functions as claude-db.js. No friends here: you're the only person.
const KEY = "moviemarkey:v1";
const ME = "me";

function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key) || "null") ?? fallback; } catch { return fallback; }
}
function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked or full */ }
}

export function createBrowserAdapter(note = "") {
  const saved = () => read(KEY, {});
  const update = (patch) => write(KEY, { ...saved(), ...patch });

  return {
    kind: "local",
    async connect() { return { meId: ME, canWrite: true, note }; },
    watchPeople(cb) {
      const s = saved();
      queueMicrotask(() => cb(s.me ? [{ id: ME, data: s.me }] : [], { confirmed: true }));
    },
    watchReviews(_id, cb) {
      const reviews = saved().reviews || {};
      queueMicrotask(() => cb(Object.entries(reviews).map(([id, data]) => ({ id, data }))));
    },
    watchSentTo() {},
    watchMovies(cb) {
      const added = saved().added || [];
      queueMicrotask(() => cb(added.map((m) => ({ id: m?.id, data: m }))));
    },
    async saveMe(_id, doc) { update({ me: doc }); },
    async saveReview(_id, movieId, review) {
      const reviews = { ...(saved().reviews || {}) };
      if (review) reviews[movieId] = review; else delete reviews[movieId];
      update({ reviews });
    },
    async sendRec() { throw { code: "invalid_argument" }; },
    async saveMovie(movie) {
      update({ added: [...(saved().added || []).filter((m) => m?.id !== movie.id), movie] });
    },
    async getDetails(movieId) { return read(`${KEY}:details:${movieId}`, null); },
    async saveDetails(movieId, d) { write(`${KEY}:details:${movieId}`, d); },
    async names() { return {}; },
    async deleteAllMine() { try { localStorage.removeItem(KEY); } catch { /* nothing saved */ } },
  };
}
