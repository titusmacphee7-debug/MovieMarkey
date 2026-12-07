// Library tab: your Watched and Marked (want to watch) lists.
import { esc, poster } from "../dom.js";

const SORTS = { recent: "Recently added", rating: "Your rating", title: "Title", year: "Year" };

export function libraryView(ctx) {
  const { ui, state, taste } = ctx;
  const tab = ui.lib;
  let list = Object.entries(state.me.entries)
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

  const empty = tab === "watched"
    ? `Nothing here yet. Open any movie and tap Watched.`
    : `Nothing marked yet. Open any movie and tap Mark it.`;

  return `<section class="sec">
    <div class="seg" role="tablist">
      <button role="tab" aria-selected="${tab === "watched"}" data-lib="watched">Watched <b>${taste.watchedCount}</b></button>
      <button role="tab" aria-selected="${tab === "want"}" data-lib="want">Marked <b>${taste.wantCount}</b></button>
    </div>
    <div class="toolbar">
      <label for="sort">Sort</label>
      <select id="sort">${Object.entries(SORTS)
        .filter(([k]) => !(tab === "want" && k === "rating"))
        .map(([k, v]) => `<option value="${k}" ${k === sort ? "selected" : ""}>${v}</option>`).join("")}</select>
      ${tab === "watched" && taste.hours ? `<span class="meta">${taste.hours} hours watched</span>` : ""}
    </div>
    ${list.length
      ? `<div class="grid">${list.map((x) => {
          const reviewed = ctx.state.myReviews[x.movie.id] ? "has-review" : "";
          return `<div class="${reviewed}">${poster(x.movie, { badge: ctx.badge(x.movie.id) })}</div>`;
        }).join("")}</div>`
      : `<p class="empty">${esc(empty)}</p>`}
  </section>`;
}
