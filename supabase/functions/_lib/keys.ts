// Supabase keys for server functions. Supabase gives functions two kinds:
// new ones (SUPABASE_PUBLISHABLE_KEYS / SUPABASE_SECRET_KEYS, JSON keyed by name) and the
// old ones (SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY), which stop working at the end
// of 2026. Use the new ones and fall back to the old only if a project has no new keys.
function pick(newName: string, oldName: string): string {
  try {
    const key = JSON.parse(Deno.env.get(newName) ?? "{}")?.default;
    if (typeof key === "string" && key) return key;
  } catch { /* not set or not JSON: fall through */ }
  const old = Deno.env.get(oldName);
  if (!old) throw new Error(`Missing Supabase key: ${newName}`);
  return old;
}

export const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
/** Safe for anyone: the same key the website uses. Data rules still apply. */
export const publishableKey = () => pick("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");
/** Skips the data rules. Server functions only, never the page. */
export const secretKey = () => pick("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");
