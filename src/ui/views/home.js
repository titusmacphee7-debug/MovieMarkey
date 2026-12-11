// Home tab, laid out like a streaming site:
//   the billboard   Markey's top 5 picks, big, one at a time, each with Mark it / More info /
//                   Not interested. It moves to the next every few seconds (ui/billboard.js).
//   rows            Top picks, Up next, Because you loved X, Your friends loved, Your top <genre> picks,
//                   From directors you love, Hidden gems, Under 100 minutes, Your best decade
//   onboarding      new people see a welcome and a one-tap "rate what you've seen" grid
//                   instead of the billboard. Picks show under it after 3 ratings, and it
//                   stays up until 8 so each tap sharpens them (NOD-412)
// The billboard, rows and cards live in ui/shelves.js (Search uses them too). Rows scroll
// sideways with arrows (ui/rails.js).
import { esc, poster, reasonText, markeySays, ICONS } from "../dom.js";
import { billboard, shelf, card, fit, runtimeText } from "../shelves.js";
import { BILLBOARD_PICKS, billboardSpot } from "../billboard.js";
import { bestReason } from "../../logic/rows.js";
import { QUICK_START_IDS, QUICK_RATINGS, QUICK_START_GOAL } from "../../data/movies.js";


export function homeView(ctx) {
  const { taste } = ctx;
  const parts = [];
  const me = ctx.state.me;
  const enough = taste.ratedCount >= 3;
  // Someone tapping through the quick start keeps it until 8 ratings or "Show my picks".
  // ui.quick lives only on this screen, so coming back later with 3+ ratings shows Home as usual.
  const rating = !enough || (ctx.ui.quick && taste.ratedCount < QUICK_START_GOAL);
  const ready = !rating;
  const title = (id) => ctx.byId.get(id)?.title || "a favourite";
  const why = (r) => { const b = bestReason(r.reasons); return b ? reasonText(b, title, ctx.nameOf) : ""; };

  // Onboarding: welcome, rate 3, then a tip about friends. Each step disappears once done.
  if (!me.welcomed) parts.push(welcome());
  if (rating) parts.push(quickStart(ctx, !me.welcomed));

  // The billboard takes the first 5 picks; the "Top picks" row carries on from the 6th,
  // so no movie shows twice.
  const top = ready ? ctx.recs.slice(0, BILLBOARD_PICKS) : [];
  if (top.length) {
    parts.push(billboard(ctx, top.map((r) => ({ movie: r.movie, score: r.score, why: why(r) })),
      billboardSpot(ctx.ui.billboard, top.map((r) => r.movie.id))));
  } else if (!ready && ctx.recs.length && !enough) {
    parts.push(`<section class="sec">${markeySays(taste.ratedCount ? "Here's my first guess. It gets sharper with every movie you rate." : "Here's a start from the genres you picked. Rate a few movies and I'll get sharper.", "happy", 44)}</section>`);
  }
  // You've run Markey dry (rare: usually a lot of genres are switched off in Settings).
  if (ready && !ctx.recs.length) {
    parts.push(`<section class="sec">${markeySays(`You've been through every movie I'd pick for you. Rate a few more so I can dig deeper, or have a look around in <a href="#search">Search</a>.`, "think", 56)}</section>`);
  }
  const undo = justHidden(ctx);
  if (undo) {
    parts.push(`<section class="sec tip undo" role="status">${ICONS.nope}<span>You won't see <b>${esc(undo.title)}</b> in your picks any more.</span>
      <button class="btn sm" data-action="unhide" data-id="${esc(undo.id)}">Undo</button></section>`);
  }
  if (ready && !me.friendTipDone && !ctx.friends.length && ctx.state.mode === "shared") {
    parts.push(`<section class="sec tip">${markeySays(`Movies are better with friends. <a href="#friends">See how to invite them</a>.`, "happy", 44)}
      <button class="link" data-action="friend-tip-done">Hide this</button></section>`);
  }
  if (ctx.inbox.length) parts.push(inboxSection(ctx));
  if (ctx.notes?.length) parts.push(notesSection(ctx));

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
      cards: ctx.upNext.map((r) => card(ctx, r.movie, `${fit(r.score)} <span>${esc(runtimeText(r.movie.runtime) || "Markey's guess")}</span>`)) }));
  }
  const rows = ctx.homeRows();
  rows.because.forEach((row, i) => parts.push(shelf({ id: `row-because-${i}`, title: `Because you loved <a class="seed" href="#home" data-open="${esc(row.seed.id)}" title="Open ${esc(row.seed.title)}"><em>${esc(row.seed.title)}</em></a>`,
    cards: row.items.map((r) => card(ctx, r.movie, fit(r.score), { quick: true })) })));
  if (rows.friendsLoved.length) {
    parts.push(shelf({ id: "row-friends", title: "Your friends loved these", more: `<a class="more" href="#friends">See friends</a>`,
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

// The movie you pressed "Not interested" on in the last half minute, if any: Home offers
// to take it back. It's worked out from the time already saved with each hidden movie,
// so nothing new is stored.
const UNDO_FOR = 30000;
function justHidden(ctx) {
  let last = null;
  for (const [id, at] of Object.entries(ctx.state.me.hidden || {})) {
    if (typeof at === "number" && (!last || at > last.at)) last = { id, at };
  }
  const m = last && Date.now() - last.at < UNDO_FOR ? ctx.byId.get(last.id) : null;
  return m ? { id: m.id, title: m.title } : null;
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

// One poster with its three one-tap buttons. The picked one stays lit; tapping it again undoes it.
function rateCard(ctx, m) {
  const e = ctx.state.me.entries[m.id];
  const mine = e?.s === "watched" ? e.r : null;
  const btn = (kind, label, icon) => {
    const on = mine === QUICK_RATINGS[kind];
    return `<button class="rbtn ${kind}${on ? " on" : ""}" data-quick="${kind}" data-id="${esc(m.id)}" aria-pressed="${on}" aria-label="${label}: ${esc(m.title)}" title="${label}">${icon}</button>`;
  };
  return `<div class="rate-card">${poster(m, { badge: ctx.badge(m.id) })}
    <div class="rbtns">${btn("love", "Loved it", ICONS.heart)}${btn("like", "Liked it", ICONS.like)}${btn("nope", "Not for me", ICONS.nope)}</div></div>`;
}

function quickStart(ctx, quiet) {
  const n = ctx.taste.ratedCount;
  const all = QUICK_START_IDS.map((id) => ctx.byId.get(id)).filter((m) => m && !ctx.isExcluded(m));
  const movies = all.slice(0, ctx.ui.quickShown);
  const line = n === 0
    ? "Hi, I'm Markey! Tell me about 3 movies you've seen and I'll start finding movies for you."
    : n === 1 ? "Nice one! Two more and I can get to work."
    : n === 2 ? "One more! Then I'll have picks ready."
    : "Your first picks are below. Keep going: every movie you rate makes them sharper.";
  return `<section class="sec quick">
    ${quiet ? "" : markeySays(esc(line), n ? "wow" : "happy", 68)}
    <div class="sec-h"><h2>Rate movies you've seen</h2><span class="count">${n} of ${QUICK_START_GOAL}</span></div>
    <div class="meter" role="progressbar" aria-label="Movies rated" aria-valuemin="0" aria-valuemax="${QUICK_START_GOAL}" aria-valuenow="${Math.min(n, QUICK_START_GOAL)}" aria-valuetext="${n} of ${QUICK_START_GOAL} movies rated"><span style="width:${Math.min(100, (n / QUICK_START_GOAL) * 100)}%"></span></div>
    <p class="sub">One tap each: ${ICONS.heart} loved it, ${ICONS.like} liked it, ${ICONS.nope} not for me. Haven't seen it? Skip it. Tap a poster for exact stars.</p>
    ${ctx.state.me.starter ? "" : `<button class="link" data-action="starter-open">Or give Markey a head start with your favourite genres</button>`}
    <div class="grid rate">${movies.map((m) => rateCard(ctx, m)).join("")}</div>
    <div class="btns">
      ${n >= 3 ? `<button class="btn pri" data-action="quick-done">Show my picks</button>` : ""}
      ${all.length > movies.length ? `<button class="btn" data-action="quick-more">Show more movies</button>` : ""}
    </div>
  </section>`;
}

// Movie notes: the replies under a sent movie, and a box to add yours.
// Only on the website (ctx.state.canReply); the note itself stays the first line.
//
// If you do this: print r.text without esc()
// Then this happens: a friend could type HTML into a reply and it would run on your page.
function thread(ctx, recKey, replies) {
  if (!ctx.state.canReply) return "";
  const me = ctx.state.meId;
  const draft = ctx.ui.drafts?.[`reply:${recKey}`] || "";
  return `${replies.length ? `<ul class="replies">${replies.map((r) => `<li class="${r.from === me ? "mine" : ""}">
      <b>${r.from === me ? "You" : esc(ctx.nameOf(r.from))}</b> <span>${esc(r.text)}</span>
      ${r.from === me ? `<button class="link" data-action="reply-delete" data-id="${esc(r.id)}" aria-label="Delete your reply">Delete</button>` : ""}
    </li>`).join("")}</ul>` : ""}
    <form class="reply" data-form="reply" data-rec="${esc(recKey)}">
      <input id="reply-${esc(recKey.replace(/[^a-z0-9-]/gi, "-"))}" data-draft="reply:${esc(recKey)}" value="${esc(draft)}" maxlength="280" placeholder="Reply…" aria-label="Reply about this movie" autocomplete="off">
      <button class="btn sm" type="submit">Reply</button>
    </form>`;
}

function notesSection(ctx) {
  const me = ctx.state.meId;
  return `<section class="sec">
    <div class="sec-h"><h2>Movie notes</h2><span class="count">${ctx.notes.length}</span></div>
    <div class="inbox">${ctx.notes.map((t) => {
      const r = t.rec;
      const m = ctx.byId.get(r.movieId);
      if (!m) return "";
      const who = r.from === me ? `You sent this to ${esc(ctx.nameOf(r.to))}` : `${esc(ctx.nameOf(r.from))} sent you this`;
      return `<article class="rec">
        ${poster(m, { size: "sm" })}
        <div class="rec-b">
          <p class="rec-who">${who}${t.yourTurn ? ` <span class="turn">New reply</span>` : ""}</p>
          <h3>${esc(m.title)} <span class="yr">${esc(m.year || "")}</span></h3>
          ${r.note ? `<p class="note">“${esc(r.note)}”</p>` : ""}
          ${thread(ctx, r.id, t.replies)}
        </div>
      </article>`;
    }).join("")}</div>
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
          ${thread(ctx, r.id, ctx.repliesFor?.(r.id) || [])}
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
