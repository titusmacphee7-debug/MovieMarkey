// Library tab: your Watched and Marked (want to watch) lists, laid out like Home and Search:
//   the bar     "Library", Watched / Marked, Sort, and the "Pick for tonight" button
//   the cards   the same poster cards as Home and Search (ui/shelves.js), 48 at a time
//               with "Show more"
//
// If you do this: draw the whole list at once (it used to)
// Then this happens: a library of 500 movies builds 500 posters before the tab opens,
// so the tab gets slower with every movie you add.
import { esc, markeySays, ICONS } from "../dom.js";
import { card, fit } from "../shelves.js";
import { PAGE } from "./search.js"; // one page size, so Library and Search feel the same
import { tonightButton, tonightView } from "../tonight.js"; // "Pick for tonight" (ui/tonight.js)

const SORTS = { recent: "Recently added", rating: "Your rating", title: "Title", year: "Year" };

// Which list, in which order. When it changes, "Show more" starts over.
export const libKey = (ui) => `${ui.lib}|${ui.sort}`;

// Under each poster: year and director, like Search.
//   Watched  your stars are on the poster; a gold pen here means you wrote a review
//   Marked   Markey's guess comes first, like Home's "Up next" row
function caption(ctx, m, tab) {
  const rest = `<span>${[m.year, m.director && m.director !== "Unknown" ? m.director : ""].filter(Boolean).map(esc).join(" · ")}</span>`;
  if (tab === "watched") return ctx.state.myReviews[m.id] ? `<b class="fit rvd">${ICONS.pen}<span class="sr">Reviewed </span></b>${rest}` : rest;
  const g = ctx.guessFor(m.id);
  return g != null ? `${fit(g)} ${rest}` : rest;
}

export function libraryView(ctx) {
  const { ui, state, taste } = ctx;
  const tab = ui.lib;
  const list = Object.entries(state.me.entries)
    .filter(([, e]) => e.s === tab)
    .map(([id, e]) => ({ movie: ctx.byId.get(id), e }))
    .filter((x) => x.movie);

  const by = {
    recent: (a, b) => (b.e.at || 0) - (a.e.at || 0),
    rating: (a, b) => (b.e.r || 0) - (a.e.r || 0),
    title: (a, b) => a.movie.title.localeCompare(b.movie.title),
    year: (a, b) => (b.movie.year || 0) - (a.movie.year || 0),
  };
  const sort = !Object.hasOwn(by, ui.sort) || (tab === "want" && ui.sort === "rating") ? "recent" : ui.sort;
  list.sort(by[sort]);

  const shown = ui.libMore?.key === libKey(ui) ? ui.libMore.shown : PAGE;
  const page = list.slice(0, shown);
  const left = list.length - page.length;
  // Every card in Marked would say "Marked", so only Watched gets a badge (your stars).
  const badge = (m) => (tab === "watched" ? ctx.badge(m.id) : "");

  const empty = tab === "watched"
    ? `Nothing here yet. Open any movie and tap <b>Watched</b>.`
    : `Nothing marked yet. Open any movie and tap <b>Mark it</b>.`;

  return `<section class="lbar">
    <h1 class="lib-t">Library</h1>
    <div class="seg" role="tablist" aria-label="Your lists">
      <button role="tab" aria-selected="${tab === "watched"}" data-lib="watched">Watched <b>${taste.watchedCount}</b></button>
      <button role="tab" aria-selected="${tab === "want"}" data-lib="want">Marked <b>${taste.wantCount}</b></button>
    </div>
    ${list.length ? `<div class="ftools">
      ${tab === "watched" && taste.hours ? `<span class="meta">${taste.hours} hours watched</span>` : ""}
      <label class="sr" for="sort">Sort</label>
      <select id="sort">${Object.entries(SORTS)
        .filter(([k]) => !(tab === "want" && k === "rating"))
        .map(([k, v]) => `<option value="${k}" ${k === sort ? "selected" : ""}>${v}</option>`).join("")}</select>
    </div>` : ""}
    ${tonightButton(ui)}
  </section>
  ${tonightView(ctx)}
  <section class="sec lib">
    ${list.length
      ? `<div class="grid cards">${page.map((x) => card(ctx, x.movie, caption(ctx, x.movie, tab), { badge: badge(x.movie) })).join("")}</div>`
      : `<div class="lib-empty">${markeySays(empty, "sleepy", 64)}<a class="btn pri" href="#search">Find a movie</a></div>`}
    ${left > 0 ? `<div class="btns center"><button class="btn" data-action="lib-more">Show more (${left} left)</button></div>` : ""}
  </section>`;
}
