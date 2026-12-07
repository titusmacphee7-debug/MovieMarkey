// Links to other sites. Built here so they're always https and properly encoded.

// Opens JustWatch's search for the title: always current, nothing stored here.
export function whereToWatchUrl(movie) {
  const q = movie.year ? `${movie.title} ${movie.year}` : movie.title;
  return `https://www.justwatch.com/us/search?q=${encodeURIComponent(q)}`;
}
