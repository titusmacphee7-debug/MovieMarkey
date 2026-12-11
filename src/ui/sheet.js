// The movie sheet: opens over any tab when you tap a poster.
// Status (Watched / Mark it), rating, review, details, where to watch,
// friends' reviews (through the privacy gate), More like this, and
// recommending to a friend.
import { esc, avatar, poster, posterUrl, starInput, starText, genreColour, timeAgo, ICONS } from "./dom.js";
import { canReadReview } from "../logic/privacy.js";
import { whereToWatchUrl } from "../logic/links.js";
import { tmdbPage } from "../v2/tmdb.js";
import TMDB_LOGO from "../assets/tmdb-logo.svg";
import { titleStyle } from "../logic/look.js";
import { lookOf } from "./look.js";
import { triggersView } from "./triggers.js";
import { shelf, card } from "./shelves.js";
import { moreLikeThis } from "../logic/rows.js";
import { nightBlock } from "./nights.js";

export function sheetView(ctx, id) {
  const m = ctx.byId.get(id);
  if (!m) return "";
  // The card takes on the movie's look: title style from its genre, colours from its poster (v2).
  const look = lookOf(id);
  const lookStyle = look ? ` style="--mm-bg:${look.bg};--mm-glow:${look.glow};--mm-accent:${look.accent};--mm-on:${look.onAccent}"` : "";
  return `<div class="sheet-bg" data-action="close"></div>
  <article class="sheet t-${titleStyle(m.genres)}${look ? " themed" : ""}"${lookStyle} role="dialog" aria-modal="true" aria-labelledby="sheet-title">
    <div class="sh-bg" aria-hidden="true" style="--a:${genreColour(m.genres[0])};--b:${genreColour(m.genres[1] || m.genres[0])}">${posterUrl(id) ? `<img src="${posterUrl(id)}" alt="">` : ""}</div>
    <button class="x" data-action="close" aria-label="Close">${ICONS.close}</button>
    ${ctx.ui.triggers?.id === id ? triggersView(ctx, m) : movieView(ctx, m)}
  </article>`;
}

