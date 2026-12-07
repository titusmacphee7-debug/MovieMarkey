// Settings kept on THIS device only: sound and motion. (Exclude lists and privacy are
// saved to your account instead, in your record's `settings`.)
const KEY = "moviemarkey:device";
const DEFAULTS = { volume: 0.35, muted: false, reduceMotion: false };

let prefs = { ...DEFAULTS };
try {
  const saved = JSON.parse(localStorage.getItem(KEY) || "null");
  if (saved && typeof saved === "object") {
    prefs = {
      volume: typeof saved.volume === "number" && saved.volume >= 0 && saved.volume <= 1 ? saved.volume : DEFAULTS.volume,
      muted: saved.muted === true,
      reduceMotion: saved.reduceMotion === true,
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
