// Tier list maker: the rules. Rank the movies you've watched into rows S, A, B, C and D.
// This file is math only: it never touches the page, the database or the browser's storage.
//   The screen       -> ui/views/tiers.js
//   Taps and drags   -> ui/tiers-events.js
//   Where it's kept  -> ui/tiers-state.js (THIS browser only, never the database)
//   The picture      -> ui/tiers-picture.js
//
// A tier list is { id, title, at, tiers: { S: [movie ids], A: [...], B: [...], C: [...], D: [...] } }.
// The order inside a row matters: left is best. A movie sits in one row at most.
//
// Every function here hands back a NEW list and leaves the old one alone.
// If you do this: change a list in place (list.tiers.S.push(id))
// Then this happens: Undo breaks, because "the list before" and "the list after" are the
// same object, so there is nothing to go back to.

export const TIERS = [
  { key: "S", word: "All-timers", colour: "#ff7f7f" },
  { key: "A", word: "Great", colour: "#ffbf7f" },
  { key: "B", word: "Good", colour: "#ffdf7f" },
  { key: "C", word: "Fine", colour: "#ffff7f" },
  { key: "D", word: "Not for me", colour: "#bfff7f" },
];
export const TIER_KEYS = TIERS.map((t) => t.key);
export const isTier = (k) => TIER_KEYS.includes(k);

export const MAX_LISTS = 12;    // tier lists kept on one device
export const TITLE_MAX = 40;    // letters in a list's name
export const MAX_MOVIES = 600;  // movies ranked in one list
export const DEFAULT_TITLE = "My movie tier list";

const emptyTiers = () => Object.fromEntries(TIER_KEYS.map((k) => [k, []]));
const cleanTitle = (t) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, TITLE_MAX);
const isId = (v) => typeof v === "string" && v.length > 0 && v.length <= 120;

export function newList(title = DEFAULT_TITLE, now = Date.now(), rand = Math.random) {
  return { id: `t${now.toString(36)}${Math.floor(rand() * 1e6).toString(36)}`, title: cleanTitle(title) || DEFAULT_TITLE, at: now, tiers: emptyTiers() };
}

export const emptySave = () => ({ v: 1, current: "", lists: [] });

// Whatever was in the browser's storage, made safe: wrong shapes are dropped, a movie that
// shows up twice keeps its first spot, and sizes are capped.
//
// If you do this: trust what's in storage as it is
// Then this happens: one broken save (an old version, a full disk, someone poking at it)
// makes the Tier list page crash every time it opens.
export function cleanSave(raw) {
  const out = emptySave();
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.lists)) return out;
  const usedIds = new Set();
  for (const l of raw.lists) {
    if (out.lists.length >= MAX_LISTS) break;
    if (!l || typeof l !== "object" || !isId(l.id) || usedIds.has(l.id)) continue;
    usedIds.add(l.id);
    const seen = new Set();
    const tiers = emptyTiers();
    for (const k of TIER_KEYS) {
      for (const id of Array.isArray(l.tiers?.[k]) ? l.tiers[k] : []) {
        if (!isId(id) || seen.has(id) || seen.size >= MAX_MOVIES) continue;
        seen.add(id);
        tiers[k].push(id);
      }
    }
    out.lists.push({ id: l.id, title: cleanTitle(l.title) || DEFAULT_TITLE, at: Number.isFinite(l.at) ? l.at : 0, tiers });
  }
  out.current = out.lists.some((l) => l.id === raw.current) ? raw.current : out.lists[0]?.id || "";
  return out;
}

// ---- the lists on this device -------------------------------------------------------
export const currentList = (save) => save.lists.find((l) => l.id === save.current) || save.lists[0] || null;
export const canAddList = (save) => save.lists.length < MAX_LISTS;

export function addList(save, list) {
  if (!canAddList(save)) return save;
  return { ...save, lists: [...save.lists, list], current: list.id };
}
export function putList(save, list) {
  return { ...save, lists: save.lists.map((l) => (l.id === list.id ? list : l)) };
}
export function removeList(save, id) {
  const lists = save.lists.filter((l) => l.id !== id);
  return { ...save, lists, current: save.current === id ? lists[0]?.id || "" : save.current };
}
export const selectList = (save, id) => (save.lists.some((l) => l.id === id) ? { ...save, current: id } : save);
export const renameList = (list, title) => ({ ...list, title: cleanTitle(title) || DEFAULT_TITLE });

