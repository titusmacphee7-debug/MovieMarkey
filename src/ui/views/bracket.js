// The watchlist bracket's screen: a full-screen stage over the page, opened by the
// "Bracket" button next to "Pick for tonight" in the Library. The rules are
// logic/bracket.js (math only, no AI); the taps and keys are ui/bracket-events.js.
// This file only draws. Every class starts with "bk-" so none can collide with a
// class the rest of the site already uses.
//   st   { stage: "setup" | "play" | "done", size, mode, time, b (the bracket), tree, fx }
import { esc, poster, markey, markeySays } from "../dom.js";
import { fit, runtimeText } from "../shelves.js";
import { TIMES } from "../../logic/tonight.js";
import { SIZES, eligible, nextMatch, rounds, roundName, totalMatches, champion, beaten } from "../../logic/bracket.js";

export const MIN = SIZES[0];

const ICON = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5h7v14H3M10 12h11"/></svg>`;
const CROWN = `<svg class="bk-crown" viewBox="0 0 48 34" width="48" height="34" aria-hidden="true"><path d="M4 30h40l3-22-12 9L24 2 13 17 1 8z" fill="#ffd23f" stroke="#b8860b" stroke-width="1.5" stroke-linejoin="round"/><circle cx="24" cy="22" r="3" fill="#e8343e"/><circle cx="12.5" cy="24" r="2" fill="#fff7e6"/><circle cx="35.5" cy="24" r="2" fill="#fff7e6"/></svg>`;

// The button in the Library's bar. Any button with data-bk="open" opens the bracket.
export const bracketButton = () =>
  `<button class="btn bk-open" data-bk="open" title="Your Marked movies face off until one wins">${ICON}<span>Bracket</span></button>`;

// A poster to look at, not to press: the same drawing (or picture), as a plain box.
// It keeps data-open so the page still looks up its real picture when it has none yet.
const art = (m, size = "") => poster(m, { size }).replace(/^<button/, "<span").replace(/<\/button>\s*$/, "</span>").replace(/aria-label="[^"]*"/, 'aria-hidden="true"');

const metaOf = (m) => [m.year, runtimeText(m.runtime), (m.genres || []).slice(0, 2).join(", ")].filter(Boolean).map(esc).join(" · ");
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
// "A", "A and B", "A, B and C"
const listed = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

// The movies that can go in, for the time chosen.
export const poolFor = (ctx, time) =>
  eligible({ marked: ctx.tonight.marked, time, entries: ctx.state.me.entries, hidden: ctx.state.me.hidden });

function top(label = "") {
  return `<header class="bk-top">
    <span class="bk-logo">${ICON}<b>Bracket</b></span>
    ${label ? `<span class="bk-where">${label}</span>` : ""}
    <button class="bk-x" data-bk="close" aria-label="Close the bracket" title="Close (Esc)"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
  </header>`;
}

