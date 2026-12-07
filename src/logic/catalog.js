// Pure helpers for movie ids, search and genres. No page or database code here,
// so these can be tested on their own (see tests/).

export const GENRES = [
  "Action", "Adventure", "Animation", "Biography", "Comedy", "Crime", "Documentary",
  "Drama", "Family", "Fantasy", "History", "Horror", "Musical", "Mystery", "Romance",
  "Sci-Fi", "Sport", "Thriller", "War", "Western",
];

// "Spider-Man: Into the Spider-Verse", 2018 -> "spider-man-into-the-spider-verse-2018"
export function makeMovieId(title, year) {
  const slug = String(title)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return year ? `${slug}-${year}` : slug;
}

export function decadeOf(year) {
  return year ? `${Math.floor(year / 10) * 10}s` : "Unknown";
}

function norm(s) {
  return String(s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

// Ranks movies for a search box. Title matches beat director or genre matches.
export function searchMovies(movies, query, limit = 40) {
  const q = norm(query).trim();
  if (!q) return [];
  const words = q.split(/\s+/);
  const scored = [];
  for (const m of movies) {
    const title = norm(m.title);
    const hay = `${title} ${norm(m.director)} ${norm(m.genres.join(" "))} ${m.year}`;
    if (!words.every((w) => hay.includes(w))) continue;
    let score = 0;
    if (title === q) score += 100;
    else if (title.startsWith(q)) score += 60;
    else if (title.includes(q)) score += 40;
    if (norm(m.director).includes(q)) score += 20;
    scored.push({ m, score });
  }
  scored.sort((a, b) => b.score - a.score || b.m.year - a.m.year);
  return scored.slice(0, limit).map((s) => s.m);
}

// Cleans up movie info (from Claude or a person) before it is saved.
export function cleanMovie(raw) {
  const title = String(raw?.title || "").trim().slice(0, 120);
  const year = Number.parseInt(raw?.year, 10);
  if (!title) return null;
  const okYear = year >= 1880 && year <= 2100 ? year : null;
  const genres = (Array.isArray(raw?.genres) ? raw.genres : [])
    .map((g) => GENRES.find((x) => x.toLowerCase() === String(g).toLowerCase().trim()))
    .filter(Boolean)
    .slice(0, 3);
  const runtime = Number.parseInt(raw?.runtime, 10);
  return {
    id: makeMovieId(title, okYear),
    title,
    year: okYear,
    genres: genres.length ? genres : ["Drama"],
    director: String(raw?.director || "Unknown").trim().slice(0, 80),
    runtime: runtime > 0 && runtime < 600 ? runtime : null,
    source: "added",
  };
}
