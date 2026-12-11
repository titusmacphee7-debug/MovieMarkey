// The Series page's own clicks and typing (NOD-432). Its buttons carry data-series="...",
// which ui/events.js doesn't look for, so the two files never both act on one click.
// Watched / Mark it / opening a movie use the same data-status and data-open as everywhere
// else, so they're handled by events.js and nothing is written twice.
//
// It also reads which series is open from the address: #series is the list,
// #series/the-matrix is one series. That makes the browser's Back button and shared
// links work with no extra code.
import { franchiseById, seriesProgress } from "../logic/franchises.js";
import { FRESH_PAGE } from "./views/series.js";

// "#series/the-matrix" -> "the-matrix"; anything else -> null.
export function seriesFromHash(hash) {
  const [tab, id] = String(hash || "").replace(/^#/, "").split("/");
  if (tab !== "series" || !id) return null;
  try { return decodeURIComponent(id); } catch { return id; }
}

export function bindSeries({ store, ui, render, toast, getCtx }) {
  ui.series = seriesFromHash(location.hash);
  ui.seriesQ = "";
  ui.seriesFilter = "all";
  ui.seriesShown = FRESH_PAGE;
  ui.seriesOrder = {}; // series id -> "story", until the page closes

  // Runs before app.js's own hashchange handler (this is bound first), so the draw that
  // follows already knows which series to show.
  window.addEventListener("hashchange", () => {
    const before = ui.series;
    ui.series = seriesFromHash(location.hash);
    // The list and each series are different pages: each opens at its top.
    if (ui.series !== before && location.hash.startsWith("#series")) window.scrollTo(0, 0);
  });

  document.addEventListener("click", (ev) => {
    // A link to a series from inside an open movie: close the movie first, then go.
    if (ev.target.closest?.("[data-series-go]")) { ui.sheet = null; return; }
    const t = ev.target.closest?.("[data-series]");
    if (!t) return;
    const d = t.dataset;
    if (d.series === "filter") { ui.seriesFilter = d.v; ui.seriesShown = FRESH_PAGE; render(); }
    else if (d.series === "more") { ui.seriesShown = (ui.seriesShown || FRESH_PAGE) + FRESH_PAGE; render(); }
    else if (d.series === "clear") { ui.seriesQ = ""; ui.seriesFilter = "all"; render(); }
    else if (d.series === "order") { ui.seriesOrder = { ...ui.seriesOrder, [d.id]: d.v }; render(); }
    else if (d.series === "mark-rest") markRest(d.id);
  });

  // Every movie of the series that's on neither of your lists goes on your Marked list,
  // in ONE change.
  //
  // If you do this: call store.setStatus() once per movie instead
  // Then this happens: marking the James Bond series changes your list 25 times in a row,
  // each one asking the page to work out your picks again, and the tap feels stuck.
  function markRest(id) {
    const f = franchiseById(id);
    if (!f) return;
    const ctx = getCtx();
    const p = seriesProgress(f, { entries: ctx.state.me.entries, byId: ctx.byId });
    const add = (p?.items || []).filter((x) => !x.status);
    if (!add.length) return;
    const entries = { ...store.state.me.entries };
    const at = Date.now();
    // A millisecond apart, first movie newest, so "recently Marked" lists them in order.
    add.forEach((x, i) => { entries[x.movie.id] = { s: "want", r: null, at: at - i }; });
    if (store.patchMe({ entries }) === false) toast(store.state.mode === "loading" ? "Still loading, try again in a second" : "This page is read-only for you");
    else toast(`Marked ${add.length} ${add.length === 1 ? "movie" : "movies"} from ${f.name}`);
  }

  // The find box. Typing redraws; the box keeps the cursor because it has an id (app.js).
  document.addEventListener("input", (ev) => {
    if (ev.target.id !== "sr-q") return;
    ui.seriesQ = ev.target.value;
    render();
  });
  // Esc in the find box clears it.
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && ev.target.id === "sr-q" && ui.seriesQ) { ev.stopPropagation(); ui.seriesQ = ""; render(); }
  });
}