// The movie itself: status, rating, review, details, friends, recommending.
function movieView(ctx, m) {
  const id = m.id;
  const { state, ui } = ctx;
  const e = state.me.entries[id];
  const status = e?.s || "";
  const details = state.details.get(id);
  const review = ui.drafts[id] ?? state.myReviews[id]?.text ?? "";
  const guess = !status || status === "want" ? ctx.guessFor(id) : null;
  return `
    <header class="sh-head">
      ${poster(m, { size: "md" })}
      <div class="sh-info">
        <h2 id="sheet-title">${esc(m.title)}</h2>
        <p class="meta">${esc(m.year || "")}${m.runtime ? ` · ${m.runtime} min` : ""}</p>
        <p class="meta">Directed by ${esc(m.director)}</p>
        <div class="tags">
          ${m.genres.map((g) => `<span class="tag" style="--c:${genreColour(g)}">${esc(g)}</span>`).join("")}
          ${(details?.tags || []).map((t) => `<span class="tag mood">${esc(t)}</span>`).join("")}
        </div>
        ${tmdbLink(ctx, id)}
        ${guess ? `<p class="guess">Markey thinks you'd give it about <b>${starText(guess)}</b></p>` : ""}
      </div>
    </header>

    <div class="status">
      <button class="btn ${status === "watched" ? "pri" : ""}" data-status="watched" data-id="${esc(id)}" aria-pressed="${status === "watched"}">${status === "watched" ? "✓ Watched" : "Watched"}</button>
      <button class="btn ${status === "want" ? "pri" : ""} ${ui.flip === id ? "flip" : ""}" data-status="want" data-id="${esc(id)}" aria-pressed="${status === "want"}" aria-keyshortcuts="M" title="Shortcut: M">${status === "want" ? "✓ Marked" : "Mark it"}</button>
      <a class="btn ghost" href="${esc(whereToWatchUrl(m))}" target="_blank" rel="noopener">${ICONS.play}<span>Where to watch</span></a>
    </div>
    ${status ? `<button class="link" data-status="" data-id="${esc(id)}">Remove from my lists</button>`
      : ctx.state.me.hidden[id] ? `<button class="link" data-action="unhide" data-id="${esc(id)}">Hidden from your picks. Show it again</button>`
      : `<button class="link" data-action="hide" data-id="${esc(id)}">Not interested</button>`}

    ${status === "watched" ? `<div class="blk">
      <h3>Your rating</h3>
      ${starInput(e.r, id, ui.pop?.id === id ? ui.pop.r : 0)}
      <label for="review-${esc(id)}" class="h3">Your review</label>
      <textarea id="review-${esc(id)}" data-draft="${esc(id)}" rows="4" maxlength="4000" placeholder="What did you think? Friends only see this once they've watched it too.">${esc(review)}</textarea>
      <div class="btns"><button class="btn sm pri" data-action="save-review" data-id="${esc(id)}">Save review</button>
      ${state.myReviews[id] ? `<span class="meta">Saved ${esc(timeAgo(state.myReviews[id].at))}</span>` : ""}</div>
    </div>` : ""}

    ${details || ctx.ui.aiReady ? `<div class="blk">${detailsBlock(ctx, id, details)}</div>` : ""}
    ${triggersBlock(ctx, id)}
    ${friendsBlock(ctx, id, status)}
    ${nightBlock(ctx, id)}
    ${moreBlock(ctx, m)}
    ${sendBlock(ctx, id)}`;
}

// More like this: up to 12 movies close to this one, in the same row and cards as Home
// and Search (ui/shelves.js). The picking is logic/rows.js: counting, no AI.
// Movies you marked Not interested, or that your exclude lists cover, never show here.
//
// Going through ~10,000 movies takes a moment, so each movie's row is worked out once
// and reused until your saved data changes (that's when ctx is rebuilt).
const moreCache = new WeakMap();
function similarTo(ctx, m) {
  let byMovie = moreCache.get(ctx);
  if (!byMovie) moreCache.set(ctx, (byMovie = new Map()));
  if (!byMovie.has(m.id)) {
    const me = ctx.state.me;
    byMovie.set(m.id, moreLikeThis(m, ctx.allMovies, {
      skip: (x) => Boolean(me.hidden?.[x.id]) || ctx.isExcluded(x),
      // Ties go to the movie you'd like more: Markey's guess, or your own rating if you've seen it.
      liking: (id) => ctx.guessFor(id) ?? me.entries[id]?.r ?? 0,
    }));
  }
  return byMovie.get(m.id);
}

// The line under each poster: why it's here.
const whyText = (why) => (why.type === "director" ? "Same director"
  : why.type === "actor" ? `With ${why.actor}`
  : why.genres.join(" · "));

function moreBlock(ctx, m) {
  const items = similarTo(ctx, m);
  if (!items.length) return "";
  return shelf({ id: "row-more", title: "More like this", level: 3,
    cards: items.map((x) => card(ctx, x.movie, esc(whyText(x.why)), { quick: "mark", badge: ctx.badge(x.movie.id) })) });
}

// v2: the way into the Triggers view. The warning comes first, inside it.
function triggersBlock(ctx, id) {
  if (ctx.state.platform !== "web") return "";
  return `<div class="blk"><h3>Triggers</h3>
    <p class="sub">Check for things like animal deaths or self-harm before you watch.</p>
    <button class="btn sm" data-action="triggers-open" data-id="${esc(id)}">${ICONS.alert}<span>See triggers</span></button>
  </div>`;
}

function detailsBlock(ctx, id, d) {
  const ui = ctx.ui;
  if (ui.detailsLoading === id) return `<p class="sub pulse">Markey is writing a spoiler-free overview…</p>`;
  if (!d) {
    return `<h3>About this movie</h3>
      <button class="btn sm" data-action="get-details" data-id="${esc(id)}">${ICONS.spark}<span>Get overview & cast</span></button>
      <p class="meta">Spoiler-free. Looked up once, then saved for everyone.</p>
      ${ui.detailsError ? `<p class="sub err">${esc(ui.detailsError)}</p>` : ""}`;
  }
  return `<h3>About this movie</h3>
    ${d.overview ? `<p>${esc(d.overview)}</p>` : `<p class="sub">Markey doesn't know this one well enough to describe it.</p>`}
    ${d.trailer ? `<p><a class="btn sm" href="https://www.youtube.com/watch?v=${esc(d.trailer)}" target="_blank" rel="noopener noreferrer">${ICONS.play}<span>Watch trailer</span></a></p>` : ""}
    ${d.cast?.length ? `<h3>Key cast</h3><ul class="cast">${d.cast.map((c) => `<li><b>${esc(c.name)}</b>${c.role ? `<span class="meta">${esc(c.role)}</span>` : ""}</li>`).join("")}</ul>` : ""}
    <p class="meta">${ctx.state.platform === "web" ? "From TMDB." : "Written by AI. It can get details wrong."}</p>`;
}

// v2: the TMDB logo, linking to this movie's page on themoviedb.org.
function tmdbLink(ctx, id) {
  const url = ctx.state.platform === "web" ? tmdbPage(ctx.state.tmdbIds.get(id)) : null;
  return url ? `<a class="tmdb-link" href="${esc(url)}" target="_blank" rel="noopener" aria-label="See this movie on TMDB">${TMDB_LOGO}</a>` : "";
}

function friendsBlock(ctx, id, myStatus) {
  const seen = ctx.friends
    .map((f) => ({ f, e: ctx.state.people.get(f.id)?.doc?.entries?.[id], rv: ctx.state.people.get(f.id)?.reviews?.[id] }))
    .filter((x) => x.e?.s === "watched");
  if (!seen.length) return "";
  const unlocked = canReadReview(ctx.state.me.entries, id);
  return `<div class="blk"><h3>Friends who've seen it</h3>
    <ul class="reviews">${seen.map(({ f, e, rv }) => `<li>
      ${avatar(ctx.profileOf(f.id))}
      <div class="rv"><strong>${esc(ctx.nameOf(f.id))}</strong> <span class="gold">${esc(starText(e.r))}</span>
        ${rv?.text ? (unlocked ? `<p>${esc(rv.text)}</p>` : `<p class="locked">${ICONS.lock}<span>Mark it Watched to read this review</span></p>`) : ""}
      </div></li>`).join("")}</ul>
    ${!unlocked && myStatus !== "watched" && seen.some((x) => x.rv?.text) ? `<p class="meta">Reviews stay hidden until you've seen it, so nothing gets spoiled.</p>` : ""}
  </div>`;
}

function sendBlock(ctx, id) {
  if (ctx.state.mode !== "shared" || !ctx.friends.length) return "";
  const s = ctx.ui.send;
  return `<form class="blk form" data-form="send" data-id="${esc(id)}">
    <h3>Recommend to a friend</h3>
    <div class="two">
      <label>Friend<select id="send-to">${ctx.friends.map((f) => `<option value="${esc(f.id)}">${esc(ctx.nameOf(f.id))}</option>`).join("")}</select></label>
      <label>Note (optional)<input id="send-note" maxlength="280" placeholder="You'd love the ending"></label>
    </div>
    <div class="btns"><button class="btn sm pri" type="submit" ${s.sending ? "disabled" : ""}>${ICONS.send}<span>${s.sending ? "Sending…" : "Send"}</span></button>
    ${s.sentFor === id ? `<span class="meta">Sent!</span>` : ""}</div>
  </form>`;
}
