// Tier list maker: every tap, key and drag on the #tiers page.
//   Tap a poster      picks it (the bar at the bottom shows). Tap a row's letter, or a
//                     letter on the bar, and the movie goes there.
//   Keys (computer)   with a movie picked: S A B C D send it to a row, ← → move it along
//                     the row, ↑ ↓ move it a row up or down, Backspace takes it off,
//                     Esc lets go. Z undoes your last change.
//   Drag              mouse: just drag. Finger: press and hold a poster, then drag.
// The rules are in logic/tiers.js; the screen in ui/views/tiers.js.
//
// Dragging is built on "pointer" events (one kind of event for mouse, finger and pen)
// instead of the browser's own drag-and-drop.
// If you do this: use the browser's built-in drag and drop (draggable="true")
// Then this happens: it works with a mouse, but phones don't fire those events at all,
// so nobody could drag on a phone.
import { play } from "./sound.js";
import { isTyping } from "./shortcuts.js";
import { panelOpen } from "./closing.js";
import { MAX_MOVIES, MAX_LISTS, isTier, place, nudge, shiftTier, whereIs, countRanked, clearTiers, autoFill, asText,
  dropIndex, newList, addList, removeList, selectList, renameList, freeTitle, canAddList } from "../logic/tiers.js";
import { getTiers, setTiers, setList, reloadTiers, tl, TIERS_KEY, PAGE } from "./tiers-state.js";
import { tierBoard, poolNow } from "./views/tiers.js";
import { showPicture, pictureOpen } from "./tiers-picture.js";

const HOLD = 260;      // ms a finger must rest on a poster before it lifts
const SLOP_MOUSE = 6;  // px the mouse must move before a click becomes a drag
const SLOP_TOUCH = 10; // px a finger may wobble while holding
const EDGE = 90;       // px from the top or bottom of the screen where dragging scrolls the page

