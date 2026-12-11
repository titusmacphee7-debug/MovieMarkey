// The watchlist bracket: opening it, every tap and key inside it, and closing it.
// It draws into its own box (#bk) on top of the page, so the tab underneath is left
// exactly as it was. Nothing here is saved: the bracket is kept in `st` below and is
// gone when you close it. Drawing is ui/views/bracket.js; the rules are logic/bracket.js.
//
// Keys while it's open:  ← →  pick the left or right movie     U or Backspace  undo
//                        B    show or hide the whole bracket   Esc             close
//
// If you do this: let taps inside the bracket reach the page's own tap handler (ui/events.js)
// Then this happens: every poster carries data-open, so picking a winner would also open
// that movie on top of the bracket. Only the things marked data-bk-pass are let through
// ("What's it about?", "Let's watch this", the winner's poster).
import { draw, choose, undo, rematch, champion, nextMatch, bestSize, sizesFor } from "../logic/bracket.js";
import { bracketView, bracketSays, poolFor } from "./views/bracket.js";
import { panelOpen } from "./closing.js";
import { tabStops, nextStop } from "./panel-focus.js";
import { motionOff } from "./prefs.js";
import { play } from "./sound.js";
import { popcorn } from "./confetti.js";

const MARK = "mmBk"; // the spare Back-button place for the open bracket (see ui/closing.js)
const WIN_SHOW = 560; // ms the winner stays lit before the next match slides in