// "Horror" when that name is free, else "Horror 2", "Horror 3"...
export function freeTitle(save, want = DEFAULT_TITLE) {
  const base = cleanTitle(want) || DEFAULT_TITLE;
  const taken = new Set(save.lists.map((l) => l.title.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let n = 2; n < 99; n++) {
    const t = `${base.slice(0, TITLE_MAX - 3)} ${n}`;
    if (!taken.has(t.toLowerCase())) return t;
  }
  return base;
}

// ---- moving movies ------------------------------------------------------------------
// Where a movie sits: { tier, index }, or null when it isn't ranked.
export function whereIs(list, id) {
  for (const k of TIER_KEYS) {
    const index = list.tiers[k].indexOf(id);
    if (index >= 0) return { tier: k, index };
  }
  return null;
}
export const countRanked = (list) => TIER_KEYS.reduce((n, k) => n + list.tiers[k].length, 0);
export const rankedIds = (list) => new Set(TIER_KEYS.flatMap((k) => list.tiers[k]));

// Put a movie in a row. `index` is its spot counted WITHOUT the movie itself (so dropping
// a movie just right of where it already was leaves it where it was). No index = the end.
// A tier of null takes it off the list (back to "Not ranked yet").
export function place(list, id, tier, index = Infinity) {
  if (!isId(id) || (tier !== null && !isTier(tier))) return list;
  const from = whereIs(list, id);
  if (!from && tier === null) return list;
  if (!from && countRanked(list) >= MAX_MOVIES) return list;
  const tiers = Object.fromEntries(TIER_KEYS.map((k) => [k, list.tiers[k].filter((x) => x !== id)]));
  if (tier !== null) {
    const at = Math.max(0, Math.min(tiers[tier].length, Number.isFinite(index) ? Math.round(index) : tiers[tier].length));
    tiers[tier].splice(at, 0, id);
    if (from && from.tier === tier && from.index === at) return list; // it didn't move
  }
  return { ...list, tiers };
}

// One spot left (-1) or right (+1) inside its row.
export function nudge(list, id, by) {
  const from = whereIs(list, id);
  if (!from) return list;
  return place(list, id, from.tier, from.index + (by < 0 ? -1 : 1));
}

// Up (-1) or down (+1) a row, landing at the end of it. Off the top or bottom: stays put.
export function shiftTier(list, id, by) {
  const from = whereIs(list, id);
  if (!from) return list;
  const to = TIER_KEYS[TIER_KEYS.indexOf(from.tier) + (by < 0 ? -1 : 1)];
  return to ? place(list, id, to) : list;
}

export const clearTiers = (list) => ({ ...list, tiers: emptyTiers() });

// Drop movies that shouldn't be on the list any more (you un-watched them, or the movie
// was removed). Hands back the same list when nothing changed.
export function prune(list, keep) {
  let changed = false;
  const tiers = Object.fromEntries(TIER_KEYS.map((k) => {
    const kept = list.tiers[k].filter((id) => keep(id));
    if (kept.length !== list.tiers[k].length) changed = true;
    return [k, kept];
  }));
  return changed ? { ...list, tiers } : list;
}

// ---- fill from your stars -------------------------------------------------------------
// 5 stars is S, 4 and 4½ are A, 3 and 3½ are B, 2 and 2½ are C, anything lower is D.
export function tierForRating(r) {
  if (typeof r !== "number" || !(r > 0)) return null;
  return r >= 5 ? "S" : r >= 4 ? "A" : r >= 3 ? "B" : r >= 2 ? "C" : "D";
}

// Sorts every rated movie that isn't ranked yet into the row its stars point to, best
// first. Movies you already placed by hand are never moved.
//   watched  [{ movie, e }] as the screen has them (e is { r: stars, at: when })
export function autoFill(list, watched) {
  const placed = rankedIds(list);
  const room = MAX_MOVIES - placed.size;
  const todo = watched
    .filter((x) => !placed.has(x.movie.id) && tierForRating(x.e.r))
    .sort((a, b) => b.e.r - a.e.r || (b.e.at || 0) - (a.e.at || 0) || a.movie.title.localeCompare(b.movie.title))
    .slice(0, Math.max(0, room));
  if (!todo.length) return { list, added: 0 };
  const tiers = Object.fromEntries(TIER_KEYS.map((k) => [k, [...list.tiers[k]]]));
  for (const x of todo) tiers[tierForRating(x.e.r)].push(x.movie.id);
  return { list: { ...list, tiers }, added: todo.length };
}

// ---- "Not ranked yet" -----------------------------------------------------------------
export const POOL_SORTS = { stars: "Highest rated", recent: "Watched lately", title: "A to Z", year: "Newest" };
const titleKey = (t) => String(t || "").replace(/^(the|an|a)\s+(?=\S)/i, "").toLowerCase();

// Your watched movies that aren't on the list yet, after the find box, the genre menu and
// the order you chose.
export function poolOf(list, watched, { q = "", genre = "", sort = "stars" } = {}) {
  const placed = rankedIds(list);
  const words = String(q).toLowerCase().split(/\s+/).filter(Boolean);
  const rows = watched.filter((x) => {
    if (placed.has(x.movie.id)) return false;
    if (genre && !(x.movie.genres || []).includes(genre)) return false;
    if (!words.length) return true;
    const hay = `${x.movie.title} ${x.movie.year || ""} ${x.movie.director || ""}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  const byTitle = (a, b) => titleKey(a.movie.title).localeCompare(titleKey(b.movie.title));
  const order = {
    stars: (a, b) => (b.e.r || 0) - (a.e.r || 0) || (b.e.at || 0) - (a.e.at || 0) || byTitle(a, b),
    recent: (a, b) => (b.e.at || 0) - (a.e.at || 0) || byTitle(a, b),
    title: byTitle,
    year: (a, b) => (b.movie.year || 0) - (a.movie.year || 0) || byTitle(a, b),
  };
  return rows.sort(order[sort] || order.stars);
}

// The genres of what's left to rank, most movies first: [["Drama", 12], ...]
export function poolGenres(list, watched) {
  const placed = rankedIds(list);
  const n = new Map();
  for (const x of watched) {
    if (placed.has(x.movie.id)) continue;
    for (const g of x.movie.genres || []) n.set(g, (n.get(g) || 0) + 1);
  }
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

// ---- dragging -------------------------------------------------------------------------
// Where a dragged poster would land among a row's posters. `rects` are the posters already
// in the row (NOT the one being dragged), in order, as { left, top, width, height }. The
// row wraps onto more lines when it's full, so this reads like text: find the line the
// pointer is on, then the first poster whose middle is right of the pointer.
export function dropIndex(rects, x, y) {
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (y < r.top) return i;                                   // above this line: it goes before it
    if (y <= r.top + r.height && x < r.left + r.width / 2) return i; // on this line, left of its middle
  }
  return rects.length;
}

// ---- sharing --------------------------------------------------------------------------
// The list as plain text, for pasting into a chat:
//   My movie tier list
//   S: Heat, Alien
//   A: Up
export function asText(list, titleOf) {
  const lines = TIER_KEYS
    .map((k) => [k, list.tiers[k].map((id) => titleOf(id)).filter(Boolean)])
    .filter(([, names]) => names.length)
    .map(([k, names]) => `${k}: ${names.join(", ")}`);
  return [list.title, ...lines].join("\n");
}

// "My Horror list!" -> "moviemarkey-my-horror-list.png"
export function fileName(title) {
  const slug = String(title || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return `moviemarkey-${slug || "tier-list"}.png`;
}

// ---- the picture ----------------------------------------------------------------------
// Where everything goes in the saved picture, in pixels. Working it out here (no canvas
// needed) means a test can check that nothing overlaps or falls off the edge.
//   Fewer than 60 movies: big posters. More: smaller ones, so the picture doesn't get
//   taller than a phone can comfortably show.
export function pictureLayout(list) {
  const total = countRanked(list);
  const W = 1200;
  const pad = 36;
  const label = 132;
  const gap = total > 60 ? 6 : 8;
  const perRow = total > 140 ? 16 : total > 60 ? 12 : 9;
  const inner = W - pad * 2 - label - gap * 2;
  const tw = Math.floor((inner - gap * (perRow - 1)) / perRow);
  const th = Math.round(tw * 1.5);
  const headH = 132;
  const footH = 64;
  const rowGap = 6;
  let y = headH;
  const rows = TIERS.map((t) => {
    const ids = list.tiers[t.key];
    const lines = Math.max(1, Math.ceil(ids.length / perRow));
    const h = lines * th + (lines - 1) * gap + gap * 2;
    const tiles = ids.map((id, i) => ({
      id,
      x: pad + label + gap + (i % perRow) * (tw + gap),
      y: y + gap + Math.floor(i / perRow) * (th + gap),
      w: tw,
      h: th,
    }));
    const row = { key: t.key, word: t.word, colour: t.colour, x: pad, y, w: W - pad * 2, h, label, tiles };
    y += h + rowGap;
    return row;
  });
  return { width: W, height: y - rowGap + footH, pad, headH, footH, rows, total };
}
