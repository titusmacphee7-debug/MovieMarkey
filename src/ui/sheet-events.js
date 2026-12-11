// The movie page's own small behaviours, kept apart from events.js:
//   links        a genre, the director or a cast name opens Search showing their movies
//   remove       asks once more before a rating or review is thrown away
//   review box   grows as you type, counts characters, says "Not saved yet",
//                and Ctrl+Enter (⌘+Enter on a Mac) saves
//   the tab      shows the movie's name while it's open
//   keyboard     the cursor moves into the movie when it opens, Tab stays inside it,
//                and closing puts the cursor back on the poster you opened it from
import { EMPTY_FILTERS } from "../logic/filter.js";

const FOCUSABLE = "a[href], button:not([disabled]), textarea, input, select";

// The review box is as tall as its text (up to 320px), so a long review isn't read
// through a four-line slot.
function fitBox(box) {
  if (!box) return;
  box.style.height = "auto";
  if (box.scrollHeight > box.clientHeight) box.style.height = `${Math.min(box.scrollHeight + 2, 320)}px`;
}

export function bindSheetEvents({ ui, render, getCtx, closeNow }) {
  const slot = document.querySelector("#sheet");
  if (!slot) return;

  // ---- links into Search, and the two-tap remove ----------------------------
  document.addEventListener("click", (ev) => {
    const t = ev.target.closest?.("[data-sheet]");
    if (!t) return;
    const d = t.dataset;
    if (d.sheet === "remove") { ui.removeAsk = d.id; render(); return; }
    if (d.sheet === "watch") { // "Where to watch": the list is on this page, so go to it
      const here = document.getElementById("watch-here");
      if (here) { ev.preventDefault(); here.scrollIntoView({ block: "center", behavior: "smooth" }); }
      return;
    }
    if (d.sheet === "person" || d.sheet === "genre") {
      // Close the movie and show Search with just this one filter on.
      ui.q = "";
      ui.filters = { ...EMPTY_FILTERS, ...(d.sheet === "person" ? { people: [d.v] } : { genres: [d.v] }) };
      closeNow();
      window.scrollTo(0, 0);
      if (ui.tab === "search") render(); else location.hash = "#search";
    }
  });

  // ---- the review box --------------------------------------------------------
  document.addEventListener("input", (ev) => {
    const box = ev.target;
    if (!box.dataset?.draft || !slot.contains(box)) return;
    fitBox(box);
    const count = document.getElementById("rv-count");
    if (count) { count.textContent = `${box.value.length} / 4000`; count.classList.toggle("near", box.value.length >= 3600); }
    const state = document.getElementById("rv-state");
    if (state) state.textContent = box.value !== (box.dataset.saved || "") ? "Not saved yet" : state.dataset.when || "";
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" && (ev.ctrlKey || ev.metaKey) && ev.target.dataset?.draft) {
      ev.preventDefault();
      document.getElementById("rv-save")?.click();
      return;
    }
    // Tab stays inside the open movie instead of wandering onto the page behind it.
    if (ev.key !== "Tab" || !ui.sheet) return;
    const panel = document.getElementById("movie-sheet");
    if (!panel) return;
    const stops = [...panel.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);
    if (!stops.length) return;
    const first = stops[0];
    const last = stops[stops.length - 1];
    const at = document.activeElement;
    if (!panel.contains(at) || at === panel) { ev.preventDefault(); (ev.shiftKey ? last : first).focus(); }
    else if (ev.shiftKey && at === first) { ev.preventDefault(); last.focus(); }
    else if (!ev.shiftKey && at === last) { ev.preventDefault(); first.focus(); }
  });

  // ---- after every draw of the movie ----------------------------------------
  let shown = null;  // the movie open at the last draw
  let cameFrom = null; // { id, n }: the nth poster of that movie on the page behind
  const afterDraw = () => {
    const id = ui.sheet || null;
    if (id !== shown) {
      ui.removeAsk = null;
      const panel = document.getElementById("movie-sheet");
      if (id && !shown) {
        // Remember the poster that opened it, by its place on the page (a redraw replaces
        // the element itself), then move the keyboard's cursor into the movie.
        const from = document.activeElement?.closest?.("#view [data-open]");
        cameFrom = from ? { id: from.dataset.open, n: [...document.querySelectorAll(`#view [data-open="${CSS.escape(from.dataset.open)}"]`)].indexOf(from) } : null;
      }
      if (id && panel) panel.focus({ preventScroll: true });
      if (!id && shown && cameFrom && !slot.firstElementChild) {
        document.querySelectorAll(`#view [data-open="${CSS.escape(cameFrom.id)}"]`)[cameFrom.n]?.focus({ preventScroll: true });
        cameFrom = null;
      }
      shown = id;
    }
    if (id) {
      fitBox(slot.querySelector("textarea[data-draft]"));
      // Every draw names the browser tab after the page you're on (app.js). With a movie
      // open, the movie's name goes on top; once it closes, the next draw puts the page's back.
      const m = getCtx().byId.get(id);
      const name = m ? `${m.title}${m.year ? ` (${m.year})` : ""} · MovieMarkey` : "";
      if (name && document.title !== name) document.title = name;
    }
  };
  try { new MutationObserver(afterDraw).observe(slot, { childList: true }); } catch { /* very old browser: skip the extras */ }
}
