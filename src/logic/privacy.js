// The review privacy gate.
// Rule: you can read a friend's review of a movie ONLY if you've marked it Watched too.
// If you haven't, the review stays locked so it can't spoil anything.
//
// Note: this gate runs in the page. It stops spoilers between friends; it is not a
// security lock (someone who knows how could still read the raw data).

export function hasWatched(myEntries, movieId) {
  return myEntries?.[movieId]?.s === "watched";
}

export function canReadReview(myEntries, movieId) {
  return hasWatched(myEntries, movieId);
}

// Builds what a viewer sees of a friend's watched movies.
// friendReviews: { movieId: { text, at } }
export function friendView(friendEntries, friendReviews, myEntries) {
  const rows = [];
  for (const [movieId, e] of Object.entries(friendEntries || {})) {
    if (e?.s !== "watched") continue;
    const review = friendReviews?.[movieId]?.text || "";
    const unlocked = canReadReview(myEntries, movieId);
    rows.push({
      movieId,
      rating: typeof e.r === "number" ? e.r : null,
      at: e.at || 0,
      hasReview: Boolean(review),
      locked: Boolean(review) && !unlocked,
      review: unlocked ? review : null,
    });
  }
  rows.sort((a, b) => b.at - a.at);
  return {
    rows,
    readable: rows.filter((r) => r.hasReview && !r.locked).length,
    locked: rows.filter((r) => r.locked).length,
  };
}
