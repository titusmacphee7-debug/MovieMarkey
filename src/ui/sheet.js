// The movie sheet: opens over any tab when you tap a poster.
// Status (Watched / Mark it), rating, review, details, where to watch,
// friends' reviews (through the privacy gate), More like this, and
// recommending to a friend.
import { esc, avatar, poster, posterUrl, starInput, starText, genreColour, timeAgo, runtimeText, ICONS } from "./dom.js";
import { canReadReview } from "../logic/privacy.js";
import { whereToWatchUrl } from "../logic/links.js";
import { tmdbPage, posterUrl as tmdbImage } from "../v2/tmdb.js";
import TMDB_LOGO from "../assets/tmdb-logo.svg";
import { titleStyle } from "../logic/look.js";
import { lookOf } from "./look.js";
import { triggersView } from "./triggers.js";
import { shelf, card } from "./shelves.js";
import { moreLikeThis } from "../logic/rows.js";
import { nightBlock } from "./nights.js";
import { peopleIndex } from "../logic/filter.js";

// "today", "3 days ago", or "on Mar 3, 2026" for anything older than a month.
const whenText = (ms) => { const t = timeAgo(ms); return /^\d|^today|^yesterday/.test(t) ? t : `on ${t}`; };

// People with at least two movies here get a link to all of them in Search. With only one
// (this movie), the link would lead straight back to where you are. Counted once per draw data.
const peopleCache = new WeakMap();
function knownPeople(ctx) {
  let known = peopleCache.get(ctx);
  if (!known) {
    known = new Set(peopleIndex(ctx.movies).filter((p) => p.n >= 2).map((p) => p.name.toLowerCase()));
    peopleCache.set(ctx, known);
  }
  return known;
}
const personLink = (ctx, name) => (knownPeople(ctx).has(String(name).toLowerCase())
  ? `<button class="plink" data-sheet="person" data-v="${esc(name)}" title="See their movies in Search">${esc(name)}</button>`
  : esc(name));
// "Lana Wachowski & Lilly Wachowski" is two people, so two links.
const directorLinks = (ctx, director) => String(director || "").split(/\s*(?:&|,| and )\s*/).filter(Boolean).map((n) => personLink(ctx, n)).join(" & ");

// Friends who rated this movie, as one line for the top of the page. Ratings are part of
// the taste friends share; their review text still waits behind the Watched gate below.
function friendsLine(ctx, id) {
  const rs = ctx.friends.map((f) => ctx.state.people.get(f.id)?.doc?.entries?.[id]).filter((e) => e?.s === "watched" && typeof e.r === "number").map((e) => e.r);
  if (!rs.length) return "";
  const avg = rs.reduce((a, b) => a + b, 0) / rs.length;
  return `<p class="guess fr-avg">${rs.length === 1 ? "1 friend rated it" : `${rs.length} friends rate it`} <b>★ ${avg.toFixed(1)}</b>${rs.length > 1 ? " on average" : ""}</p>`;
}

