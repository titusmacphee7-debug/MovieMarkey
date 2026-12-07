// The app: holds what's on screen, works out derived data (taste, friends, picks),
// draws the current tab, and handles every tap. Start reading here.
import { CATALOG } from "../data/movies.js";
import { cleanMovie } from "../logic/catalog.js";
import { computeTaste, tasteMatch } from "../logic/taste.js";
import { recommend } from "../logic/recommend.js";
import { canUseAi, recordAi, today } from "../logic/limits.js";
import { createStore } from "../store/db.js";
import { lookUpMovie, claudePicks, writeTasteSummary, movieDetails, friendlyError } from "../ai/claude.js";
import { starText } from "./dom.js";
import { homeView } from "./views/home.js";
import { searchView } from "./views/search.js";
import { libraryView } from "./views/library.js";
import { friendsView } from "./views/friends.js";
import { meView } from "./views/profile.js";
import { sheetView } from "./sheet.js";
import { privacyView } from "./privacy.js";
import { starterView } from "./starter.js";

const TABS = ["home", "search", "library", "friends", "taste"];
const store = createStore();
const catalogIds = new Set(CATALOG.map((m) => m.id));

// Everything about the screen that isn't saved data.
const ui = {
  tab: "home",
  q: "",
  genre: "",
  lib: "watched",
  sort: "recent",
  friend: null,
  friendTab: "all",
  sheet: null,
  privacy: false,
  starter: null, // the taste starter being edited: { love, skip, era }
  drafts: {},
  ai: { loading: false, error: "" },
  add: { loading: false, preview: null, manual: false, error: "" },
  detailsLoading: null,
  detailsError: "",
  summaryLoading: false,
  summaryError: "",
  send: { sending: false, sentFor: null },
};

// ---- names (looked up from sign-in each time, never saved) ---------------
const profiles = new Map();
const asking = new Set();
function lookUpNames(ids) {
  const missing = ids.filter((id) => !profiles.has(id) && !asking.has(id));
  if (!missing.length) return;
  missing.forEach((id) => asking.add(id));
  store.names(missing).then((ps) => {
    for (const id of missing) { profiles.set(id, ps[id] || {}); asking.delete(id); }
    render();
  }).catch(() => missing.forEach((id) => asking.delete(id)));
}

// ---- derived data -------------------------------------------------------
function buildCtx() {
  const state = store.state;
  const added = [...state.added.values()].filter((m) => !catalogIds.has(m.id) && Array.isArray(m.genres));
  const movies = [...CATALOG, ...added];
  const byId = new Map(movies.map((m) => [m.id, m]));
  const picks = state.me.picks?.items || [];
  for (const p of picks) if (p.movie && !byId.has(p.movie.id)) byId.set(p.movie.id, p.movie);

  const taste = computeTaste(state.me.entries, byId);
  const friends = [...state.people.entries()]
    .filter(([id, p]) => id !== state.meId && p.doc?.joinedAt)
    .map(([id, p]) => {
      const entries = p.doc.entries || {};
      return { id, entries, match: tasteMatch(state.me.entries, entries), taste: computeTaste(entries, byId) };
    })
    .sort((a, b) => (b.match.score ?? -1) - (a.match.score ?? -1) || b.taste.watchedCount - a.taste.watchedCount);

  const inbox = friends
    .flatMap((f) => state.people.get(f.id)?.sentToMe || [])
    .filter((r) => !state.me.seen?.[r.id] && byId.has(r.movieId) && state.me.entries[r.movieId]?.s !== "watched")
    .sort((a, b) => (b.at || 0) - (a.at || 0));

  const starter = state.me.starter || null;
  const base = { myEntries: state.me.entries, friends, movies, inbox, starter };
  const unwatched = recommend({ ...base, limit: 1e6 });
  const upNext = recommend({ ...base, from: "want", limit: 1e6 });
  const guesses = new Map([...unwatched, ...upNext].map((r) => [r.movie.id, r.score]));

  const nameOf = (id) => profiles.get(id)?.name || "A friend";
  return {
    store, state, ui, movies, byId, taste, friends, inbox,
    starter,
    recs: taste.ratedCount || starter?.love?.length ? unwatched.slice(0, 12) : [],
    upNext: upNext.slice(0, 20),
    // No guesses until Markey has something to go on.
    guessFor: (id) => (guesses.has(id) && (taste.ratedCount >= 3 || starter) ? Math.round(guesses.get(id) * 2) / 2 : null),
    nameOf,
    profileOf: (id) => ({ name: nameOf(id), avatarUrl: profiles.get(id)?.avatarUrl || "" }),
    badge: (id) => {
      const e = state.me.entries[id];
      if (e?.s === "watched") return e.r ? starText(e.r) : "✓";
      if (e?.s === "want") return "Marked";
      return "";
    },
  };
}

