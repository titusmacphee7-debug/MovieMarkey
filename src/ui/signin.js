// v2: the screen you see when you're not signed in. Google only for now; Microsoft
// gets its own button once it's switched on in Supabase (docs/v2-setup.md, step 3).
import { markey, esc, ICONS } from "./dom.js";

// Three reasons to come in, in the app's own words. Each one is something the site really does.
const POINTS = ["Rate with half stars and write reviews", "Picks worked out from your own ratings", "A friend's review unlocks once you've watched it too"];

const GOOGLE_G = `<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 7l7.4 5.7c4.3-4 6.9-9.9 6.9-17.2z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.3 0-11.6-4.2-13.5-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>`;

export function signInView(ui) {
  return `<section class="sec signin">
    <div class="signin-card">
      ${markey("happy", 96)}
      <h1>MovieMarkey</h1>
      <p class="sub">Track what you've watched, mark what you want to see, and swap picks with friends.</p>
      <ul class="signin-points">${POINTS.map((p) => `<li>${ICONS.check}<span>${p}</span></li>`).join("")}</ul>
      <button class="btn pri big google" data-action="sign-in" data-provider="google"${ui.signingIn ? " disabled" : ""}>
        ${GOOGLE_G}<span>${ui.signingIn ? "Opening Google…" : "Continue with Google"}</span></button>
      ${ui.signInError ? `<p class="err" role="alert">${esc(ui.signInError)}</p>` : ""}
      <p class="meta">Free. We keep your name, photo and your movies. No ads, no tracking.<br>
        By continuing you agree to the <a href="terms.html">Terms</a> and <a href="privacy.html">Privacy Policy</a>.</p>
    </div>
  </section>`;
}
