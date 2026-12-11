// Achievements on a Taste page. On your own page: progress on every one, what's up next,
// and a pin button to show up to three on your profile. On a friend's: what they've earned.
import { esc, timeAgo } from "../dom.js";
import { ACHIEVEMENTS, GROUPS, byAchievementId, upNext } from "../../logic/achievements.js";

const FILTERS = [["all", "All"], ["earned", "Earned"], ["locked", "Not yet"]];

function tile(a, { isMe, pinned, earnedAt }) {
  const done = earnedAt != null || a.done;
  return `<li class="ach ${a.tier} ${done ? "done" : "locked"}">
    <span class="ach-medal" aria-hidden="true"></span>
    <span class="ach-b"><strong>${esc(a.name)}</strong>
      <span class="meta">${esc(a.desc)}</span>
      ${done ? `<span class="meta">${earnedAt ? `Earned ${esc(timeAgo(earnedAt))}` : "Earned"}</span>`
        : a.value != null ? `<span class="ach-bar" aria-label="${a.value} of ${a.goal}"><span style="width:${Math.round(a.progress * 100)}%"></span></span>
          <span class="meta">${a.value.toLocaleString("en-US")} / ${a.goal.toLocaleString("en-US")}</span>` : ""}
    </span>
    ${isMe && done ? `<button class="btn xs${pinned ? " on" : ""}" data-action="badge-pin" data-id="${esc(a.id)}" aria-pressed="${pinned}">${pinned ? "Pinned" : "Pin"}</button>` : ""}
  </li>`;
}

// earned: { id: when }. evaluated: your achievements with progress, or null for a friend.
export function achievementsBlock(ctx, { earned = {}, evaluated = null, showcase = [], isMe = false }) {
  const ui = ctx.ui;
  const list = evaluated || ACHIEVEMENTS.filter((a) => a.id in earned).map((a) => ({ ...a, done: true, value: null }));
  const earnedCount = evaluated ? evaluated.filter((a) => a.done).length : list.length;
  const total = ACHIEVEMENTS.length;
  const pins = showcase.map((id) => byAchievementId.get(id)).filter((a) => a && (a.id in earned));
  const filter = ui.achFilter || "all";
  const shown = list.filter((a) => (filter === "earned" ? a.done : filter === "locked" ? !a.done : true));
  const next = evaluated ? upNext(evaluated, 4) : [];
  // The one earned most recently (only badges saved with a time can be the latest).
  const [latestId, latestAt] = Object.entries(earned).filter(([id, at]) => byAchievementId.has(id) && typeof at === "number").sort((a, b) => b[1] - a[1])[0] || [];
  const opts = (a) => ({ isMe, pinned: showcase.includes(a.id), earnedAt: earned[a.id] ?? null });

  return `<div class="achs">
    <div class="sec-h"><h3 class="h3">Achievements</h3><span class="count">${earnedCount} of ${total}</span></div>
    <span class="ach-total" role="img" aria-label="${Math.round((earnedCount / total) * 100)}% of all achievements earned"><span style="width:${Math.round((earnedCount / total) * 100)}%"></span></span>
    ${latestId ? `<p class="meta ach-latest">Latest: <b>${esc(byAchievementId.get(latestId).name)}</b>, earned ${esc(timeAgo(latestAt))}</p>` : ""}
    ${pins.length ? `<ul class="ach-list pins">${pins.map((a) => tile({ ...a, done: true }, opts(a))).join("")}</ul>`
      : isMe && earnedCount ? `<p class="meta">Pin up to 3 earned achievements to show them at the top of your profile.</p>` : ""}
    ${next.length ? `<h4>Up next</h4><ul class="ach-list">${next.map((a) => tile(a, opts(a))).join("")}</ul>` : ""}
    ${evaluated ? `<div class="seg small">${FILTERS.map(([k, label]) => `<button data-action="ach-filter" data-id="${k}" aria-selected="${filter === k}">${label}</button>`).join("")}</div>` : ""}
    ${GROUPS.map(([g, label, icon]) => {
      const items = shown.filter((a) => a.group === g);
      if (!items.length) return "";
      const open = ui.achOpen?.has(g);
      const doneHere = list.filter((a) => a.group === g && a.done).length;
      const allHere = evaluated ? list.filter((a) => a.group === g).length : null;
      return `<div class="ach-group">
        <button class="ach-head" data-action="ach-group" data-id="${g}" aria-expanded="${Boolean(open)}">
          <span>${icon} ${esc(label)}</span><span class="meta">${doneHere}${allHere != null ? ` / ${allHere}` : ""} ${open ? "▲" : "▼"}</span></button>
        ${open ? `<ul class="ach-list">${items.map((a) => tile(a, opts(a))).join("")}</ul>` : ""}
      </div>`;
    }).join("")}
    ${!evaluated && !earnedCount ? `<p class="sub">No achievements yet.</p>` : ""}
  </div>`;
}