// ---- drawing ------------------------------------------------------------
const $ = (s) => document.querySelector(s);
let queued = false;
function render() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; draw(); });
}

function keepFocusAndScroll(container, html) {
  const active = document.activeElement;
  const focusId = container.contains(active) ? active.id : null;
  const sel = focusId && "selectionStart" in active ? [active.selectionStart, active.selectionEnd] : null;
  const scrolls = [...container.querySelectorAll("[id].row, [id].scroll, .sheet")].map((el) => [el.id || ".sheet", el.scrollLeft, el.scrollTop]);
  container.innerHTML = html;
  for (const [id, left, top] of scrolls) {
    const el = id === ".sheet" ? container.querySelector(".sheet") : document.getElementById(id);
    if (el) { el.scrollLeft = left; el.scrollTop = top; }
  }
  if (focusId) {
    const el = document.getElementById(focusId);
    if (el) {
      el.focus({ preventScroll: true });
      if (sel) try { el.setSelectionRange(sel[0], sel[1]); } catch { /* not a text field */ }
    }
  }
}

function draw() {
  const ctx = buildCtx();
  const { state } = ctx;
  lookUpNames([...state.people.keys()].filter((id) => id !== state.meId));

  // Picks saved from today's Ask Markey
  ctx.ui.ai.picks = state.me.picks?.items || [];

  $("#mode").textContent = state.mode === "local" ? "Saved on this device only" : state.mode === "loading" ? "Loading…" : "";
  $("#note").hidden = !state.note;
  $("#note-text").textContent = state.note;

  for (const a of document.querySelectorAll("nav [data-tab]")) a.setAttribute("aria-current", a.dataset.tab === ui.tab ? "page" : "false");
  const badge = $("#inbox-badge");
  badge.hidden = !ctx.inbox.length;
  badge.textContent = ctx.inbox.length;

  const views = { home: homeView, search: searchView, library: libraryView, friends: friendsView, taste: meView };
  keepFocusAndScroll($("#view"), views[ui.tab](ctx));

  const sheetHtml = ui.privacy ? privacyView() : ui.starter ? starterView(ui.starter) : ui.sheet ? sheetView(ctx, ui.sheet) : "";
  keepFocusAndScroll($("#sheet"), sheetHtml);
  document.body.classList.toggle("locked", Boolean(sheetHtml));
}

// ---- routing (#home, #search, #library, #friends, #taste) ----------------
function route() {
  const h = location.hash.slice(1);
  ui.tab = TABS.includes(h) ? h : "home";
  render();
}

let toastTimer;
function toast(text) {
  const t = $("#toast");
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2200);
}

// ---- AI actions (every one checks the limits first) ----------------------
function aiAllowed(kind) {
  const check = canUseAi(store.state.me.ai, kind);
  return check.ok ? null : check.reason;
}
function aiUsed(kind, extra = {}) {
  store.patchMe({ ai: recordAi(store.state.me.ai, kind), ...extra });
}

async function askMarkey(ctx) {
  const stop = aiAllowed("picks");
  if (stop) { ui.ai.error = stop; render(); return; }
  ui.ai = { loading: true, error: "" };
  render();
  const ratedList = Object.entries(store.state.me.entries)
    .filter(([, e]) => e.s === "watched" && e.r)
    .map(([id, e]) => ({ ...ctx.byId.get(id), rating: e.r }))
    .filter((x) => x.title)
    .sort((a, b) => Math.abs(b.rating - 3) - Math.abs(a.rating - 3))
    .slice(0, 40);
  const titlesOf = (s) => Object.entries(store.state.me.entries).filter(([, e]) => e.s === s)
    .map(([id]) => ctx.byId.get(id)?.title).filter(Boolean);
  try {
    const items = await claudePicks({ ratedList, wantTitles: titlesOf("want").slice(0, 40), avoidTitles: titlesOf("watched") });
    aiUsed("picks", { picks: { day: today(), items } });
    ui.ai = { loading: false, error: items.length ? "" : "Markey came back empty. Try again tomorrow." };
  } catch (e) {
    ui.ai = { loading: false, error: friendlyError(e) };
  }
  render();
}

