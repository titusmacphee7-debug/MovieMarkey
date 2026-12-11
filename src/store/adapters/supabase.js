// Adapter: Supabase (v2, MovieMarkey's own website).
// Same functions as claude-db.js; tables are in supabase/migrations/.
// `supabase` is a client from @supabase/supabase-js, passed in so tests can use a fake.
//
// Data handed to callbacks is RAW: store/store.js validates it, same as v1.
//
// Friends: v1 keeps them in each person's record (`friends`: who I added). v2 keeps them
// in the friendships table, which the database uses to decide who can see what. This
// adapter translates both ways, so logic/friends.js and the Friends tab don't change:
//   reading: `friends` in every record is rebuilt from friendships
//   saving:  changes to my `friends` list become requests, accepts and removals
//
// If you do this: trust the `friends` list saved inside a person's record
// Then this happens: a friend who removed you still looks like a friend, because only
// the friendships table is real.
const toRows = (data, idKey, map) => (data || []).map((r) => ({ id: r[idKey], data: map(r) }));

// Supabase errors -> the codes the store understands.
function fail(error) {
  if (!error) return;
  if (error.code === "42501" || error.code === "23514" || error.code === "23503" || /row-level security/i.test(error.message || "")) {
    throw { code: "invalid_argument", message: error.message };
  }
  throw { code: "unavailable", message: error.message };
}

// Re-reads a query whenever one of its tables changes (realtime), and once now.
function live(supabase, name, tables, filter, read) {
  let timer = null;
  const refresh = () => { clearTimeout(timer); timer = setTimeout(read, 150); };
  read();
  for (const table of [].concat(tables)) {
    const opts = { event: "*", schema: "public", table, ...(filter ? { filter } : {}) };
    supabase.channel(`${name}:${table}`).on("postgres_changes", opts, refresh).subscribe();
  }
  return refresh;
}

