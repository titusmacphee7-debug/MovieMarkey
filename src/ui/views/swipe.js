// Swipe mode's screen (NOD-429): one big poster at a time, over the whole page.
// This file only DRAWS it. ui/swipe-events.js handles drags, keys and saving, and
// logic/swipe.js decides which movies are in the deck.
//
//   s (ui.swipe) = {
//     deck     the round's cards: [{ movie, score, reasons, kind }]
//     at       which card is on top
//     kind     "mix" | "famous" | "gems" (which deck)
//     genre    "" or a genre name
//     history  every decision this visit: [{ id, action, rating }]
//     rating   the movie id whose "How many stars?" panel is up, or null
//     round    how many rounds you've finished this visit
//   }
import { esc, poster, posterUrl, genreColour, reasonText, markey, markeySays, ICONS, RATING_WORDS } from "../dom.js";
import { fit, runtimeText } from "../shelves.js";
import { bestReason } from "../../logic/rows.js";
import { DECKS, tally } from "../../logic/swipe.js";
import { GENRES } from "../../data/genres.js";

const I = (d, fill = false) => `<svg viewBox="0 0 24 24" width="26" height="26" fill="${fill ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ART = {
  nope: I('<path d="M6 6l12 12M18 6L6 18"/>'),
  undo: I('<path d="M9 13L4 8l5-5"/><path d="M4 8h10.5a5.5 5.5 0 0 1 0 11H10"/>'),
  seen: I('<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/>'),
  skip: I('<path d="M5 6l7 6-7 6zM13 6l7 6-7 6z"/>'),
  mark: I('<path d="M7 3.5h10a1 1 0 0 1 1 1V21l-6-4-6 4V4.5a1 1 0 0 1 1-1z"/>', true),
  cards: I('<rect x="7" y="3.5" width="12" height="17" rx="2.2" transform="rotate(8 13 12)"/><rect x="5" y="3.5" width="12" height="17" rx="2.2" transform="rotate(-6 11 12)" fill="var(--bg)"/>'),
};

// The button on Home that opens swipe mode. A plain link to #swipe, so the phone's Back
// button closes swipe mode again.
export function swipeEntry() {
  return `<section class="sec sw-entry-sec"><a class="sw-entry" href="#swipe" id="sw-entry">
    <span class="sw-entry-art" aria-hidden="true"><i></i><i></i><i>${markey("happy", 30)}</i></span>
    <span class="sw-entry-txt"><b>Swipe mode</b><span>Can't decide? Go through movies one poster at a time. Right to Mark it, left to pass, up if you've seen it.</span></span>
    <span class="btn pri sw-entry-go">${ART.cards}<span>Start swiping</span></span>
  </a></section>`;
}

const kindLine = (card, guess) => {
  if (card.kind === "known") return `<span class="sw-kind known">Seen it? Swipe up</span>`;
  const label = card.kind === "gem" ? "Hidden gem" : "Markey's pick";
  return `<span class="sw-kind">${label}</span>${guess != null ? fit(guess) : ""}`;
};

function whyText(ctx, card) {
  const b = bestReason(card.reasons);
  const title = (id) => ctx.byId.get(id)?.title || "a favourite";
  return b ? reasonText(b, title, ctx.nameOf) : "";
}

// One card in the stack. depth 0 is the top one (the only one you can drag).
function cardView(ctx, s, card, depth) {
  const m = card.movie;
  const top = depth === 0;
  const guess = ctx.guessFor(m.id);
  const meta = [m.year, runtimeText(m.runtime), m.rating && m.rating !== "NR" ? m.rating : ""].filter(Boolean).map(esc).join(" · ");
  const why = whyText(ctx, card);
  const rating = top && s.rating === m.id;
  return `<article class="sw-card d${depth}${top ? " top" : ""}${rating ? " rating" : ""}" ${top ? `data-sw-card="${esc(m.id)}"` : `aria-hidden="true"`}
    style="--a:${genreColour(m.genres[0])};--b:${genreColour(m.genres[1] || m.genres[0])}">
    <div class="sw-art"${top ? "" : " inert"}>${poster(m, { size: "feat", first: top })}</div>
    ${top ? `<span class="sw-stamp right" aria-hidden="true">Mark it</span>
    <span class="sw-stamp left" aria-hidden="true">Nope</span>
    <span class="sw-stamp up" aria-hidden="true">Seen it</span>
    <span class="sw-stamp down" aria-hidden="true">Skip</span>` : ""}
    <div class="sw-cap">
      <p class="sw-kindline">${kindLine(card, guess)}</p>
      <h2 class="sw-t"${top ? ` id="sw-title"` : ""}>${esc(m.title)}</h2>
      <p class="sw-meta">${meta}</p>
      <p class="sw-genres">${m.genres.map((g) => `<span>${esc(g)}</span>`).join("")}</p>
      ${why ? `<p class="sw-why">${esc(why)}</p>` : ""}
    </div>
    ${rating ? ratingPanel(m) : ""}
  </article>`;
}

// "How many stars?": slides over the card after swiping up. Half stars work like everywhere
// else (left half of a star = half). Nothing is saved until you choose.
function ratingPanel(m) {
  let stars = "";
  for (let i = 1; i <= 5; i++) {
    stars += `<span class="star" style="--i:${i}">★
      <button data-sw="rate" data-r="${i - 0.5}" aria-label="${i - 0.5} stars" title="${i - 0.5} · ${esc(RATING_WORDS[i - 0.5])}"></button>
      <button data-sw="rate" data-r="${i}" aria-label="${i} ${i === 1 ? "star" : "stars"}" title="${i} · ${esc(RATING_WORDS[i])}"></button>
    </span>`;
  }
  return `<div class="sw-rate" id="sw-rate" tabindex="-1" role="group" aria-label="Rate ${esc(m.title)}">
    <p class="sw-rate-h">You've seen it!</p>
    <p class="sw-rate-q">How many stars?</p>
    <div class="stars sw-stars" id="sw-stars">${stars}</div>
    <p class="sw-rate-word" id="sw-rate-word" aria-hidden="true">Tap a star, or press 1 to 5</p>
    <div class="sw-rate-btns">
      <button class="btn sm" data-sw="rate-none">No stars, just watched</button>
      <button class="btn sm ghost" data-sw="rate-cancel">Haven't seen it</button>
    </div>
  </div>`;
}

// Beside the card on a computer: everything about the movie in big type. Phones show the
// short version on the poster itself, and a tap on the poster opens the full movie page.
function sidePanel(ctx, card) {
  const m = card.movie;
  const guess = ctx.guessFor(m.id);
  const why = whyText(ctx, card);
  const d = ctx.state.details?.get?.(m.id);
  // Saved details list the cast as { name, role }; the catalog lists plain names.
  const cast = (d?.cast?.length ? d.cast.map((c) => c.name) : m.cast || []).filter(Boolean).slice(0, 3);
  const meta = [m.year, runtimeText(m.runtime), m.rating && m.rating !== "NR" ? m.rating : ""].filter(Boolean).map(esc).join(" · ");
  return `<aside class="sw-side" aria-hidden="true">
    <p class="sw-kindline">${kindLine(card, guess)}</p>
    <p class="sw-side-t">${esc(m.title)}</p>
    <p class="sw-meta">${meta}</p>
    <p class="sw-genres">${m.genres.map((g) => `<span>${esc(g)}</span>`).join("")}</p>
    ${why ? `<p class="sw-why">${esc(why)}</p>` : ""}
    ${d?.overview ? `<p class="sw-over">${esc(d.overview)}</p>` : ""}
    <dl class="sw-people">
      ${m.director ? `<div><dt>Director</dt><dd>${esc(m.director)}</dd></div>` : ""}
      ${cast.length ? `<div><dt>Starring</dt><dd>${cast.map(esc).join(", ")}</dd></div>` : ""}
    </dl>
  </aside>`;
}

// The key legend, left of the card on a computer.
const KEYS = [["→", "Mark it"], ["←", "Not interested"], ["↑", "Seen it, then stars"], ["↓", "Skip for now"], ["Z", "Undo"], ["Enter", "Movie page"], ["Esc", "Close"]];
const legend = () => `<aside class="sw-keys" aria-hidden="true"><p>Keys</p><ul>${KEYS.map(([k, t]) => `<li><kbd>${k}</kbd><span>${t}</span></li>`).join("")}</ul></aside>`;

function header(s, count) {
  const chips = Object.entries(DECKS).map(([k, v]) =>
    `<button class="chip${k === s.kind ? " on" : ""}" data-sw="deck" data-deck="${k}" aria-pressed="${k === s.kind}" title="${esc(v.about)}">${esc(v.label)}</button>`).join("");
  const genres = `<select class="sw-genre" id="sw-genre" aria-label="Only this genre">
    <option value="">All genres</option>${GENRES.map((g) => `<option${g === s.genre ? " selected" : ""}>${esc(g)}</option>`).join("")}</select>`;
  return `<header class="sw-top">
    <button class="sw-x" data-sw="close" aria-label="Close swipe mode" title="Close (Esc)">${ICONS.close}</button>
    <h1 class="sw-h">Swipe mode</h1>
    <div class="sw-decks">${chips}${genres}</div>
    <p class="sw-count" aria-hidden="true">${count}</p>
  </header>`;
}

const actBtn = (what, label, art, { off = false, keys = "" } = {}) =>
  `<button class="sw-act ${what}" data-sw="${what}" aria-label="${esc(label)}"${keys ? ` aria-keyshortcuts="${keys}"` : ""}${off ? " disabled" : ""}><i>${art}</i><span>${esc(label)}</span></button>`;

// The whole screen.
export function swipeView(ctx, s) {
  const loading = ctx.state.mode === "loading" || !s.deck;
  const left = s.deck ? s.deck.length - s.at : 0;
  const card = s.deck?.[s.at];
  const t = tally(s.history);
  const bgMovie = card?.movie;
  const bgImg = bgMovie ? posterUrl(bgMovie.id, "w92") : "";
  const bg = `<div class="sw-bg" style="--a:${genreColour(bgMovie?.genres[0])};--b:${genreColour(bgMovie?.genres[1] || bgMovie?.genres[0])}" aria-hidden="true">${bgImg ? `<img src="${bgImg}" alt="">` : ""}</div>`;

  let body;
  let count = "";
  if (loading) {
    body = `<div class="sw-end"><div class="sw-loading" aria-busy="true">${markey("think", 72)}<p>Shuffling the deck…</p></div></div>`;
  } else if (!s.deck.length) {
    body = `<div class="sw-end">${markeySays(s.genre
      ? `No ${esc(s.genre)} movies left for this deck. Try all genres, or another deck.`
      : "This deck has run dry. Try another deck.", "sleepy", 64)}
      <div class="btns center">${s.genre ? `<button class="btn pri" data-sw="genre-clear">All genres</button>` : ""}
      ${s.kind !== "mix" ? `<button class="btn${s.genre ? "" : " pri"}" data-sw="deck" data-deck="mix">For you deck</button>` : ""}
      <button class="btn" data-sw="close">Close</button></div></div>`;
  } else if (!card) {
    body = roundUp(ctx, s, t);
  } else {
    count = `<b>${s.at + 1}</b> / ${s.deck.length}`;
    const stack = s.deck.slice(s.at, s.at + 3);
    body = `<div class="sw-stage">
      ${legend()}
      <div class="sw-stack" id="sw-stack">${stack.map((c, i) => cardView(ctx, s, c, i)).reverse().join("")}</div>
      ${sidePanel(ctx, card)}
    </div>
    <div class="sw-actions" role="group" aria-label="Decide">
      ${actBtn("left", "Nope", ART.nope, { keys: "ArrowLeft" })}
      ${actBtn("undo", "Undo", ART.undo, { off: !s.history.length, keys: "Z" })}
      ${actBtn("up", "Seen it", ART.seen, { keys: "ArrowUp" })}
      ${actBtn("down", "Skip", ART.skip, { keys: "ArrowDown" })}
      ${actBtn("right", "Mark it", ART.mark, { keys: "ArrowRight" })}
    </div>
    <p class="sw-tip">Drag the poster, or tap it for the full movie page.</p>`;
  }
  const done = s.deck?.length ? Math.min(1, s.at / s.deck.length) : 0;
  return `${bg}
    ${header(s, count)}
    <div class="sw-progress" role="progressbar" aria-label="This round" aria-valuemin="0" aria-valuemax="${s.deck?.length || 0}" aria-valuenow="${Math.min(s.at, s.deck?.length || 0)}"><i style="width:${Math.round(done * 100)}%"></i></div>
    ${body}
    <p class="sr" id="sw-live" role="status" aria-live="polite"></p>
    ${left > 0 && t.total ? `<p class="sw-tally" aria-hidden="true">${t.want ? `<span class="m">${t.want} Marked</span>` : ""}${t.watched ? `<span class="w">${t.watched} watched</span>` : ""}${t.hide ? `<span>${t.hide} passed</span>` : ""}</p>` : ""}`;
}

// After the last card of a round: what you decided, and the posters you Marked.
function roundUp(ctx, s, t) {
  const marked = s.history.filter((h) => h.action === "want").map((h) => ctx.byId.get(h.id)).filter(Boolean).slice(-12).reverse();
  const tile = (n, label, cls = "") => `<div class="sw-tile ${cls}"><b>${n}</b><span>${label}</span></div>`;
  const taught = t.rated + t.hide + t.want;
  const line = !t.total ? "You skipped the lot. That's allowed."
    : t.rated >= 3 ? `You rated ${t.rated} movies, so my next guesses are sharper already.`
    : taught ? "Every swipe tells me a little more about your taste."
    : "Nothing saved this round. Skips don't count for or against a movie.";
  return `<div class="sw-end sw-roundup">
    <p class="eyebrow">${markey("wow", 22)}<span>Round ${s.round + 1} done</span></p>
    <h2 class="sw-end-h" id="sw-title" tabindex="-1">${t.want ? `${t.want} on your list` : "That's a round"}</h2>
    <div class="sw-tiles">
      ${tile(t.want, "Marked", "m")}${tile(t.watched, "Watched", "w")}${tile(t.hide, "Passed")}${tile(t.skip, "Skipped")}
    </div>
    <p class="sw-end-line">${esc(line)}</p>
    ${marked.length ? `<p class="sw-end-sub">Marked this visit</p><div class="sw-marked">${marked.map((m) => poster(m, { size: "sm" })).join("")}</div>` : ""}
    <div class="btns center">
      <button class="btn pri big" data-sw="again" id="sw-again">Keep swiping</button>
      ${t.want ? `<a class="btn big" href="#library" data-lib="want">See my Marked list</a>` : ""}
      <button class="btn big ghost" data-sw="close">Done</button>
    </div>
    ${s.history.length ? `<button class="link sw-end-undo" data-sw="undo">Undo the last one</button>` : ""}
  </div>`;
}
