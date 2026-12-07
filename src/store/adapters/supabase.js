// Adapter: Supabase (v2, MovieMarkey's own website). NOT used by v1 yet.
// Same functions as claude-db.js; tables are in supabase/migrations/0001_init.sql.
// `supabase` is a client from @supabase/supabase-js, passed in so tests can use a fake.
//
// Data handed to callbacks is RAW: store/store.js validates it, same as v1.
const toRows = (data, idKey, map) => (data || []).map((r) => ({ id: r[idKey], data: map(r) }));

// Supabase errors -> the codes the store understands.
function fail(error) {
  if (!error) return;
  if (error.code === "42501" || error.code === "23514" || error.code === "23503" || /row-level security/i.test(error.message || "")) {
    throw { code: "invalid_argument", message: error.message };
  }
  throw { code: "unavailable", message: error.message };
}

// Re-reads a query whenever its table changes (realtime), and once now.
function live(supabase, name, table, filter, read) {
  let timer = null;
  const refresh = () => { clearTimeout(timer); timer = setTimeout(read, 150); };
  read();
  const opts = { event: "*", schema: "public", table, ...(filter ? { filter } : {}) };
  supabase.channel(`${name}`).on("postgres_changes", opts, refresh).subscribe();
}

export function createSupabaseAdapter(supabase) {
  let meId = null;

  return {
    kind: "shared",

    async connect() {
      const { data, error } = await supabase.auth.getUser();
      if (error || !data?.user) throw { code: "not_signed_in" };
      meId = data.user.id;
      return { meId, canWrite: true };
    },

    watchPeople(cb, onError) {
      live(supabase, "people", "people", null, async () => {
        const { data, error } = await supabase.from("people").select("id, doc");
        if (error) { onError?.(error); return; }
        cb(toRows(data, "id", (r) => r.doc), { confirmed: true });
      });
    },

    watchReviews(personId, cb) {
      live(supabase, `reviews:${personId}`, "reviews", `person_id=eq.${personId}`, async () => {
        const { data, error } = await supabase.from("reviews").select("movie_id, text, at").eq("person_id", personId);
        if (!error) cb(toRows(data, "movie_id", (r) => ({ text: r.text, at: r.at })));
      });
    },

    watchSentTo(personId, toId, cb) {
      live(supabase, `recs:${personId}`, "recs", `to_id=eq.${toId}`, async () => {
        const { data, error } = await supabase.from("recs").select("id, to_id, movie_id, note, at").eq("from_id", personId).eq("to_id", toId);
        if (!error) cb(toRows(data, "id", (r) => ({ to: r.to_id, movieId: r.movie_id, note: r.note, at: r.at })));
      });
    },

    watchMovies(cb) {
      live(supabase, "movies", "movies", null, async () => {
        const { data, error } = await supabase.from("movies").select("id, doc");
        if (!error) cb(toRows(data, "id", (r) => r.doc));
      });
    },

    async saveMe(id, doc) {
      const { error } = await supabase.from("people").update({ doc, updated_at: new Date().toISOString() }).eq("id", id);
      fail(error);
    },

    async saveReview(id, movieId, review) {
      const { error } = review
        ? await supabase.from("reviews").upsert({ person_id: id, movie_id: movieId, text: review.text, at: review.at })
        : await supabase.from("reviews").delete().eq("person_id", id).eq("movie_id", movieId);
      fail(error);
    },

    async sendRec(id, rec) {
      const { error } = await supabase.from("recs").insert({ from_id: id, to_id: rec.to, movie_id: rec.movieId, note: rec.note, at: rec.at });
      fail(error);
    },

    async saveMovie(movie) {
      const { error } = await supabase.from("movies").upsert({ id: movie.id, doc: movie, added_by: meId }, { onConflict: "id", ignoreDuplicates: true });
      fail(error);
    },

    async getDetails(movieId) {
      const { data, error } = await supabase.from("details").select("doc").eq("movie_id", movieId).maybeSingle();
      fail(error);
      return data?.doc ?? null;
    },

    // Your sign-in account itself is deleted separately (Supabase auth), which also
    // cascades to everything here.
    async deleteAllMine(id) {
      fail((await supabase.from("reviews").delete().eq("person_id", id)).error);
      fail((await supabase.from("recs").delete().eq("from_id", id)).error);
      fail((await supabase.from("people").update({ doc: {} }).eq("id", id)).error);
    },

    // In v2 the server writes details (supabase/functions/markey), so this does nothing.
    async saveDetails() {},

    async names(ids) {
      if (!ids.length) return {};
      const { data, error } = await supabase.from("profiles").select("id, display_name, avatar_url").in("id", ids);
      if (error) return {};
      return Object.fromEntries((data || []).map((p) => [p.id, { id: p.id, name: p.display_name || "", avatarUrl: p.avatar_url || "" }]));
    },
  };
}
