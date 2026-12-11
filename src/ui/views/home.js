// Home tab, laid out like a streaming site:
//   the hero        Markey's #1 pick, big, with Mark it / More info / Not interested
//   rows            Top picks, Up next, Because you loved X, Your friends loved, Your top <genre> picks
//   onboarding      new people see a welcome and "rate 3 movies" instead of the hero
// Rows are built by shelf() and scroll sideways with arrows (ui/rails.js).
import { esc, poster, posterUrl, reasonText, starText, markey, markeySays, genreColour, ICONS } from "../dom.js";
import { bestReason } from "../../logic/rows.js";
import { QUICK_START_IDS } from "../../data/movies.js";

const half = (x) => Math.round(x * 2) / 2;

export function homeView(ctx) {
  const { taste } = ctx;
  const parts = [];
  const me = ctx.state.me;
  const ready = taste.ratedCount >= 3;
  const title = (id) => ctx.byId.get(id)?.title || "a favourite";
  const why = (r) => { const b = bestReason(r.reasons); return b ? reasonText(b, title, ctx.nameOf) : ""; };

  // Onboarding: welcome, rate 3, then a tip about friends. Each step disappears once done.
  if (!me.welcomed) parts.push(welcome());
  if (!ready) parts.push(quickStart(ctx, !me.welcomed));

  const [top, ...rest] = ctx.recs;
  if (ready && top) parts.push(hero(ctx, top, why(top)));
  else if (!ready && ctx.recs.length) {
    parts.push(`<section class="sec">${markeySays("Here's a start from the genres you picked. Rate a few movies and I'll get sharper.", "happy", 44)}</section>`);
  }
  if (ready && !me.friendTipDone && !ctx.friends.length && ctx.state.mode === "shared") {
    parts.push(`<section class="sec tip">${markeySays(`Movies are better with friends. <a href="#friends">See how to invite them</a>.`, "happy", 44)}
      <button class="link" data-action="friend-tip-done">Hide this</button></section>`);
  }
  if (ctx.inbox.length) parts.push(inboxSection(ctx));

  const picks = ready ? rest : ctx.recs;
  if (picks.length) {
    // The same reason 5 times in a row says nothing, so after twice it shows Markey's guess instead.
    const said = new Map();
    const caption = (r) => {
      const w = why(r);
      const n = (said.get(w) || 0) + 1;
      said.set(w, n);
      return w && n <= 2 ? esc(w) : fit(r.score);
    };
    parts.push(shelf({ id: "row-recs", title: "Top picks for you", recs: true,
      cards: picks.map((r) => card(ctx, r.movie, caption(r), { quick: true })) }));
  }
  if (ctx.upNext.length) {
    parts.push(shelf({ id: "row-next", title: "Up next from your list", more: `<a class="more" href="#library" data-lib="want">See all ${taste.wantCount}</a>`,
      cards: ctx.upNext.map((r) => card(ctx, r.movie, `${fit(r.score)} <span>Markey's guess</span>`)) }));
  }
  const rows = ctx.homeRows();
  rows.because.forEach((row, i) => parts.push(shelf({ id: `row-because-${i}`, title: `Because you loved <em>${esc(row.seed.title)}</em>`,
    cards: row.items.map((r) => card(ctx, r.movie, fit(r.score), { quick: true })) })));
  if (rows.friendsLoved.length) {
    parts.push(shelf({ id: "row-friends", title: "Your friends loved these",
      cards: rows.friendsLoved.map((r) => card(ctx, r.movie, esc(why(r)), { quick: true })) }));
  }
  rows.genres.forEach((row, i) => parts.push(shelf({ id: `row-genre-${i}`, title: `Your top ${esc(row.genre)} picks`,
    cards: row.items.map((r) => card(ctx, r.movie, fit(r.score), { quick: true })) })));
  if (ctx.ui.aiReady) parts.push(askMarkey(ctx));
  return parts.join("");
}

// Markey's guess as a small gold rating: "★ 4.5"
function fit(score) {
  return `<b class="fit">★ ${half(score).toFixed(1).replace(".0", "")}</b>`;
}

