// Where "Guess the movie" keeps your guesses and streak: THIS browser only (like the sound
// settings in prefs.js and recent searches). Never sent to the database.
//
// If you do this: save the streak to your account instead
// Then this happens: it becomes stored data about you, and the Privacy Policy and "What we
// store" would both be wrong until they list it. (It would also need a database change.)
import { cleanSave, emptySave } from "../logic/daily-game.js";

export const GAME_KEY = "moviemarkey:daily-game";

let save = emptySave();
try { save = cleanSave(JSON.parse(localStorage.getItem(GAME_KEY) || "null")); } catch { /* storage blocked: start fresh */ }

export const getGame = () => save;

export function setGame(next) {
  save = next;
  try { localStorage.setItem(GAME_KEY, JSON.stringify(save)); } catch { /* not saved: the game still works until the page closes */ }
}

// Another MovieMarkey tab played a turn: take its copy, so two tabs can't disagree.
export function reloadGame() {
  try { save = cleanSave(JSON.parse(localStorage.getItem(GAME_KEY) || "null")); } catch { /* keep what we have */ }
}
