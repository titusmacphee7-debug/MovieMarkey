// Every tap and key of "Guess the movie" (views/game.js). Its buttons carry data-game="..."
// and data-game-pick, which ui/events.js doesn't look for, so the two files never both act
// on one click. The rules are logic/daily-game.js; the save is ui/game-save.js.
//   ui.game   { q: what's typed, pick: the movie chosen from the list, at: which list row
//               is lit, fresh: a turn was just played (animate it once), shareText: shown
//               when the browser wouldn't copy }
import { isPhone, posterUrl } from "./dom.js";
import { play } from "./sound.js";
import { popcorn } from "./confetti.js";
import { SKIP, playTurn, shareText, dayNumber, msToNext, clock, gameStats } from "../logic/daily-game.js";
import { getGame, setGame, reloadGame, GAME_KEY } from "./game-save.js";
import { todayGame, suggestionsHtml } from "./views/game.js";

export function bindGame({ store, ui, render, toast, getCtx }) {
  const $ = (s) => document.querySelector(s);
  const onGame = () => ui.tab === "game" && !ui.signIn;
  const g = () => (ui.game ||= { q: "", pick: null, at: 0, fresh: false, shareText: "" });

  // The list under the box, redrawn by itself while you type.
  //
  // If you do this: redraw the whole page on every letter
  // Then this happens: the blurred poster and every clue are rebuilt on each key, which
  // flickers and is slow on a phone.
  const drawList = () => {
    const box = $("#game-q");
    const list = $("#game-sug");
    if (!box || !list) return;
    const html = suggestionsHtml(getCtx(), todayGame(getCtx()), g().q, g().at);
    list.innerHTML = html;
    list.hidden = !html;
    box.setAttribute("aria-expanded", String(Boolean(html)));
    if (html && !html.includes("gm-none")) box.setAttribute("aria-activedescendant", `gm-opt-${g().at}`);
    else box.removeAttribute("aria-activedescendant");
    list.querySelector(".gm-opt.gm-on")?.scrollIntoView?.({ block: "nearest" });
  };

  // Choosing a movie from the list. It isn't a guess yet: Guess (or Enter) locks it in.
  //
  // If you do this: count the tap on the list as the guess
  // Then this happens: one slip of the thumb on a phone burns one of your six guesses.
  const choose = (id) => {
    if (!getCtx().byId.has(id)) return;
    Object.assign(g(), { pick: id, at: 0 });
    play("click");
    render();
  };

  const turn = (guessId) => {
    const ctx = getCtx();
    const game = todayGame(ctx);
    if (!game.answer || game.over) return;
    const next = playTurn(getGame(), game.day, guessId, game.answer.id);
    if (next === getGame()) { toast("You already guessed that one"); return; }
    setGame(next);
    Object.assign(g(), { q: "", pick: null, at: 0, fresh: true, shareText: "" });
    const after = todayGame(ctx);
    if (after.won) {
      popcorn({ count: 60 });
      play("chime");
      const streak = gameStats(next, game.day).streak;
      toast(streak > 1 ? `Got it. That's ${streak} days in a row.` : "Got it!");
    } else if (after.lost) {
      play("whoosh");
    } else {
      play("click");
      toast(guessId === SKIP ? "Skipped. Here's the next clue." : "Not that one. Here's another clue.");
    }
    render();
    // The "just played" animation runs in the draw that follows, once. (render() draws on
    // the next frame; this runs right after it in that same frame.)
    requestAnimationFrame(() => {
      g().fresh = false;
      // On a computer the cursor goes back in the box for the next guess. Not on a phone:
      // the keyboard would jump up over the clue that just opened.
      if (!after.over && !isPhone()) $("#game-q")?.focus({ preventScroll: true });
      if (after.over) document.querySelector(".gm-end")?.scrollIntoView?.({ block: "nearest" });
    });
  };

  const share = async () => {
    const ctx = getCtx();
    const game = todayGame(ctx);
    if (!game.over) return;
    const text = shareText({
      day: game.day, guesses: game.guesses, answer: game.answer, byId: ctx.byId, won: game.won,
      streak: gameStats(getGame(), game.day).streak,
      // The website's own address (share.js isn't imported here: it would pull the website's
      // server addresses into the v1 page, which a test forbids).
      link: store.state.platform === "web" ? `${location.origin}${location.pathname}#game` : "",
    });
    // Phones: the share sheet (Messages and so on). Computers: copied, ready to paste.
    if (isPhone() && typeof navigator.share === "function") {
      try { await navigator.share({ text }); return; } catch (e) { if (e?.name === "AbortError") return; }
    }
    try {
      await navigator.clipboard.writeText(text);
      toast("Copied. Paste it to a friend.");
    } catch {
      g().shareText = text;
      render();
    }
  };

  document.addEventListener("input", (ev) => {
    if (ev.target.id !== "game-q") return;
    const had = g().pick;
    Object.assign(g(), { q: ev.target.value, pick: null, at: 0 });
    // Typing over a chosen movie un-chooses it: the Guess button and the hint must follow.
    if (had) { render(); return; }
    drawList();
  });

  document.addEventListener("keydown", (ev) => {
    if (ev.target.id !== "game-q" || !onGame()) return;
    const rows = document.querySelectorAll("#game-sug .gm-opt");
    if (ev.key === "ArrowDown" || ev.key === "ArrowUp") {
      if (!rows.length) return;
      ev.preventDefault();
      g().at = (g().at + (ev.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length;
      drawList();
    } else if (ev.key === "Enter") {
      ev.preventDefault();
      if (g().pick) turn(g().pick);
      else if (rows.length) choose(rows[Math.min(g().at, rows.length - 1)].dataset.gamePick);
    } else if (ev.key === "Escape" && (g().q || g().pick)) {
      // First Esc empties the box. (Nothing else is listening for Esc on this screen.)
      ev.stopPropagation();
      Object.assign(g(), { q: "", pick: null, at: 0 });
      render();
    }
  });

  document.addEventListener("click", (ev) => {
    const opt = ev.target.closest?.("[data-game-pick]");
    if (opt) {
      choose(opt.dataset.gamePick);
      // The Guess button is next: on a computer Enter or Space presses it straight away.
      requestAnimationFrame(() => $("#game-go")?.focus({ preventScroll: true }));
      return;
    }
    const t = ev.target.closest?.("[data-game]");
    if (!t) return;
    const what = t.dataset.game;
    if (what === "go") { if (g().pick) turn(g().pick); }
    else if (what === "skip") turn(SKIP);
    else if (what === "share") share();
  });

  // ---- the clock ---------------------------------------------------------------------
  // Once a second: tick the "Next movie in" countdown, and at midnight swap in the new movie.
  setInterval(() => {
    const day = dayNumber();
    const el = document.getElementById("game-next");
    if (el) el.textContent = clock(msToNext());
    const drawn = document.querySelector("[data-game-day]");
    if (drawn && Number(drawn.dataset.gameDay) !== day) {
      Object.assign(g(), { q: "", pick: null, at: 0, shareText: "" });
      render();
    }
  }, 1000);

  // Played in another tab: this one follows.
  window.addEventListener("storage", (ev) => {
    if (ev.key !== GAME_KEY) return;
    reloadGame();
    if (onGame() || ui.tab === "home") render();
  });

  // ---- the blurred poster (website only) ------------------------------------------------
  // Posters are normally looked up when a poster you can tap scrolls into view. The mystery
  // poster can't be tapped (that would open the answer), so its picture is asked for here.
  const askPoster = () => {
    if (!onGame() || store.state.platform !== "web" || store.state.mode !== "shared") return;
    const game = todayGame(getCtx());
    const m = game.answer;
    if (m && !posterUrl(m.id)) store.askPosters?.([{ id: m.id, title: m.title, year: m.year }]);
  };
  window.addEventListener("hashchange", () => { ui.game = null; setTimeout(askPoster, 0); });
  store.subscribe(askPoster);
}
