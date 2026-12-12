// Phones: the page must never be wider than the screen, and must not zoom by itself.
// iPhones ignore the body's "clip anything wider" rule when you swipe, so anything that sticks
// out past the right edge lets the whole page slide sideways and zoom out to it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

const dir = new URL("../src/styles/", import.meta.url);
const files = (await readdir(dir)).filter((f) => f.endsWith(".css"));
const css = Object.fromEntries(await Promise.all(files.map(async (f) => [f, await readFile(new URL(f, dir), "utf8")])));

test("no moving light rests past the right edge of the screen", () => {
  for (const [f, text] of Object.entries(css)) {
    assert.doesNotMatch(text, /translateX\(100vw\)/, `${f} slides something to 100vw, past the right edge`);
  }
});

test("every typing box is at least 16px, so iPhones don't zoom in when you tap it", () => {
  const rule = /([^{}]*\b(?:input|select|textarea)\b[^{}]*)\{([^}]*)\}/g;
  for (const [f, text] of Object.entries(css)) {
    for (const [, sel, body] of text.matchAll(rule)) {
      const size = body.match(/font-size:\s*(\d+(?:\.\d+)?)px/) || body.match(/font:[^;]*?\b(\d+(?:\.\d+)?)px/);
      if (size) assert.ok(Number(size[1]) >= 16, `${f}: "${sel.trim()}" is ${size[1]}px`);
    }
  }
});

test("a double tap does not zoom the page (a pinch still can)", () => {
  assert.match(css["base.css"], /html\{touch-action:manipulation\}/);
  const page = css["base.css"] + css["components.css"];
  assert.doesNotMatch(page, /user-scalable|maximum-scale/);
});
