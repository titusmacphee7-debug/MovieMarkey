// The settings sidebar: theme, sound and motion (this device), exclude lists, age limit,
// profile visibility, and your data. Opens from the gear in the header.
import { esc, ICONS, markey } from "./dom.js";
import { getPrefs } from "./prefs.js";
import { GENRES } from "../logic/catalog.js";
import { peopleIndex } from "../logic/filter.js";
import { TMDB_CREDIT } from "../v2/tmdb.js";
import { getRecent } from "./recent-searches.js";
import { themeBlock } from "./theme-picker.js";
import TMDB_LOGO from "../assets/tmdb-logo.svg";

const AGES = [["any", "Any"], ["G", "G"], ["PG", "PG"], ["PG-13", "PG-13"], ["R", "R"]];

const toggle = (id, on, label, sub = "") => `<label class="tgl" for="${id}">
  <span><b>${label}</b>${sub ? `<span class="meta">${sub}</span>` : ""}</span>
  <input type="checkbox" id="${id}" ${on ? "checked" : ""}><span class="knob" aria-hidden="true"></span></label>`;

export function settingsView(ctx) {
  const prefs = getPrefs();
  const s = ctx.settings;
  const ex = s.exclude;
  const shared = ctx.state.mode === "shared";
  const ui = ctx.ui;
  const web = ctx.state.platform === "web";
  const movieName = (id) => ctx.byId.get(id) ? `${ctx.byId.get(id).title} (${ctx.byId.get(id).year || "?"})` : id;

  return `<div class="sheet-bg" data-action="close"></div>
  <aside class="side" role="dialog" aria-modal="true" aria-labelledby="settings-title">
    <button class="x" data-action="close" aria-label="Close">${ICONS.close}</button>
    <div class="says">${markey("happy", 44)}<h2 id="settings-title">Settings</h2></div>

    ${themeBlock(prefs.theme)}

    <h3>Sound <span class="meta">on this device</span></h3>
    ${toggle("set-muted", prefs.muted, "Mute all sounds")}
    <label class="range" for="set-volume"><span>Volume</span>
      <input type="range" id="set-volume" min="0" max="100" step="5" value="${Math.round(prefs.volume * 100)}" ${prefs.muted ? "disabled" : ""}>
      <span class="meta">${Math.round(prefs.volume * 100)}%</span></label>
    <button class="link" data-action="sound-test" ${prefs.muted ? "disabled" : ""}>Play a test sound</button>

    <h3>Motion <span class="meta">on this device</span></h3>
    ${toggle("set-motion", prefs.reduceMotion, "Reduce animations", "Turns off transitions and confetti")}

    <h3>Exclude</h3>
    <p class="sub">Never show these in For You, Up next, Ask Markey or the quick start.</p>
    <input id="exclude-input" list="exclude-list" autocomplete="off" placeholder="Actor, director, genre or movie">
    <datalist id="exclude-list">
      ${GENRES.map((g) => `<option value="${g}">Genre</option>`).join("")}
      ${peopleIndex(ctx.allMovies).map((p) => `<option value="${esc(p.name)}">Actor or director</option>`).join("")}
      ${ctx.allMovies.map((m) => `<option value="${esc(`${m.title} (${m.year || "?"})`)}">Movie</option>`).join("")}
    </datalist>
    ${ui.excludeMiss ? `<p class="sub err">No actor, director, genre or movie called “${esc(ui.excludeMiss)}”. Pick one from the list.</p>` : ""}
    <div class="fchips">
      ${ex.people.map((p) => `<button class="chip on" data-unexclude="people" data-v="${esc(p)}">${esc(p)} ✕</button>`).join("")}
      ${ex.genres.map((g) => `<button class="chip on" data-unexclude="genres" data-v="${esc(g)}">${esc(g)} ✕</button>`).join("")}
      ${ex.movies.map((id) => `<button class="chip on" data-unexclude="movies" data-v="${esc(id)}">${esc(movieName(id))} ✕</button>`).join("")}
    </div>

    <h3>Age rating</h3>
    <p class="sub">Highest US age rating to show in your picks.</p>
    <div class="seg small" role="group" aria-label="Highest age rating">${AGES.map(([k, v]) => `<button data-maxrating="${k}" aria-selected="${s.maxRating === k}">${v}</button>`).join("")}</div>
    ${s.maxRating !== "any" ? toggle("set-unrated", s.hideUnrated, "Also hide unrated movies", "Many older and foreign films have no US rating") : ""}
    ${toggle("set-insearch", s.excludeInSearch, "Hide excluded movies from Search too")}
    <p class="meta">Detailed topic warnings (like violence or animal harm) aren't available yet. Age ratings are a guide, not a guarantee.</p>

    <h3>Privacy</h3>
    <div class="seg small" role="group" aria-label="Who sees your taste profile">
      <button data-visibility="friends" aria-selected="${s.profileVisibility === "friends"}">Friends only</button>
      <button data-visibility="everyone" aria-selected="${s.profileVisibility === "everyone"}">${web ? "Everyone on MovieMarkey" : "Everyone on the page"}</button>
    </div>
    <p class="meta">Who can open your taste profile and movies. Reviews still only show to people who've watched that movie.</p>

    ${web ? tvBlock(ui) : ""}

    <h3>Your data</h3>
    <div class="btns">
      <button class="btn sm" data-action="export">Copy my data</button>
      <button class="btn sm" data-action="export-file">Download my data</button>
      <button class="btn sm" data-action="privacy">What we store</button>
    </div>
    ${ui.exportText ? `<textarea id="export-text" rows="6" readonly aria-label="Your data">${esc(ui.exportText)}</textarea>` : ""}
    ${getRecent().length ? `<p class="meta">Your ${getRecent().length} recent search${getRecent().length === 1 ? " is" : "es are"} kept in this browser only. <button class="link" data-action="recent-clear">Forget ${getRecent().length === 1 ? "it" : "them"}</button></p>` : ""}
    <h3>Import from Letterboxd</h3>
    <p class="meta">Bring over the films you've watched, your ratings, reviews and watchlist. You check everything before it's saved.</p>
    <div class="btns"><button class="btn sm" id="lb-open" data-lb="open">${ICONS.download}Import from Letterboxd</button></div>
    ${web ? importBlock(ui) : ""}
    ${web ? webDelete(ui) : ui.confirmDelete
      ? `<div class="danger"><p><b>Delete everything?</b> Your movies, ratings, reviews, friends and settings${shared ? " are erased from this page for everyone" : " are erased from this device"}. This can't be undone. Copy your data first if you want a backup.</p>
         <div class="btns"><button class="btn sm danger-btn" data-action="delete-mine">Yes, delete everything</button><button class="btn sm" data-action="delete-cancel">Keep my data</button></div></div>`
      : `<button class="link" data-action="delete-ask">Delete my data</button>`}
    <div class="keys-help">
      <h3>Keyboard shortcuts</h3>
      <ul class="keys">
        <li><kbd>/</kbd><span>Jump to Search</span></li>
        <li><kbd>1</kbd>–<kbd>5</kbd><span>Home, Search, Library, Friends, Taste</span></li>
        <li><kbd>,</kbd><span>Open Settings</span></li>
        <li><kbd>M</kbd><span>Mark the movie that's open</span></li>
        <li><kbd>Esc</kbd><span>Close what's open, or go back to all friends</span></li>
      </ul>
    </div>
    ${web ? `<h3>Account</h3>
    <div class="btns"><button class="btn sm" data-action="sign-out">Sign out</button></div>
    <h3>About</h3>
    <p class="meta"><a href="privacy.html" target="_blank" rel="noopener">Privacy Policy</a> · <a href="terms.html" target="_blank" rel="noopener">Terms</a></p>
    <div class="credit"><a href="https://www.themoviedb.org" target="_blank" rel="noopener" aria-label="TMDB">${TMDB_LOGO}</a>
      <p class="meta">Posters and movie details from TMDB. ${esc(TMDB_CREDIT)}</p></div>` : ""}
  </aside>`;
}

// v2: bring your movies over from the Claude version (its Settings → Copy my data).
function importBlock(ui) {
  const p = ui.importPreview;
  return `<h3>Bring your v1 movies</h3>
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
  return `<h3 id="tv-title">Watch on your TV <span class="meta">Roku</span></h3>
    <p class="sub">See Markey's picks and your Up next on a Roku TV, and mark movies from the couch.</p>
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
