// Home tab: Markey's quick start for new people, recommendations from friends,
// the For You row, Ask Markey, and Up next from your Marked list.
import { esc, poster, reasonText, starText, markeySays, ICONS } from "../dom.js";
import { QUICK_START_IDS } from "../../data/movies.js";

export function homeView(ctx) {
  const { taste } = ctx;
  const parts = [];

  // Onboarding: welcome, rate 3, mark a few, invite friends. Each step disappears once done.
  const me = ctx.state.me;
  if (!me.welcomed) parts.push(welcome());
  if (taste.ratedCount < 3) parts.push(quickStart(ctx, !me.welcomed));
  else if (!me.friendTipDone && !ctx.friends.length && ctx.state.mode === "shared") {
    parts.push(`<section class="sec">${markeySays(`Movies are better with friends. <a href="#friends">See how to invite them</a>.`, "happy", 56)}
      <button class="link" data-action="friend-tip-done">Hide this</button></section>`);
  }
  if (ctx.inbox.length) parts.push(inboxSection(ctx));
  if (ctx.recs.length) parts.push(forYou(ctx));
  if (ctx.ui.aiReady) parts.push(askMarkey(ctx));
  if (ctx.upNext.length) {
    parts.push(`<section class="sec">
      <div class="sec-h"><h2>Up next</h2><a class="more" href="#library" data-lib="want">Marked (${taste.wantCount})</a></div>
      <p class="sub">Movies you've marked, best guess first.</p>
      <div class="row" id="row-next">${ctx.upNext.map((r) => card(ctx, r.movie, `About ${starText(Math.round(r.score * 2) / 2)}`)).join("")}</div>
    </section>`);
  }
  return parts.join("");
}

function card(ctx, movie, caption, canHide = false) {
  return `<div class="card">${poster(movie, { badge: ctx.badge(movie.id) })}<p class="cap">${esc(caption)}</p>
    ${canHide ? `<button class="mini" data-action="hide" data-id="${esc(movie.id)}">Not interested</button>` : ""}</div>`;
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

function forYou(ctx) {
  const recs = ctx.recs;
  if (!recs.length) return "";
  const title = (id) => ctx.byId.get(id)?.title || "a favourite";
  return `<section class="sec">
    <div class="sec-h"><h2>For you</h2></div>
    ${markeySays(ctx.taste.ratedCount >= 3 && ctx.taste.wantCount === 0
      ? "Your picks are ready! Tap one and hit <b>Mark it</b> to save it for later."
      : ctx.taste.ratedCount < 3
      ? "Here's a start from the genres you picked. Rate a few movies and I'll get sharper."
      : ctx.friends.length
        ? "I picked these from your ratings and from friends with taste like yours."
        : "I picked these from your ratings. The more you rate, the better I get.", "happy", 44)}
    <div class="row" id="row-recs">${recs.map((r) => {
      const why = r.reasons.length ? reasonText(r.reasons[0], title, ctx.nameOf) : `About ${starText(Math.round(r.score * 2) / 2)} for you`;
      return card(ctx, r.movie, why, true);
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
