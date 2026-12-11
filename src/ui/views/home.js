// Home tab, laid out like a streaming site:
//   the billboard   Markey's top 5 picks, big, one at a time, each with Mark it / More info /
//                   Not interested. It moves to the next every few seconds (ui/billboard.js).
//   rows            Top picks, Up next, Because you loved X, Your friends loved, Your top <genre> picks,
//                   From directors you love, Hidden gems, Under 100 minutes, Your best decade
//   onboarding      new people see a welcome and "rate 3 movies" instead of the billboard
// The billboard, rows and cards live in ui/shelves.js (Search uses them too). Rows scroll
// sideways with arrows (ui/rails.js).
import { esc, poster, reasonText, markeySays, ICONS } from "../dom.js";
import { billboard, shelf, card, fit } from "../shelves.js";
import { BILLBOARD_PICKS, billboardSpot } from "../billboard.js";
import { bestReason } from "../../logic/rows.js";
import { QUICK_START_IDS } from "../../data/movies.js";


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

  // The billboard takes the first 5 picks; the "Top picks" row carries on from the 6th,
  // so no movie shows twice.
  const top = ready ? ctx.recs.slice(0, BILLBOARD_PICKS) : [];
  if (top.length) {
    parts.push(billboard(ctx, top.map((r) => ({ movie: r.movie, score: r.score, why: why(r) })),
      billboardSpot(ctx.ui.billboard, top.map((r) => r.movie.id))));
  } else if (!ready && ctx.recs.length) {
    parts.push(`<section class="sec">${markeySays("Here's a start from the genres you picked. Rate a few movies and I'll get sharper.", "happy", 44)}</section>`);
  }
  if (ready && !me.friendTipDone && !ctx.friends.length && ctx.state.mode === "shared") {
    parts.push(`<section class="sec tip">${markeySays(`Movies are better with friends. <a href="#friends">See how to invite them</a>.`, "happy", 44)}
      <button class="link" data-action="friend-tip-done">Hide this</button></section>`);
  }
  if (ctx.inbox.length) parts.push(inboxSection(ctx));

  const picks = ctx.recs.slice(top.length);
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
  // Directors you love, Hidden gems, Under 100 minutes, your best decade (logic/rows.js).
  // The line under each poster says the thing the row is about.
  const under = {
    directors: (r) => esc(r.movie.director),
    short: (r) => `${esc(r.movie.runtime)} min`,
  };
  rows.more.forEach((row) => parts.push(shelf({ id: `row-${row.key}`, title: esc(row.title),
    cards: row.items.map((r) => card(ctx, r.movie, (under[row.key] || ((x) => fit(x.score)))(r), { quick: true })) })));
  if (ctx.ui.aiReady) parts.push(askMarkey(ctx));
  return parts.join("");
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
