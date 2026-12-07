// Saving and loading. Two modes:
//   "shared": signed in on the published page. Data lives in the artifact's database,
//             so it syncs across devices and friends can see it.
//   "local":  no database (preview, signed out). Data stays in this browser only.
//
// Database layout (each person writes only their own "people/<id>" subtree):
//   people/<id>                    { entries: { movieId: { s, r, at } }, seen: { recId: "added"|"dismissed" }, tasteSummary, joinedAt }
//   people/<id>/reviews/<movieId>  { text, at }
//   people/<id>/sent/<autoId>      { to, movieId, note, at }   (recommendations to friends)
//   movies/<movieId>               movies people added that aren't in the starter catalog
//   details/<movieId>              { overview, cast: [{ name, role }], tags, at } written once by Claude

const LOCAL_KEY = "moviemarkey:v1";
const MAX_PEOPLE = 30; // two live subscriptions per person; the page may hold 64

export function createStore() {
  const state = {
    mode: "loading", // "loading" | "shared" | "local"
    note: "",        // a problem to show the person, if any
    meId: null,
    canWrite: true,
    me: { entries: {}, seen: {}, tasteSummary: "" },
    myReviews: {},
    people: new Map(), // friendId -> { doc, reviews: {}, sentToMe: [] }
    added: new Map(),  // movieId -> movie added by someone
    details: new Map(), // movieId -> { overview, cast, tags } (loaded when a movie is opened)
  };
  const listeners = new Set();
  const emit = () => listeners.forEach((fn) => fn(state));

  let db = null;
  let user = null;
  let dirty = false;
  let writing = null;
  let flushTimer = null;
  const subscribed = new Set();

  // ---- local mode -------------------------------------------------------
  function loadLocal() {
    try {
      const saved = JSON.parse(localStorage.getItem(LOCAL_KEY) || "null");
      if (saved) {
        state.me = { ...state.me, ...saved.me };
        state.myReviews = saved.reviews || {};
        for (const m of saved.added || []) state.added.set(m.id, m);
      }
    } catch { /* storage blocked: start empty */ }
  }
  function saveLocal() {
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify({ me: state.me, reviews: state.myReviews, added: [...state.added.values()] }));
    } catch { /* storage blocked or full */ }
  }

  // ---- shared mode: my document -----------------------------------------
  // Writes are coalesced: many quick changes become one write, and only one write
  // to my document runs at a time.
  function scheduleFlush() {
    dirty = true;
    if (state.mode === "local") { saveLocal(); dirty = false; return; }
    clearTimeout(flushTimer);
    flushTimer = setTimeout(flush, 500);
  }
  async function flush() {
    if (!db || !state.meId || writing) { if (writing) writing.then(() => dirty && flush()); return; }
    dirty = false;
    const body = JSON.parse(JSON.stringify(state.me));
    writing = db.doc(`people/${state.meId}`).set(body)
      .catch((e) => fail(e))
      .finally(() => { writing = null; });
    await writing;
    if (dirty) flush();
  }
  function fail(e) {
    if (e?.code === "invalid_argument") {
      state.canWrite = false;
      state.note = "You can look around, but this page doesn't let you save. Ask the owner to share it with you as an Editor.";
    } else if (e?.code === "quota_exceeded") {
      state.note = "The site's storage is full, so that change wasn't saved.";
    } else {
      state.note = "That change didn't save. Check your connection and try again.";
    }
    emit();
  }

  // ---- shared mode: everyone else ---------------------------------------
  function watchPerson(id) {
    if (subscribed.has(id) || subscribed.size >= MAX_PEOPLE) return;
    subscribed.add(id);
    const p = state.people.get(id) || { doc: {}, reviews: {}, sentToMe: [] };
    state.people.set(id, p);
    const isMe = id === state.meId;
    db.collection(`people/${id}/reviews`).onSnapshot((snap) => {
      const reviews = {};
      for (const d of snap.docs) reviews[d.id] = d.data();
      if (isMe) { if (!snap.metadata.hasPendingWrites) state.myReviews = { ...reviews, ...pendingReviews }; }
      else p.reviews = reviews;
      emit();
    }, () => {});
    if (!isMe) {
      db.collection(`people/${id}/sent`).where("to", "==", state.meId).onSnapshot((snap) => {
        p.sentToMe = snap.docs.map((d) => ({ id: `${id}:${d.id}`, from: id, ...d.data() }));
        emit();
      }, () => {});
    }
  }
  const pendingReviews = {};

  async function connectShared() {
    state.meId = await user.id();
    if (!state.meId) return false;
    const writable = await user.can("data.write");
    if (writable === false) state.canWrite = false;

    const timer = setTimeout(() => {
      if (state.mode === "loading") {
        state.note = "Can't reach your saved movies yet. Still trying.";
        emit();
      }
    }, 10000);

    let first = true;
    db.collection("people").onSnapshot((snap) => {
      for (const d of snap.docs) {
        if (d.id === state.meId) {
          if (!dirty && !writing) state.me = { entries: {}, seen: {}, tasteSummary: "", ...d.data() };
        } else {
          const p = state.people.get(d.id) || { doc: {}, reviews: {}, sentToMe: [] };
          p.doc = d.data();
          state.people.set(d.id, p);
        }
        watchPerson(d.id);
      }
      if (!snap.metadata.fromCache) {
        clearTimeout(timer);
        if (state.note.startsWith("Can't reach")) state.note = "";
      }
      if (first) {
        first = false;
        state.mode = "shared";
        const exists = snap.docs.some((d) => d.id === state.meId);
        if (!exists && state.canWrite) {
          state.me.joinedAt = Date.now();
          scheduleFlush();
        }
        watchPerson(state.meId);
      }
      emit();
    }, (e) => {
      clearTimeout(timer);
      state.note = "Saved movies couldn't load. Reload the page to try again.";
      if (state.mode === "loading") { state.mode = "local"; loadLocal(); }
      emit();
    });

    db.collection("movies").onSnapshot((snap) => {
      for (const d of snap.docs) state.added.set(d.id, { ...d.data(), id: d.id });
      emit();
    }, () => {});
    return true;
  }

  // ---- public API -------------------------------------------------------
  return {
    state,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },

    async start() {
      const cl = window.claude;
      const [dbNs, userNs] = cl?.use
        ? await Promise.all([cl.use("db").catch(() => null), cl.use("user").catch(() => null)])
        : [null, null];
      db = dbNs;
      user = userNs;
      if (db && user && (await connectShared())) return;
      state.mode = "local";
      loadLocal();
      emit();
    },

    // Names are looked up each time the page draws, never saved.
    async names(ids) {
      if (!user || !ids.length) return {};
      return user.profiles(ids);
    },

    setStatus(movieId, s) {
      const entries = { ...state.me.entries };
      const old = entries[movieId];
      if (!s) delete entries[movieId];
      else entries[movieId] = { s, r: s === "watched" ? old?.r ?? null : null, at: Date.now() };
      state.me = { ...state.me, entries };
      scheduleFlush();
      emit();
    },

    setRating(movieId, r) {
      const entries = { ...state.me.entries };
      const old = entries[movieId];
      entries[movieId] = { s: "watched", r, at: old?.s === "watched" ? old.at : Date.now() };
      state.me = { ...state.me, entries };
      scheduleFlush();
      emit();
    },

    async setReview(movieId, text) {
      const clean = String(text || "").trim().slice(0, 4000);
      if (clean) state.myReviews = { ...state.myReviews, [movieId]: { text: clean, at: Date.now() } };
      else { const r = { ...state.myReviews }; delete r[movieId]; state.myReviews = r; }
      emit();
      if (state.mode === "local") { saveLocal(); return; }
      pendingReviews[movieId] = state.myReviews[movieId];
      const ref = db.doc(`people/${state.meId}/reviews/${movieId}`);
      try { await (clean ? ref.set({ text: clean, at: Date.now() }) : ref.delete()); }
      catch (e) { fail(e); }
      finally { delete pendingReviews[movieId]; }
    },

    setSeen(recId, value) {
      state.me = { ...state.me, seen: { ...state.me.seen, [recId]: value } };
      scheduleFlush();
      emit();
    },

    // Small changes to my own record, like AI usage counts or saved Ask Markey picks.
    patchMe(patch) {
      state.me = { ...state.me, ...patch };
      scheduleFlush();
      emit();
    },

    setTasteSummary(text) {
      state.me = { ...state.me, tasteSummary: String(text || "").slice(0, 600), tasteSummaryAt: Date.now() };
      scheduleFlush();
      emit();
    },

    async sendRec(to, movieId, note) {
      if (state.mode !== "shared") return false;
      try {
        await db.collection(`people/${state.meId}/sent`).add({ to, movieId, note: String(note || "").slice(0, 280), at: Date.now() });
        return true;
      } catch (e) { fail(e); return false; }
    },

    async addMovie(movie) {
      state.added.set(movie.id, movie);
      emit();
      if (state.mode === "local") { saveLocal(); return; }
      try { await db.doc(`movies/${movie.id}`).set(movie); } catch (e) { fail(e); }
    },

    // Movie details (overview, cast, tags) are read once per movie, not kept live.
    async getDetails(movieId) {
      if (state.details.has(movieId)) return state.details.get(movieId);
      let found = null;
      if (state.mode === "shared") {
        try {
          const snap = await db.doc(`details/${movieId}`).get();
          if (snap.exists) found = snap.data();
        } catch { /* fall through to asking Claude */ }
      } else {
        try { found = JSON.parse(localStorage.getItem(`${LOCAL_KEY}:details:${movieId}`) || "null"); } catch { /* none */ }
      }
      if (found) state.details.set(movieId, found);
      return found;
    },

    async saveDetails(movieId, details) {
      state.details.set(movieId, details);
      emit();
      if (state.mode === "shared") {
        if (state.canWrite) { try { await db.doc(`details/${movieId}`).set(details); } catch { /* shown anyway */ } }
      } else {
        try { localStorage.setItem(`${LOCAL_KEY}:details:${movieId}`, JSON.stringify(details)); } catch { /* none */ }
      }
    },

    clearNote() { state.note = ""; emit(); },
  };
}
