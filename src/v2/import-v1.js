// v2: reads the text from v1's "Copy my data" button so people can bring their
// movies to the new website. Everything goes through the same checkpoint as v1.
import { validatePerson, validateReview, isSafeId } from "../logic/validate.js";

const MAX_BYTES = 2_000_000;

export function parseV1Export(textIn) {
  if (typeof textIn !== "string" || !textIn.trim()) throw new Error("Paste the text from Copy my data.");
  if (textIn.length > MAX_BYTES) throw new Error("That's too big to be a MovieMarkey export.");
  let raw;
  try { raw = JSON.parse(textIn); } catch { throw new Error("That doesn't look like a MovieMarkey export. Copy it again."); }
  if (!raw || typeof raw !== "object" || !raw.me) throw new Error("That doesn't look like a MovieMarkey export.");

  const me = validatePerson(raw.me);
  // Friends, Markey usage and saved picks don't carry over: v2 has new accounts and server-side limits.
  const keep = { entries: me.entries, seen: {}, tasteSummary: me.tasteSummary, starter: me.starter, welcomed: true, joinedAt: me.joinedAt || Date.now() };
  const reviews = Object.entries(raw.reviews && typeof raw.reviews === "object" ? raw.reviews : {})
    .filter(([id]) => isSafeId(id))
    .map(([movieId, r]) => ({ movieId, review: validateReview(r) }))
    .filter((x) => x.review);
  return { me: keep, reviews, counts: { movies: Object.keys(keep.entries).length, reviews: reviews.length } };
}
