// "Pick for the group" on the Friends tab (NOD-394): tap who's watching, get movies that
// suit all of you. The math is logic/group-pick.js; this file draws it and handles the taps.
//   groupSection    the friend chips and the two lists of picks
//   bindGroupPick   taps on the chips (its own data-group-* attributes and listener, so the
//                   big events file, ui/events.js, doesn't need to know about it)
//
// It saves nothing: who you picked lives in ui.groupWho until the page closes.
import { esc, avatar, poster } from "./dom.js";
import { groupPick, groupReason, GROUP } from "../logic/group-pick.js";
import { nightQuick } from "./nights.js";

const SHOWN = 12; // picks in each list

// The math runs over the whole catalog once per person, so it's kept until something
// that matters changes (who's picked, or anyone's movies).
let memo = null;
function picksFor(ctx, ids) {
  const people = [
    { id: ctx.state.meId, entries: ctx.state.me.entries, starter: ctx.state.me.starter, hidden: ctx.state.me.hidden },
    ...ids.map((id) => ctx.friends.find((f) => f.id === id)).filter(Boolean).map((f) => ({ id: f.id, entries: f.entries })),
  ];
  const movies = ctx.allMovies.filter((m) => !ctx.isExcluded(m));
  const refs = [movies.length, ...people.map((p) => p.entries)];
  if (memo && memo.refs.length === refs.length && memo.refs.every((r, i) => r === refs[i])) return memo.picks;
  const picks = groupPick({ people, movies, hidden: ctx.state.me.hidden, limit: SHOWN });
  memo = { refs, picks };
  return picks;
}

export function groupSection(ctx) {
  if (!ctx.friends.length) return "";
  const picked = (ctx.ui.groupWho || []).filter((id) => ctx.friends.some((f) => f.id === id));
  const full = picked.length >= GROUP.maxFriends;
  const chips = ctx.friends.map((f) => {
    const on = picked.includes(f.id);
    return `<button class="chip gp-chip${on ? " on" : ""}" data-group-who="${esc(f.id)}" aria-pressed="${on}"${!on && full ? " disabled" : ""}>${avatar(ctx.profileOf(f.id))}<span>${esc(ctx.nameOf(f.id))}</span></button>`;
  }).join("");
  const head = `<div class="sec-h sub-h"><h3 class="h3" id="group-pick">Pick for the group</h3>
    ${picked.length ? `<button class="link" data-group-who="">Start over</button>` : ""}</div>
    <p class="sub">Tap who's watching. Markey finds movies none of you have seen that suit everyone, so nobody gets stuck with one they'd hate.</p>
    <div class="fchips gp-who" role="group" aria-label="Who's watching"><span class="chip on gp-chip gp-me">You</span>${chips}</div>`;
  if (!picked.length) return `<div class="gp">${head}</div>`;

  const { marked, fresh } = picksFor(ctx, picked);
  const name = (id) => (id === ctx.state.meId ? "You" : ctx.nameOf(id));
  const card = (r) => {
    const night = nightQuick(ctx, r.movie);
    return `<div class="card gp-card">${poster(r.movie)}${night ? `<span class="qa">${night}</span>` : ""}
    <p class="gp-why">${esc(groupReason(r.reason, name))}</p>
    <p class="meta gp-each">${r.guesses.map((g) => `${esc(name(g.id))} ${(Math.round(g.score * 2) / 2).toFixed(1)}★`).join(" · ")}</p></div>`;
  };
  return `<div class="gp">${head}
    ${marked.length ? `<h4 class="gp-h">Marked by more than one of you</h4><div class="row gp-row">${marked.map(card).join("")}</div>` : ""}
    ${fresh.length ? `<h4 class="gp-h">None of you have seen these</h4><div class="row gp-row">${fresh.map(card).join("")}</div>`
      : `<p class="sub">Between you, you've seen everything Markey knows. Impressive.</p>`}
    <p class="meta">Stars are Markey's guess for each of you, worked out from your own ratings. The lowest guess counts most.</p>
  </div>`;
}

export function bindGroupPick({ ui, render }) {
  document.addEventListener("click", (ev) => {
    const t = ev.target.closest?.("[data-group-who]");
    if (!t) return;
    const id = t.dataset.groupWho;
    const now = ui.groupWho || [];
    if (!id) ui.groupWho = [];
    else if (now.includes(id)) ui.groupWho = now.filter((x) => x !== id);
    else if (now.length < GROUP.maxFriends) ui.groupWho = [...now, id];
    render();
  });
}
