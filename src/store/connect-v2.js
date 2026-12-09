// v2: where data is saved on MovieMarkey's own website. The build uses this file in place
// of connect.js (build.mjs). Not signed in? Throws { code: "not_signed_in" } and the app
// shows the sign-in screen.
import { supabase, tabStorage } from "./auth-v2.js";
import { takeFriend } from "../v2/friend-link.js";
import { createSupabaseAdapter } from "./adapters/supabase.js";

export async function chooseAdapter() {
  const { data } = await supabase.auth.getSession(); // also finishes a sign-in that just came back
  const url = new URL(location.href);
  if (url.searchParams.has("code")) {
    url.searchParams.delete("code");
    history.replaceState(null, "", url.toString());
  }
  if (!data?.session) throw { code: "not_signed_in" };
  // Opened a friend link (?friend=<their id>)? Show that person so you can add them.
  const friend = takeFriend(url.toString(), tabStorage());
  return createSupabaseAdapter(supabase, { extraIds: friend ? [friend] : [] });
}
