// v2: signing in with Google (and later Microsoft), through Supabase.
// The build uses this file in place of auth.js for the website (build.mjs).
//
// If you do this: switch flowType back to "implicit"
// Then this happens: the sign-in answer comes back in the #part of the address, which is
// where MovieMarkey keeps the tab you're on, and the two fight.
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "../v2/config.js";
import { rememberFriend } from "../v2/friend-link.js";

// This tab's storage, or null where the browser blocks it.
export function tabStorage() {
  try { return window.sessionStorage; } catch { return null; }
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

// Where Google sends you back: this page, keeping ?friend= if you came from a friend link.
function backHere() {
  const u = new URL(location.href);
  u.hash = "";
  u.searchParams.delete("code");
  return u.toString();
}

export const auth = {
  available: true,
  // provider: "google" (on) or "azure" (Microsoft: not switched on yet)
  async signIn(provider = "google") {
    rememberFriend(location.href, tabStorage());
    const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: backHere() } });
    if (error) throw error;
  },
  async signOut() {
    await supabase.auth.signOut();
    location.reload();
  },
  // Deletes your sign-in account on the server. The database then deletes everything
  // that belongs to it (every table points at your account with "on delete cascade").
  // The TV app (Roku): link a TV by its code, count linked TVs, unlink them all.
  // action: "claim" (with code), "devices" or "unlink". See supabase/functions/tv.
  async tv(action, extra = {}) {
    const { data, error } = await supabase.functions.invoke("tv", { body: { action, ...extra } });
    if (error) {
      // The server's own message ("That code didn't work...") is more useful than "non-2xx".
      let msg = "";
      try { msg = (await error.context?.json?.())?.error || ""; } catch { /* not JSON */ }
      throw new Error(msg || "Couldn't reach MovieMarkey. Try again in a minute.");
    }
    return data;
  },
  async deleteAccount() {
    const { error } = await supabase.functions.invoke("movies", { body: { deleteAccount: true } });
    if (error) throw error;
    await supabase.auth.signOut();
  },
};