async function getDetails(movie) {
  ui.detailsError = "";
  ui.detailsLoading = movie.id;
  render();
  try {
    // Someone may already have looked it up: that costs nothing.
    let d = await store.getDetails(movie.id);
    if (!d) {
      const stop = aiAllowed("details");
      if (stop) { ui.detailsError = stop; return; }
      d = await movieDetails(movie);
      aiUsed("details");
      await store.saveDetails(movie.id, d);
    }
  } catch (e) {
    ui.detailsError = friendlyError(e);
  } finally {
    ui.detailsLoading = null;
    render();
  }
}

async function writeSummary(ctx) {
  const stop = aiAllowed("summary");
  if (stop) { ui.summaryError = stop; render(); return; }
  ui.summaryLoading = true;
  ui.summaryError = "";
  render();
  const ratedSorted = Object.entries(store.state.me.entries)
    .filter(([, e]) => e.s === "watched" && e.r)
    .sort((a, b) => b[1].r - a[1].r)
    .map(([id, e]) => `${ctx.byId.get(id)?.title} (${e.r})`);
  try {
    const text = await writeTasteSummary({ taste: ctx.taste, favourites: ratedSorted.slice(0, 8), lows: ratedSorted.slice(-4).filter((x) => /\((0\.5|1|1\.5|2|2\.5)\)$/.test(x)) });
    aiUsed("summary", { tasteSummary: text.slice(0, 600) });
  } catch (e) {
    ui.summaryError = friendlyError(e);
  }
  ui.summaryLoading = false;
  render();
}

async function lookUp(q) {
  const stop = aiAllowed("lookup");
  if (stop) { ui.add = { ...ui.add, manual: true, error: stop }; render(); return; }
  ui.add = { loading: true, preview: null, manual: false, error: "" };
  render();
  try {
    const m = await lookUpMovie(q);
    aiUsed("lookup");
    ui.add = m ? { loading: false, preview: m, manual: false, error: "" }
      : { loading: false, preview: null, manual: true, error: "Markey couldn't find that one. Type the details instead." };
  } catch (e) {
    ui.add = { loading: false, preview: null, manual: true, error: `${friendlyError(e)} You can type the details instead.` };
  }
  render();
}

// ---- taps and typing ----------------------------------------------------
function open(id) {
  ui.sheet = id;
  ui.privacy = false;
  ui.detailsError = "";
  render();
}
function closeSheet() {
  ui.sheet = null;
  ui.privacy = false;
  ui.starter = null;
  render();
}

