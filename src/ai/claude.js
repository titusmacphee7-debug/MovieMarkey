// Sends requests to Claude. Only this file talks to Claude: for v2, replace askJson()
// with a call to your own server, which calls an AI API with a key kept on the server.
// Never put an API key in the page: anyone can read the page's code.
//
// Limits (logic/limits.js) are checked by the caller BEFORE anything here runs.
import * as P from "./prompts.js";

let samplePromise = null;
function getSample() {
  if (!samplePromise) {
    samplePromise = window.claude?.use ? window.claude.use("sample").catch(() => null) : Promise.resolve(null);
  }
  return samplePromise;
}

// True when this page can ask Markey's AI. False in a preview, signed out, or in v2
// (where AI is off to keep the site free). The AI buttons hide themselves when false.
export async function aiAvailable() {
  return Boolean(await getSample());
}

// Every request uses the "quick" tier: the cheapest one.
async function askJson(prompt) {
  const sample = await getSample();
  if (!sample) throw { code: "not_granted" };
  try {
    return await sample.json(prompt, { modelTier: "quick" });
  } catch (e) {
    // A cut-off answer may still hold usable JSON.
    const m = typeof e?.text === "string" && e.text.match(/[[{][\s\S]*[\]}]/);
    if (m) { try { return JSON.parse(m[0]); } catch { /* fall through */ } }
    throw e;
  }
}

export function friendlyError(e) {
  if (e?.code === "not_granted") return "Markey isn't available here. Open the published page while signed in.";
  if (e?.code === "rate_limited") return "Markey is busy. Wait a minute and try again.";
  return "Markey couldn't answer that. Try again.";
}

export const lookUpMovie = async (title, yearHint) => P.parseLookup(await askJson(P.lookupPrompt(title, yearHint)));
export const claudePicks = async (input) => P.parsePicks(await askJson(P.picksPrompt(input)));
export const movieDetails = async (movie) => P.parseDetails(await askJson(P.detailsPrompt(movie)));
export const writeTasteSummary = async (input) => P.parseSummary(await askJson(P.summaryPrompt(input)));
