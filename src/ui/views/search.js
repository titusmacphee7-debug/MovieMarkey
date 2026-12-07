// Search tab: find a movie, browse by genre, or add one that isn't listed.
import { esc, poster, starText } from "../dom.js";
import { searchMovies, GENRES } from "../../logic/catalog.js";

export function searchView(ctx) {
  const { ui } = ctx;
  const q = ui.q.trim();
  return `<section class="sec">
    <label class="search" for="q">
      <span class="sr">Search movies</span>
      <input id="q" type="search" autocomplete="off" placeholder="Title, director or genre" value="${esc(ui.q)}">
    </label>
    ${q ? results(ctx, q) : browse(ctx)}
  </section>`;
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
      <span class="meta">${esc(m.genres.join(", "))}</span></span>
    ${status}
  </button></li>`;
}

function results(ctx, q) {
  const found = searchMovies(ctx.movies, q);
  const add = addBlock(ctx, q, found.length);
  if (!found.length) return `<p class="sub">No movies match “${esc(q)}”.</p>${add}`;
  return `<p class="sub">${found.length} match${found.length === 1 ? "" : "es"}</p>
    <ul class="hits">${found.map((m) => row(ctx, m)).join("")}</ul>${add}`;
}

function addBlock(ctx, q, foundCount) {
  const a = ctx.ui.add;
  if (a.loading) return `<div class="addbox"><p class="pulse">Claude is looking up “${esc(q)}”…</p></div>`;
  if (a.preview) {
    const m = a.preview;
    const dupe = ctx.byId.has(m.id);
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
    return `<form class="addbox form" data-form="add-manual">
      ${a.error ? `<p class="sub err">${esc(a.error)}</p>` : ""}
      <label>Title<input id="add-title" required maxlength="120" value="${esc(q)}"></label>
      <div class="two"><label>Year<input id="add-year" type="number" inputmode="numeric" min="1880" max="2100"></label>
      <label>Main genre<select id="add-genre">${GENRES.map((g) => `<option${g === "Drama" ? " selected" : ""}>${g}</option>`).join("")}</select></label></div>
      <label>Director<input id="add-director" maxlength="80"></label>
      <div class="btns"><button class="btn pri" type="submit">Add movie</button><button class="btn" type="button" data-action="add-cancel">Cancel</button></div>
    </form>`;
  }
  return `<div class="addbox"><p class="sub">${foundCount ? "Not the one you meant?" : "Not in the list yet?"} Add “${esc(q)}”:</p>
    <div class="btns"><button class="btn" data-action="add-manual">Type the details</button>
    ${ctx.ui.aiReady ? `<button class="btn" data-action="add-lookup">Markey looks it up</button>` : ""}</div>
    ${a.error ? `<p class="sub err">${esc(a.error)}</p>` : ""}</div>`;
}

function browse(ctx) {
  const g = ctx.ui.genre;
  const list = (g ? ctx.movies.filter((m) => m.genres.includes(g)) : ctx.movies)
    .slice()
    .sort((a, b) => (b.year || 0) - (a.year || 0));
  return `<div class="chips scroll" id="genre-chips">
      <button class="chip ${g ? "" : "on"}" data-genre="">All</button>
      ${GENRES.filter((x) => ctx.movies.some((m) => m.genres.includes(x)))
        .map((x) => `<button class="chip ${g === x ? "on" : ""}" data-genre="${x}">${x}</button>`).join("")}
    </div>
    <p class="sub">${list.length} movies${g ? ` in ${g}` : ""}, newest first</p>
    <div class="grid">${list.map((m) => poster(m, { badge: ctx.badge(m.id) })).join("")}</div>`;
}
