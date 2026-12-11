// The Search tab's own taps and keys (the older ones live in ui/events.js):
//   ✕ in the search box       empties it and keeps the cursor there
//   Esc in the search box     empties it; Esc again (already empty) leaves the box
//   Enter in the search box   on a phone, puts the keyboard away so you can see the results
//   Enter in the name box     (Filters) picks the closest name to what you typed
//   "Under 2 hours" and "Hidden gems" chips
import { isPhone } from "./dom.js";
import { play } from "./sound.js";
import { peopleIndex, closestPerson, EXTRAS } from "../logic/filter.js";

export function bindSearchEvents({ ui, render, getCtx }) {
  // Emptying the box is done the way typing does it: change the box, then say "input".
  // The typing code in events.js and recent-searches.js hears that and does the rest.
  //
  // If you do this: only set ui.q = "" and redraw
  // Then this happens: Recent searches still thinks you're in the middle of typing the
  // old search, and the next thing you type replaces it in the list.
  const emptyBox = (box) => {
    box.value = "";
    box.dispatchEvent(new Event("input", { bubbles: true }));
    box.focus();
  };

  document.addEventListener("click", (ev) => {
    const t = ev.target.closest("[data-s]");
    if (!t) return;
    if (t.dataset.s === "q-clear") {
      const box = document.getElementById("q");
      if (box) emptyBox(box);
      play("click");
    }
    if (t.dataset.s === "extra" && Object.hasOwn(EXTRAS, t.dataset.v)) {
      const now = ui.filters.extras || [];
      const v = t.dataset.v;
      ui.filters = { ...ui.filters, extras: now.includes(v) ? now.filter((x) => x !== v) : [...now, v] };
      play("click");
      render();
    }
  });

  document.addEventListener("keydown", (ev) => {
    const t = ev.target;
    if (t.id === "q") {
      if (ev.key === "Escape") { if (t.value) emptyBox(t); else t.blur(); }
      if (ev.key === "Enter" && isPhone()) t.blur();
    }
    // If you do this: only accept a name typed out in full (it used to)
    // Then this happens: "brad pit" + Enter does nothing, and it looks like the box is broken.
    if (t.id === "person-input" && ev.key === "Enter") {
      const hit = closestPerson(peopleIndex(getCtx().movies), t.value);
      if (!hit) return;
      ev.preventDefault();
      if (!ui.filters.people.includes(hit.name)) ui.filters = { ...ui.filters, people: [...ui.filters.people, hit.name] };
      t.value = "";
      render();
    }
  });
}
