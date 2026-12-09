// The movie card's look: poster colours and title style (src/logic/look.js).
import test from "node:test";
import assert from "node:assert/strict";
import { paletteFromPixels, titleStyle } from "../src/logic/look.js";

const fill = (n, [r, g, b]) => { const a = new Uint8ClampedArray(n * 4); for (let i = 0; i < n; i++) a.set([r, g, b, 255], i * 4); return a; };
const join = (...parts) => { const out = new Uint8ClampedArray(parts.reduce((t, p) => t + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
const light = (css) => Number(css.match(/(\d+)%\)$/)[1]);
const hue = (css) => Number(css.match(/hsl\((\d+)/)[1]);

test("look: an orange desert poster gives an orange accent on a dark card", () => {
  const p = paletteFromPixels(join(fill(300, [200, 120, 40]), fill(100, [20, 15, 10])));
  assert.ok(hue(p.accent) >= 20 && hue(p.accent) <= 40, p.accent);
  assert.ok(light(p.bg) <= 12, "background stays dark");
});

test("look: a white poster still gives a dark card and a readable accent", () => {
  const p = paletteFromPixels(fill(400, [250, 250, 250]));
  assert.ok(light(p.bg) <= 12);
  assert.ok(light(p.accent) <= 66 && light(p.accent) >= 52);
});

test("look: a black-and-white poster falls back to MovieMarkey red", () => {
  const p = paletteFromPixels(join(fill(200, [10, 10, 10]), fill(200, [128, 128, 128])));
  assert.equal(hue(p.accent), 355);
});

test("look: button text is dark on yellow, light on blue", () => {
  assert.equal(paletteFromPixels(fill(100, [250, 210, 40])).onAccent, "#160b10");
  assert.equal(paletteFromPixels(fill(100, [30, 60, 200])).onAccent, "#ffffff");
});

test("look: nothing to sample gives no palette, so the card keeps its normal colours", () => {
  assert.equal(paletteFromPixels(null), null);
  assert.equal(paletteFromPixels(new Uint8ClampedArray([0, 0, 0, 0])), null); // fully see-through
});

test("look: title style follows the main genre", () => {
  assert.equal(titleStyle(["Horror", "Comedy"]), "tall");
  assert.equal(titleStyle(["Romance"]), "serif");
  assert.equal(titleStyle(["Sci-Fi", "Drama"]), "wide");
  assert.equal(titleStyle(["Animation"]), "round");
  assert.equal(titleStyle([]), "tall");
});
