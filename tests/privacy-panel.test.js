// "What we store" must match the Privacy Policy (site/privacy.html) and what is really saved.
import test from "node:test";
import assert from "node:assert/strict";
import { privacyView } from "../src/ui/privacy.js";

test("what we store: the website lists the taste page and nothing from Markey's AI", () => {
  const html = privacyView({}, true);
  for (const words of ["taste page", "favourite four", "accent colour", "which sections you show", "badges you've earned", "you've equipped", "Roku TVs you link", "name and email, and your photo", "scrambled copy", "two-step sign-in (2FA)", "taste summary from the old MovieMarkey", "Movie notes"]) {
    assert.ok(html.includes(words), `the website panel should mention "${words}"`);
  }
  // Markey's AI is off on the website, so no new summary, picks or daily count is saved there.
  // A summary only gets there when someone imports their old data (src/v2/import-v1.js).
  for (const words of ["if you ask Markey", "Ask Markey picks", "used Markey today"]) {
    assert.ok(!html.includes(words), `the website panel should not mention "${words}"`);
  }
});

test("what we store: the Claude artifact version still lists what Markey's AI saves", () => {
  const html = privacyView({}, false);
  for (const words of ["taste page", "taste summary", "Ask Markey picks", "used Markey today"]) {
    assert.ok(html.includes(words), `the artifact panel should mention "${words}"`);
  }
  // Movie notes only exist on the website, so the artifact must not claim to store them.
  assert.ok(!html.includes("Movie notes"));
});
