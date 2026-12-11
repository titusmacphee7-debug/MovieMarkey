// "Taste" tab: your taste profile, your way. tasteBlock() is also used for a friend's profile.
// What's on it: a header you write yourself (a short line, a few paragraphs, an accent
// colour), your favourite four, then the numbers, each section of which you can hide,
// and your achievements (views/achievements.js). Your own page starts with the year's
// recap card (views/recap.js); a friend's page never shows it.
import { esc, poster, starText, genreColour, markeySays, ICONS } from "../dom.js";
import { achievementsBlock } from "./achievements.js";
import { recapBlock } from "./recap.js";

export const ACCENT_COLOURS = {
  red: "#e0313f", gold: "#f5b83d", orange: "#ff8a3d", green: "#3ecf7a",
  teal: "#2bc4c4", blue: "#4f8cff", purple: "#9b6bff", pink: "#ff5fa2",
};

const SECTION_LABELS = {
  stats: "Numbers", style: "Critic style", genres: "Top genres", ratings: "How they rate", hours: "Hours by genre",
  decades: "Favourite decades", directors: "Go-to directors", actors: "Favourite actors", favourites: "Highest rated",
  achievements: "Achievements",
};
export const sectionLabel = (key) => SECTION_LABELS[key] || key;

function bars(groups, { colourOf = () => "var(--red)", max = 5, value = (g) => g.count, label = defaultLabel } = {}) {
  if (!groups.length) return `<p class="sub">Watch and rate more movies to fill this in.</p>`;
  const top = groups.slice(0, max);
  const most = Math.max(...top.map(value), 1);
  return `<ul class="bars">${top.map((g) => `<li>
    <span class="bl">${esc(g.name)}</span>
    <span class="bt"><span style="width:${Math.max(6, (value(g) / most) * 100)}%;background:${colourOf(g.name)}"></span></span>
    <span class="bv">${esc(label(g))}</span>
  </li>`).join("")}</ul>`;
}
function defaultLabel(g) {
  return g.avg != null ? `${g.count} · ${g.avg.toFixed(1)}★` : `${g.count} watched`;
}

// The rating given most often. A tie goes to the higher rating.
export function mostGiven(h) {
  let top = -1;
  h.forEach((n, i) => { if (n && (top < 0 || n >= h[top])) top = i; });
  return top < 0 ? null : { rating: (top + 1) / 2, count: h[top] };
}

function histogram(h) {
  const most = Math.max(1, ...h);
  const top = mostGiven(h);
  // role="img" makes a screen reader say the label once instead of reading ten empty bars.
  return `<div class="histo" role="img" aria-label="How often each rating is given, from half a star to 5 stars.${top ? ` Most given: ${top.rating} stars, ${top.count} time${top.count === 1 ? "" : "s"}.` : ""}">${h.map((n, i) => `
    <span class="hcol${top && (i + 1) / 2 === top.rating ? " top" : ""}" title="${(i + 1) / 2} stars: ${n}"><span style="height:${(n / most) * 100}%"></span></span>`).join("")}
  </div><div class="hax"><span>½★</span><span>5★</span></div>
  ${top ? `<p class="meta histo-top">Most given: <b class="gold">${esc(starText(top.rating))}</b> (${top.count} time${top.count === 1 ? "" : "s"})</p>` : ""}`;
}

// The part you write: tagline, about, taste words.
function header(profile, taste) {
  const paras = (profile.bio || "").split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  if (!profile.tagline && !paras.length && !taste.tags.length) return "";
  return `<div class="about">
    ${profile.tagline ? `<p class="tagline">${esc(profile.tagline)}</p>` : ""}
    ${paras.map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("")}
    ${taste.tags.length ? `<div class="tags">${taste.tags.map((t) => `<span class="tag mood">${esc(t)}</span>`).join("")}</div>` : ""}
  </div>`;
}

// On your own page the empty places show as "+" slots that open Customize, so it's
// obvious there's room for more. A friend only ever sees the movies.
function favouriteFour(ctx, profile, isMe) {
  const movies = (profile.favs || []).map((id) => ctx.byId.get(id)).filter(Boolean).slice(0, 4);
  const canPick = isMe && ctx.taste.watchedCount > 0;
  if (!movies.length && !canPick) return "";
  const slots = canPick ? Array.from({ length: 4 - movies.length }, (_, i) => `<button class="fav-slot" data-action="profile-edit"
      aria-label="Pick favourite number ${movies.length + i + 1}"><span aria-hidden="true">+</span></button>`).join("") : "";
  return `<h3 class="h3">Favourite four</h3>
    <div class="fav4">${movies.map((m) => `<div class="card">${poster(m)}</div>`).join("")}${slots}</div>`;
}

