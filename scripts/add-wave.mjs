// Adds a wave of movies to the catalog, but only if every movie passes the checker.
//
//   npm run movies:check -- waves/wave-02.json    checks only, changes nothing
//   npm run movies:add   -- waves/wave-02.json    checks, then adds the wave
//
// The input is a JSON list (see waves/TEMPLATE.json). The output is a new file in
// src/data/waves/, plus src/data/waves/index.js rebuilt to include it.
import { readFile, writeFile, readdir } from "node:fs/promises";
import { basename } from "node:path";
import { checkWave } from "../src/logic/movie-check.js";
import { CATALOG } from "../src/data/movies.js";

const [mode, file] = process.argv.slice(2);
if (!["check", "add"].includes(mode) || !file) {
  console.log("Usage: npm run movies:check -- waves/your-file.json   (or movies:add)");
  process.exit(2);
}

let list;
try {
  list = JSON.parse(await readFile(file, "utf8"));
} catch (e) {
  console.log(`✗ Couldn't read ${file} as JSON: ${e.message}`);
  process.exit(1);
}

const report = checkWave(list, CATALOG);
console.log(`\n${file}: ${report.ok.length} ready, ${report.problems.length} with problems\n`);
for (const p of report.problems) {
  console.log(`✗ #${p.index + 1} ${p.title}`);
  for (const e of p.errors) console.log(`    - ${e}`);
}
for (const { movie, warnings } of report.ok) {
  if (warnings.length) console.log(`! ${movie.title}: ${warnings.join(" ")}`);
}

if (report.problems.length) {
  console.log("\nNothing was added. Fix the movies above and run it again.");
  process.exit(1);
}
if (mode === "check") {
  console.log("All good. Run movies:add to add them.");
  process.exit(0);
}

// ---- add: write the wave file, then rebuild the index from the folder ----
const dir = "src/data/waves";
const existing = (await readdir(dir)).filter((f) => /^\d{3}-[a-z0-9-]+\.js$/.test(f)).sort();
const number = String(existing.length + 1).padStart(3, "0");
const slug = basename(file, ".json").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "wave";
const name = `${number}-${slug}`;
const today = new Date().toISOString().slice(0, 10);
const lines = report.ok.map(({ movie }) => `    ${JSON.stringify(movie)},`).join("\n");
await writeFile(`${dir}/${name}.js`, `// Wave ${Number(number)}: ${report.ok.length} movies, added ${today} from ${basename(file)}.
// Added with scripts/add-wave.mjs. To change a movie, edit it here and run \`npm test\`.
export default {
  name: ${JSON.stringify(name)},
  addedAt: ${JSON.stringify(today)},
  movies: [
${lines}
  ],
};
`);

const files = [...existing, `${name}.js`];
const vars = files.map((f) => `w${f.slice(0, 3)}`);
await writeFile(`${dir}/index.js`, `// Every movie wave added after the starter catalog, in order.
// Rebuilt by scripts/add-wave.mjs. Don't edit by hand.
${files.map((f, i) => `import ${vars[i]} from "./${f}";`).join("\n")}

export const WAVES = [
${vars.map((v) => `  ${v},`).join("\n")}
];
`);

console.log(`\n✓ Added ${report.ok.length} movies as ${dir}/${name}.js`);
console.log("Next: npm test, then npm run build, then publish (docs/adding-movies.md).");
