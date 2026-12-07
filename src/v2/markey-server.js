// v2: the server side of Markey. Runs inside supabase/functions/markey, never in the page.
// The page sends WHAT it wants (kind + small input), never a prompt: the server builds
// the prompt itself, so nobody can use our AI key for anything else.
//
// Limits are counted here, on the server, so nobody can reset their own.
import * as P from "../ai/prompts.js";
import { canUseAi, recordAi } from "../logic/limits.js";
import { text } from "../logic/validate.js";

const num = (v, lo, hi) => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const titles = (v, max) => (Array.isArray(v) ? v : []).map((t) => text(t, 120)).filter(Boolean).slice(0, max);
const movieIn = (m) => ({ title: text(m?.title, 120), year: num(m?.year, 1880, 2100), director: text(m?.director, 80) });

// Turns the page's input into the exact shape each prompt needs, dropping anything else.
const KINDS = {
  lookup: {
    prompt: (i) => P.lookupPrompt(text(i?.title, 120), num(i?.year, 1880, 2100)),
    parse: P.parseLookup,
    ok: (i) => Boolean(text(i?.title, 120).trim()),
  },
  details: {
    prompt: (i) => P.detailsPrompt(movieIn(i?.movie)),
    parse: P.parseDetails,
    ok: (i) => Boolean(text(i?.movie?.title, 120).trim()),
  },
  picks: {
    prompt: (i) => P.picksPrompt({
      ratedList: (Array.isArray(i?.ratedList) ? i.ratedList : []).slice(0, 40)
        .map((x) => ({ title: text(x?.title, 120), year: num(x?.year, 1880, 2100), rating: num(x?.rating, 0.5, 5) }))
        .filter((x) => x.title && x.rating),
      wantTitles: titles(i?.wantTitles, 40),
      avoidTitles: titles(i?.avoidTitles, 150),
    }),
    parse: P.parsePicks,
    ok: (i) => Array.isArray(i?.ratedList) && i.ratedList.length >= 3,
  },
  summary: {
    prompt: (i) => P.summaryPrompt({
      taste: {
        avg: num(i?.taste?.avg, 0.5, 5) ?? 3,
        ratedCount: num(i?.taste?.ratedCount, 0, 100000) ?? 0,
        style: { label: text(i?.taste?.style?.label, 40) },
        genres: (i?.taste?.genres || []).slice(0, 4).map((g) => ({ name: text(g?.name, 20), avg: num(g?.avg, 0.5, 5) ?? 3 })),
        decades: (i?.taste?.decades || []).slice(0, 2).map((d) => ({ name: text(d?.name, 10) })),
      },
      favourites: titles(i?.favourites, 8),
      lows: titles(i?.lows, 4),
    }),
    parse: P.parseSummary,
    ok: (i) => (num(i?.taste?.ratedCount, 0, 100000) ?? 0) >= 5,
  },
};

// usage row (markey_usage table) <-> the shape logic/limits.js uses
export const fromRow = (r) => ({ day: r?.day || "", used: r?.used || 0, picksDay: r?.picks_day || "", summaryAt: r?.summary_at ? Date.parse(r.summary_at) : 0 });
export const toRow = (u, userId) => ({ user_id: userId, day: u.day, used: u.used, picks_day: u.picksDay || null, summary_at: u.summaryAt ? new Date(u.summaryAt).toISOString() : null });

// callModel(prompt) -> parsed JSON from the AI. Returns { status, body, usage? }.
export async function handleMarkey(request, { usageRow, userId, callModel, now = new Date() }) {
  const kind = typeof request?.kind === "string" && Object.hasOwn(KINDS, request.kind) ? KINDS[request.kind] : null;
  if (!kind) return { status: 400, body: { error: "Unknown request." } };
  if (!kind.ok(request.input)) return { status: 400, body: { error: "Not enough to go on." } };

  const usage = fromRow(usageRow);
  const check = canUseAi(usage, request.kind, now);
  if (!check.ok) return { status: 429, body: { error: check.reason } };

  let answer;
  try {
    answer = await callModel(kind.prompt(request.input));
  } catch {
    return { status: 502, body: { error: "Markey couldn't answer that. Try again." } };
  }
  return {
    status: 200,
    body: { result: kind.parse(answer) },
    usage: toRow(recordAi(usage, request.kind, now), userId),
  };
}
