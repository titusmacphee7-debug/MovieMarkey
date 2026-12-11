// The parts of the page every tab shares: the browser tab's title, the "you're offline"
// strip, Reload buttons, tapping the tab you're already on, the header that slides away
// on phones, and "Skip to content" for keyboards.
import { motionOff } from "./prefs.js";

const TAB_NAMES = { home: "Home", search: "Search", library: "Library", friends: "Friends", taste: "Taste" };

// What the browser tab says: "Search · MovieMarkey". With several tabs open, or in your
// history, you can tell which MovieMarkey page is which.
export function pageTitle(ui) {
  if (ui.signIn) return "Sign in · MovieMarkey";
  return TAB_NAMES[ui.tab] ? `${TAB_NAMES[ui.tab]} · MovieMarkey` : "MovieMarkey";
}

// Back to the top of the page. Smooth, unless animations are turned down.
export function toTop(smooth = false) {
  const el = document.documentElement;
  if (smooth && !motionOff() && typeof el.scrollTo === "function") el.scrollTo({ top: 0, behavior: "smooth" });
  else { el.scrollTop = 0; if (document.body) document.body.scrollTop = 0; }
}

// How far you scroll (px) before the header leaves or comes back, so a wobbling thumb
// doesn't make it flicker.
const NUDGE = 8;

export function bindChrome({ ui, toast }) {
  const $ = (s) => document.querySelector(s);

  // ---- offline ------------------------------------------------------------
  // The browser tells the page when the internet drops and when it's back.
  const showOffline = () => {
    const strip = $("#offline");
    if (!strip) return;
    strip.hidden = navigator.onLine !== false;
    if (!strip.hidden) document.body.classList.remove("top-away"); // keep the strip in view
  };
  window.addEventListener("offline", showOffline);
  window.addEventListener("online", () => { showOffline(); toast("Back online"); });
  showOffline();

  document.addEventListener("click", (ev) => {
    // Any button marked data-reload loads the page again (the error screens use it).
    if (ev.target.closest?.("[data-reload]")) { window.location.reload(); return; }
    // "Skip to content": the cursor jumps past the header into the page.
    if (ev.target.closest?.("[data-skip]")) {
      ev.preventDefault(); // the link's own #view would otherwise count as a tab change
      $("#view")?.focus();
      return;
    }
    // Tapping the tab you're already on (or the name, on Home) goes back to the top,
    // the way phone apps do. A real tab change is handled by the address changing.
    const link = ev.target.closest?.("nav.tabs [data-tab], .brand");
    if (link && !ui.signIn && (link.dataset.tab || "home") === ui.tab) toTop(true);
  });

  // ---- phones: the header makes room ---------------------------------------
  // Scroll down and the header slides away; scroll up a little and it's back.
  //
  // If you do this: take out the "panel open" and "offline" checks
  // Then this happens: scrolling inside an open movie can hide the header behind it, and
  // the offline strip (which lives in the header) slides away with it.
  let lastY = 0;
  window.addEventListener("scroll", () => {
    const y = Math.max(0, window.scrollY || 0);
    const body = document.body;
    if (body.classList.contains("no-scroll")) { lastY = y; return; }
    if (y < 80 || y < lastY - NUDGE || navigator.onLine === false) body.classList.remove("top-away");
    else if (y > lastY + NUDGE) body.classList.add("top-away");
    if (Math.abs(y - lastY) > NUDGE || y < 80) lastY = y;
  }, { passive: true });
}
