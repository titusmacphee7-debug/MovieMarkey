// Library tab: your Watched and Marked (want to watch) lists, laid out like Home and Search:
//   the bar     "Library", Watched / Marked, Sort, and the "Pick for tonight" button
//   the tools   a find box and quick filters (only once the list is long enough to need them)
//   check-ins   on Marked: "Did you watch it?" for movies Marked 3 or more weeks ago
//   the cards   the same poster cards as Home and Search (ui/shelves.js), 48 at a time
//               with "Show more"
// The sorting, filtering and check-in rules are in logic/library.js; the typing and
// keyboard handling in ui/library-events.js.
//
// If you do this: draw the whole list at once (it used to)
// Then this happens: a library of 500 movies builds 500 posters before the tab opens,
// so the tab gets slower with every movie you add.
import { esc, markeySays, poster, starInput, ICONS } from "../dom.js";
import { card, fit } from "../shelves.js";
import { PAGE } from "./search.js"; // one page size, so Library and Search feel the same
import { tonightButton, tonightView } from "../tonight.js"; // "Pick for tonight" (ui/tonight.js)
import { SORTS, FILTERS, sortFor, sortList, filterCounts, applyFilter, findIn, hoursOf, checkIns, agoText } from "../../logic/library.js";

const FIND_FROM = 12; // the find box and filters show once a list has this many movies
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

// What you're looking at: the list, its order, the filter and the find text.
// When any of them changes, "Show more" starts over.
export const libKey = (ui) => `${ui.lib}|${sortFor(ui.lib, ui.sorts?.[ui.lib])}|${ui.lib === "watched" ? ui.libFilter : "all"}|${(ui.libQ || "").trim().toLowerCase()}`;

// Under each poster: year and director, like Search.
//   Watched  your stars are on the poster; a gold pen here means you wrote a review
//   Marked   Markey's guess comes first, like Home's "Up next" row
function caption(ctx, m, tab) {
  const rest = `<span>${[m.year, m.director && m.director !== "Unknown" ? m.director : ""].filter(Boolean).map(esc).join(" · ")}</span>`;
  if (tab === "watched") return ctx.state.myReviews[m.id] ? `<b class="fit rvd">${ICONS.pen}<span class="sr">Reviewed </span></b>${rest}` : rest;
  const g = ctx.guessFor(m.id);
  return g != null ? `${fit(g)} ${rest}` : rest;
}

// "Did you watch it?" One small card per movie: tap a star and it moves to Watched with
// that rating (the same star buttons as the movie page), or "Not yet" to wave it away.
function checkInView(ctx, asks, now) {
  if (!asks.length) return "";
  return `<section class="ci" aria-labelledby="ci-h">
    <h2 id="ci-h" class="ci-h">Did you watch it?</h2>
    <p class="meta ci-sub">You Marked ${asks.length === 1 ? "this one" : "these"} a while ago. Tap a star if you've seen it.</p>
    <div class="ci-list">${asks.map(({ movie: m, e }) => `<div class="ci-card" role="group" aria-label="${esc(m.title)}">
      ${poster(m, { size: "sm" })}
      <div class="ci-txt">
        <b class="ci-t">${esc(m.title)}</b>
        <span class="meta">Marked ${esc(agoText(e.at, now))}</span>
        ${starInput(0, m.id)}
        <button class="btn ghost ci-no" data-ci-skip="${esc(m.id)}" aria-label="Not yet: ${esc(m.title)}">Not yet</button>
      </div>
    </div>`).join("")}</div>
  </section>`;
}