// The big pick at the top. The poster, blurred and darkened, fills the background (v2);
// v1 has drawn posters, so its background is the movie's genre colours instead.
function hero(ctx, r, why) {
  const m = r.movie;
  const bg = posterUrl(m.id, "w92"); // blurred beyond recognition, so the tiniest size does
  const a = genreColour(m.genres[0]);
  const b = genreColour(m.genres[1] || m.genres[0]);
  const len = m.title.length;
  const size = len > 40 ? "s" : len > 22 ? "m" : "";
  const cast = (m.cast || []).slice(0, 3);
  const marked = ctx.state.me.entries[m.id]?.s === "want";
  return `<section class="hero" data-recs aria-labelledby="hero-title" style="--a:${a};--b:${b}">
    <div class="hero-bg" aria-hidden="true">${bg ? `<img src="${bg}" alt="" decoding="async">` : ""}</div>
    <div class="hero-in">
      <div class="hero-txt">
        <p class="eyebrow">${markey("happy", 22)}<span>Markey's pick for you</span></p>
        <h1 id="hero-title" class="hero-t ${size}">${esc(m.title)}</h1>
        <p class="hero-meta">${fit(r.score)}<span>${[m.year, m.runtime ? `${m.runtime} min` : "", m.genres.join(", ")].filter(Boolean).map(esc).join(" · ")}</span></p>
        <p class="hero-by">Directed by ${esc(m.director)}${cast.length ? ` · With ${esc(cast.join(", "))}` : ""}</p>
        ${why ? `<p class="hero-why">${esc(why)}</p>` : ""}
        <div class="hero-btns">
          ${marked ? `<span class="btn big pri done">${ICONS.check}<span>Marked</span></span>`
            : `<button class="btn big pri" data-status="want" data-id="${esc(m.id)}">${ICONS.plus}<span>Mark it</span></button>`}
          <button class="btn big glass" data-open="${esc(m.id)}">${ICONS.info}<span>More info</span></button>
          <button class="btn big ghost icon" data-action="hide" data-id="${esc(m.id)}" aria-label="Not interested in ${esc(m.title)}" title="Not interested">${ICONS.nope}</button>
        </div>
      </div>
      <div class="hero-art">${poster(m, { size: "feat" })}</div>
    </div>
  </section>`;
}

// A titled row of posters that scrolls sideways. id must be unique: it keeps the row's
// scroll spot when the page redraws.
function shelf({ id, title, more = "", cards, recs = false }) {
  return `<section class="shelf"${recs ? " data-recs" : ""} aria-labelledby="${id}-h">
    <div class="shelf-h"><h2 id="${id}-h">${title}</h2>${more}</div>
    <div class="rail" data-start>
      <button class="rail-btn prev" data-scroll="-1" data-row="${id}" tabindex="-1" aria-label="Scroll left">${ICONS.left}</button>
      <div class="row" id="${id}">${cards.join("")}</div>
      <button class="rail-btn next" data-scroll="1" data-row="${id}" tabindex="-1" aria-label="Scroll right">${ICONS.right}</button>
    </div>
  </section>`;
}

// One poster in a row. capHtml must already be escaped. quick: Mark it and Not interested
// buttons that show when you point at the poster (computers only; phones use the movie sheet).
function card(ctx, movie, capHtml, { quick = false } = {}) {
  const id = esc(movie.id);
  const t = esc(movie.title);
  const marked = ctx.state.me.entries[movie.id]?.s === "want";
  return `<div class="card">${poster(movie)}
    ${quick ? `<div class="qa">
      ${marked ? `<span class="qbtn on" title="Marked">${ICONS.check}</span>`
        : `<button class="qbtn" data-status="want" data-id="${id}" aria-label="Mark ${t}" title="Mark it">${ICONS.plus}</button>`}
      <button class="qbtn" data-action="hide" data-id="${id}" aria-label="Not interested in ${t}" title="Not interested">${ICONS.nope}</button>
    </div>` : ""}
    ${capHtml ? `<p class="cap" title="${esc(capHtml.replace(/<[^>]*>/g, ""))}">${capHtml}</p>` : ""}</div>`;
}

function welcome() {
  return `<section class="sec welcome">
    ${markeySays("Hi, I'm <b>Markey</b>! I help you keep track of movies and find new ones. Here's how it works:", "happy", 72)}
    <ol class="steps">
      <li><b>Watched</b><span>Rate it from ½ to 5 stars and write what you thought.</span></li>
      <li><b>Mark it</b><span>Save a movie to watch later. Your Marked list is your watchlist.</span></li>
      <li><b>Friends</b><span>See each other's taste. Reviews only unlock once you've seen the movie too, so no spoilers.</span></li>
    </ol>
    <div class="btns"><button class="btn pri" data-action="welcome-done">Let's go</button>
    <button class="btn" data-action="starter-open">Start my taste profile (optional)</button></div>
  </section>`;
}

