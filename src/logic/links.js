// Links to other sites. Built here so they're always https and properly encoded.

// Opens JustWatch's search for the title: always current, nothing stored here.
export function whereToWatchUrl(movie) {
  const q = movie.year ? `${movie.title} ${movie.year}` : movie.title;
  return `https://www.justwatch.com/us/search?q=${encodeURIComponent(q)}`;
}

// A link that opens MovieMarkey on one movie: the page's own address plus ?movie=<id>.
// Only the movie's id travels in it, nothing about who shared it.
const MOVIE_ID = /^[a-z0-9][a-z0-9-]{0,119}$/;
export function movieLinkFor(id, href) {
  if (!MOVIE_ID.test(String(id))) return null;
  const u = new URL(href);
  u.search = `?movie=${id}`;
  u.hash = "";
  return u.toString();
}
// The movie a link asks for, or null. Anything that isn't shaped like a movie id is ignored.
export function movieFromLink(href) {
  try {
    const id = new URL(href).searchParams.get("movie");
    return id && MOVIE_ID.test(id) ? id : null;
  } catch { return null; }
}
