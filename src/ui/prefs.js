// Settings kept on THIS device only: sound, motion and the theme (the look you picked). (Exclude lists and privacy are
// saved to your account instead, in your record's `settings`.)
import { cleanTheme, themeById, DEFAULT_THEME } from "../logic/themes.js";

const KEY = "moviemarkey:device";
const DEFAULTS = { volume: 0.35, muted: false, reduceMotion: false, theme: DEFAULT_THEME };

let prefs = { ...DEFAULTS };
try {
  const saved = JSON.parse(localStorage.getItem(KEY) || "null");
  if (saved && typeof saved === "object") {
    prefs = {
      volume: typeof saved.volume === "number" && saved.volume >= 0 && saved.volume <= 1 ? saved.volume : DEFAULTS.volume,
      muted: saved.muted === true,
      reduceMotion: saved.reduceMotion === true,
      theme: cleanTheme(saved.theme),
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