export function sheetView(ctx, id) {
  const m = ctx.byId.get(id);
  if (!m) return "";
  // The card takes on the movie's look: title style from its genre, colours from its poster (v2).
  const look = lookOf(id);
  const lookStyle = look ? ` style="--mm-bg:${look.bg};--mm-glow:${look.glow};--mm-accent:${look.accent};--mm-on:${look.onAccent}"` : "";
  return `<div class="sheet-bg" data-action="close"></div>
  <article id="movie-sheet" tabindex="-1" class="sheet t-${titleStyle(m.genres)}${look ? " themed" : ""}"${lookStyle} role="dialog" aria-modal="true" aria-labelledby="sheet-title">
    <div class="sh-bg" aria-hidden="true" style="--a:${genreColour(m.genres[0])};--b:${genreColour(m.genres[1] || m.genres[0])}">${posterUrl(id) ? `<img src="${posterUrl(id)}" alt="">` : ""}</div>
    <button class="x" data-action="close" aria-label="Close" title="Close (Esc)">${ICONS.close}</button>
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
  const trailer = details?.trailer || "";
  const saved = state.myReviews[id]?.text ?? "";
  return `
    <header class="sh-head">
      ${poster(m, { size: "md" })}
      <div class="sh-info">
        <h2 id="sheet-title">${esc(m.title)}</h2>
        <p class="meta">${esc(m.year || "")}${m.runtime ? ` · <span title="${m.runtime} minutes">${runtimeText(m.runtime)}</span>` : ""}</p>
        <p class="meta">Directed by ${directorLinks(ctx, m.director)}</p>
        <div class="tags">
          ${m.genres.map((g) => `<button class="tag" data-sheet="genre" data-v="${esc(g)}" title="See ${esc(g)} movies in Search" style="--c:${genreColour(g)}">${esc(g)}</button>`).join("")}
          ${(details?.tags || []).map((t) => `<span class="tag mood">${esc(t)}</span>`).join("")}
        </div>
        ${tmdbLink(ctx, id)}
        ${friendsLine(ctx, id)}
        ${guess ? `<p class="guess">Markey thinks you'd give it about <b>${starText(guess)}</b></p>` : ""}
      </div>
    </header>

    <div class="status${trailer ? " duo" : ""}">
      <button class="btn ${status === "watched" ? "pri" : ""}" data-status="watched" data-id="${esc(id)}" aria-pressed="${status === "watched"}">${status === "watched" ? "✓ Watched" : "Watched"}</button>
      <button class="btn ${status === "want" ? "pri" : ""} ${ui.flip === id ? "flip" : ""}" data-status="want" data-id="${esc(id)}" aria-pressed="${status === "want"}" aria-keyshortcuts="M" title="Shortcut: M">${status === "want" ? "✓ Marked" : "Mark it"}</button>
      ${trailer ? `<a class="btn ghost" href="https://www.youtube.com/watch?v=${esc(trailer)}" target="_blank" rel="noopener noreferrer" aria-label="Watch trailer (opens YouTube in a new tab)">${ICONS.play}<span>Watch trailer</span></a>` : ""}
      <a class="btn ghost" href="${esc(whereToWatchUrl(m))}" target="_blank" rel="noopener noreferrer" ${state.watch?.get(id) ? `data-sheet="watch" title="See the list below"` : `title="Opens JustWatch in a new tab" aria-label="Where to watch (opens JustWatch in a new tab)"`}>${trailer ? "" : ICONS.play}<span>Where to watch</span><span class="ext" aria-hidden="true">${state.watch?.get(id) ? "↓" : "↗"}</span></a>
    </div>
    ${status && e.at ? `<p class="meta when">${status === "watched" ? "You watched this" : "Marked"} ${esc(whenText(e.at))}</p>` : ""}
    ${status ? removeButton(ctx, id, e)
      : ctx.state.me.hidden[id] ? `<button class="link" data-action="unhide" data-id="${esc(id)}">Hidden from your picks. Show it again</button>`
      : `<button class="link" data-action="hide" data-id="${esc(id)}">Not interested</button>`}

    ${status === "watched" ? `<div class="blk">
      <h3>Your rating</h3>
      ${starInput(e.r, id, ui.pop?.id === id ? ui.pop.r : 0)}
      <label for="review-${esc(id)}" class="h3">Your review</label>
      <textarea id="review-${esc(id)}" data-draft="${esc(id)}" data-saved="${esc(saved)}" rows="4" maxlength="4000" aria-keyshortcuts="Control+Enter Meta+Enter" placeholder="What did you think? Friends only see this once they've watched it too.">${esc(review)}</textarea>
      <div class="btns"><button class="btn sm pri" id="rv-save" data-action="save-review" data-id="${esc(id)}" title="Shortcut: Ctrl+Enter (⌘+Enter on a Mac)">${saved ? "Update review" : "Save review"}</button>
      <span class="meta" id="rv-state" aria-live="polite" data-when="${state.myReviews[id] ? `Saved ${esc(timeAgo(state.myReviews[id].at))}` : ""}">${review !== saved ? "Not saved yet" : state.myReviews[id] ? `Saved ${esc(timeAgo(state.myReviews[id].at))}` : ""}</span>
      <span class="meta rv-count${review.length >= 3600 ? " near" : ""}" id="rv-count">${review.length} / 4000</span></div>
    </div>` : ""}

    ${watchBlock(ctx, m)}
    ${details || ctx.ui.aiReady ? `<div class="blk">${detailsBlock(ctx, id, details)}</div>` : ""}
    ${triggersBlock(ctx, id)}
    ${friendsBlock(ctx, id, status)}
    ${nightBlock(ctx, id)}
    ${moreBlock(ctx, m)}
    ${sendBlock(ctx, id)}`;
}

// Where to watch, right on the page (v2): the services showing this movie in the US, with
// their logos. The list is TMDB's, which gets it from JustWatch, so the JustWatch credit
// line must stay. Asked fresh when the movie opens (events.js) and saved nowhere.
// Until it arrives, or when there's nothing, the block isn't drawn and the
// "Where to watch" button above still opens JustWatch.
const WATCH_GROUPS = [["stream", "Stream"], ["free", "Free"], ["buy", "Rent or buy"]];
function watchBlock(ctx, m) {
  const w = ctx.state.watch?.get(m.id);
  if (!w) return "";
  const logo = (p) => (tmdbImage(p.logo, "w92")
    ? `<img src="${tmdbImage(p.logo, "w92")}" alt="" width="46" height="46" loading="lazy" decoding="async">`
    : `<span class="wt-none" aria-hidden="true">${esc(p.name.slice(0, 1))}</span>`);
  return `<div class="blk watch" id="watch-here">
    <h3>Where to watch</h3>
    ${WATCH_GROUPS.filter(([k]) => w[k].length).map(([k, label]) => `<div class="wt-row"><span class="wt-kind">${label}</span>
      <ul class="wt-list" aria-label="${label}">${w[k].map((p) => `<li title="${esc(p.name)}">${logo(p)}<span>${esc(p.name)}</span></li>`).join("")}</ul></div>`).join("")}
    <p class="meta">In the US. Streaming data from <a href="https://www.justwatch.com/" target="_blank" rel="noopener noreferrer">JustWatch</a>${w.link ? `. <a href="${esc(w.link)}" target="_blank" rel="noopener noreferrer">Prices and links</a>` : ""}</p>
  </div>`;
}

// Taking a movie off your lists also wipes its rating and review, and there's no undo.
// So when there's something to lose, the first tap only asks; the second one removes.
function removeButton(ctx, id, e) {
  const loses = e.s === "watched" && (e.r || ctx.state.myReviews[id]);
  if (!loses) return `<button class="link" data-status="" data-id="${esc(id)}">Remove from my lists</button>`;
  return ctx.ui.removeAsk === id
    ? `<button class="link warn" data-status="" data-id="${esc(id)}">Tap again to remove. Your ${e.r && ctx.state.myReviews[id] ? "rating and review go" : e.r ? "rating goes" : "review goes"} too.</button>`
    : `<button class="link" data-sheet="remove" data-id="${esc(id)}">Remove from my lists</button>`;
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
    ${d.cast?.length ? `<h3>Key cast</h3><ul class="cast">${d.cast.map((c) => `<li><b>${personLink(ctx, c.name)}</b>${c.role ? `<span class="meta">${esc(c.role)}</span>` : ""}</li>`).join("")}</ul>` : ""}
    <p class="meta">${ctx.state.platform === "web" ? "From TMDB." : "Written by AI. It can get details wrong."}</p>`;
}