// Supabase's web API sends at most 1,000 rows per request. Reading a whole table with one
// request silently stops there (the posters table passed 1,000 with the 1,212-movie catalog),
// so whole-table reads go through here, a page at a time, in a fixed order.
//
// If you do this: read a table that can grow past 1,000 rows without allRows
// Then this happens: everything after row 1,000 is quietly missing, with no error.
export const PAGE = 1000;
export async function allRows(makeQuery, orderBy) {
  const out = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await makeQuery().order(orderBy).range(from, from + PAGE - 1);
    if (error) return { data: out, error };
    out.push(...(data || []));
    if (!data || data.length < PAGE) return { data: out, error: null };
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const otherOf = (link, me) => (link.requester === me ? link.addressee : link.requester);

// Who counts as "added" on each side, from my friendship rows. Same meaning as v1:
// friends when both have added each other; one side only is a request.
export function friendLists(links, me) {
  const iAdded = new Set();
  const addedMe = new Set();
  for (const l of links) {
    const other = otherOf(l, me);
    if (l.requester === me || l.status === "accepted") iAdded.add(other);
    if (l.addressee === me || l.status === "accepted") addedMe.add(other);
  }
  return { iAdded, addedMe };
}

// What to send to the friendships table so it matches my new `friends` list.
export function friendChanges(links, me, wanted) {
  const want = new Set(wanted);
  const out = { send: [], accept: [], remove: [] };
  const linked = new Map(links.map((l) => [otherOf(l, me), l]));
  for (const id of want) {
    if (id === me || !UUID.test(id)) continue;
    const l = linked.get(id);
    if (!l) out.send.push(id);
    else if (l.addressee === me && l.status === "pending") out.accept.push(id);
  }
  for (const [id, l] of linked) {
    if (want.has(id)) continue;
    // A request someone sent me stays (Ignore hides it); anything else I've stopped wanting goes.
    if (l.requester === me || l.status === "accepted") out.remove.push(l);
  }
  return out;
}

// `extraIds`: people to show even though we're not linked yet (someone's friend link).
export function createSupabaseAdapter(supabase, { extraIds = [] } = {}) {
  let meId = null;
  let links = [];
  let refreshPeople = () => {};
  let visibility = null; // last "who can see my profile" sent to the profiles table

  async function readLinks() {
    const [out, inc] = await Promise.all([
      supabase.from("friendships").select("requester, addressee, status").eq("requester", meId),
      supabase.from("friendships").select("requester, addressee, status").eq("addressee", meId),
    ]);
    if (!out.error && !inc.error) links = [...(out.data || []), ...(inc.data || [])];
  }

  async function syncFriends(wanted) {
    const c = friendChanges(links, meId, wanted);
    const jobs = [
      ...c.send.map((id) => supabase.from("friendships").insert({ requester: meId, addressee: id })),
      ...c.accept.map((id) => supabase.from("friendships").update({ status: "accepted" }).eq("requester", id).eq("addressee", meId)),
      ...c.remove.map((l) => supabase.from("friendships").delete().eq("requester", l.requester).eq("addressee", l.addressee)),
    ];
    if (!jobs.length) return;
    // A failed request (say, that person deleted their account) must not stop your movies
    // saving, so it's logged, not thrown.
    for (const r of await Promise.all(jobs)) if (r?.error) console.warn("Friend change not saved:", r.error.message);
    refreshPeople();
  }

  return {
    kind: "shared",
    platform: "web",

    async connect() {
      const { data, error } = await supabase.auth.getUser();
      if (error || !data?.user) throw { code: "not_signed_in" };
      meId = data.user.id;
      return { meId, canWrite: true };
    },

    // Everyone I can see (the database decides: me, friends, open profiles), plus anyone
    // I'm linked to by a request, plus friend-link visitors. Records I can't read yet
    // become an empty "joined" record so requests still show.
    watchPeople(cb, onError) {
      refreshPeople = live(supabase, "people", ["people", "friendships"], null, async () => {
        const [{ data, error }] = await Promise.all([allRows(() => supabase.from("people").select("id, doc"), "id"), readLinks()]);
        if (error) { onError?.(error); return; }
        const { iAdded, addedMe } = friendLists(links, meId);
        const docs = new Map();
        for (const r of data || []) docs.set(r.id, r.doc && typeof r.doc === "object" ? { ...r.doc } : {});
        for (const id of [...iAdded, ...addedMe, ...extraIds.filter((x) => UUID.test(x))]) {
          if (id !== meId && !docs.has(id)) docs.set(id, { joinedAt: 1 });
        }
        const rows = [];
        for (const [id, doc] of docs) {
          if (id === meId) {
            if (!doc.joinedAt) continue; // brand new: the store joins you and saves
            doc.friends = [...iAdded];
          } else {
            doc.friends = addedMe.has(id) ? [meId] : [];
          }
          rows.push({ id, data: doc });
        }
        cb(rows, { confirmed: true });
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

    // Movie notes: the movies I sent (so I can see replies to them), and every reply
    // under a sent movie I'm on. The database only hands over rows I'm allowed to read.
    watchMySent(id, cb) {
      live(supabase, "mysent", "recs", `from_id=eq.${id}`, async () => {
        const { data, error } = await supabase.from("recs").select("id, to_id, movie_id, note, at").eq("from_id", id);
        if (!error) cb(toRows(data, "id", (r) => ({ to: r.to_id, movieId: r.movie_id, note: r.note, at: r.at })));
      });
    },
    watchReplies(cb) {
      live(supabase, "replies", "rec_replies", null, async () => {
        const { data, error } = await allRows(() => supabase.from("rec_replies").select("id, rec_id, from_id, text, at"), "id");
        if (!error) cb(toRows(data, "id", (r) => ({ recId: r.rec_id, from: r.from_id, text: r.text, at: r.at })));
      });
    },
    async sendReply(id, reply) {
      const { error } = await supabase.from("rec_replies").insert({ rec_id: reply.recId, from_id: id, text: reply.text, at: reply.at });
      fail(error);
    },
    async deleteReply(id, replyId) {
      const { error } = await supabase.from("rec_replies").delete().eq("id", replyId).eq("from_id", id);
      fail(error);
    },

    watchMovies(cb) {
      live(supabase, "movies", "movies", null, async () => {
        const { data, error } = await allRows(() => supabase.from("movies").select("id, doc"), "id");
        if (!error) cb(toRows(data, "id", (r) => r.doc));
      });
    },

    async saveMe(id, doc) {
      const { friends = [], ...rest } = doc;
      const { error } = await supabase.from("people").update({ doc: rest, updated_at: new Date().toISOString() }).eq("id", id);
      fail(error);
      // The database decides who can read your record from profiles.profile_visibility,
      // not from your settings, so a change there is copied across.
      const want = rest.settings?.profileVisibility === "everyone" ? "everyone" : "friends";
      if (want !== visibility) {
        const r = await supabase.from("profiles").update({ profile_visibility: want }).eq("id", id);
        if (!r?.error) visibility = want;
      }
      await syncFriends(friends);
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
      // Replies you wrote, then the movies you sent (which takes the replies under them too).
      fail((await supabase.from("rec_replies").delete().eq("from_id", id)).error);
      fail((await supabase.from("recs").delete().eq("from_id", id)).error);
      fail((await supabase.from("people").update({ doc: {} }).eq("id", id)).error);
      for (const l of links) await supabase.from("friendships").delete().eq("requester", l.requester).eq("addressee", l.addressee);
      links = [];
    },

    // "Copy my data": everything saved about you that isn't already in your record or
    // your reviews. Each part is read on its own, so one that can't be read is named in
    // couldNotRead and the others still come through.
    //
    // If you do this: add a table that holds something about a person
    // Then this must happen too: read it here, or "Copy my data" stops matching the
    // privacy policy ("See everything we hold about you").
    async exportExtras(id) {
      const out = { couldNotRead: [] };
      const part = async (name, read) => {
        try { out[name] = await read(); } catch { out.couldNotRead.push(name); }
      };
      // allRows reads page after page, so nothing past the first 1,000 rows is left out.
      const rows = async (makeQuery, orderBy) => { const { data, error } = await allRows(makeQuery, orderBy); if (error) throw error; return data || []; };

      await Promise.all([
        part("account", async () => {
          const [{ data, error }, profile] = await Promise.all([
            supabase.auth.getUser(),
            supabase.from("profiles").select("display_name, avatar_url, profile_visibility, created_at").eq("id", id).maybeSingle(),
          ]);
          if (error || !data?.user || profile.error) throw error || profile.error || new Error("no account");
          const u = data.user;
          return {
            id,
            name: profile.data?.display_name || "",
            email: u.email || "",
            photo: profile.data?.avatar_url || "",
            signedInWith: (u.identities || []).map((i) => ({ service: i.provider, id: i.id })),
            whoCanSeeMyProfile: profile.data?.profile_visibility || "friends",
            createdAt: profile.data?.created_at || u.created_at || null,
          };
        }),
        part("friendLinks", async () => {
          const [sent, got] = await Promise.all([
            rows(() => supabase.from("friendships").select("addressee, status, created_at").eq("requester", id), "addressee"),
            rows(() => supabase.from("friendships").select("requester, status, created_at").eq("addressee", id), "requester"),
          ]);
          return [
            ...sent.map((l) => ({ person: l.addressee, startedBy: "me", status: l.status, at: l.created_at ?? null })),
            ...got.map((l) => ({ person: l.requester, startedBy: "them", status: l.status, at: l.created_at ?? null })),
          ];
        }),
        part("recommendationsSent", async () =>
          (await rows(() => supabase.from("recs").select("id, to_id, movie_id, note, at").eq("from_id", id), "id"))
            .map((r) => ({ id: r.id, to: r.to_id, movieId: r.movie_id, note: r.note || "", at: r.at }))),
        // Sent TO you: a friend wrote these, but they're rows about you, so they're in your copy.
        part("recommendationsReceived", async () =>
          (await rows(() => supabase.from("recs").select("id, from_id, movie_id, note, at").eq("to_id", id), "id"))
            .map((r) => ({ id: r.id, from: r.from_id, movieId: r.movie_id, note: r.note || "", at: r.at }))),
        // Movie notes: every reply under a movie you sent or were sent, yours and your friend's.
        part("movieNoteReplies", async () =>
          (await rows(() => supabase.from("rec_replies").select("id, rec_id, from_id, text, at"), "id"))
            .map((r) => ({ onSentMovie: r.rec_id, from: r.from_id, text: r.text, at: r.at }))),
        part("moviesAdded", async () =>
          (await rows(() => supabase.from("movies").select("id, doc").eq("added_by", id), "id")).map((r) => r.doc ?? { id: r.id })),
        part("markeyUsage", async () => rows(() => supabase.from("markey_usage").select("*").eq("user_id", id), "user_id")),
        // Only the tv server function can read the TV table, so it's asked. An older copy
        // of that function answers with just the count; the newer one adds the dates.
        part("linkedTvs", async () => {
          const { data, error } = await supabase.functions.invoke("tv", { body: { action: "devices" } });
          if (error) throw error;
          const tvs = Array.isArray(data?.tvs) ? data.tvs.map((t) => ({ linkedAt: t.linkedAt ?? null, lastOpened: t.lastOpened ?? null })) : null;
          return { count: tvs ? tvs.length : Number(data?.count) || 0, ...(tvs ? { tvs } : {}) };
        }),
      ]);
      if (!out.couldNotRead.length) delete out.couldNotRead;
      return out;
    },

    // Posters: a shared table everyone reads, filled in by the movies server function.
    // Both return { posters: { movieId: path or null }, tmdbIds: { movieId: TMDB number } }.
    async getPosters() {
      const { data, error } = await allRows(() => supabase.from("posters").select("movie_id, path, tmdb_id"), "movie_id");
      if (error) return { posters: {}, tmdbIds: {} };
      return {
        posters: Object.fromEntries((data || []).map((r) => [r.movie_id, r.path ?? null])),
        tmdbIds: Object.fromEntries((data || []).filter((r) => r.tmdb_id).map((r) => [r.movie_id, r.tmdb_id])),
      };
    },
    // asks: [{ id, title, year }], up to 20.
    async findPosters(asks) {
      const { data, error } = await supabase.functions.invoke("movies", { body: { posters: asks } });
      if (error) throw { code: "unavailable" };
      const obj = (v) => (v && typeof v === "object" ? v : {});
      return { posters: obj(data?.posters), tmdbIds: obj(data?.tmdbIds) };
    },

    // Where to watch: the movies server function asks TMDB (US). Nothing is saved anywhere.
    // An older server that doesn't know this ask answers with an error: treated as "none".
    async getWatch(movieId) {
      const { data, error } = await supabase.functions.invoke("movies", { body: { watch: movieId } });
      if (error) throw { code: "unavailable" };
      return data?.watch ?? null;
    },

    // Trigger warnings: the movies server function asks DoesTheDogDie.com (the key stays there).
    async getTriggers(movieId) {
      const { data, error } = await supabase.functions.invoke("movies", { body: { triggers: movieId } });
      if (error) {
        let message = "";
        try { message = (await error.context?.json?.())?.error ?? ""; } catch { /* no answer body */ }
        throw { code: "unavailable", message: typeof message === "string" ? message.slice(0, 120) : "" };
      }
      return data;
    },

    // In v2 the server writes details (supabase/functions/movies), so this does nothing.
    async saveDetails() {},

    async names(ids) {
      if (!ids.length) return {};
      const { data, error } = await supabase.from("profiles").select("id, display_name, avatar_url").in("id", ids);
      if (error) return {};
      return Object.fromEntries((data || []).map((p) => [p.id, { id: p.id, name: p.display_name || "", avatarUrl: p.avatar_url || "" }]));
    },
  };
}
