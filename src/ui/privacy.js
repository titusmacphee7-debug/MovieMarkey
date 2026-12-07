// "What we store": a plain list of everything MovieMarkey saves, and what it doesn't.
import { ICONS, markey, esc } from "./dom.js";

export function privacyView(ui) {
  return `<div class="sheet-bg" data-action="close"></div>
  <article class="sheet" role="dialog" aria-modal="true" aria-labelledby="privacy-title">
    <button class="x" data-action="close" aria-label="Close">${ICONS.close}</button>
    <div class="says">${markey("happy", 56)}<h2 id="privacy-title">What we store</h2></div>
    <p>MovieMarkey only keeps things to do with movies.</p>
    <h3>Saved about you</h3>
    <ul class="plain">
      <li>Movies you mark Watched or Marked, and when</li>
      <li>Your ratings and reviews</li>
      <li>Who you've added as a friend or ignored, recommendations you send, and which ones you dismissed</li>
      <li>Movies you marked Not interested</li>
      <li>Your settings: exclude lists, age-rating limit and who can see your profile</li>
      <li>Your taste summary, if you ask Markey for one, and your saved Ask Markey picks</li>
      <li>Your taste starter (genres you love or skip), if you fill it in</li>
      <li>Which tips you've closed, and how many times you used Markey today (for the daily limit)</li>
    </ul>
    <h3>Shared, not tied to you</h3>
    <ul class="plain"><li>Movies people add, and overviews and cast that Markey looks up</li></ul>
    <h3>On this device only</h3>
    <ul class="plain"><li>Sound volume, mute and Reduce animations</li></ul>
    <h3>Never saved</h3>
    <ul class="plain">
      <li>No email, phone number or location</li>
      <li>Your name and photo come from your sign-in each time the page opens. They're never saved.</li>
      <li>No ads, tracking or analytics</li>
    </ul>
    <h3>Who sees what</h3>
    <ul class="plain">
      <li>Friends (people you've both added) see your taste profile, your ratings and what you've watched. Everyone else on the page sees your name, so they can add you.</li>
      <li>Your reviews only show to friends who've watched that movie too. This stops spoilers. It runs in the page, so it isn't a lock against someone who digs into the raw data.</li>
      <li>When you tap a Markey button, the movies and ratings it needs are sent to Claude to answer.</li>
      <li>The page's owner can see everything stored here, like any website owner.</li>
      <li>Friends are invited as Editors so they can save their own movies. Editors can also change the page itself, so only invite people you trust.</li>
    </ul>
    <h3>Your copy</h3>
    <p class="sub">Copy everything saved about you, as text. Useful for keeping a backup, or moving to MovieMarkey's own website later.</p>
    <button class="btn sm" data-action="export">Copy my data</button>
    ${ui.exportText ? `<label class="h3" for="export-text">Couldn't copy automatically. Select it all and copy:</label>
      <textarea id="export-text" rows="8" readonly>${esc(ui.exportText)}</textarea>` : ""}
  </article>`;
}
