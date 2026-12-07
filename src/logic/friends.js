// Friend requests, Watch together, You vs them, and the activity feed. Pure functions,
// tested in tests/friends.test.js.
//
// How friend requests work in v1: each person's record lists the people THEY added
// (`friends`). You're friends when you've both added each other. If someone added you
// and you haven't added them, that's a request. v2 uses a friendships table instead
// (supabase/migrations), with the same meaning.
import { friendView } from "./privacy.js";

export function relationships(meId, me, people) {
  const mine = new Set(me.friends || []);
  const ignored = new Set(me.ignored || []);
  const out = { friends: [], incoming: [], outgoing: [], others: [] };
  for (const [id, p] of people) {
    if (id === meId || !p.doc?.joinedAt) continue;
    const theyAdded = (p.doc.friends || []).includes(meId);
    if (mine.has(id) && theyAdded) out.friends.push(id);
    else if (mine.has(id)) out.outgoing.push(id);
    else if (theyAdded && !ignored.has(id)) out.incoming.push(id);
    else out.others.push(id);
  }
  return out;
}

// Movies you've both Marked.
export function watchTogether(myEntries, theirEntries) {
  return Object.keys(myEntries || {})
    .filter((id) => myEntries[id]?.s === "want" && theirEntries?.[id]?.s === "want");
}

// What you agree on, what you don't, and what they loved that you haven't seen.
export function youVsThem(myEntries, theirEntries, { hidden = {} } = {}) {
  const bothLoved = [];
  const disagreements = [];
  const theirFaves = [];
  for (const [id, t] of Object.entries(theirEntries || {})) {
    if (t?.s !== "watched" || typeof t.r !== "number") continue;
    const m = myEntries?.[id];
    if (m?.s === "watched" && typeof m.r === "number") {
      if (m.r >= 4 && t.r >= 4) bothLoved.push({ id, mine: m.r, theirs: t.r });
      if (Math.abs(m.r - t.r) >= 1.5) disagreements.push({ id, mine: m.r, theirs: t.r, gap: Math.abs(m.r - t.r) });
    } else if (t.r >= 4 && m?.s !== "watched" && !hidden[id]) {
      theirFaves.push({ id, theirs: t.r });
    }
  }
  bothLoved.sort((a, b) => b.mine + b.theirs - (a.mine + a.theirs));
  disagreements.sort((a, b) => b.gap - a.gap);
  theirFaves.sort((a, b) => b.theirs - a.theirs);
  return { bothLoved, disagreements, theirFaves };
}

// Friends' recent activity, newest first. Review TEXT is never included: only whether
// you can read it yet (the privacy gate), so the feed can't leak a spoiler.
export function activityFeed(friends, myEntries, { now = Date.now(), days = 30, limit = 20 } = {}) {
  const since = now - days * 86400000;
  const events = [];
  for (const f of friends) {
    for (const [movieId, e] of Object.entries(f.entries || {})) {
      if (!e?.at || e.at < since) continue;
      if (e.s === "watched") events.push({ who: f.id, movieId, kind: e.r ? "rated" : "watched", rating: e.r ?? null, at: e.at });
      else if (e.s === "want") events.push({ who: f.id, movieId, kind: "marked", at: e.at });
    }
    const gated = friendView(f.entries, f.reviews, myEntries);
    for (const row of gated.rows) {
      const at = f.reviews?.[row.movieId]?.at || 0;
      if (row.hasReview && at >= since) events.push({ who: f.id, movieId: row.movieId, kind: "reviewed", locked: row.locked, at });
    }
  }
  return events.sort((a, b) => b.at - a.at).slice(0, limit);
}
