// Friends tab: everyone on the site, their taste match with you, and their profiles.
// Reviews go through the privacy gate (logic/privacy.js) before they're shown.
import { esc, poster, starText, timeAgo, ICONS } from "../dom.js";
import { friendView } from "../../logic/privacy.js";
import { tasteBlock } from "./profile.js";

export function friendsView(ctx) {
  const open = ctx.ui.friend && ctx.friends.find((f) => f.id === ctx.ui.friend);
  if (open) return friendProfile(ctx, open);
  const { state } = ctx;
  if (state.mode === "local") {
    return `<section class="sec"><div class="sec-h"><h2>Friends</h2></div>
      <p class="empty">Friends work on the published page when you're signed in. Right now your movies are saved on this device only.</p></section>`;
  }
  const list = ctx.friends;
  return `<section class="sec">
    <div class="sec-h"><h2>Friends</h2><span class="count">${list.length}</span></div>
    ${list.length ? `<ul class="people">${list.map((f) => {
      const p = ctx.profileOf(f.id);
      const match = f.match.score != null
        ? `<b class="match">${f.match.score}%</b><span class="meta">match · ${f.match.shared} shared</span>`
        : `<span class="meta">${f.match.shared} shared rating${f.match.shared === 1 ? "" : "s"}. Match shows at 3.</span>`;
      return `<li><button class="person" data-friend="${esc(f.id)}">
        <img class="av" src="${esc(p.avatarUrl || "")}" alt="">
        <span class="hit-b"><strong>${esc(p.name)}</strong>
          <span class="meta">${f.taste.watchedCount} watched${f.taste.genres[0] ? ` · loves ${esc(f.taste.genres[0].name)}` : ""}</span></span>
        <span class="mcol">${match}</span>
      </button></li>`;
    }).join("")}</ul>` : `<p class="empty">No friends here yet.</p>`}
    <div class="invite">
      <h3>Add friends</h3>
      <p class="sub">Open the Share menu on this page and invite friends by email as <b>Editor</b>. Editor is the level that lets them save their own movies. They need a free Claude account to sign in.</p>
      <p class="sub">Editors can also change the page itself, so only invite people you trust.</p>
    </div>
  </section>`;
}

function friendProfile(ctx, f) {
  const id = f.id;
  const p = ctx.profileOf(id);
  const person = ctx.state.people.get(id);
  const view = friendView(person.doc.entries, person.reviews, ctx.state.me.entries);
  const shown = ctx.ui.friendTab === "reviews" ? view.rows.filter((r) => r.hasReview) : view.rows;

  return `<section class="sec">
    <button class="back" data-friend="">‹ All friends</button>
    <div class="fhead">
      <img class="av lg" src="${esc(p.avatarUrl || "")}" alt="">
      <div><h2>${esc(p.name)}</h2>
        <p class="meta">${f.match.score != null ? `<b class="match">${f.match.score}%</b> taste match from ${f.match.shared} movies you've both rated` : "Rate 3 of the same movies to see your taste match"}</p></div>
    </div>
    ${tasteBlock(ctx, f.taste, { summary: person.doc.tasteSummary || "" })}
    <div class="sec-h"><h3 class="h3">Their movies</h3></div>
    <div class="seg small">
      <button aria-selected="${ctx.ui.friendTab !== "reviews"}" data-ftab="all">All watched ${view.rows.length}</button>
      <button aria-selected="${ctx.ui.friendTab === "reviews"}" data-ftab="reviews">Reviews ${view.readable + view.locked}</button>
    </div>
    ${view.locked ? `<p class="lockline">${ICONS.lock}<span>${view.locked} review${view.locked === 1 ? " is" : "s are"} locked until you've watched ${view.locked === 1 ? "that movie" : "those movies"} too.</span></p>` : ""}
    <ul class="reviews">${shown.slice(0, 60).map((r) => {
      const m = ctx.byId.get(r.movieId);
      if (!m) return "";
      return `<li>${poster(m, { size: "xs" })}
        <div class="rv"><strong>${esc(m.title)}</strong> <span class="gold">${esc(starText(r.rating))}</span>
          <span class="meta"> ${esc(timeAgo(r.at))}</span>
          ${r.locked ? `<p class="locked">${ICONS.lock}<span>Watch it to read this review</span></p>`
            : r.review ? `<p>${esc(r.review)}</p>` : ""}
        </div></li>`;
    }).join("") || `<li class="empty">Nothing yet.</li>`}</ul>
    ${shown.length > 60 ? `<p class="meta">Showing the 60 most recent of ${shown.length}.</p>` : ""}
  </section>`;
}
