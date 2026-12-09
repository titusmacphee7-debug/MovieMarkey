// Friends tab: requests, friends' activity, your friends, requests you sent,
// and everyone else on MovieMarkey (name only, with Add friend).
import { esc, avatar, starText, timeAgo, ICONS } from "../dom.js";
import { activityFeed } from "../../logic/friends.js";
import { friendProfile } from "./friend-profile.js";

export function friendsView(ctx) {
  const open = ctx.ui.friend && (ctx.friends.find((f) => f.id === ctx.ui.friend) || ctx.publicPeople.find((f) => f.id === ctx.ui.friend));
  if (open) return friendProfile(ctx, open);
  if (ctx.state.mode === "local") {
    return `<section class="sec"><div class="sec-h"><h2>Friends</h2></div>
      <p class="empty">Friends work on the published page when you're signed in. Right now your movies are saved on this device only.</p></section>`;
  }
  const { rel } = ctx;
  return `<section class="sec">
    <div class="sec-h"><h2>Friends</h2><span class="count">${ctx.friends.length}</span></div>
    ${rel.incoming.length ? `<h3 class="h3">Friend requests</h3><ul class="people">${rel.incoming.map((id) => personRow(ctx, id, `
      <button class="btn sm pri" data-action="friend-add" data-id="${esc(id)}">Accept</button>
      <button class="btn sm" data-action="friend-ignore" data-id="${esc(id)}">Ignore</button>`, "wants to be friends")).join("")}</ul>` : ""}
    ${activity(ctx)}
    ${ctx.friends.length ? `<h3 class="h3">Your friends</h3><ul class="people">${ctx.friends.map((f) => friendRow(ctx, f)).join("")}</ul>`
      : `<p class="empty">No friends yet. ${ctx.state.platform === "web" ? "Send someone your friend link below." : "Add someone below, or invite people to this page."}</p>`}
    ${rel.outgoing.length ? `<h3 class="h3">Waiting for them to accept</h3><ul class="people">${rel.outgoing.map((id) => personRow(ctx, id, `
      <button class="btn sm" data-action="friend-remove" data-id="${esc(id)}">Cancel</button>`, "request sent")).join("")}</ul>` : ""}
    ${rel.others.length ? `<h3 class="h3">People on MovieMarkey</h3><ul class="people">${rel.others.map((id) => personRow(ctx, id, `
      ${ctx.publicPeople.some((p) => p.id === id) ? `<button class="btn sm" data-friend="${esc(id)}">View</button>` : ""}
      <button class="btn sm" data-action="friend-add" data-id="${esc(id)}">Add friend</button>`, "")).join("")}</ul>` : ""}
    ${ctx.state.platform === "web" ? `<div class="invite">
      <h3>Invite people</h3>
      <p class="sub">Send someone your friend link. When they open it and sign in, you'll show up with an <b>Add friend</b> button. You're friends once you've both added each other.</p>
      <button class="btn sm pri" data-action="copy-friend-link">${typeof navigator !== "undefined" && navigator.share ? "Share my friend link" : "Copy my friend link"}</button>
      ${ctx.ui.friendLink ? `<input class="field" readonly value="${esc(ctx.ui.friendLink)}" aria-label="Your friend link">` : ""}
    </div>` : `<div class="invite">
      <h3>Invite people</h3>
      <p class="sub">Open the Share menu on this page and invite friends by email as <b>Editor</b>. Editor is the level that lets them save their own movies. They need a free Claude account to sign in. Once they're here, add them as a friend.</p>
      <p class="sub">Editors can also change the page itself, so only invite people you trust.</p>
    </div>`}
  </section>`;
}

function personRow(ctx, id, buttons, note) {
  const p = ctx.profileOf(id);
  return `<li class="prow">
    ${avatar(p)}
    <span class="hit-b"><strong>${esc(p.name)}</strong>${note ? `<span class="meta">${esc(note)}</span>` : ""}</span>
    <span class="btns tight">${buttons}</span>
  </li>`;
}

function friendRow(ctx, f) {
  const p = ctx.profileOf(f.id);
  const match = f.match.score != null
    ? `<b class="match">${f.match.score}%</b><span class="meta">match · ${f.match.shared} shared</span>`
    : `<span class="meta">${f.match.shared} shared rating${f.match.shared === 1 ? "" : "s"}. Match shows at 3.</span>`;
  return `<li><button class="person" data-friend="${esc(f.id)}">
    ${avatar(p)}
    <span class="hit-b"><strong>${esc(p.name)}</strong>
      <span class="meta">${f.taste.watchedCount} watched${f.taste.genres[0] ? ` · loves ${esc(f.taste.genres[0].name)}` : ""}</span></span>
    <span class="mcol">${match}</span>
  </button></li>`;
}

const VERBS = { rated: "rated", watched: "watched", marked: "marked", reviewed: "reviewed" };

function activity(ctx) {
  const people = ctx.friends.map((f) => ({ id: f.id, entries: f.entries, reviews: ctx.state.people.get(f.id)?.reviews }));
  const all = activityFeed(people, ctx.state.me.entries, { limit: 30 }).filter((e) => ctx.byId.has(e.movieId));
  const feed = ctx.ui.feedAll ? all : all.slice(0, 6);
  if (!feed.length) return "";
  return `<h3 class="h3">Lately</h3><ul class="feed">${feed.map((e) => {
    const m = ctx.byId.get(e.movieId);
    const extra = e.kind === "rated" ? ` <span class="gold">${esc(starText(e.rating))}</span>`
      : e.kind === "reviewed" && e.locked ? ` <span class="locked inline">${ICONS.lock}<span>watch it to read</span></span>` : "";
    return `<li><button class="feed-i" data-open="${esc(m.id)}">
      <span><b>${esc(ctx.nameOf(e.who))}</b> ${VERBS[e.kind]} <b>${esc(m.title)}</b>${extra}</span>
      <span class="meta">${esc(timeAgo(e.at))}</span></button></li>`;
  }).join("")}</ul>${all.length > feed.length ? `<button class="link" data-action="feed-more">Show ${all.length - feed.length} more</button>` : ""}`;
}
