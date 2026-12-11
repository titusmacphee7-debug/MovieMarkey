// Tier list maker (#tiers): drag the movies you've watched into rows S, A, B, C and D,
// then save the list as a picture to show people.
//   the head    the list's name (type to rename), which list, New list, Fill from my stars,
//               Save as picture
//   the board   five rows. The coloured letter on the left is also a button: with a movie
//               picked, pressing it sends the movie to that row.
//   the pool    "Not ranked yet": your watched movies that aren't in a row, with a find box
//   the bar     shows once you tap a movie: row buttons, left/right, take off, open
// The rules are in logic/tiers.js, the taps and drags in ui/tiers-events.js, and the lists
// are kept in this browser only (ui/tiers-state.js).
//
// Every class here starts with "tl-" so it can't collide with another style.
//
// The posters are the same poster buttons as everywhere else (ui/dom.js), so real posters,
// the loading shimmer and the drawn stand-ins all work. Tapping one here PICKS it instead
// of opening the movie: tiers-events.js catches the tap before ui/events.js sees it.
import { esc, poster, starText, markeySays, ICONS } from "../dom.js";
import { TIERS, POOL_SORTS, MAX_LISTS, TITLE_MAX, MAX_MOVIES, prune, poolOf, poolGenres, countRanked, whereIs, tierForRating, rankedIds } from "../../logic/tiers.js";
import { getTiers, getList, tl } from "../tiers-state.js";

