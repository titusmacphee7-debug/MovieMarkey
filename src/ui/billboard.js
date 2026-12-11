// Home's billboard: the big pick at the top moves through Markey's top 5 picks, a new one
// fading in every 8 seconds. ui/shelves.js draws it (billboard); this file decides WHEN it
// moves. The picks are the same ranking as before (logic/recommend.js): no AI here.
//
// It waits while you:
//   - point at it, use the keyboard on it, or hold a finger on it (so it never moves mid-tap)
//   - have a movie or Settings open on top, scroll it off the screen, or switch browser tabs
// and it starts counting from zero again afterwards, so you always get a full 8 seconds.
// With animations off (Settings, or the device's "reduce motion") it never moves by itself.
// The dots and a sideways swipe still work.
//
// If you do this: redraw the whole page each time the billboard moves
// Then this happens: no fade (brand new HTML can't fade in from the old one), and every
// row of posters loses its scroll arrows and hover for a blink.
// So a move only flips classes on what's already drawn, and saves the spot in ui.billboard
// so the next real redraw shows the same pick.
import { motionOff } from "./prefs.js";

export const BILLBOARD_PICKS = 5;
const EVERY = 8000; // how long each pick shows, in ms
const TICK = 500;   // how often the clock is checked

// Which pick to show when Home is drawn: the movie that was showing if it's still a top
// pick, otherwise the same spot (so after "Not interested" the next pick slides into place).
//   state  ui.billboard: { at, id }
//   ids    the movie ids on the billboard now, best first
export function billboardSpot(state, ids) {
  if (!ids.length) return 0;
  const i = ids.indexOf(state?.id);
  return i >= 0 ? i : Math.min(Math.max(0, state?.at || 0), ids.length - 1);
}

let ui = null;
let quiet = 0;    // ms the pick on screen has been showing with nobody touching it
let held = false; // a finger or the mouse button is down on the billboard

const board = () => document.querySelector(".billboard");
const inBoard = (el) => Boolean(el?.closest?.(".billboard"));
// Old browsers (and the test browser) don't know every selector: unknown counts as "no".
const matches = (el, sel) => { try { return el.matches(sel); } catch { return false; } };
const holds = (el, sel) => { try { return Boolean(el.querySelector(sel)); } catch { return false; } };
const canHover = () => { try { return window.matchMedia("(hover:hover)").matches; } catch { return false; } };

function waiting(bb) {
  if (held || motionOff() || document.hidden) return true;
  if (document.body.classList.contains("no-scroll")) return true; // a movie or Settings is open on top
  if (canHover() && matches(bb, ":hover")) return true;           // phones have no "pointing at"
  if (holds(bb, ":focus-visible")) return true;                   // the keyboard is on it
  const r = bb.getBoundingClientRect();
  return r.height > 0 && r.bottom < 140; // scrolled away, under the header
}

// Show pick number i (it wraps around: after the last comes the first).
export function showPick(i) {
  const bb = board();
  const slides = bb ? [...bb.querySelectorAll(".bb-slide")] : [];
  if (!slides.length || !Number.isFinite(i)) return;
  const at = ((Math.trunc(i) % slides.length) + slides.length) % slides.length;
  slides.forEach((s, k) => {
    s.classList.toggle("on", k === at);
    s.toggleAttribute("inert", k !== at); // the hidden picks can't be tabbed to or tapped
  });
  bb.querySelectorAll(".bb-dot").forEach((d, k) => {
    d.classList.toggle("on", k === at);
    if (k === at) d.setAttribute("aria-current", "true"); else d.removeAttribute("aria-current");
  });
  if (ui) ui.billboard = { at, id: slides[at].dataset.pick || null };
  quiet = 0;
}

function step(dir) {
  const slides = [...(board()?.querySelectorAll(".bb-slide") || [])];
  if (slides.length > 1) showPick(slides.findIndex((s) => s.classList.contains("on")) + dir);
}

function tick() {
  const bb = board();
  if (!bb || waiting(bb)) { quiet = 0; return; }
  quiet += TICK;
  if (quiet >= EVERY) step(1);
}

export function bindBillboard(screen) {
  ui = screen;
  setInterval(tick, TICK);
  // Holding down on it (mouse or finger) keeps it still until you let go.
  document.addEventListener("pointerdown", (ev) => { held = inBoard(ev.target); }, { passive: true });
  for (const type of ["pointerup", "pointercancel"]) document.addEventListener(type, () => { held = false; quiet = 0; }, { passive: true });
  // Phones: swipe sideways for the next or previous pick. Mostly-sideways only, so
  // scrolling down the page over the billboard never flips it.
  let from = null;
  document.addEventListener("touchstart", (ev) => {
    const t = ev.touches.length === 1 && inBoard(ev.target) ? ev.touches[0] : null;
    from = t ? { x: t.clientX, y: t.clientY } : null;
  }, { passive: true });
  document.addEventListener("touchend", (ev) => {
    const t = ev.changedTouches[0];
    if (!from || !t) return;
    const dx = t.clientX - from.x;
    const dy = t.clientY - from.y;
    from = null;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
  }, { passive: true });
}