export function bindTiers({ ui, render, toast, getCtx }) {
  const onPage = () => ui.tab === "tiers" && !ui.signIn;
  const board = () => tierBoard(getCtx());
  const tileEl = (id) => [...document.querySelectorAll("#tiers-root .tl-tile")].find((t) => t.dataset.tlId === id) || null;
  let quietUntil = 0; // right after a drag, the browser sends one more "click": ignore it

  // Redraw, then put the keyboard's focus back on the picked poster (a redraw replaces
  // the HTML, so the poster that had focus is gone).
  const redraw = (focus = true) => {
    render();
    if (focus) requestAnimationFrame(() => { if (tl.sel) tileEl(tl.sel)?.querySelector(".poster")?.focus({ preventScroll: true }); });
  };

  // Save a changed list, keeping the old one for Undo. False when nothing changed.
  const commit = (b, next, word) => {
    if (next === b.list) return false;
    tl.undo = b.list;
    tl.lastWord = word;
    tl.confirm = "";
    setList(next);
    return true;
  };

  // Put a movie in a row (or take it off with tier null).
  const move = (id, tier, index) => {
    const b = board();
    const x = b.byId.get(id);
    if (!x) return false;
    if (tier !== null && !whereIs(b.list, id) && countRanked(b.list) >= MAX_MOVIES) {
      toast(`This list is full (${MAX_MOVIES} movies). Take one off first.`);
      return false;
    }
    const word = tier === null ? `${x.movie.title} is back in Not ranked yet` : `${x.movie.title} is in row ${tier}`;
    if (!commit(b, place(b.list, id, tier, index), word)) return false;
    play("click");
    return true;
  };

  // The bar and the keys: send the picked movie to a row. Coming from "Not ranked yet",
  // the next unranked movie gets picked, so you can rank a pile with S, A, A, B...
  const sendPicked = (tier) => {
    if (!tl.sel) { toast("Pick a movie first: tap its poster"); return; }
    const b = board();
    const wasRanked = Boolean(whereIs(b.list, tl.sel));
    const pool = wasRanked ? [] : poolNow(b).map((x) => x.movie.id);
    const at = pool.indexOf(tl.sel);
    if (!move(tl.sel, tier)) { redraw(); return; }
    if (!wasRanked) tl.sel = at >= 0 ? pool[at + 1] || pool[at - 1] || null : null;
    redraw();
  };

  const changePicked = (fn, word) => {
    if (!tl.sel) return;
    const b = board();
    const x = b.byId.get(tl.sel);
    if (x && commit(b, fn(b.list, tl.sel), word(x.movie.title, b))) play("click");
    redraw();
  };

  const undo = () => {
    if (!tl.undo) return;
    const back = tl.undo;
    tl.undo = null;
    tl.lastWord = "Undone";
    tl.confirm = "";
    setList(back);
    play("click");
    toast("Undone");
    redraw();
  };

  const ACTIONS = {
    deselect: () => { tl.sel = null; redraw(false); },
    left: () => changePicked((l, id) => nudge(l, id, -1), (t) => `${t} moved one spot left`),
    right: () => changePicked((l, id) => nudge(l, id, 1), (t) => `${t} moved one spot right`),
    unrank: () => {
      if (!tl.sel) return;
      move(tl.sel, null);
      redraw();
    },
    undo,
    "show-more": () => { tl.shown += PAGE; redraw(false); },
    unfilter: () => { tl.q = ""; tl.genre = ""; tl.shown = PAGE; redraw(false); },
    fill: () => {
      const b = board();
      const { list, added } = autoFill(b.list, b.watched);
      if (commit(b, list, `${added} movies sorted by your stars`)) {
        play("mark");
        toast(`${added} movie${added === 1 ? "" : "s"} sorted by your stars`);
      } else toast("Nothing left to fill: rate more movies first");
      redraw(false);
    },
    clear: () => { tl.confirm = "clear"; redraw(false); },
    delete: () => { tl.confirm = "delete"; redraw(false); },
    "confirm-no": () => { tl.confirm = ""; redraw(false); },
    "clear-yes": () => {
      const b = board();
      commit(b, clearTiers(b.list), "The rows are empty");
      tl.sel = null;
      tl.confirm = "";
      toast("Rows emptied. Undo brings them back.");
      redraw(false);
    },
    "delete-yes": () => {
      const b = board();
      setTiers(removeList(getTiers(), b.list.id));
      Object.assign(tl, { sel: null, confirm: "", undo: null, lastWord: "List deleted" });
      toast("List deleted");
      redraw(false);
    },
    new: () => {
      const save = getTiers();
      if (!canAddList(save)) { toast(`You can keep ${MAX_LISTS} lists. Delete one to start another.`); return; }
      // The blank first list isn't saved until it's changed: save it now so it isn't lost.
      const b = board();
      let next = save.lists.some((l) => l.id === b.list.id) ? save : addList(save, b.list);
      if (!canAddList(next)) { toast(`You can keep ${MAX_LISTS} lists. Delete one to start another.`); return; }
      next = addList(next, newList(freeTitle(next, "New tier list")));
      setTiers(next);
      Object.assign(tl, { sel: null, confirm: "", undo: null, q: "", genre: "", shown: PAGE, lastWord: "New list started" });
      render();
      // Straight into naming it.
      requestAnimationFrame(() => { const t = document.getElementById("tl-title"); if (t) { t.focus(); t.select(); } });
    },
    copy: async () => {
      const b = board();
      const text = asText(b.list, (id) => b.byId.get(id)?.movie.title || "");
      try { await navigator.clipboard.writeText(text); toast("Copied. Paste it anywhere."); }
      catch { toast("Couldn't copy here. Save it as a picture instead."); }
    },
    picture: () => {
      const b = board();
      if (!countRanked(b.list)) { toast("Rank a movie first"); return; }
      showPicture({ list: b.list, movieOf: (id) => b.byId.get(id)?.movie || null, toast });
    },
  };

  // ---- taps ------------------------------------------------------------------------
  // A poster here is the same button as everywhere else, and ui/events.js opens a movie
  // when one is tapped. This listener runs first ("capture": on the way down to the
  // button, before the usual listeners) and stops the tap there, so it picks instead.
  document.addEventListener("click", (ev) => {
    if (!onPage()) return;
    const t = ev.target instanceof Element ? ev.target.closest("#tiers-root .tl-tile") : null;
    if (!t) return;
    ev.preventDefault();
    ev.stopPropagation();
    if (Date.now() < quietUntil) return;
    const id = t.dataset.tlId;
    tl.sel = tl.sel === id ? null : id;
    tl.confirm = "";
    play("click");
    redraw();
  }, true);

  document.addEventListener("click", (ev) => {
    if (!onPage() || !(ev.target instanceof Element) || Date.now() < quietUntil) return;
    const to = ev.target.closest("#tiers-root [data-tl-to]");
    if (to) {
      if (!tl.sel && to.classList.contains("tl-label")) { toast("Tap a poster first, then tap a row"); return; }
      sendPicked(to.dataset.tlTo);
      return;
    }
    const b = ev.target.closest("#tiers-root [data-tl]");
    if (b && !b.disabled) ACTIONS[b.dataset.tl]?.();
  });

  // ---- typing and menus ---------------------------------------------------------------
  document.addEventListener("input", (ev) => {
    if (!onPage()) return;
    if (ev.target.id === "tl-q") { tl.q = ev.target.value; tl.shown = PAGE; render(); return; }
    // Renaming saves as you type, but doesn't redraw: a redraw would put the cleaned-up
    // name back in the box while you're still typing (and eat a space you just typed).
    if (ev.target.id === "tl-title") setList(renameList(board().list, ev.target.value));
  });
  document.addEventListener("change", (ev) => {
    if (!onPage()) return;
    const id = ev.target.id;
    if (id === "tl-genre") { tl.genre = ev.target.value; tl.shown = PAGE; render(); }
    else if (id === "tl-sort") { tl.sort = ev.target.value; tl.shown = PAGE; render(); }
    else if (id === "tl-title") render(); // done typing: tidy the name everywhere
    else if (id === "tl-list") {
      setTiers(selectList(getTiers(), ev.target.value));
      Object.assign(tl, { sel: null, confirm: "", undo: null, shown: PAGE });
      render();
    }
  });

  // ---- keys ------------------------------------------------------------------------
  document.addEventListener("keydown", (ev) => {
    if (!onPage() || pictureOpen()) return;
    if (ev.target?.id === "tl-title" && ev.key === "Enter") { ev.target.blur(); return; }
    if (drag?.started && ev.key === "Escape") { ev.stopPropagation(); endDrag(); return; }
    if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.isComposing || isTyping(ev.target) || panelOpen(ui)) return;
    const key = String(ev.key || "");
    const low = key.toLowerCase();
    const eat = () => { ev.preventDefault(); ev.stopPropagation(); };
    if (low === "z") { if (tl.undo) { eat(); undo(); } return; }
    if (isTier(key.toUpperCase())) { eat(); if (!ev.repeat) sendPicked(key.toUpperCase()); return; }
    if (!tl.sel) return;
    if (key === "Escape") { eat(); ACTIONS.deselect(); }
    else if (key === "ArrowLeft") { eat(); ACTIONS.left(); }
    else if (key === "ArrowRight") { eat(); ACTIONS.right(); }
    else if (key === "ArrowUp") { eat(); changePicked((l, id) => shiftTier(l, id, -1), (t) => `${t} moved up a row`); }
    else if (key === "ArrowDown") { eat(); changePicked((l, id) => shiftTier(l, id, 1), (t) => `${t} moved down a row`); }
    else if (key === "Backspace" || key === "Delete") { eat(); ACTIONS.unrank(); }
  }, true);

  // ---- dragging ----------------------------------------------------------------------
  let drag = null; // { id, pid, x0, y0, x, y, touch, started, timer, ghost, dx, dy, zone, index, raf }
  let marker = null;

  const clearMarks = () => {
    marker?.remove();
    for (const el of document.querySelectorAll(".tl-over")) el.classList.remove("tl-over");
  };

  function endDrag() {
    if (!drag) return;
    clearTimeout(drag.timer);
    cancelAnimationFrame(drag.raf);
    drag.ghost?.remove();
    clearMarks();
    for (const el of document.querySelectorAll(".tl-lifted")) el.classList.remove("tl-lifted");
    document.body.classList.remove("tl-dragging");
    if (drag.started) quietUntil = Date.now() + 350;
    drag = null;
  }

  function startDrag() {
    const src = drag && tileEl(drag.id);
    if (!src) { endDrag(); return; }
    const r = src.getBoundingClientRect();
    const ghost = src.cloneNode(true);
    ghost.className = "tl-tile tl-ghost";
    ghost.removeAttribute("data-tl-id");
    ghost.setAttribute("aria-hidden", "true");
    ghost.style.width = `${r.width}px`;
    ghost.style.height = `${r.height}px`;
    document.body.appendChild(ghost);
    Object.assign(drag, { started: true, ghost, dx: drag.x0 - r.left, dy: drag.y0 - r.top, zone: undefined, index: 0 });
    document.body.classList.add("tl-dragging");
    if (drag.touch) { try { navigator.vibrate?.(12); } catch { /* no buzz here */ } }
    play("click");
    follow();
    const tick = () => {
      if (!drag?.started) return;
      // Near the top or bottom edge: scroll the page, faster the closer you get.
      const h = window.innerHeight;
      const by = drag.y < EDGE ? -(EDGE - drag.y) / 5 : drag.y > h - EDGE ? (drag.y - (h - EDGE)) / 5 : 0;
      if (by) { window.scrollBy(0, by); aim(); }
      drag.raf = requestAnimationFrame(tick);
    };
    drag.raf = requestAnimationFrame(tick);
  }

  const follow = () => {
    drag.ghost.style.transform = `translate(${drag.x - drag.dx}px,${drag.y - drag.dy}px) rotate(3deg) scale(1.06)`;
    aim();
  };

  // Work out where the poster would land, and show it: the row lights up and a gold line
  // sits where the poster will go.
  function aim() {
    tileEl(drag.id)?.classList.add("tl-lifted"); // a redraw mid-drag would have dropped the class
    const under = document.elementFromPoint(drag.x, drag.y);
    const zoneEl = under?.closest?.("#tiers-root [data-tl-zone]") || null;
    for (const el of document.querySelectorAll(".tl-over")) if (el !== zoneEl) el.classList.remove("tl-over");
    if (!zoneEl) { marker?.remove(); drag.zone = undefined; return; }
    zoneEl.classList.add("tl-over");
    drag.zone = zoneEl.dataset.tlZone;
    if (!drag.zone) { marker?.remove(); return; } // "Not ranked yet" has no order to pick a spot in
    const box = zoneEl.querySelector("[data-tl-tiles]");
    const tiles = [...box.querySelectorAll(".tl-tile")].filter((t) => t.dataset.tlId !== drag.id);
    drag.index = dropIndex(tiles.map((t) => t.getBoundingClientRect()), drag.x, drag.y);
    marker ||= Object.assign(document.createElement("i"), { className: "tl-mark" });
    const before = tiles[drag.index] || null;
    if (marker.parentNode !== box || marker.nextElementSibling !== before) box.insertBefore(marker, before);
  }

  document.addEventListener("pointerdown", (ev) => {
    if (!onPage() || drag || (ev.pointerType === "mouse" && ev.button !== 0)) return;
    const t = ev.target instanceof Element ? ev.target.closest("#tiers-root .tl-tile") : null;
    if (!t) return;
    const touch = ev.pointerType !== "mouse";
    drag = { id: t.dataset.tlId, pid: ev.pointerId, x0: ev.clientX, y0: ev.clientY, x: ev.clientX, y: ev.clientY, touch, started: false, timer: null };
    // A finger that moves straight away is scrolling the page. Only one that rests first
    // picks the poster up.
    if (touch) drag.timer = setTimeout(() => { if (drag && !drag.started) startDrag(); }, HOLD);
  });
  document.addEventListener("pointermove", (ev) => {
    if (!drag || ev.pointerId !== drag.pid) return;
    drag.x = ev.clientX;
    drag.y = ev.clientY;
    if (!drag.started) {
      const far = Math.hypot(drag.x - drag.x0, drag.y - drag.y0);
      if (drag.touch) { if (far > SLOP_TOUCH) endDrag(); return; }
      if (far < SLOP_MOUSE) return;
      startDrag();
      if (!drag) return;
    }
    ev.preventDefault();
    follow();
  });
  document.addEventListener("pointerup", (ev) => {
    if (!drag || ev.pointerId !== drag.pid) return;
    if (!drag.started) { endDrag(); return; } // a plain tap: the click listener picks it
    const { id, zone, index } = drag;
    endDrag();
    if (zone === undefined) { redraw(false); return; } // let go outside every row: nothing moves
    if (move(id, zone || null, index) && tl.sel && tl.sel !== id) tl.sel = null;
    redraw(false);
  });
  document.addEventListener("pointercancel", (ev) => { if (drag && ev.pointerId === drag.pid) endDrag(); });
  // While a poster is lifted, a moving finger must drag it and not scroll the page.
  // ("passive: false" is what lets this listener say no to the scroll.)
  document.addEventListener("touchmove", (ev) => { if (drag?.started && ev.cancelable) ev.preventDefault(); }, { passive: false });
  // The browser's own picture-dragging and the press-and-hold menu would both get in the way.
  document.addEventListener("dragstart", (ev) => { if (onPage() && ev.target instanceof Element && ev.target.closest("#tiers-root .tl-tile")) ev.preventDefault(); });
  document.addEventListener("contextmenu", (ev) => { if (drag?.touch) ev.preventDefault(); });

  // Leaving the page mid-drag, or with a question open.
  window.addEventListener("hashchange", () => { endDrag(); tl.confirm = ""; });
  // Another MovieMarkey tab changed a list.
  window.addEventListener("storage", (ev) => {
    if (ev.key !== TIERS_KEY) return;
    reloadTiers();
    tl.undo = null;
    if (onPage()) render();
  });
}
