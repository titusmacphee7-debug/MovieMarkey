// Where your tier lists are kept: THIS browser only (like the sound settings in prefs.js
// and recent searches). They are never sent to the database, so they don't follow you to
// another device and nobody else can see them. Signing out, "Delete my data" and deleting
// your account all forget them (ui/settings-events.js calls forgetTiers).
//
// If you do this: save tier lists to your account instead
// Then this happens: they become stored data about you, and the Privacy Policy and "What we
// store" would both be wrong until they list it. (It would also need a database change.)
import { cleanSave, emptySave, currentList, putList, addList, newList } from "../logic/tiers.js";

export const TIERS_KEY = "moviemarkey:tiers";

let save = emptySave();
try { save = cleanSave(JSON.parse(localStorage.getItem(TIERS_KEY) || "null")); } catch { /* storage blocked: start fresh */ }

function write() {
  try {
    if (save.lists.length) localStorage.setItem(TIERS_KEY, JSON.stringify(save));
    else localStorage.removeItem(TIERS_KEY);
  } catch { /* not saved: the list still works until the page closes */ }
}

export const getTiers = () => save;
export function setTiers(next) { save = next; write(); }

// The list on screen, and a way to swap it for a changed copy. Before you've made any
// list there is a blank one to look at; it's only saved once you change something.
let blank = null;
export const getList = () => currentList(save) || (blank ||= newList());
export function setList(list) {
  const known = save.lists.some((l) => l.id === list.id);
  setTiers(known ? putList(save, list) : addList(save, list));
  if (!known) blank = null;
}

// Another MovieMarkey tab changed a list: take its copy, so two tabs can't disagree.
export function reloadTiers() {
  try { save = cleanSave(JSON.parse(localStorage.getItem(TIERS_KEY) || "null")); } catch { /* keep what we have */ }
}

// Everything about the Tier list screen that isn't saved: what's selected, the find box...
// It lives here and not in app.js's `ui` so this feature stays in its own files.
const fresh = () => ({
  sel: null,          // the movie id you tapped: the bar at the bottom moves it
  q: "",              // "Not ranked yet": the find box
  genre: "",          // ... its genre menu
  sort: "stars",      // ... its order
  shown: 60,          // ... how many posters are drawn ("Show more" adds 60)
  confirm: "",        // "clear" or "delete": the "Are you sure?" line showing
  undo: null,         // the list as it was before your last change (one step back)
  lastWord: "",       // what the last change was, read out to screen readers
});
export const tl = fresh();
export const PAGE = 60;

export function forgetTiers() {
  save = emptySave();
  blank = null;
  Object.assign(tl, fresh());
  write();
}
