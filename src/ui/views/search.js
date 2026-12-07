// Search tab: search box, Filters panel (genres, actors and directors, decades, status),
// removable chips for active filters, sorting, and adding a movie that isn't listed.
import { esc, poster, starText } from "../dom.js";
import { GENRES } from "../../logic/catalog.js";
import { filterMovies, peopleIndex, decadesIn, activeCount, SORTS } from "../../logic/filter.js";
import { findDuplicate } from "../../logic/movie-check.js";

const STATUSES = [["all", "All"], ["unseen", "Not seen"], ["want", "Marked"], ["watched", "Watched"]];

export function searchView(ctx) {
  const { ui } = ctx;
  const f = ui.filters;
  const q = ui.q.trim();
  const n = activeCount(f);
  const list = filterMovies(ctx.movies, { q, filters: f, sort: q && ui.searchSort === "newest" ? "relevance" : ui.searchSort, entries: ctx.state.me.entries, guessFor: ctx.guessFor });
  const showRows = Boolean(q);

  return `<section class="sec">
    <label class="search" for="q">
      <span class="sr">Search movies</span>
      <input id="q" type="search" autocomplete="off" placeholder="Title, actor, director or genre" value="${esc(ui.q)}">
    </label>
    <div class="ftools">
      <button class="btn sm ${ui.filtersOpen ? "pri" : ""}" data-action="filters-toggle" aria-expanded="${ui.filtersOpen}">
        Filters${n ? ` <b class="fcount">${n}</b>` : ""}</button>
      <label class="sr" for="search-sort">Sort</label>
      <select id="search-sort">${Object.entries(SORTS).map(([k, v]) => `<option value="${k}" ${k === ui.searchSort ? "selected" : ""}>${q && k === "newest" ? "Best match" : v}</option>`).join("")}</select>
      ${n ? `<button class="link" data-action="filters-clear">Clear filters</button>` : ""}
    </div>
    ${ui.filtersOpen ? panel(ctx) : chips(f)}
    <p class="sub">${list.length} movie${list.length === 1 ? "" : "s"}${n || q ? " match" : ""}</p>
    ${list.length
      ? showRows ? `<ul class="hits">${list.slice(0, 80).map((m) => row(ctx, m)).join("")}</ul>`
        : `<div class="grid">${list.map((m) => poster(m, { badge: ctx.badge(m.id) })).join("")}</div>`
      : `<p class="empty">Nothing matches.${n ? " Try removing a filter." : ""}</p>`}
    ${q ? addBlock(ctx, q, list.length) : ""}
  </section>`;
}

function panel(ctx) {
  const f = ctx.ui.filters;
  const on = (cond) => (cond ? "on" : "");
  const people = peopleIndex(ctx.movies);
  return `<div class="fpanel">
    <div class="fhead2"><h3>Genres</h3>
      <div class="seg small" role="group" aria-label="Genre match">
        <button data-gmode="any" aria-selected="${f.genreMode === "any"}">Any of these</button>
        <button data-gmode="all" aria-selected="${f.genreMode === "all"}">All of these</button>
      </div></div>
    <div class="fchips">${GENRES.filter((g) => ctx.movies.some((m) => m.genres.includes(g)))
      .map((g) => `<button class="chip ${on(f.genres.includes(g))}" data-fgenre="${g}" aria-pressed="${f.genres.includes(g)}">${g}</button>`).join("")}</div>

    <h3>Actor or director</h3>
    <div class="padd">
      <input id="person-input" list="people-list" autocomplete="off" placeholder="Start typing a name, like Brad Pitt">
      <datalist id="people-list">${people.map((p) => `<option value="${esc(p.name)}">${p.n} movie${p.n === 1 ? "" : "s"}</option>`).join("")}</datalist>
    </div>
    ${f.people.length ? `<div class="fchips">${f.people.map((p) => `<button class="chip on" data-fremove="person" data-v="${esc(p)}">${esc(p)} ✕</button>`).join("")}</div>` : ""}

    <h3>Decade</h3>
    <div class="fchips">${decadesIn(ctx.movies).map((d) => `<button class="chip ${on(f.decades.includes(d))}" data-fdecade="${d}" aria-pressed="${f.decades.includes(d)}">${d}</button>`).join("")}</div>

    <h3>Status</h3>
    <div class="seg small" role="group" aria-label="Status">${STATUSES.map(([k, v]) => `<button data-fstatus="${k}" aria-selected="${f.status === k}">${v}</button>`).join("")}</div>

    <div class="btns"><button class="btn sm pri" data-action="filters-toggle">Done</button></div>
  </div>`;
}