export function bindBracket({ store, ui, render, getCtx }) {
  const root = document.createElement("div");
  root.id = "bk";
  root.className = "bk";
  root.hidden = true;
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-labelledby", "bk-title");
  root.tabIndex = -1;
  root.innerHTML = `<p class="sr" id="bk-live" aria-live="polite"></p><div class="bk-body"></div>`;
  document.body.append(root);
  const body = root.querySelector(".bk-body");
  const live = root.querySelector("#bk-live");

  let st = null;      // null while closed
  let ctx = null;     // the page's worked-out data, refreshed when saved data changes
  let busy = null;    // the timer while a winner is being shown
  let cameFrom = null;
  const marked = () => { try { return Boolean(window.history.state?.[MARK]); } catch { return false; } };
  const covered = () => panelOpen(ui); // a movie is open on top of the bracket

  // A fresh draw for the size, mode and time chosen (null when too few movies fit).
  function redraw() {
    const pool = poolFor(ctx, st.time);
    if (!sizesFor(pool.length).includes(st.size)) st.size = bestSize(pool.length);
    st.b = st.size ? draw({ pool, size: st.size, mode: st.mode }) : null;
  }

  // Which control has the cursor, so it can be found again after the HTML is replaced.
  const KEYS = ["data-bk", "data-bk-size", "data-bk-mode", "data-bk-time", "data-bk-pick"];
  function focusKey() {
    const el = document.activeElement;
    if (!el || !body.contains(el)) return null;
    for (const k of KEYS) if (el.hasAttribute(k)) return `[${k}="${CSS.escape(el.getAttribute(k))}"]`;
    return el.id ? `#${CSS.escape(el.id)}` : null;
  }

  function paint({ say = false } = {}) {
    if (!st) return;
    const key = focusKey();
    const had = root.contains(document.activeElement);
    const scroll = root.querySelector(".bk-tree")?.scrollLeft || 0;
    body.innerHTML = bracketView(ctx, st);
    st.fx = null; // the slide-in plays once, not on every redraw
    const tree = root.querySelector(".bk-tree");
    if (tree) {
      // Keep the sideways scroll spot, or start on the match being played.
      if (scroll) tree.scrollLeft = scroll;
      else tree.querySelector(".bk-now")?.scrollIntoView?.({ block: "nearest", inline: "center" });
    }
    if (!covered()) {
      const again = key && body.querySelector(key);
      if (again && !again.disabled) again.focus({ preventScroll: true });
      else if (had || !root.contains(document.activeElement)) root.focus({ preventScroll: true });
    }
    if (say) live.textContent = bracketSays(ctx, st);
    // The website only: a movie whose real poster hasn't been looked up yet. The page's own
    // draw does the looking up (app.js watchPosters), so ask for one.
    if (store.state.platform === "web" && body.querySelector(".poster:not(.img)[data-open]")) render();
  }

  function open(from) {
    if (st) return;
    cameFrom = from?.id ? `#${CSS.escape(from.id)}` : '[data-bk="open"]';
    ctx = getCtx();
    st = { stage: "setup", size: 0, mode: "best", time: "any", b: null, tree: false, fx: null };
    st.size = bestSize(poolFor(ctx, "any").length);
    redraw();
    root.hidden = false;
    root.scrollTop = 0;
    document.body.classList.add("bk-lock");
    try { if (!marked()) window.history.pushState({ [MARK]: true }, ""); } catch { /* Back works the old way */ }
    play("whoosh");
    paint();
    root.focus({ preventScroll: true });
  }

  //   viaBack  the Back button already stepped off the spare place
  //   then     run once the spare place is gone (a link inside the bracket)
  function close({ viaBack = false, then = null } = {}) {
    if (!st) return;
    clearTimeout(busy);
    busy = null;
    st = null;
    root.hidden = true;
    body.innerHTML = "";
    live.textContent = "";
    document.body.classList.remove("bk-lock");
    document.querySelector(cameFrom)?.focus?.({ preventScroll: true });
    if (!viaBack && marked()) {
      if (then) window.addEventListener("popstate", then, { once: true });
      try { window.history.back(); } catch { then?.(); }
    } else then?.();
  }

  function start() {
    if (!st.b) return;
    st.b = { ...st.b, picks: [] };
    Object.assign(st, { stage: "play", tree: false, fx: "in" });
    root.scrollTop = 0;
    play("whoosh");
    paint({ say: true });
  }

  // You picked a winner: it lights up, the other fades, then the next match slides in.
  function pick(id) {
    if (!st || st.stage !== "play" || busy) return;
    const next = choose(st.b, id);
    if (next === st.b) return;
    st.b = next;
    const done = Boolean(champion(next));
    for (const el of root.querySelectorAll("[data-bk-side]")) el.classList.add(el.dataset.bkSide === id ? "bk-won" : "bk-lost");
    play(done ? "chime" : "mark");
    const after = () => {
      busy = null;
      if (!st) return;
      Object.assign(st, { stage: done ? "done" : "play", fx: "in", tree: false });
      root.scrollTop = 0;
      paint({ say: true });
      if (done) popcorn({ y: window.innerHeight * 0.45, count: 48 });
    };
    if (motionOff()) after();
    else busy = setTimeout(after, WIN_SHOW);
  }

  function back() {
    if (!st?.b?.picks.length || busy) return;
    st.b = undo(st.b);
    Object.assign(st, { stage: "play", fx: "in" });
    play("click");
    paint({ say: true });
  }

  const actions = {
    close: () => close(),
    start,
    undo: back,
    redraw: () => { redraw(); play("click"); paint(); },
    tree: () => { st.tree = !st.tree; paint(); },
    rematch: () => { st.b = rematch(st.b); start(); },
    new: () => { clearTimeout(busy); busy = null; Object.assign(st, { stage: "setup", tree: false }); redraw(); root.scrollTop = 0; paint(); },
  };

  // ---- taps ----
  document.addEventListener("click", (ev) => {
    const opener = ev.target.closest?.('[data-bk="open"]');
    if (opener && !root.contains(opener)) open(opener);
  });
  root.addEventListener("click", (ev) => {
    if (!st) return;
    if (ev.target.closest("[data-bk-pass]")) return; // opens a movie on top: the page handles it
    ev.stopPropagation();
    const t = ev.target.closest("[data-bk],[data-bk-size],[data-bk-mode],[data-bk-time],[data-bk-pick]");
    if (!t || t.disabled) return;
    const d = t.dataset;
    if (d.bkPick) return pick(d.bkPick);
    if (d.bkSize) { st.size = Number(d.bkSize); redraw(); play("click"); return paint(); }
    if (d.bkMode) { st.mode = d.bkMode === "luck" ? "luck" : "best"; redraw(); play("click"); return paint(); }
    if (d.bkTime) { st.time = d.bkTime; redraw(); play("click"); return paint(); }
    if (d.bk === "go") {
      // A link out (Find movies to Mark): close first, then go, so Back isn't left pointing at the bracket.
      ev.preventDefault();
      const href = t.getAttribute("href");
      return close({ then: () => { window.location.hash = href; } });
    }
    actions[d.bk]?.();
  });

  // ---- keys: heard before the page's own shortcuts, which stay quiet while this is open ----
  window.addEventListener("keydown", (ev) => {
    if (!st || covered()) return;
    if (ev.key === "Tab") {
      const to = nextStop(tabStops(root), document.activeElement, ev.shiftKey);
      if (to) { ev.preventDefault(); to.focus(); }
      ev.stopImmediatePropagation();
      return;
    }
    ev.stopImmediatePropagation();
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const key = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
    if (key === "Escape") { ev.preventDefault(); if (st.tree && st.stage === "play") actions.tree(); else close(); return; }
    if (st.stage === "setup") return;
    if (key === "u" || key === "Backspace") { ev.preventDefault(); back(); return; }
    if (st.stage !== "play") return;
    if (key === "b") { ev.preventDefault(); actions.tree(); return; }
    if (st.tree) return; // arrows scroll the bracket while it's showing
    const m = nextMatch(st.b);
    if (key === "ArrowLeft") { ev.preventDefault(); pick(m.a); }
    if (key === "ArrowRight") { ev.preventDefault(); pick(m.b); }
  }, true);

  // ---- the Back button, and anything that changes the tab underneath ----
  window.addEventListener("popstate", () => { if (st && !marked() && !covered()) close({ viaBack: true }); });
  window.addEventListener("hashchange", () => { if (st) close({ viaBack: !marked() }); });

  // Saved data changed (a real poster arrived, a movie was Marked in another tab): draw again.
  store.subscribe(() => {
    if (!st) return;
    ctx = getCtx();
    if (!busy) paint();
  });
}