// ---- setting it up ---------------------------------------------------------
function setupView(ctx, st) {
  const all = poolFor(ctx, "any");
  if (all.length < MIN) {
    const have = all.length;
    return `${top()}<div class="bk-setup bk-empty">
      ${markeySays(`A bracket needs at least ${MIN} Marked movies you haven't watched. ${have ? `You have ${have}.` : "You have none yet."} Mark a few more and come back.`, "think", 72)}
      <div class="btns"><a class="btn pri" href="#search" data-bk="go">Find movies to Mark</a><button class="btn ghost" data-bk="close">Close</button></div>
    </div>`;
  }
  const pool = poolFor(ctx, st.time);
  const b = st.b;
  const sizes = SIZES.map((s) => {
    const ok = pool.length >= s;
    return `<button class="bk-size${s === st.size && ok ? " on" : ""}" data-bk-size="${s}" aria-pressed="${s === st.size && ok}" ${ok ? "" : "disabled"}>
      <b>${s}</b><span>movies</span><small>${ok ? `${plural(totalMatches(s), "pick")} to make` : `you have ${pool.length}`}</small></button>`;
  }).join("");
  const modes = [["best", "Markey's best guesses"], ["luck", "Luck of the draw"]].map(([k, label]) =>
    `<button class="chip${k === st.mode ? " on" : ""}" data-bk-mode="${k}" aria-pressed="${k === st.mode}">${label}</button>`).join("");
  const times = Object.entries(TIMES).map(([k, v]) =>
    `<button class="chip${k === st.time ? " on" : ""}" data-bk-time="${k}" aria-pressed="${k === st.time}">${esc(v.label)}</button>`).join("");
  // The movies that are in, best seed first (or in the order they were drawn).
  const inIds = b ? (b.seeds ? [...b.slots].sort((x, y) => b.seeds[x] - b.seeds[y]) : b.slots) : [];
  const field = inIds.map((id) => {
    const m = ctx.byId.get(id);
    return m ? `<li>${art(m, "sm")}${b.seeds ? `<i class="bk-seed">${b.seeds[id]}</i>` : ""}<span class="sr">${esc(m.title)}</span></li>` : "";
  }).join("");
  return `${top()}<div class="bk-setup">
    <div class="bk-s-main">
    <p class="eyebrow">${markey("think", 22)}<span>Can't decide?</span></p>
    <h1 class="bk-h" id="bk-title">Let your Marked movies fight it out</h1>
    <p class="bk-sub">Two movies at a time, you pick the one you'd rather watch. The last one standing is tonight's movie.</p>
    <div class="bk-opts">
      <div class="bk-opt" role="group" aria-labelledby="bk-l-size"><b id="bk-l-size">How many go in?</b><div class="bk-sizes">${sizes}</div></div>
      <div class="bk-opt" role="group" aria-labelledby="bk-l-mode"><b id="bk-l-mode">Who gets in?</b><div class="chips">${modes}</div>
        <p class="meta">${st.mode === "best" ? "Your Marked movies Markey thinks you'll like most. The favourites can't meet until the end." : `Any of your ${pool.length} Marked movies, by chance. Upsets welcome.`}</p></div>
      <div class="bk-opt" role="group" aria-labelledby="bk-l-time"><b id="bk-l-time">How much time do you have?</b><div class="chips">${times}</div></div>
    </div>
    </div>
    ${b ? `<div class="bk-field">
      <div class="bk-field-h"><b>In this bracket</b>${st.mode === "luck" && pool.length > b.size ? `<button class="link" data-bk="redraw">Draw again</button>` : ""}</div>
      <ol class="bk-strip">${field}</ol>
    </div>
    <div class="bk-go"><button class="btn pri big" data-bk="start">Start the bracket</button>
      <span class="meta">Nothing is saved. Close it and the bracket is gone.</span></div>`
    : `<div class="bk-short">${markeySays(`Only ${pool.length} of your Marked movies ${pool.length === 1 ? "fits" : "fit"} that time, and a bracket needs ${MIN}. Try a longer time.`, "sleepy", 56)}</div>`}
  </div>`;
}

// ---- the whole bracket, drawn as a tree -------------------------------------
function treeView(ctx, b) {
  const all = rounds(b);
  const now = nextMatch(b);
  const champ = champion(b);
  const row = (id, m) => {
    if (!id) return `<span class="bk-r bk-tbd">&nbsp;</span>`;
    const movie = ctx.byId.get(id);
    const state = m.winner ? (m.winner === id ? " bk-w" : " bk-l") : "";
    return `<span class="bk-r${state}">${b.seeds ? `<i>${b.seeds[id]}</i>` : ""}<span>${esc(movie?.title || "A movie")}</span>${m.winner === id ? `<em class="sr"> (won)</em>` : ""}</span>`;
  };
  const cols = all.map((round, r) => `<div class="bk-col">
    <p class="bk-col-h">${esc(roundName(b.size, r))}</p>
    <ol>${round.map((m, i) => `<li class="bk-m${now && now.round === r && now.match === i ? " bk-now" : ""}"><div class="bk-box">${row(m.a, m)}${row(m.b, m)}</div></li>`).join("")}</ol>
  </div>`).join("");
  const c = champ && ctx.byId.get(champ);
  return `<div class="bk-tree" id="bk-tree" tabindex="0" role="group" aria-label="The whole bracket">
    <div class="bk-cols" style="--bk-rounds:${all.length}">${cols}
      <div class="bk-col bk-col-c"><p class="bk-col-h">Winner</p><ol><li class="bk-m"><div class="bk-box bk-cbox${c ? " bk-has" : ""}">${c ? `<span class="bk-r bk-w"><span>${esc(c.title)}</span></span>` : `<span class="bk-r bk-tbd">?</span>`}</div></li></ol></div>
    </div>
  </div>`;
}

// ---- a match ---------------------------------------------------------------
function side(ctx, id, which) {
  const m = ctx.byId.get(id);
  const g = ctx.guessFor(id);
  return `<div class="bk-side bk-${which}" data-bk-side="${esc(id)}">
    <button class="bk-pick" data-bk-pick="${esc(id)}" aria-label="Pick ${esc(m.title)}${m.year ? ` (${esc(m.year)})` : ""}">
      ${art(m, "feat")}
      <span class="bk-tick" aria-hidden="true">Winner</span>
      <span class="bk-key" aria-hidden="true">${which === "a" ? "←" : "→"}</span>
    </button>
    <h2 class="bk-name">${esc(m.title)}</h2>
    <p class="bk-meta">${g != null ? fit(g) : ""}<span>${metaOf(m)}</span></p>
    <button class="link bk-about" data-open="${esc(id)}" data-bk-pass>What's it about?</button>
  </div>`;
}

function playView(ctx, st) {
  const b = st.b;
  const m = nextMatch(b);
  const done = m.number - 1;
  const pips = Array.from({ length: m.total }, (_, i) => `<i class="${i < done ? "bk-pd" : i === done ? "bk-pn" : ""}"></i>`).join("");
  const where = m.name === "Final" ? "The final" : `${esc(m.name)} · match ${m.match + 1} of ${m.inRound}`;
  return `${top()}<div class="bk-play${m.name === "Final" ? " bk-final" : ""}">
    <div class="bk-round">
      <h1 class="bk-rname" id="bk-title">${esc(m.name)}</h1>
      <p class="bk-rsub">${m.name === "Final" ? "One pick left. Winner is tonight's movie." : `Match ${m.match + 1} of ${m.inRound}`}</p>
      <div class="bk-pips" role="img" aria-label="${done} of ${plural(m.total, "pick")} made">${pips}</div>
    </div>
    ${st.tree ? treeView(ctx, b) : `<div class="bk-duel${st.fx === "in" ? " bk-in" : ""}" data-bk-match="${m.number}" data-where="${where}">
      ${side(ctx, m.a, "a")}
      <div class="bk-vs" aria-hidden="true"><b>VS</b></div>
      ${side(ctx, m.b, "b")}
    </div>
    <p class="bk-hint">Tap the one you'd rather watch tonight.<span class="bk-keys"> On a keyboard: ← and → pick, U takes one back.</span></p>`}
    <div class="bk-tools">
      <button class="btn ghost sm" data-bk="undo" ${b.picks.length ? "" : "disabled"}>Undo</button>
      <button class="btn ghost sm" data-bk="tree" aria-pressed="${Boolean(st.tree)}">${st.tree ? "Back to the match" : "See the bracket"}</button>
      <button class="btn ghost sm" data-bk="new">Start over</button>
    </div>
  </div>`;
}

// ---- the winner -------------------------------------------------------------
function doneView(ctx, st) {
  const b = st.b;
  const id = champion(b);
  const m = ctx.byId.get(id);
  const g = ctx.guessFor(id);
  const road = beaten(b, id).map((x) => ctx.byId.get(x)?.title).filter(Boolean);
  const upset = b.seeds && b.seeds[id] > 2;
  return `${top()}<div class="bk-done${st.fx === "in" ? " bk-in" : ""}">
    <div class="bk-champ">
      <div class="bk-cart" data-bk-pass>${CROWN}${poster(m, { size: "feat", first: true })}</div>
      <div class="bk-ctxt">
        <p class="eyebrow">${markey("wow", 22)}<span>Tonight's winner</span></p>
        <h1 class="bk-ct" id="bk-title">${esc(m.title)}</h1>
        <p class="bk-meta">${g != null ? fit(g) : ""}<span>${metaOf(m)}</span></p>
        <p class="bk-road">Beat ${esc(listed(road))} to get here.${upset ? ` Seeded ${b.seeds[id]} of ${b.size}: an upset.` : ""}</p>
        <div class="btns">
          <button class="btn pri big" data-open="${esc(id)}" data-bk-pass>Let's watch this</button>
          <button class="btn big" data-bk="rematch">Rematch</button>
        </div>
        <div class="btns bk-after">
          <button class="link" data-bk="undo">Undo the final</button>
          <button class="link" data-bk="new">New bracket</button>
        </div>
      </div>
    </div>
    <h2 class="bk-how">How it went</h2>
    ${treeView(ctx, b)}
  </div>`;
}

export function bracketView(ctx, st) {
  // A movie that left the catalog or your list mid-bracket: start again rather than draw a hole.
  if (st.stage !== "setup" && (!st.b || st.b.slots.some((id) => !ctx.byId.has(id)))) return setupView(ctx, { ...st, b: null });
  if (st.stage === "play" && nextMatch(st.b)) return playView(ctx, st);
  if (st.stage === "done" && champion(st.b)) return doneView(ctx, st);
  return setupView(ctx, st);
}

// What a screen reader is told when the screen changes.
export function bracketSays(ctx, st) {
  if (st.stage === "play" && st.b) {
    const m = nextMatch(st.b);
    if (!m) return "";
    const t = (id) => ctx.byId.get(id)?.title || "a movie";
    return `${m.name}${m.name === "Final" ? "" : `, match ${m.match + 1} of ${m.inRound}`}: ${t(m.a)} against ${t(m.b)}.`;
  }
  if (st.stage === "done" && st.b) return `${ctx.byId.get(champion(st.b))?.title || "A movie"} wins the bracket.`;
  return "";
}