// profile: their validated profile. earned: { badgeId: when }. evaluated: your own
// achievements with progress (only on your page). isMe: show the edit controls.
export function tasteBlock(ctx, taste, { summary = "", summaryControl = "", profile = {}, earned = {}, evaluated = null, isMe = false } = {}) {
  const hide = new Set(profile.hide || []);
  const show = (key) => !hide.has(key);
  // 1234 -> "1,234", so a big number is easy to read.
  const stat = (n, l) => `<div class="stat"><b>${typeof n === "number" ? n.toLocaleString("en-US") : n}</b><span>${l}</span></div>`;
  const panel = (key, body) => (show(key) ? `<div class="panel"><h3>${sectionLabel(key)}</h3>${body}</div>` : "");
  const panels = [
    panel("genres", bars(taste.genres, { colourOf: genreColour })),
    panel("ratings", taste.ratedCount ? histogram(taste.histogram) : `<p class="sub">No ratings yet.</p>`),
    panel("hours", bars(taste.hoursByGenre, { colourOf: genreColour, value: (g) => g.hours, label: (g) => `${g.hours} h` })),
    panel("decades", bars(taste.decades, { max: 4 })),
    panel("directors", taste.directors.length ? bars(taste.directors, { max: 4, colourOf: () => "var(--gold)" })
      : `<p class="sub">Shows up once 2 movies by the same director are watched.</p>`),
    panel("actors", taste.actors.length ? bars(taste.actors, { max: 5, colourOf: () => "var(--gold)" })
      : `<p class="sub">Shows up once 2 movies with the same actor are watched.</p>`),
  ].join("");

  return `
    ${header(profile, taste)}
    ${favouriteFour(ctx, profile, isMe)}
    ${show("stats") ? `<div class="stats">
      ${stat(taste.watchedCount, "watched")}
      ${stat(taste.hours, "hours")}
      ${stat(taste.hoursThisYear, "hours this year")}
      ${stat(taste.avg != null ? taste.avg.toFixed(1) : "–", "average ★")}
      ${stat(taste.wantCount, "marked")}
    </div>` : ""}
    ${show("style") ? `<div class="style-card">
      <p class="style">${esc(taste.style.label)}</p>
      <p class="sub">${esc(taste.style.note)}</p>
      ${summary ? `<p class="summary">${esc(summary)}</p>` : ""}
      ${summaryControl}
    </div>` : ""}
    ${panels ? `<div class="panels">${panels}</div>` : ""}
    ${show("favourites") && taste.favourites.length ? `<h3 class="h3">Highest rated</h3>
      <div class="row">${taste.favourites.map((f) => {
        const m = ctx.byId.get(f.id);
        return m ? `<div class="card">${poster(m)}<p class="cap">${starText(f.rating)}</p></div>` : "";
      }).join("")}</div>` : ""}
    ${show("achievements") ? achievementsBlock(ctx, { earned, evaluated, showcase: profile.showcase || [], isMe }) : ""}`;
}

export function meView(ctx) {
  const { taste, state, ui } = ctx;
  const profile = state.me.profile;
  const canAsk = taste.ratedCount >= 5;
  const control = !ui.aiReady ? "" : ui.summaryLoading
    ? `<p class="sub pulse">Claude is reading your ratings…</p>`
    : `<button class="btn sm" data-action="write-summary" ${canAsk ? "" : "disabled"}>${ICONS.spark}<span>${state.me.tasteSummary ? "Rewrite my taste summary" : "Write my taste summary"}</span></button>
       ${canAsk ? "" : `<p class="meta">Rate 5 movies to unlock this.</p>`}
       ${ui.summaryError ? `<p class="sub err">${esc(ui.summaryError)}</p>` : ""}`;
  return `<section class="sec taste-page" style="--accent:${ACCENT_COLOURS[profile.accent] || ACCENT_COLOURS.red}">
    ${recapBlock(ctx)}
    <div class="sec-h"><h2>Your taste</h2>
      <button class="btn sm" data-action="profile-edit">${ICONS.gear}<span>Customize</span></button></div>
    <p class="sub">Friends see this page, plus your reviews of movies they've watched too.</p>
    ${profile.hide.length ? `<p class="meta hidden-note">Hidden on your page right now: ${profile.hide.map((k) => esc(sectionLabel(k))).join(", ")}. <button class="link" data-action="profile-edit">Change</button></p>` : ""}
    ${!taste.watchedCount ? `<div class="taste-empty">${markeySays("Your taste page is blank for now. Mark a movie <b>Watched</b>, give it some stars, and this page fills itself in.", "think", 56)}<a class="btn pri" href="#search">Find a movie</a></div>` : ""}
    ${!profile.bio && !profile.tagline && !profile.favs.length ? `<button class="hint-card" data-action="profile-edit">
      <b>Make it yours</b><span>Write a bit about your taste, pick your favourite four and choose what friends see.</span></button>` : ""}
    ${tasteBlock(ctx, taste, { summary: state.me.tasteSummary, summaryControl: control, profile, earned: state.me.badges, evaluated: ctx.achievements, isMe: true })}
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
