// The settings panel, in sections: Appearance, Browsing and Sound (kept on this device),
// Your picks and Privacy (saved to your account), Watch on TV, Your data, Account.
// Opens from the gear in the header. On a computer it's a wide panel with the section
// list on the left; on a phone it's one column with a row of section chips at the top.
import { esc, ICONS, markey } from "./dom.js";
import { getPrefs, START_TABS } from "./prefs.js";
import { TMDB_CREDIT } from "../v2/tmdb.js";
import { getRecent } from "./recent-searches.js";
import { themeBlock } from "./theme-picker.js";
import { publicBlock } from "./public-profile.js"; // the public profile link (NOD-443)
import TMDB_LOGO from "../assets/tmdb-logo.svg";

const AGES = [["any", "Any"], ["G", "G"], ["PG", "PG"], ["PG-13", "PG-13"], ["R", "R"]];

const toggle = (id, on, label, sub = "") => `<label class="tgl" for="${id}">
  <span><b>${label}</b>${sub ? `<span class="meta">${sub}</span>` : ""}</span>
  <input type="checkbox" id="${id}" ${on ? "checked" : ""}><span class="knob" aria-hidden="true"></span></label>`;

// One labelled row that isn't a switch: a title and note on top, the control underneath.
const row = (label, sub, control) => `<div class="set-row"><b>${label}</b>${sub ? `<span class="meta">${sub}</span>` : ""}${control}</div>`;

// The sections, in order. The list on the left (a chip row on phones) jumps to each one.
// `web` sections only exist on the website, `keys` ones only where there's a keyboard and mouse.
const SECTIONS = [
  ["look", "Appearance"], ["browse", "Browsing"], ["sound", "Sound"], ["picks", "Your picks"],
  ["privacy", "Privacy"], ["tv", "Watch on TV", "web"], ["data", "Your data"], ["account", "Account"],
];

// A section is a card with a header, so related settings sit together with room around them.
const section = (id, title, note, body) => `<section class="set-sec" id="set-${id}" aria-labelledby="set-${id}-h">
    <header><h3 id="set-${id}-h" tabindex="-1">${title}</h3>${note ? `<span class="set-note">${note}</span>` : ""}</header>
    ${body}
  </section>`;