document.addEventListener("click", (ev) => {
  const t = ev.target.closest("[data-open],[data-status],[data-rate],[data-action],[data-lib],[data-genre],[data-friend],[data-ftab],[data-sgenre],[data-era]");
  if (!t) return;
  const ctx = buildCtx();
  const id = t.dataset.id;
  const d = t.dataset;

  if (d.open !== undefined) { ev.preventDefault(); open(d.open); return; }
  if (d.status !== undefined) {
    store.setStatus(id, d.status || null);
    if (d.status === "want") toast("Marked it!");
    if (d.status === "watched") toast("Nice. Now rate it.");
    return;
  }
  if (d.rate !== undefined) {
    const r = Number(d.rate);
    store.setRating(id, store.state.me.entries[id]?.r === r ? null : r);
    return;
  }
  if (d.lib !== undefined) { ui.lib = d.lib; if (ui.tab !== "library") location.hash = "#library"; render(); return; }
  if (d.genre !== undefined) { ui.genre = d.genre; render(); return; }
  if (d.friend !== undefined) { ui.friend = d.friend || null; ui.friendTab = "all"; render(); window.scrollTo(0, 0); return; }
  if (d.ftab !== undefined) { ui.friendTab = d.ftab; render(); return; }
  if (d.sgenre !== undefined && ui.starter) {
    // Tap cycles: nothing -> love -> skip -> nothing
    const g = d.sgenre;
    const { love, skip } = ui.starter;
    if (love.includes(g)) ui.starter = { ...ui.starter, love: love.filter((x) => x !== g), skip: [...skip, g] };
    else if (skip.includes(g)) ui.starter = { ...ui.starter, skip: skip.filter((x) => x !== g) };
    else ui.starter = { ...ui.starter, love: [...love, g] };
    render();
    return;
  }
  if (d.era !== undefined && ui.starter) { ui.starter = { ...ui.starter, era: d.era }; render(); return; }

  switch (d.action) {
    case "close": closeSheet(); break;
    case "privacy": ui.privacy = true; ui.sheet = null; render(); break;
    case "dismiss-note": store.clearNote(); break;
    case "save-review": {
      const text = ui.drafts[id] ?? document.getElementById(`review-${id}`)?.value ?? "";
      delete ui.drafts[id];
      store.setReview(id, text).then(() => toast("Review saved"));
      break;
    }
    case "get-details": { const m = ctx.byId.get(id); if (m) getDetails(m); break; }
    case "ask-markey": askMarkey(ctx); break;
    case "pick-add": {
      const m = ctx.byId.get(id);
      if (m && !catalogIds.has(m.id) && !store.state.added.has(m.id)) store.addMovie(m);
      store.setStatus(id, "want");
      toast("Marked it!");
      break;
    }
    case "inbox-add": store.setStatus(id, "want"); store.setSeen(d.rec, "added"); toast("Marked it!"); break;
    case "inbox-dismiss": store.setSeen(d.rec, "dismissed"); break;
    case "write-summary": writeSummary(ctx); break;
    case "welcome-done": store.patchMe({ welcomed: true }); break;
    case "starter-open": {
      const cur = store.state.me.starter || {};
      ui.starter = { love: [...(cur.love || [])], skip: [...(cur.skip || [])], era: cur.era || "any" };
      ui.sheet = null;
      render();
      break;
    }
    case "starter-save":
      store.patchMe({ starter: ui.starter, welcomed: true });
      ui.starter = null;
      toast("Markey's got a head start!");
      break;
    case "friend-tip-done": store.patchMe({ friendTipDone: true }); break;
    case "add-lookup": lookUp(ui.q.trim()); break;
    case "add-manual": ui.add = { loading: false, preview: null, manual: true, error: "" }; render(); break;
    case "add-cancel": ui.add = { loading: false, preview: null, manual: false, error: "" }; render(); break;
    case "add-save": {
      const m = ui.add.preview;
      if (m) { store.addMovie(m); ui.add = { loading: false, preview: null, manual: false, error: "" }; open(m.id); }
      break;
    }
    default: break;
  }
});

document.addEventListener("submit", async (ev) => {
  const form = ev.target;
  ev.preventDefault();
  if (form.dataset.form === "add-manual") {
    const m = cleanMovie({
      title: $("#add-title").value,
      year: $("#add-year").value,
      genres: [$("#add-genre").value],
      director: $("#add-director").value || "Unknown",
    });
    if (!m) { ui.add.error = "Give the movie a title."; render(); return; }
    store.addMovie(m);
    ui.add = { loading: false, preview: null, manual: false, error: "" };
    open(m.id);
  }
  if (form.dataset.form === "send") {
    const id = form.dataset.id;
    ui.send = { sending: true, sentFor: null };
    render();
    const ok = await store.sendRec($("#send-to").value, id, $("#send-note").value);
    ui.send = { sending: false, sentFor: ok ? id : null };
    if (ok) toast("Recommendation sent");
    render();
  }
});

document.addEventListener("input", (ev) => {
  const t = ev.target;
  if (t.id === "q") { ui.q = t.value; ui.add = { loading: false, preview: null, manual: false, error: "" }; render(); }
  if (t.dataset.draft) ui.drafts[t.dataset.draft] = t.value;
});
document.addEventListener("change", (ev) => {
  if (ev.target.id === "sort") { ui.sort = ev.target.value; render(); }
});
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape" && (ui.sheet || ui.privacy || ui.starter)) closeSheet();
});
window.addEventListener("hashchange", route);

store.subscribe(render);
route();
store.start();
