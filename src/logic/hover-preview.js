// The thinking behind the hover preview (ui/hover-preview.js draws it): how big the card
// is, where it sits, how long you have to point before it opens, and the words in it.
// No page, no clicks in here, so every piece can be tested by itself.

// How long the mouse has to rest on a poster before its preview opens, in ms.
//
// If you do this: make FIRST much shorter
// Then this happens: sliding the mouse down the page pops a card open on every row it
// crosses, and the page feels like it's grabbing at you.
export const DWELL = { first: 420, next: 140 };
// After a preview closes, the next one opens faster for this long (you're browsing a row).
export const WARM_FOR = 500;

// lastClosed: when the last preview closed (ms), or 0 for never.
export function dwellFor(now, lastClosed) {
  return lastClosed && now - lastClosed < WARM_FOR ? DWELL.next : DWELL.first;
}

// The card is about twice as wide as the poster it grows out of, within sensible limits.
export function previewWidth(posterWidth) {
  const w = Math.round((Number(posterWidth) || 0) * 1.9);
  return Math.min(380, Math.max(300, w));
}

// Where the card goes. Everything is measured from the top-left of the screen.
//   poster  { left, top, width, height } of the poster you're pointing at
//   card    { width, height } of the card at full size
//   view    { width, height } of the screen
//   margin  the gap always kept between the card and the screen's edge
//   minTop  how far down the card must start (under the red header), when it can
// Returns { left, top, originX, originY, scale }:
//   left, top         the card's top-left corner
//   originX, originY  the middle of the poster, measured inside the card: the card grows
//                     out of that point
//   scale             how small the card starts, so it's the poster's width at first
//
// The card sits centred on the poster. Near an edge of the screen it slides inwards so
// none of it is cut off, and it then grows out of the poster instead of its own middle.
//
// If you do this: skip the clamping
// Then this happens: the first and last poster of every row open a card that hangs half
// off the screen, with its buttons out of reach.
export function placePreview({ poster, card, view, margin = 12, minTop = margin }) {
  const cx = poster.left + poster.width / 2;
  const cy = poster.top + poster.height / 2;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, Math.max(lo, hi)));
  const left = Math.round(clamp(cx - card.width / 2, margin, view.width - card.width - margin));
  // A card too tall for the room under the header may cover the header: its buttons matter more.
  const roof = card.height + minTop + margin <= view.height ? Math.max(margin, minTop) : margin;
  const top = Math.round(clamp(cy - card.height / 2, roof, view.height - card.height - margin));
  return {
    left, top,
    originX: Math.round(clamp(cx - left, 0, card.width)),
    originY: Math.round(clamp(cy - top, 0, card.height)),
    scale: card.width > 0 ? Math.min(1, Math.max(0.3, poster.width / card.width)) : 1,
  };
}

// Friends who rated this movie: how many, and their average. Ratings are part of the taste
// friends share. Their review text is NOT read here (that stays behind the Watched gate on
// the movie's page).
//   friendEntries  each friend's list of entries: [{ "<movie id>": { s, r } }, ...]
export function friendAverage(friendEntries, movieId) {
  const rs = friendEntries.map((entries) => entries?.[movieId]).filter((e) => e?.s === "watched" && typeof e.r === "number").map((e) => e.r);
  return { n: rs.length, avg: rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : 0 };
}
export function friendsText({ n, avg }) {
  if (!n) return "";
  return n === 1 ? `1 friend rated it ★ ${avg.toFixed(1)}` : `${n} friends rate it ★ ${avg.toFixed(1)}`;
}

// The overview, kept to a couple of lines' worth: cut at a word, with "…".
export function shortText(text, max = 150) {
  const t = typeof text === "string" ? text.replace(/\s+/g, " ").trim() : "";
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const at = cut.lastIndexOf(" ");
  return `${(at > max * 0.5 ? cut.slice(0, at) : cut).replace(/[\s,;:.!?-]+$/, "")}…`;
}
