// Joins everything in src/ into one page: dist/index.html.
// Run with: npm run build
import { build } from "esbuild";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { markey, ICONS } from "./src/ui/dom.js";

const result = await build({
  entryPoints: ["src/ui/app.js"],
  bundle: true,
  format: "iife",
  target: "es2020",
  write: false,
  legalComments: "none",
});
// "</script" inside the code would end the <script> tag early, so it's escaped.
const js = result.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");

const css = (await Promise.all(["src/styles/base.css", "src/styles/components.css"].map((f) => readFile(f, "utf8")))).join("\n");

let html = await readFile("src/index.html", "utf8");
html = html
  .replace("<!--CSS-->", () => `<style>\n${css}</style>`)
  .replace("<!--JS-->", () => `<script>\n${js}</script>`)
  .replace("<!--MARKEY-->", () => markey("happy", 26))
  .replace(/<!--I:(\w+)-->/g, (_, name) => ICONS[name]);

await mkdir("dist", { recursive: true });
await writeFile("dist/index.html", html);
console.log(`Built dist/index.html (${Math.round(html.length / 1024)} KB)`);