function quickStart(ctx, quiet) {
  const n = ctx.taste.ratedCount;
  const movies = QUICK_START_IDS.map((id) => ctx.byId.get(id)).filter((m) => m && !ctx.isExcluded(m));
  const line = n === 0
    ? "Hi, I'm Markey! Rate 3 movies you've seen and I'll start finding movies for you."
    : n === 1 ? "Nice one! Two more and I can get to work." : "One more! Then I'll have picks ready.";
  return `<section class="sec quick">
    ${quiet ? "" : markeySays(esc(line), n ? "wow" : "happy", 68)}
    <div class="sec-h"><h2>Rate movies you've seen</h2><span class="count">${n} of 3</span></div>
    <div class="meter"><span style="width:${Math.min(100, (n / 3) * 100)}%"></span></div>
    <p class="sub">Tap a poster to rate it. Haven't seen it? Skip it.</p>
    ${ctx.state.me.starter ? "" : `<button class="link" data-action="starter-open">Or give Markey a head start with your favourite genres</button>`}
    <div class="grid">${movies.map((m) => poster(m, { badge: ctx.badge(m.id) })).join("")}</div>
  </section>`;
}

function inboxSection(ctx) {
  return `<section class="sec">
    <div class="sec-h"><h2>From friends</h2><span class="count">${ctx.inbox.length} new</span></div>
    <div class="inbox">${ctx.inbox.map((r) => {
      const m = ctx.byId.get(r.movieId);
      if (!m) return "";
      return `<article class="rec">
        ${poster(m, { size: "sm" })}
        <div class="rec-b">
          <p class="rec-who">${esc(ctx.nameOf(r.from))} recommends</p>
          <h3>${esc(m.title)} <span class="yr">${esc(m.year || "")}</span></h3>
          ${r.note ? `<p class="note">“${esc(r.note)}”</p>` : ""}
          <div class="btns">
            <button class="btn sm pri" data-action="inbox-add" data-rec="${esc(r.id)}" data-id="${esc(m.id)}">Mark it</button>
            <button class="btn sm" data-action="inbox-dismiss" data-rec="${esc(r.id)}">Dismiss</button>
          </div>
        </div>
      </article>`;
    }).join("")}</div>
  </section>`;
}

function askMarkey(ctx) {
  const ai = ctx.ui.ai;
  const enough = ctx.taste.ratedCount >= 3;
  let body = "";
  if (ai.loading) body = markeySays("Hmm, let me look through everything you've rated…", "think", 44);
  else if (ai.error) body = `<p class="sub err">${esc(ai.error)}</p>`;
  else if (ai.picks.length) {
    body = `<div class="picks">${ai.picks.filter((p) => !ctx.isExcluded(p.movie)).map((p) => {
      const m = ctx.byId.get(p.movie.id) || p.movie;
      const s = ctx.state.me.entries[m.id]?.s;
      return `<article class="pick">
        ${poster(m, { size: "sm" })}
        <div class="rec-b">
          <h3>${esc(m.title)} <span class="yr">${esc(m.year || "")}</span></h3>
          <p class="meta">${esc(m.director)} · ${esc(m.genres.join(", "))}</p>
          <p class="note">${esc(p.why)}</p>
          ${s === "want" ? `<span class="chip on">Marked</span>`
            : s === "watched" ? `<span class="chip on">Watched</span>`
            : `<button class="btn sm pri" data-action="pick-add" data-id="${esc(m.id)}">Mark it</button>`}
        </div>
      </article>`;
    }).join("")}</div>`;
  }
  return `<section class="sec ask">
    <div class="sec-h"><h2>Ask Markey</h2></div>
    <p class="sub">${enough ? "Six picks you haven't seen, each with a reason. Once a day." : "Rate at least 3 movies first, so Markey has something to go on."}</p>
    <button class="btn pri" data-action="ask-markey" ${enough && !ai.loading ? "" : "disabled"}>${ICONS.spark}<span>${ai.picks.length ? "Ask again" : "Get picks"}</span></button>
    ${body}
  </section>`;
}
