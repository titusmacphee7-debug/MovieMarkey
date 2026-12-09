// v2 server function: movie search and details from TMDB, saved once for everyone.
// Deploy with: npm run v2:shared && supabase functions deploy movies
// Secrets: TMDB_TOKEN (TMDB "API Read Access Token"). SITE_URL is optional: the website's
// address isn't secret, so it defaults to the GitHub Pages address.
// Deployed with verify_jwt off: Supabase's own check doesn't understand the new keys, so this
// function checks the signed-in person itself (auth.getUser below) and refuses everyone else.
//
//   POST { "search": "dune" }   -> { results: [{ tmdbId, title, year, posterPath }] }
//   POST { "tmdbId": 438631 }   -> { movie, details, posterPath } and saves them to movies/details
//   POST { "posters": [{ id, title, year }] }  (up to 20) -> { posters: { id: path or null }, tmdbIds: { id: number } },
//        saved to the posters table so each movie is only ever looked up once, for everyone
//   POST { "deleteAccount": true } -> deletes the signed-in person's account. Every table
//        points at the account with "on delete cascade", so all their data goes with it.
import { createClient } from "npm:@supabase/supabase-js@2";
import { SUPABASE_URL, publishableKey, secretKey } from "../_lib/keys.ts";
import { fromTmdbMovie, fromTmdbSearch, cleanPosterAsks, posterMatch } from "../_shared/src/v2/tmdb.js";

const SITE = Deno.env.get("SITE_URL") || "https://titusmacphee7-debug.github.io";
const cors = {
  "Access-Control-Allow-Origin": SITE,
  "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

async function tmdb(path: string, params: Record<string, string>) {
  // Fixed host and paths only: the page never chooses the URL (no SSRF).
  const url = new URL(`https://api.themoviedb.org/3${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, { headers: { Authorization: `Bearer ${Deno.env.get("TMDB_TOKEN")}` }, redirect: "error" });
  if (!res.ok) throw new Error(`TMDB ${res.status}`);
  return res.json();
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "POST only" });

  const asUser = createClient(SUPABASE_URL, publishableKey(), {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data: auth } = await asUser.auth.getUser();
  if (!auth?.user) return reply(401, { error: "Sign in first." });

  let body: { search?: unknown; tmdbId?: unknown; posters?: unknown; deleteAccount?: unknown };
  try { body = await req.json(); } catch { return reply(400, { error: "Bad request" }); }

  if (body.deleteAccount === true) {
    const admin = createClient(SUPABASE_URL, secretKey());
    const { error } = await admin.auth.admin.deleteUser(auth.user.id);
    return error ? reply(500, { error: "Couldn't delete your account. Try again." }) : reply(200, { deleted: true });
  }

  try {
    if (Array.isArray(body.posters)) {
      const asks = cleanPosterAsks(body.posters);
      const admin = createClient(SUPABASE_URL, secretKey());
      // Skip ones already looked up (by anyone), so repeat asks cost TMDB nothing.
      const { data: known } = await admin.from("posters").select("movie_id, path, tmdb_id").in("movie_id", asks.map((a) => a.id));
      const out: Record<string, string | null> = Object.fromEntries((known ?? []).map((r) => [r.movie_id, r.path]));
      const ids: Record<string, number> = Object.fromEntries((known ?? []).filter((r) => r.tmdb_id).map((r) => [r.movie_id, r.tmdb_id]));
      const todo = asks.filter((a) => !(a.id in out));
      await Promise.all(todo.map(async (a) => {
        const raw = await tmdb("/search/movie", { query: a.title, include_adult: "false", ...(a.year ? { year: String(a.year) } : {}) });
        const match = posterMatch(raw, a.year);
        out[a.id] = match?.posterPath ?? null;
        if (match?.tmdbId) ids[a.id] = match.tmdbId;
      }));
      if (todo.length) {
        const rows = todo.map((a) => ({ movie_id: a.id, path: out[a.id], tmdb_id: ids[a.id] ?? null }));
        const saved = await admin.from("posters").upsert(rows, { onConflict: "movie_id", ignoreDuplicates: true });
        if (saved.error) throw saved.error;
      }
      return reply(200, { posters: out, tmdbIds: ids });
    }
    if (typeof body.search === "string" && body.search.trim()) {
      const raw = await tmdb("/search/movie", { query: body.search.slice(0, 100), include_adult: "false" });
      return reply(200, { results: fromTmdbSearch(raw) });
    }
    if (Number.isInteger(body.tmdbId) && (body.tmdbId as number) > 0) {
      const raw = await tmdb(`/movie/${body.tmdbId}`, { append_to_response: "credits,videos" });
      const out = fromTmdbMovie(raw);
      if (!out) return reply(404, { error: "Not found" });
      const admin = createClient(SUPABASE_URL, secretKey());
      const doc = { ...out.movie, posterPath: out.posterPath, tmdbId: out.tmdbId };
      const saved = await admin.from("movies").upsert({ id: out.movie.id, doc }, { onConflict: "id", ignoreDuplicates: true });
      if (saved.error) throw saved.error;
      if (out.details) {
        const more = await admin.from("details").upsert({ movie_id: out.movie.id, doc: out.details }, { onConflict: "movie_id", ignoreDuplicates: true });
        if (more.error) throw more.error;
      }
      return reply(200, out);
    }
    return reply(400, { error: "Send search or tmdbId." });
  } catch {
    return reply(502, { error: "Movie info isn't reachable right now." });
  }
});
