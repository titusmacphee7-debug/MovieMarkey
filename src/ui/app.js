// START HERE. The app: what's on screen (ui), drawing the current tab, and the
// hash routes (#home, #search, #library, #friends, #taste).
//   Saved data      -> store/store.js
//   Derived data    -> ui/derive.js
//   Taps and forms  -> ui/events.js
//   Markey (AI)     -> ui/markey-actions.js
//   Each tab        -> ui/views/
import { createStore } from "../store/store.js";
import { chooseAdapter } from "../store/connect.js";
import { buildCtx } from "./derive.js";
import { bindEvents } from "./events.js";
import { createMarkeyActions } from "./markey-actions.js";
import { aiAvailable } from "../ai/claude.js";
import { EMPTY_FILTERS } from "../logic/filter.js";
import { homeView } from "./views/home.js";
import { searchView } from "./views/search.js";
import { libraryView } from "./views/library.js";
import { friendsView } from "./views/friends.js";
import { meView } from "./views/profile.js";
import { sheetView } from "./sheet.js";
import { privacyView } from "./privacy.js";
import { starterView } from "./starter.js";

const VIEWS = { home: homeView, search: searchView, library: libraryView, friends: friendsView, taste: meView };
const store = createStore(chooseAdapter);

// Everything about the screen that isn't saved data.
const ui = {
  tab: "home",
  q: "",
  filters: { ...EMPTY_FILTERS },
  filtersOpen: false,
  searchSort: "newest",
  lib: "watched",
  sort: "recent",
  friend: null,
  friendTab: "all",
  feedAll: false,
  sheet: null,
  privacy: false,
  starter: null, // the taste starter being edited: { love, skip, era }
  exportText: "",
  drafts: {},
  aiReady: false, // can Markey's AI be used here? (set once at start)
  ai: { loading: false, error: "" },
  add: { loading: false, preview: null, manual: false, error: "", errors: [], dupe: null, genres: [], draft: null },
  detailsLoading: null,
  detailsError: "",
  summaryLoading: false,
  summaryError: "",
  send: { sending: false, sentFor: null },
};

// ---- friends' names: looked up from sign-in each time, never saved --------
const profiles = new Map();
const asking = new Set();
function lookUpNames(ids) {
  const missing = ids.filter((id) => !profiles.has(id) && !asking.has(id));
  if (!missing.length) return;
  missing.forEach((id) => asking.add(id));
  store.names(missing)
    .then((ps) => { for (const id of missing) profiles.set(id, ps?.[id] || {}); render(); })
    .catch(() => {})
    .finally(() => missing.forEach((id) => asking.delete(id)));
}

// ---- drawing ------------------------------------------------------------
const $ = (s) => document.querySelector(s);
const getCtx = () => buildCtx({ store, ui, profiles });
let queued = false;
function render() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; draw(); });
}

// Redrawing replaces HTML, so keep the text box you're typing in, and scroll spots.
function replaceKeeping(container, html) {
  const active = document.activeElement;
  const focusId = container.contains(active) ? active.id : null;
  const sel = focusId && typeof active.selectionStart === "number" ? [active.selectionStart, active.selectionEnd] : null;
  const scrolls = [...container.querySelectorAll(".row[id], .scroll[id], .sheet")].map((el) => [el.id, el.scrollLeft, el.scrollTop]);
  container.innerHTML = html;
  for (const [id, left, top] of scrolls) {
    const el = id ? document.getElementById(id) : container.querySelector(".sheet");
    if (el) { el.scrollLeft = left; el.scrollTop = top; }
  }
  const el = focusId && document.getElementById(focusId);
  if (el) {
    el.focus({ preventScroll: true });
    if (sel) try { el.setSelectionRange(sel[0], sel[1]); } catch { /* not a text field */ }
  }
}

function draw() {
  const ctx = getCtx();
  const { state } = ctx;
  lookUpNames([...state.people.keys()].filter((id) => id !== state.meId));
  ui.ai.picks = state.me.picks?.items || [];

  $("#mode").textContent = state.mode === "local" ? "Saved on this device only" : state.mode === "loading" ? "Loading…" : "";
  $("#note").hidden = !state.note;
  $("#note-text").textContent = state.note;
  for (const a of document.querySelectorAll("nav [data-tab]")) a.setAttribute("aria-current", a.dataset.tab === ui.tab ? "page" : "false");
  const badge = $("#inbox-badge");
  badge.hidden = !ctx.inbox.length;
  badge.textContent = String(ctx.inbox.length);
  const fbadge = $("#friends-badge");
  fbadge.hidden = !ctx.rel.incoming.length;
  fbadge.textContent = String(ctx.rel.incoming.length);

  let main;
  try { main = VIEWS[ui.tab](ctx); } catch (e) {
    console.error(e);
    main = `<section class="sec"><p class="empty">Something went wrong drawing this tab. Try another tab or reload.</p></section>`;
  }
  replaceKeeping($("#view"), main);

  let sheet = "";
  try {
    sheet = ui.privacy ? privacyView(ui) : ui.starter ? starterView(ui.starter) : ui.sheet ? sheetView(ctx, ui.sheet) : "";
  } catch (e) { console.error(e); ui.sheet = null; }
  replaceKeeping($("#sheet"), sheet);
  document.body.classList.toggle("locked", Boolean(sheet));
}

// ---- routing ------------------------------------------------------------
function route() {
  const h = location.hash.slice(1);
  ui.tab = Object.hasOwn(VIEWS, h) ? h : "home";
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

const markey = createMarkeyActions({ store, ui, render });
bindEvents({ store, ui, render, toast, markey, getCtx });
window.addEventListener("hashchange", route);
store.subscribe(render);
route();
aiAvailable().then((ok) => { ui.aiReady = ok; render(); }).catch(() => {});
store.start().catch((e) => { console.error(e); store.state.note = "MovieMarkey couldn't start. Reload the page."; render(); });