const plural = (n, word) => `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;

// What the screen and the events both need: your watched movies, and the list with any
// movie you've since un-watched left out.
export function tierBoard(ctx) {
  const watched = Object.entries(ctx.state.me.entries)
    .filter(([, e]) => e.s === "watched")
    .map(([id, e]) => ({ movie: ctx.byId.get(id), e }))
    .filter((x) => x.movie);
  const byId = new Map(watched.map((x) => [x.movie.id, x]));
  const list = prune(getList(), (id) => byId.has(id));
  return { watched, byId, list };
}

// The movies "Not ranked yet" is showing right now, in order (the events use it to pick
// the next movie after you rank one).
export const poolNow = (board) => poolOf(board.list, board.watched, { q: tl.q, genre: tl.genre, sort: tl.sort });

function tile(x, { badge = false } = {}) {
  const m = x.movie;
  const sel = tl.sel === m.id;
  return `<div class="tl-tile${sel ? " tl-sel" : ""}" data-tl-id="${esc(m.id)}">${poster(m, { size: "sm", badge: badge && x.e.r ? esc(starText(x.e.r)) : "" })}</div>`;
}

function row(t, board) {
  const ids = board.list.tiers[t.key];
  const picked = tl.sel && whereIs(board.list, tl.sel)?.tier === t.key;
  return `<div class="tl-row" data-tl-zone="${t.key}" style="--tc:${t.colour}">
    <button class="tl-label" data-tl-to="${t.key}" aria-label="${tl.sel ? `Move the picked movie to row ${t.key}` : `Row ${t.key}: ${t.word}, ${plural(ids.length, "movie")}`}"${picked ? ` aria-pressed="true"` : ""}>
      <b>${t.key}</b><span>${t.word}</span></button>
    <div class="tl-tiles" data-tl-tiles="${t.key}" role="group" aria-label="Row ${t.key}">
      ${ids.length ? ids.map((id) => tile(board.byId.get(id))).join("") : `<span class="tl-empty">${t.key === "S" ? "Only the very best go here" : "Nothing here yet"}</span>`}
    </div>
  </div>`;
}

// The bar at the bottom once a movie is picked.
function bar(board) {
  const x = tl.sel && board.byId.get(tl.sel);
  if (!x) return "";
  const at = whereIs(board.list, tl.sel);
  const where = at ? `Row ${at.tier}, spot ${at.index + 1} of ${board.list.tiers[at.tier].length}` : "Not ranked yet";
  const first = at && at.index === 0;
  const last = at && at.index === board.list.tiers[at.tier].length - 1;
  return `<div class="tl-bar" role="toolbar" aria-label="Move ${esc(x.movie.title)}">
    <div class="tl-bar-t"><b>${esc(x.movie.title)}</b><span>${where}${x.e.r ? ` · you gave it ${esc(starText(x.e.r))}` : ""}</span></div>
    <div class="tl-bar-rows" role="group" aria-label="Send to a row">${TIERS.map((t) => `<button class="tl-to" data-tl-to="${t.key}" style="--tc:${t.colour}" aria-label="Row ${t.key}, ${t.word}"${at?.tier === t.key ? ` aria-pressed="true"` : ""}>${t.key}</button>`).join("")}</div>
    <div class="tl-bar-more">
      ${at ? `<button class="tl-ib" data-tl="left" aria-label="Move one spot left" title="One spot left (←)"${first ? " disabled" : ""}>${ICONS.left}</button>
      <button class="tl-ib" data-tl="right" aria-label="Move one spot right" title="One spot right (→)"${last ? " disabled" : ""}>${ICONS.right}</button>
      <button class="tl-tb" data-tl="unrank" title="Back to Not ranked yet (Backspace)">Take off</button>` : ""}
      <button class="tl-tb" data-open="${esc(x.movie.id)}">Open</button>
      <button class="tl-ib" data-tl="deselect" aria-label="Done moving this movie" title="Done (Esc)">${ICONS.close}</button>
    </div>
  </div>`;
}

function pool(board) {
  const rows = poolNow(board);
  const left = board.watched.length - countRanked(board.list);
  const genres = poolGenres(board.list, board.watched);
  const filtered = Boolean(tl.q.trim() || tl.genre);
  const shown = rows.slice(0, tl.shown);
  const tools = left > 8 || filtered ? `<div class="tl-find">
      <label class="sr" for="tl-q">Find a movie to rank</label>
      <input id="tl-q" type="search" placeholder="Find a movie" value="${esc(tl.q)}" autocomplete="off" enterkeyhint="search">
      <label class="sr" for="tl-genre">Genre</label>
      <select id="tl-genre"><option value="">All genres</option>${genres.map(([g, n]) => `<option value="${esc(g)}"${tl.genre === g ? " selected" : ""}>${esc(g)} (${n})</option>`).join("")}${tl.genre && !genres.some(([g]) => g === tl.genre) ? `<option value="${esc(tl.genre)}" selected>${esc(tl.genre)} (0)</option>` : ""}</select>
      <label class="sr" for="tl-sort">Order</label>
      <select id="tl-sort">${Object.entries(POOL_SORTS).map(([k, v]) => `<option value="${k}"${tl.sort === k ? " selected" : ""}>${v}</option>`).join("")}</select>
    </div>` : "";
  const body = shown.length
    ? shown.map((x) => tile(x, { badge: true })).join("")
    : `<span class="tl-empty">${filtered ? `No unranked movie matches. <button class="link" data-tl="unfilter">Show them all</button>` : "Every movie you've watched is on the list. Watch more, or shuffle the rows around."}</span>`;
  return `<div class="tl-pool" data-tl-zone="">
    <div class="tl-pool-h"><h3 id="tl-pool-h">Not ranked yet <span class="tl-n">${filtered ? `${rows.length} of ${left}` : left}</span></h3>${tools}</div>
    <div class="tl-tiles" data-tl-tiles="" role="group" aria-labelledby="tl-pool-h">${body}</div>
    ${rows.length > shown.length ? `<div class="tl-morerow"><button class="btn sm" data-tl="show-more">Show ${Math.min(60, rows.length - shown.length)} more</button></div>` : ""}
  </div>`;
}

export function tiersView(ctx) {
  const board = tierBoard(ctx);
  const { list, watched } = board;
  const save = getTiers();
  if (tl.sel && !board.byId.has(tl.sel)) tl.sel = null; // the picked movie was un-watched

  if (!watched.length) {
    return `<section class="sec tl" id="tiers-root">
      <p class="tl-eyebrow">Tier list maker</p>
      <h2>Rank your movies, S to D</h2>
      <div class="tl-blank">${markeySays("A tier list ranks the movies you've <b>watched</b>, and you haven't marked any yet. Mark a few as Watched and come back.", "think", 64)}
        <a class="btn pri" href="#search">Find a movie</a></div>
    </section>`;
  }

  const ranked = countRanked(list);
  const placed = rankedIds(list);
  const fillable = watched.filter((x) => !placed.has(x.movie.id) && tierForRating(x.e.r)).length;
  const full = ranked >= MAX_MOVIES;
  const confirm = tl.confirm === "clear"
    ? `<p class="tl-confirm" role="alert">Empty all five rows? The movies go back to Not ranked yet.
        <button class="btn sm pri" data-tl="clear-yes">Empty them</button><button class="btn sm" data-tl="confirm-no">Keep them</button></p>`
    : tl.confirm === "delete"
      ? `<p class="tl-confirm" role="alert">Delete "${esc(list.title)}"? This can't be undone.
        <button class="btn sm pri" data-tl="delete-yes">Delete it</button><button class="btn sm" data-tl="confirm-no">Keep it</button></p>`
      : "";

  return `<section class="sec tl${tl.sel ? " tl-picking" : ""}" id="tiers-root">
    <div class="tl-head">
      <div class="tl-name">
        <p class="tl-eyebrow">Tier list maker</p>
        <label class="sr" for="tl-title">Name of this tier list</label>
        <input id="tl-title" class="tl-title" maxlength="${TITLE_MAX}" value="${esc(list.title)}" autocomplete="off" spellcheck="false" enterkeyhint="done" title="Type to rename this list">
        <p class="tl-count">${ranked ? `<b>${ranked}</b> ranked` : "Nothing ranked yet"} · ${plural(watched.length - ranked, "movie")} to go</p>
      </div>
      <div class="tl-tools">
        ${save.lists.length > 1 ? `<label class="sr" for="tl-list">Which tier list</label>
          <select id="tl-list">${save.lists.map((l) => `<option value="${esc(l.id)}"${l.id === list.id ? " selected" : ""}>${esc(l.title)}</option>`).join("")}</select>` : ""}
        ${tl.undo ? `<button class="btn sm" data-tl="undo" title="Undo your last change (Z)">Undo</button>` : ""}
        ${fillable ? `<button class="btn sm" data-tl="fill" title="5 stars go to S, 4 to A, 3 to B, 2 to C, lower to D. Movies you placed yourself stay put.">${ICONS.spark}<span>Fill from my stars</span></button>` : ""}
        <button class="btn sm pri" data-tl="picture"${ranked ? "" : " disabled"}>${ICONS.download}<span>Save as picture</span></button>
      </div>
    </div>
    <p class="sub tl-tip"><span class="tl-tip-mouse">Drag a poster into a row. Or click one, then press <kbd>S</kbd> <kbd>A</kbd> <kbd>B</kbd> <kbd>C</kbd> or <kbd>D</kbd>.</span><span class="tl-tip-touch">Tap a poster, then tap a row. Or press and hold a poster to drag it.</span></p>
    ${full ? `<p class="meta">This list is full (${MAX_MOVIES} movies). Take one off to add another.</p>` : ""}
    <div class="tl-main"><div class="tl-left">
    <div class="tl-board" id="tl-board">${TIERS.map((t) => row(t, board)).join("")}</div>
    ${confirm}
    <p class="tl-foot">
      <button class="link" data-tl="copy"${ranked ? "" : " disabled"}>Copy as text</button>
      <button class="link" data-tl="new"${save.lists.length >= MAX_LISTS ? ` disabled title="You can keep ${MAX_LISTS} lists. Delete one to start another."` : ""}>Start another list</button>
      <button class="link" data-tl="clear"${ranked ? "" : " disabled"}>Empty the rows</button>
      ${save.lists.some((l) => l.id === list.id) ? `<button class="link" data-tl="delete">Delete this list</button>` : ""}
      <span class="meta">Kept on this device only. Nobody else sees it until you share the picture.</span>
    </p>
    </div>
    ${pool(board)}</div>
    <p class="sr" id="tl-live" aria-live="polite">${esc(tl.lastWord)}</p>
    ${bar(board)}
  </section>`;
}

// The button that opens the page (on Taste and in Library).
export const tiersLink = (cls = "btn sm") => `<a class="${cls} tl-link" href="#tiers">${TIER_ICON}<span>Tier list</span></a>`;
const TIER_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h11M4 18h6"/></svg>`;
