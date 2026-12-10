// Rows of posters that scroll sideways, like a streaming site: no scrollbar, an arrow on each
// side (on computers, when you point at the row), and the arrow hides at either end.
// Phones swipe the row instead; the arrows never show there (see .rail-btn in components.css).
//
// If you do this: show the browser's own scrollbar under each row
// Then this happens: a grey bar under every row, which is what made the page look unfinished.
import { motionOff } from "./prefs.js";

// Scroll a row by most of its width, so the next set of posters slides in.
export function scrollRail(rowId, dir) {
  const row = document.getElementById(rowId);
  if (!row) return;
  row.scrollBy({ left: dir * row.clientWidth * 0.85, behavior: motionOff() ? "auto" : "smooth" });
}

// Marks a rail as at its start or end, so that arrow fades out.
function mark(row) {
  const rail = row.closest(".rail");
  if (!rail) return;
  const max = row.scrollWidth - row.clientWidth;
  rail.toggleAttribute("data-start", row.scrollLeft <= 4);
  rail.toggleAttribute("data-end", row.scrollLeft >= max - 4);
}

export function updateRails() {
  for (const row of document.querySelectorAll(".rail .row")) mark(row);
}

export function bindRails() {
  // Scroll events don't bubble, so listen in the capture phase to hear every row.
  document.addEventListener("scroll", (ev) => {
    if (ev.target instanceof Element && ev.target.matches(".rail .row")) mark(ev.target);
  }, { capture: true, passive: true });
  window.addEventListener("resize", updateRails, { passive: true });
}