// Active filters as removable chips, shown when the panel is closed.
function chips(f) {
  const items = [
    ...f.genres.map((g) => ["genre", g, f.genres.length > 1 && f.genreMode === "all" ? `${g} (all)` : g]),
    ...f.people.map((p) => ["person", p, p]),
    ...f.decades.map((d) => ["decade", d, d]),
    ...(f.status !== "all" ? [["status", f.status, STATUSES.find(([k]) => k === f.status)[1]]] : []),
  ];
  if (!items.length) return "";
  return `<div class="fchips active">${items.map(([kind, v, label]) =>
    `<button class="chip on" data-fremove="${kind}" data-v="${esc(v)}" aria-label="Remove ${esc(label)}">${esc(label)} ✕</button>`).join("")}</div>`;
}

function row(ctx, m) {
  const e = ctx.state.me.entries[m.id];
  const status = e?.s === "watched"
    ? `<span class="chip on">${e.r ? esc(starText(e.r)) : "Watched"}</span>`
    : e?.s === "want" ? `<span class="chip">Marked</span>` : "";
  return `<li><button class="hit" data-open="${esc(m.id)}">
    ${poster(m, { size: "xs" }).replace("<button", "<span").replace(/<\/button>$/, "</span>")}
    <span class="hit-b"><strong>${esc(m.title)}</strong>
      <span class="meta">${esc(m.year || "")} · ${esc(m.director)}</span>
      <span class="meta">${esc((m.cast || []).slice(0, 2).join(", ") || m.genres.join(", "))}</span></span>
    ${status}
  </button></li>`;
}

function addBlock(ctx, q, foundCount) {
  const a = ctx.ui.add;
  if (a.loading) return `<div class="addbox"><p class="pulse">Markey is looking up “${esc(q)}”…</p></div>`;
  if (a.preview) {
    const m = a.preview;
    const dupe = ctx.byId.has(m.id) || findDuplicate(m, ctx.allMovies);
    return `<div class="addbox">
      <p class="sub">${dupe ? "That movie is already here:" : "Found it. Add this movie?"}</p>
      <div class="pick">${poster(m, { size: "sm" })}<div class="rec-b">
        <h3>${esc(m.title)} <span class="yr">${esc(m.year || "")}</span></h3>
        <p class="meta">${esc(m.director)}${m.runtime ? ` · ${m.runtime} min` : ""}</p>
        <p class="meta">${esc(m.genres.join(", "))}</p>
        <div class="btns">${dupe
          ? `<button class="btn sm pri" data-open="${esc(m.id)}">Open it</button>`
          : `<button class="btn sm pri" data-action="add-save">Add movie</button>`}
          <button class="btn sm" data-action="add-cancel">Cancel</button></div>
      </div></div>
    </div>`;
  }
  if (a.manual) {
    const dupe = a.dupe && ctx.byId.get(a.dupe);
    const v = a.draft || {};
    return `<form class="addbox form" data-form="add-manual">
      <h3>Add a movie</h3>
      <p class="meta">Title and at least 1 genre are needed. The rest helps filters and For You.</p>
      ${dupe ? `<p class="sub err">That looks like ${esc(dupe.title)} (${esc(dupe.year || "")}), which is already here. <button class="link" type="button" data-open="${esc(dupe.id)}">Open it</button></p>` : ""}
      ${a.errors?.length ? `<ul class="errs">${a.errors.map((e) => `<li>${esc(e)}</li>`).join("")}</ul>` : a.error ? `<p class="sub err">${esc(a.error)}</p>` : ""}
      <label>Title<input id="add-title" required maxlength="120" value="${esc(v.title ?? q)}"></label>
      <div class="two"><label>Year<input id="add-year" type="number" inputmode="numeric" min="1888" max="2100" value="${esc(v.year ?? "")}"></label>
      <label>Runtime (minutes)<input id="add-runtime" type="number" inputmode="numeric" min="1" max="600" value="${esc(v.runtime ?? "")}"></label></div>
      <p class="flabel">Genres (up to 3)</p>
      <div class="fchips">${GENRES.map((g) => `<button type="button" class="chip ${a.genres.includes(g) ? "on" : ""}" data-addgenre="${g}" aria-pressed="${a.genres.includes(g)}">${g}</button>`).join("")}</div>
      <label>Director<input id="add-director" maxlength="80" value="${esc(v.director ?? "")}"></label>
      <p class="flabel">Main actors (up to 3)</p>
      <div class="three">${[0, 1, 2].map((i) => `<input id="add-cast-${i}" maxlength="60" aria-label="Actor ${i + 1}" placeholder="Actor ${i + 1}" value="${esc(v.cast?.[i] ?? "")}">`).join("")}</div>
      <div class="btns"><button class="btn pri" type="submit">Add movie</button><button class="btn" type="button" data-action="add-cancel">Cancel</button></div>
    </form>`;
  }
  return `<div class="addbox"><p class="sub">${foundCount ? "Not the one you meant?" : "Not in the list yet?"} Add “${esc(q)}”:</p>
    <div class="btns"><button class="btn" data-action="add-manual">Type the details</button>
    ${ctx.ui.aiReady ? `<button class="btn" data-action="add-lookup">Markey looks it up</button>` : ""}</div>
    ${a.error ? `<p class="sub err">${esc(a.error)}</p>` : ""}</div>`;
}
