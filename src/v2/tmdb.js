// v2: turns TMDB (The Movie Database) answers into MovieMarkey's movie shape.
// Runs on the server (supabase/functions/movies) so the TMDB key never reaches the page.
// Required credit, shown in the site's About/Credits: TMDB_CREDIT below, with an approved TMDB logo.
import { cleanMovie } from "../logic/catalog.js";
import { validateDetails } from "../logic/validate.js";

export const TMDB_CREDIT = "This product uses the TMDB API but is not endorsed or certified by TMDB.";

// TMDB genre names that differ from ours. "TV Movie" has no match and is dropped.
const GENRE_MAP = { "Science Fiction": "Sci-Fi", Music: "Musical" };

// "/abc123.jpg" -> https://image.tmdb.org/t/p/w342/abc123.jpg. Anything odd -> null.
export function posterUrl(path, size = "w342") {
  if (typeof path !== "string" || !/^\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(path)) return null;
  if (!/^(w92|w154|w185|w342|w500|w780|original)$/.test(size)) return null;
  return `https://image.tmdb.org/t/p/${size}${path}`;
}

// A /movie/{id}?append_to_response=credits answer -> { movie, details, posterPath, tmdbId }
export function fromTmdbMovie(raw) {
  if (!raw || typeof raw !== "object") return null;
  const year = Number.parseInt(String(raw.release_date || "").slice(0, 4), 10);
  const director = (raw.credits?.crew || []).find((c) => c?.job === "Director")?.name;
  const movie = cleanMovie({
    title: raw.title,
    year: Number.isFinite(year) ? year : null,
    genres: (raw.genres || []).map((g) => GENRE_MAP[g?.name] || g?.name),
    director: director || "",
    runtime: raw.runtime,
  });
  if (!movie) return null;
  const cast = [...(raw.credits?.cast || [])]
    .sort((a, b) => (a?.order ?? 99) - (b?.order ?? 99))
    .slice(0, 5)
    .map((c) => ({ name: c?.name, role: c?.character }));
  return {
    movie: { ...movie, cast: cast.map((c) => c.name).filter((n) => typeof n === "string").slice(0, 3) },
    details: validateDetails({ overview: raw.overview, cast, tags: [], at: Date.now() }),
    posterPath: posterUrl(raw.poster_path) ? raw.poster_path : null,
    tmdbId: Number.isInteger(raw.id) ? raw.id : null,
  };
}

// A /search/movie answer -> short list for the search box.
export function fromTmdbSearch(raw, limit = 10) {
  return (Array.isArray(raw?.results) ? raw.results : [])
    .filter((r) => Number.isInteger(r?.id) && typeof r?.title === "string")
    .slice(0, limit)
    .map((r) => ({
      tmdbId: r.id,
      title: r.title.slice(0, 120),
      year: Number.parseInt(String(r.release_date || "").slice(0, 4), 10) || null,
      posterPath: posterUrl(r.poster_path) ? r.poster_path : null,
    }));
}