export function settingsView(ctx) {
  const prefs = getPrefs();
  const s = ctx.settings;
  const ex = s.exclude;
  const shared = ctx.state.mode === "shared";
  const ui = ctx.ui;
  const web = ctx.state.platform === "web";
  const movieName = (id) => ctx.byId.get(id) ? `${ctx.byId.get(id).title} (${ctx.byId.get(id).year || "?"})` : id;
  const recent = getRecent().length;
  const shown = SECTIONS.filter(([, , only]) => only !== "web" || web);
  const lit = shown.some(([id]) => id === ui.setSection) ? ui.setSection : shown[0][0];

  return `<div class="sheet-bg" data-action="close"></div>
  <aside class="side set" id="settings-panel" role="dialog" aria-modal="true" aria-labelledby="settings-title">
    <div class="set-top">
      <div class="says">${markey("happy", 44)}<h2 id="settings-title">Settings</h2></div>
      <button class="x" data-action="close" aria-label="Close">${ICONS.close}</button>
    </div>
    <div class="set-wrap">
    <nav class="set-nav" aria-label="Settings sections">
      ${shown.map(([id, name]) => `<button type="button" data-set-jump="${id}"${id === lit ? ' aria-current="true"' : ""}>${name}</button>`).join("")}
    </nav>
    <div class="set-body">

    ${section("look", "Appearance", "on this device", `
      ${themeBlock(prefs.theme)}
      <div class="set-rows">${toggle("set-motion", prefs.reduceMotion, "Reduce animations", "Turns off transitions, confetti and the billboard moving by itself")}</div>`)}

    ${section("browse", "Browsing", "on this device", `
      ${row("Open MovieMarkey on", "The tab you land on when you open the site.",
        `<div class="seg small" role="group" aria-label="Open MovieMarkey on">${START_TABS.map(([k, v]) => `<button data-starttab="${k}" aria-selected="${prefs.startTab === k}">${v}</button>`).join("")}</div>`)}
      <div class="set-rows">
        ${toggle("set-billboard", prefs.billboardAuto, "Billboard plays by itself", "The big pick on Home moves to the next one every few seconds")}
        ${toggle("set-sort", prefs.rememberSort, "Remember how I sort my Library", "Keeps your Sort choice for next time")}
        <div class="keys-only">
          ${toggle("set-hover", prefs.hoverPreview, "Poster previews", "Point at a poster to see more about the movie")}
          ${toggle("set-keys", prefs.shortcuts, "Keyboard shortcuts")}
        </div>
      </div>
      <div class="keys-help${prefs.shortcuts ? "" : " off"}">
        <ul class="keys">
          <li><kbd>/</kbd><span>Jump to Search</span></li>
          <li><kbd>1</kbd>–<kbd>5</kbd><span>Home, Search, Library, Friends, Taste</span></li>
          <li><kbd>,</kbd><span>Open Settings</span></li>
          <li><kbd>M</kbd><span>Mark the movie that's open</span></li>
          <li><kbd>Esc</kbd><span>Close what's open, or go back to all friends</span></li>
        </ul>
      </div>`)}

    ${section("sound", "Sound", "on this device", `
      <div class="set-rows">
        ${toggle("set-muted", prefs.muted, "Mute all sounds")}
        <label class="range" for="set-volume"><span>Volume</span>
          <input type="range" id="set-volume" min="0" max="100" step="5" value="${Math.round(prefs.volume * 100)}" ${prefs.muted ? "disabled" : ""}>
          <span class="meta">${Math.round(prefs.volume * 100)}%</span></label>
      </div>
      <button class="link" data-action="sound-test" ${prefs.muted ? "disabled" : ""}>Play a test sound</button>`)}

    ${section("picks", "Your picks", "For You, Up next and the quick start", `
      ${row("Taste starter", ctx.state.me.starter ? `Loves: ${esc((ctx.state.me.starter.love || []).join(", ") || "none")}. Skips: ${esc((ctx.state.me.starter.skip || []).join(", ") || "none")}.` : "Tell Markey which genres you love or skip to get picks before you've rated much.",
        `<button class="btn sm" data-action="starter-open">${ctx.state.me.starter ? "Edit my taste starter" : "Start my taste starter"}</button>`)}
      ${row("Exclude", "Never show these in For You, Up next, Ask Markey or the quick start.", `
        <input id="exclude-input" list="exclude-list" autocomplete="off" placeholder="Actor, director, genre or movie">
        <datalist id="exclude-list"></datalist>
        ${ui.excludeMiss ? `<p class="sub err">No actor, director, genre or movie called “${esc(ui.excludeMiss)}”. Pick one from the list.</p>` : ""}
        ${ex.people.length + ex.genres.length + ex.movies.length ? `<div class="fchips">
          ${ex.people.map((p) => `<button class="chip on" data-unexclude="people" data-v="${esc(p)}">${esc(p)} ✕</button>`).join("")}
          ${ex.genres.map((g) => `<button class="chip on" data-unexclude="genres" data-v="${esc(g)}">${esc(g)} ✕</button>`).join("")}
          ${ex.movies.map((id) => `<button class="chip on" data-unexclude="movies" data-v="${esc(id)}">${esc(movieName(id))} ✕</button>`).join("")}
        </div>` : ""}`)}
      ${row("Age rating", "Highest US age rating to show in your picks.",
        `<div class="seg small" role="group" aria-label="Highest age rating">${AGES.map(([k, v]) => `<button data-maxrating="${k}" aria-selected="${s.maxRating === k}">${v}</button>`).join("")}</div>`)}
      <div class="set-rows">
        ${s.maxRating !== "any" ? toggle("set-unrated", s.hideUnrated, "Also hide unrated movies", "Many older and foreign films have no US rating") : ""}
        ${toggle("set-insearch", s.excludeInSearch, "Hide excluded movies from Search too")}
      </div>
      <p class="meta set-foot">Detailed topic warnings (like violence or animal harm) aren't available yet. Age ratings are a guide, not a guarantee.</p>`)}

    ${section("privacy", "Privacy", "", `
      ${row("Who can see your taste profile", "Who can open your taste profile and movies. Reviews still only show to people who've watched that movie.", `
        <div class="seg small" role="group" aria-label="Who sees your taste profile">
          <button data-visibility="friends" aria-selected="${s.profileVisibility === "friends"}">Friends only</button>
          <button data-visibility="everyone" aria-selected="${s.profileVisibility === "everyone"}">${web ? "Everyone on MovieMarkey" : "Everyone on the page"}</button>
        </div>`)}
      ${web ? publicBlock(ctx) : ""}`)}

    ${web ? section("tv", "Watch on your TV", "Roku", tvBlock(ui)) : ""}

    ${section("data", "Your data", "", `
      <div class="btns">
        <button class="btn sm" data-action="export">Copy my data</button>
        <button class="btn sm" data-action="export-file">Download my data</button>
        <button class="btn sm" data-action="privacy">What we store</button>
      </div>
      ${ui.exportText ? `<textarea id="export-text" rows="6" readonly aria-label="Your data">${esc(ui.exportText)}</textarea>` : ""}
      ${recent ? `<p class="meta">Your ${recent} recent search${recent === 1 ? " is" : "es are"} kept in this browser only. <button class="link" data-action="recent-clear">Forget ${recent === 1 ? "it" : "them"}</button></p>` : ""}
      <div class="set-sub">
        <h4>Import from Letterboxd</h4>
        <p class="meta">Bring over the films you've watched, your ratings, reviews and watchlist. You check everything before it's saved.</p>
        <div class="btns"><button class="btn sm" id="lb-open" data-lb="open">${ICONS.download}Import from Letterboxd</button></div>
      </div>
      ${web ? `<div class="set-sub">${importBlock(ui)}</div>` : ""}`)}

    ${section("account", web ? "Account" : "Account and about", "", `
      ${web ? `<div class="btns"><button class="btn sm" data-action="sign-out">Sign out</button></div>` : ""}
      <div class="set-danger">
      ${web ? webDelete(ui) : ui.confirmDelete
        ? `<div class="danger"><p><b>Delete everything?</b> Your movies, ratings, reviews, friends and settings${shared ? " are erased from this page for everyone" : " are erased from this device"}. This can't be undone. Copy your data first if you want a backup.</p>
           <div class="btns"><button class="btn sm danger-btn" data-action="delete-mine">Yes, delete everything</button><button class="btn sm" data-action="delete-cancel">Keep my data</button></div></div>`
        : `<button class="link" data-action="delete-ask">Delete my data</button>`}
      </div>
      ${web ? `<div class="set-sub">
        <h4>About</h4>
        <p class="meta"><a href="privacy.html" target="_blank" rel="noopener">Privacy Policy</a> · <a href="terms.html" target="_blank" rel="noopener">Terms</a></p>
        <div class="credit"><a href="https://www.themoviedb.org" target="_blank" rel="noopener" aria-label="TMDB">${TMDB_LOGO}</a>
          <p class="meta">Posters and movie details from TMDB. ${esc(TMDB_CREDIT)}</p></div>
      </div>` : ""}`)}

    </div>
    </div>
  </aside>`;
}

// v2: bring your movies over from the Claude version (its Settings → Copy my data).
function importBlock(ui) {
  const p = ui.importPreview;
  return `<h4>Bring your v1 movies</h4>
    <p class="meta">In the old MovieMarkey, open Settings and tap Copy my data. Paste it here.</p>
    <textarea id="import-text" rows="4" aria-label="Paste your v1 data" placeholder="Paste here">${esc(ui.importText)}</textarea>
    ${ui.importError ? `<p class="err">${esc(ui.importError)}</p>` : ""}
    ${p ? `<p><b>Ready:</b> ${p.counts.movies} movie${p.counts.movies === 1 ? "" : "s"} and ${p.counts.reviews} review${p.counts.reviews === 1 ? "" : "s"}. Anything you've already done here stays as it is.</p>
      <div class="btns"><button class="btn sm pri" data-action="import-go">Bring them over</button><button class="btn sm" data-action="import-cancel">Cancel</button></div>`
      : `<button class="btn sm" data-action="import-check">Check it</button>`}`;
}

// v2: the Roku app. Download it, install it on the TV (roku.html explains), then type the
// code the TV shows here. The TV can then see your picks and mark movies. See supabase/functions/tv.
function tvBlock(ui) {
  return `<p class="sub">See Markey's picks and your Up next on a Roku TV, and mark movies from the couch.</p>
    <div class="btns">
      <a class="btn sm pri" href="roku/MovieMarkey-Roku.zip" download="MovieMarkey-Roku.zip">${ICONS.download}Download for Roku</a>
      <a class="btn sm" href="roku.html" target="_blank" rel="noopener">How to install it</a>
    </div>
    <label class="tvlabel" for="tv-code">Code on your TV</label>
    <div class="tvcode">
      <input id="tv-code" value="${esc(ui.tvCode || "")}" maxlength="9" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABC123" aria-describedby="tv-msg">
      <button class="btn sm" data-action="tv-link" ${ui.tvBusy ? "disabled" : ""}>${ui.tvBusy ? "Linking..." : "Link TV"}</button>
    </div>
    <p id="tv-msg" class="${ui.tvErr ? "err" : "meta"}">${esc(ui.tvMsg || "Open MovieMarkey on the TV to see its code.")}</p>
    <button class="link" data-action="tv-unlink">Unlink all my TVs</button>`;
}

// v2: deleting removes your whole account, not just your movies.
function webDelete(ui) {
  return ui.confirmDelete
    ? `<div class="danger"><p><b>Delete your account?</b> Your movies, ratings, reviews, friends and settings are erased, and you're signed out. This can't be undone. Copy your data first if you want a backup.</p>
       <div class="btns"><button class="btn sm danger-btn" data-action="delete-account">Yes, delete my account</button><button class="btn sm" data-action="delete-cancel">Keep my account</button></div></div>`
    : `<button class="link" data-action="delete-ask">Delete my account</button>`;
}
