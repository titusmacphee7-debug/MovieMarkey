// Settings kept on THIS device only: sound, motion, the theme (the look you picked), the tab
// MovieMarkey opens on, poster previews, the billboard, keyboard shortcuts and how you sort
// your Library. (Exclude lists and privacy are saved to your account instead, in your
// record's `settings`.)
//
// If you do this: add a new setting to DEFAULTS but not to the cleaning below
// Then this happens: it works until you reload, then quietly goes back to its default,
// because only cleaned values are read back from storage.
import { cleanTheme, themeById, DEFAULT_THEME } from "../logic/themes.js";

const KEY = "moviemarkey:device";
export const START_TABS = [["home", "Home"], ["search", "Search"], ["library", "Library"], ["friends", "Friends"], ["taste", "Taste"]];
const DEFAULTS = {
  volume: 0.35, muted: false, reduceMotion: false, theme: DEFAULT_THEME,
  startTab: "home",       // the tab MovieMarkey opens on when the link has no #tab in it
  hoverPreview: true,     // pointing at a poster on a computer grows it into a preview card
  billboardAuto: true,    // the big billboard on Home moves to the next pick by itself
  shortcuts: true,        // the keyboard shortcuts (/ , M and 1 to 5)
  rememberSort: true,     // the Library keeps the order you picked after a reload
  sorts: {},              // that order, per list ({ watched: "rating" }); only kept while rememberSort is on
};
const on = (v, d) => (typeof v === "boolean" ? v : d);
const cleanSorts = (v) => {
  const out = {};
  if (v && typeof v === "object") for (const k of ["watched", "want"]) if (typeof v[k] === "string" && v[k].length < 20) out[k] = v[k];
  return out;
};

let prefs = { ...DEFAULTS };
try {
  const saved = JSON.parse(localStorage.getItem(KEY) || "null");
  if (saved && typeof saved === "object") {
    prefs = {
      volume: typeof saved.volume === "number" && saved.volume >= 0 && saved.volume <= 1 ? saved.volume : DEFAULTS.volume,
      muted: saved.muted === true,
      reduceMotion: saved.reduceMotion === true,
      theme: cleanTheme(saved.theme),
      startTab: START_TABS.some(([k]) => k === saved.startTab) ? saved.startTab : DEFAULTS.startTab,
      hoverPreview: on(saved.hoverPreview, DEFAULTS.hoverPreview),
      billboardAuto: on(saved.billboardAuto, DEFAULTS.billboardAuto),
      shortcuts: on(saved.shortcuts, DEFAULTS.shortcuts),
      rememberSort: on(saved.rememberSort, DEFAULTS.rememberSort),
      sorts: saved.rememberSort === false ? {} : cleanSorts(saved.sorts),
    };
  }
} catch { /* storage blocked: defaults */ }

export const getPrefs = () => prefs;

export function setPrefs(patch) {
  prefs = { ...prefs, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* not saved, still applied */ }
  applyMotion();
}

// Animations are off if you chose so here, or if your device asks for less motion.
export function motionOff() {
  if (prefs.reduceMotion) return true;
  try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; }
}

export function applyMotion() {
  document.documentElement.classList.toggle("calm", motionOff());
}

// The theme: puts the chosen look's name on the page (styles/themes.css does the rest) and
// tints the phone's status bar to match the header. The classic look removes the name
// instead, so the page is exactly as it was before themes existed.
// (src/index.html does the same thing in one line before the page first draws, so a saved
// theme never flashes the classic colours first.)
let fadeTimer = 0;
export function applyTheme({ fade = false } = {}) {
  const root = document.documentElement;
  const theme = themeById(prefs.theme);
  if (fade && !motionOff()) {
    root.classList.add("skin-fade");
    clearTimeout(fadeTimer);
    fadeTimer = setTimeout(() => root.classList.remove("skin-fade"), 450);
  }
  if (theme.id === DEFAULT_THEME) root.removeAttribute("data-skin");
  else root.setAttribute("data-skin", theme.id);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme.bar);
}

export function setTheme(id) {
  setPrefs({ theme: cleanTheme(id) });
  applyTheme({ fade: true });
}
