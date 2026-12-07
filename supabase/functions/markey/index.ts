// v2 server function: Markey (AI). Deploy with: npm run v2:shared && supabase functions deploy markey
// Secrets (set with `supabase secrets set`): ANTHROPIC_API_KEY, SITE_URL, optional MARKEY_MODEL.
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
//
// The logic lives in src/v2/markey-server.js (tested in tests/v2.test.js); this file only
// checks who's asking, reads and saves their usage, and calls the AI.
import { createClient } from "npm:@supabase/supabase-js@2";
import { handleMarkey } from "../_shared/src/v2/markey-server.js";

const SITE = Deno.env.get("SITE_URL") ?? "";
const cors = {
  "Access-Control-Allow-Origin": SITE,
  "Access-Control-Allow-Headers": "authorization, content-type, apikey",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

async function callModel(prompt: string): Promise<unknown> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": Deno.env.get("ANTHROPIC_API_KEY") ?? "",
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: Deno.env.get("MARKEY_MODEL") ?? "claude-haiku-5-5", // the cheapest tier
      max_tokens: 900,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`AI ${res.status}`);
  const data = await res.json();
  const text: string = (data?.content ?? []).map((c: { text?: string }) => c.text ?? "").join("");
  const json = text.match(/[[{][\s\S]*[\]}]/);
  if (!json) throw new Error("No JSON in answer");
  return JSON.parse(json[0]);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "POST only" });
  if (Number(req.headers.get("content-length") ?? 0) > 50_000) return reply(413, { error: "Too big" });

  // Who's asking: the signed-in person's token, checked by Supabase.
  const asUser = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data: auth } = await asUser.auth.getUser();
  if (!auth?.user) return reply(401, { error: "Sign in first." });

  // Usage is read and written with the service key: people can read theirs but never change it.
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: usageRow } = await admin.from("markey_usage").select("*").eq("user_id", auth.user.id).maybeSingle();

  let body: unknown;
  try { body = await req.json(); } catch { return reply(400, { error: "Bad request" }); }

  const out = await handleMarkey(body, { usageRow, userId: auth.user.id, callModel });
  if (out.usage) await admin.from("markey_usage").upsert(out.usage);
  return reply(out.status, out.body);
});
