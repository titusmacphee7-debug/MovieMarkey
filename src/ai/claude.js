// Everything that asks Claude something. Claude remembers nothing between calls,
// so every prompt carries all the data it needs and says exactly what to send back.
import { GENRES, cleanMovie } from "../logic/catalog.js";

let samplePromise = null;
export function getSample() {
  if (!samplePromise) {
    samplePromise = window.claude?.use ? window.claude.use("sample").catch(() => null) : Promise.resolve(null);
  }
  return samplePromise;
}

// Every request uses the "quick" tier: the cheapest one.
async function askJson(prompt, tier = "quick") {
  const sample = await getSample();
  if (!sample) throw { code: "not_granted", message: "Claude isn't available on this page." };
  try {
    return await sample.json(prompt, { modelTier: tier });
  } catch (e) {
    if (e?.text) {
      const m = e.text.match(/[[{][\s\S]*[\]}]/);
      if (m) return JSON.parse(m[0]);
    }
    throw e;
  }
}

export function friendlyError(e) {
  if (e?.code === "not_granted") return "Claude isn't available here. Open the published page while signed in.";
  if (e?.code === "rate_limited") return "Claude is busy. Wait a minute and try again.";
  return "Claude couldn't answer that. Try again.";
}

// "Add a movie": fills in year, genres, director and runtime from a title.
export async function lookUpMovie(title, yearHint) {
  const out = await askJson(
    `Identify this film and give its details.\n` +
    `Title typed by the user: ${JSON.stringify(title)}${yearHint ? `\nYear hint: ${yearHint}` : ""}\n\n` +
    `Reply with JSON only: {"found": true|false, "title": official title, "year": number, ` +
    `"genres": 1 to 3 from ${JSON.stringify(GENRES)}, "director": name, "runtime": minutes}.\n` +
    `If it is not a real released film you are sure about, reply {"found": false}.`,
  );
  if (!out?.found) return null;
  return cleanMovie(out);
}

// "Ask Markey": movie picks from the person's ratings.
export async function claudePicks({ ratedList, wantTitles, avoidTitles }) {
  const out = await askJson(
    `You recommend films. Here is how one person rated films (out of 5):\n` +
    ratedList.map((x) => `- ${x.title} (${x.year}): ${x.rating}`).join("\n") +
    `\n\nAlready on their want-to-watch list: ${wantTitles.join("; ") || "nothing"}.\n` +
    `Do NOT suggest anything above or these: ${avoidTitles.slice(0, 150).join("; ")}.\n\n` +
    `Suggest 6 real released films they'd love, mixing safe picks and a couple of surprises. ` +
    `Reply with JSON only: {"picks": [{"title", "year", "genres": 1 to 3 from ${JSON.stringify(GENRES)}, ` +
    `"director", "runtime", "why": one sentence, under 20 words, that names a film they rated}]}`,
  );
  return (out?.picks || [])
    .map((p) => ({ movie: cleanMovie(p), why: String(p.why || "").slice(0, 160) }))
    .filter((p) => p.movie);
}

// Movie page details: spoiler-free overview, main cast and mood tags.
// Asked once per movie, then saved for everyone (see store/db.js -> details/).
export async function movieDetails(movie) {
  const out = await askJson(
    `Film: ${movie.title} (${movie.year || "year unknown"}), directed by ${movie.director}.\n` +
    `Reply with JSON only: {"overview": 2 sentences, under 45 words, NO spoilers: only the setup, nothing past the first act; ` +
    `"cast": up to 5 main actors as [{"name", "role": character name}]; ` +
    `"tags": 3 or 4 short mood or style tags, 1 to 2 words each, like "Mind-bending", "Feel-good", "Slow burn", "Gory"}.\n` +
    `If you don't know this film well, use empty values rather than guessing.`,
  );
  const cast = (Array.isArray(out?.cast) ? out.cast : [])
    .map((c) => ({ name: String(c?.name || "").slice(0, 60), role: String(c?.role || "").slice(0, 60) }))
    .filter((c) => c.name)
    .slice(0, 5);
  const tags = (Array.isArray(out?.tags) ? out.tags : []).map((t) => String(t).slice(0, 24)).filter(Boolean).slice(0, 4);
  return { overview: String(out?.overview || "").slice(0, 400), cast, tags, at: Date.now() };
}

// Opens JustWatch's search for the title: always current, nothing stored here.
export function whereToWatchUrl(movie) {
  const q = movie.year ? `${movie.title} ${movie.year}` : movie.title;
  return `https://www.justwatch.com/us/search?q=${encodeURIComponent(q)}`;
}

// A short written description of someone's taste, shown on their profile.
export async function writeTasteSummary({ taste, favourites, lows }) {
  const out = await askJson(
    `Write a fun, specific 2 sentence description of this person's movie taste, speaking to them as "you". ` +
    `No more than 45 words. Mention real patterns, not generic praise.\n` +
    `Average rating: ${taste.avg?.toFixed(1)} of 5 over ${taste.ratedCount} films. Style: ${taste.style.label}.\n` +
    `Top genres: ${taste.genres.slice(0, 4).map((g) => `${g.name} (avg ${g.avg.toFixed(1)})`).join(", ")}.\n` +
    `Favourite decades: ${taste.decades.slice(0, 2).map((d) => d.name).join(", ")}.\n` +
    `Loved: ${favourites.join("; ")}.\nDisliked: ${lows.join("; ") || "none yet"}.\n` +
    `Reply with JSON only: {"summary": "..."}`,
  );
  return String(out?.summary || "").trim();
}
