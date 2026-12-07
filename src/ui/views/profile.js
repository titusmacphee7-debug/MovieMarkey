// "Me" tab: your taste profile. tasteBlock() is also used for a friend's profile.
import { esc, poster, starText, genreColour, ICONS } from "../dom.js";

function bars(groups, { colourOf = () => "var(--red)", max = 5, total } = {}) {
  if (!groups.length) return `<p class="sub">Rate more movies to fill this in.</p>`;
  const top = groups.slice(0, max);
  const most = Math.max(...top.map((g) => g.count));
  return `<ul class="bars">${top.map((g) => `<li>
    <span class="bl">${esc(g.name)}</span>
    <span class="bt"><span style="width:${Math.max(6, (g.count / most) * 100)}%;background:${colourOf(g.name)}"></span></span>
    <span class="bv">${g.count} · ${g.avg.toFixed(1)}★</span>
  </li>`).join("")}</ul>`;
}

function histogram(h) {
  const most = Math.max(1, ...h);
  return `<div class="histo" aria-label="How often each rating is given">${h.map((n, i) => `
    <span class="hcol" title="${(i + 1) / 2} stars: ${n}"><span style="height:${(n / most) * 100}%"></span></span>`).join("")}
  </div><div class="hax"><span>½★</span><span>5★</span></div>`;
}

export function tasteBlock(ctx, taste, { summary = "", summaryControl = "" } = {}) {
  const stat = (n, l) => `<div class="stat"><b>${n}</b><span>${l}</span></div>`;
  return `
    <div class="stats">
      ${stat(taste.watchedCount, "watched")}
      ${stat(taste.avg != null ? taste.avg.toFixed(1) : "–", "average ★")}
      ${stat(taste.hours, "hours")}
      ${stat(taste.wantCount, "marked")}
    </div>
    <div class="style-card">
      <p class="style">${esc(taste.style.label)}</p>
      <p class="sub">${esc(taste.style.note)}</p>
      ${summary ? `<p class="summary">${esc(summary)}</p>` : ""}
      ${summaryControl}
    </div>
    <div class="panels">
      <div class="panel"><h3>Top genres</h3>${bars(taste.genres, { colourOf: genreColour })}</div>
      <div class="panel"><h3>How they rate</h3>${taste.ratedCount ? histogram(taste.histogram) : `<p class="sub">No ratings yet.</p>`}</div>
      <div class="panel"><h3>Favourite decades</h3>${bars(taste.decades, { max: 4 })}</div>
      <div class="panel"><h3>Go-to directors</h3>${taste.directors.length
        ? bars(taste.directors, { max: 4, colourOf: () => "var(--gold)" })
        : `<p class="sub">Shows up once 2 movies by the same director are rated.</p>`}</div>
    </div>
    ${taste.favourites.length ? `<h3 class="h3">Highest rated</h3>
      <div class="row">${taste.favourites.map((f) => {
        const m = ctx.byId.get(f.id);
        return m ? `<div class="card">${poster(m)}<p class="cap">${starText(f.rating)}</p></div>` : "";
      }).join("")}</div>` : ""}`;
}

export function meView(ctx) {
  const { taste, state, ui } = ctx;
  const canAsk = taste.ratedCount >= 5;
  const control = !ui.aiReady ? "" : ui.summaryLoading
    ? `<p class="sub pulse">Claude is reading your ratings…</p>`
    : `<button class="btn sm" data-action="write-summary" ${canAsk ? "" : "disabled"}>${ICONS.spark}<span>${state.me.tasteSummary ? "Rewrite my taste summary" : "Write my taste summary"}</span></button>
       ${canAsk ? "" : `<p class="meta">Rate 5 movies to unlock this.</p>`}
       ${ui.summaryError ? `<p class="sub err">${esc(ui.summaryError)}</p>` : ""}`;
  return `<section class="sec">
    <div class="sec-h"><h2>Your taste</h2></div>
    <p class="sub">Friends see this page, plus your reviews of movies they've watched too.</p>
    ${tasteBlock(ctx, taste, { summary: state.me.tasteSummary, summaryControl: control })}
    <div class="panel starter">
      <h3>Your taste starter</h3>
      ${state.me.starter?.love?.length || state.me.starter?.skip?.length
        ? `<p class="sub">Loves: ${esc((state.me.starter.love || []).join(", ") || "none")}. Skips: ${esc((state.me.starter.skip || []).join(", ") || "none")}.
           ${state.me.starter.era && state.me.starter.era !== "any" ? `Leans ${state.me.starter.era === "new" ? "newer" : "classic"}.` : ""}</p>
           <p class="meta">This gives For You a head start and fades out as you rate more.</p>`
        : `<p class="sub">Optional: tell Markey which genres you love or skip to get picks before you've rated much.</p>`}
      <button class="btn sm" data-action="starter-open">${state.me.starter ? "Edit" : "Start it"}</button>
    </div>
    ${Object.keys(state.me.hidden).length ? `<div class="panel starter"><h3>Not interested</h3>
      <p class="sub">${Object.keys(state.me.hidden).length} movie${Object.keys(state.me.hidden).length === 1 ? " is" : "s are"} hidden from your picks, and similar ones rank lower.</p>
      <button class="btn sm" data-action="unhide-all">Show them all again</button></div>` : ""}
  </section>`;
}