export function libraryView(ctx) {
  const { ui, state, taste } = ctx;
  const tab = ui.lib === "want" ? "want" : "watched";
  const now = Date.now();
  const all = Object.entries(state.me.entries)
    .filter(([, e]) => e.s === tab)
    .map(([id, e]) => ({ movie: ctx.byId.get(id), e }))
    .filter((x) => x.movie);

  // Narrow it down: the quick filter (Watched only), then the find box.
  const opts = { reviews: state.myReviews, now };
  const counts = tab === "watched" ? filterCounts(all, opts) : {};
  const filter = tab === "watched" && Object.hasOwn(FILTERS, ui.libFilter) && counts[ui.libFilter] ? ui.libFilter : "all";
  const q = (ui.libQ || "").trim();
  const tools = all.length >= FIND_FROM || Boolean(q);
  const list = sortList(findIn(applyFilter(all, filter, opts), tools ? q : ""), sortFor(tab, ui.sorts?.[tab]), ctx.guessFor);
  const sort = sortFor(tab, ui.sorts?.[tab]);
  const narrowed = list.length !== all.length;

  const shown = ui.libMore?.key === libKey(ui) ? ui.libMore.shown : PAGE;
  const page = list.slice(0, shown);
  const left = list.length - page.length;
  // Every card in Marked would say "Marked", so only Watched gets a badge (your stars).
  const badge = (m) => (tab === "watched" ? ctx.badge(m.id) : "");

  // The numbers beside Sort: hours and your average on Watched, hours waiting on Marked.
  const stats = tab === "watched"
    ? [taste.hours ? `${plural(taste.hours, "hour")} watched` : "", taste.ratedCount ? `Average ★ ${taste.avg.toFixed(1)}` : ""]
    : [hoursOf(all) ? `About ${plural(hoursOf(all), "hour")} to watch` : ""];
  const meta = stats.filter(Boolean).join(" · ");

  const empty = tab === "watched"
    ? `Nothing here yet. Open any movie and tap <b>Watched</b>.`
    : `Nothing marked yet. Open any movie and tap <b>Mark it</b>.`;
  const name = tab === "watched" ? "Watched" : "Marked";
  const chips = Object.entries(FILTERS).filter(([k]) => k === "all" || counts[k]);
  const asks = tab === "want" && !q ? checkIns(all, { now, skipped: ui.ciSkip }) : [];

  const body = list.length
    ? `<div class="grid cards">${page.map((x) => card(ctx, x.movie, caption(ctx, x.movie, tab), { badge: badge(x.movie) })).join("")}</div>`
    : all.length
      ? `<div class="lib-empty">${markeySays(q ? `No movie in your ${name} list matches “${esc(q)}”.` : "Nothing fits that filter.", "sleepy", 64)}<button class="btn pri" data-lib-reset>Show all ${all.length}</button></div>`
      : `<div class="lib-empty">${markeySays(empty, "sleepy", 64)}<a class="btn pri" href="#search">Find a movie</a></div>`;

  return `<section class="lbar">
    <h1 class="lib-t">Library</h1>
    <div class="seg" role="tablist" aria-label="Your lists">
      <button role="tab" id="lib-tab-watched" aria-controls="lib-panel" aria-selected="${tab === "watched"}" tabindex="${tab === "watched" ? 0 : -1}" data-lib="watched">Watched <b>${taste.watchedCount}</b></button>
      <button role="tab" id="lib-tab-want" aria-controls="lib-panel" aria-selected="${tab === "want"}" tabindex="${tab === "want" ? 0 : -1}" data-lib="want">Marked <b>${taste.wantCount}</b></button>
    </div>
    ${all.length ? `<div class="ftools">
      ${meta ? `<span class="meta">${meta}</span>` : ""}
      <label class="sr" for="lib-sort">Sort your ${name} list</label>
      <select id="lib-sort">${Object.entries(SORTS[tab])
        .map(([k, v]) => `<option value="${k}" ${k === sort ? "selected" : ""}>${v}</option>`).join("")}</select>
    </div>` : ""}
    ${tonightButton(ui)}
  </section>
  ${tonightView(ctx)}
  ${tools ? `<div class="lib-tools">
    <label class="search small lib-find" for="lib-q"><span class="sr">Find in your ${name} list</span>
      <input id="lib-q" type="search" autocomplete="off" enterkeyhint="search" placeholder="Find in ${name}: title, director or actor" value="${esc(ui.libQ || "")}"></label>
    ${chips.length > 1 ? `<div class="chips lib-chips" role="group" aria-label="Filter your Watched list">${chips.map(([k, f]) =>
      `<button class="chip${k === filter ? " on" : ""}" data-libf="${k}" aria-pressed="${k === filter}">${f.label}${k === "all" ? "" : ` <span class="lib-n">${counts[k]}</span>`}</button>`).join("")}</div>` : ""}
  </div>` : ""}
  ${checkInView(ctx, asks, now)}
  <section class="sec lib" id="lib-panel" role="tabpanel" aria-labelledby="lib-tab-${tab}">
    ${all.length ? `<p class="meta lib-count" role="status">${narrowed
      ? `${list.length} of ${plural(all.length, "movie")}`
      : left > 0 ? `Showing ${page.length} of ${all.length} movies` : plural(all.length, "movie")}</p>` : ""}
    ${body}
    ${left > 0 ? `<div class="btns center"><button class="btn" id="lib-more" data-action="lib-more">Show ${Math.min(PAGE, left)} more (${left} left)</button></div>` : ""}
    ${page.length > PAGE ? `<div class="btns center"><button class="btn ghost" data-lib-top>Back to top</button></div>` : ""}
  </section>`;
}