// v2: the TMDB logo, linking to this movie's page on themoviedb.org.
function tmdbLink(ctx, id) {
  const url = ctx.state.platform === "web" ? tmdbPage(ctx.state.tmdbIds.get(id)) : null;
  return url ? `<a class="tmdb-link" href="${esc(url)}" target="_blank" rel="noopener" aria-label="See this movie on TMDB">${TMDB_LOGO}</a>` : "";
}

function friendsBlock(ctx, id, myStatus) {
  const all = ctx.friends.map((f) => ({ f, e: ctx.state.people.get(f.id)?.doc?.entries?.[id], rv: ctx.state.people.get(f.id)?.reviews?.[id] }));
  // Friends with something written come first, then the highest ratings.
  const seen = all.filter((x) => x.e?.s === "watched")
    .sort((a, b) => Boolean(b.rv?.text) - Boolean(a.rv?.text) || (b.e.r || 0) - (a.e.r || 0));
  const want = all.filter((x) => x.e?.s === "want");
  if (!seen.length && !want.length) return "";
  const unlocked = canReadReview(ctx.state.me.entries, id);
  const written = seen.filter((x) => x.rv?.text).length;
  const names = want.map((x) => ctx.nameOf(x.f.id));
  const wantLine = names.length
    ? `<p class="also">${want.slice(0, 5).map((x) => avatar(ctx.profileOf(x.f.id))).join("")}<span>${esc(names.length > 2 ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more want` : names.length === 2 ? `${names.join(" and ")} want` : `${names[0]} wants`)} to watch this too</span></p>`
    : "";
  if (!seen.length) return `<div class="blk"><h3>Friends</h3>${wantLine}</div>`;
  return `<div class="blk"><h3>Friends who've seen it <span class="h-n">${seen.length}</span></h3>
    <ul class="reviews">${seen.map(({ f, e, rv }) => `<li>
      ${avatar(ctx.profileOf(f.id))}
      <div class="rv"><strong>${esc(ctx.nameOf(f.id))}</strong> <span class="gold">${esc(starText(e.r))}</span>${rv?.text && rv.at ? ` <span class="meta rv-when">${esc(timeAgo(rv.at))}</span>` : ""}
        ${rv?.text ? (unlocked ? `<p>${esc(rv.text)}</p>` : `<p class="locked">${ICONS.lock}<span>Mark it Watched to read this review</span></p>`) : ""}
      </div></li>`).join("")}</ul>
    ${!unlocked && myStatus !== "watched" && written ? `<p class="meta">${written === 1 ? "1 review is" : `${written} reviews are`} waiting for you. Reviews stay hidden until you've seen it, so nothing gets spoiled.</p>` : ""}
    ${wantLine}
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
