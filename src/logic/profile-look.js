// Your display name and picture (NOD-461): checked here before they're saved to the
// profiles table, so every friend's screen gets something sensible.
//
// If you do this: raise NAME_MAX past 60
// Then this happens: the database refuses the save (profiles.display_name is at most 60).

export const NAME_MAX = 30;

// Spaces squashed, invisible control characters dropped.
export const cleanDisplayName = (v) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();

// { name, avatarUrl } -> the same, cleaned, or null if the name is empty or too long.
// avatarUrl is "" (your initial), a drawn picture's address, or your sign-in photo;
// anything not starting https:// becomes "" (the database only takes https).
export function validProfileLook({ name, avatarUrl } = {}) {
  const n = cleanDisplayName(name);
  if (!n || n.length > NAME_MAX) return null;
  const url = typeof avatarUrl === "string" && avatarUrl.startsWith("https://") && avatarUrl.length <= 500 ? avatarUrl : "";
  return { name: n, avatarUrl: url };
}
