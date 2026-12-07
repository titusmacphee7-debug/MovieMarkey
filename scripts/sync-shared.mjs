// v2: copies the shared logic the server functions need into supabase/functions/_shared,
// keeping the same folder layout so relative imports still work.
// Run with: npm run v2:shared   (before deploying a function)
import { cp, rm, mkdir } from "node:fs/promises";

const FILES = [
  "src/data/genres.js",
  "src/logic/catalog.js",
  "src/logic/validate.js",
  "src/logic/limits.js",
  "src/ai/prompts.js",
  "src/v2/markey-server.js",
  "src/v2/tmdb.js",
];
const OUT = "supabase/functions/_shared";

await rm(OUT, { recursive: true, force: true });
for (const f of FILES) {
  const dest = `${OUT}/${f}`;
  await mkdir(dest.slice(0, dest.lastIndexOf("/")), { recursive: true });
  await cp(f, dest);
}
console.log(`Copied ${FILES.length} files to ${OUT}`);
