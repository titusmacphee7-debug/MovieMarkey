// Draws the tab icon and the link preview picture from Markey himself (src/ui/dom.js),
// so they always match the mascot on the site. Run by hand, only when Markey changes:
//   node scripts/share-art.mjs
// It needs Playwright (a browser that takes the pictures), which is NOT a project
// dependency: the finished pictures are saved in site/ and committed, so the tests and
// the publish never need it.
//   site/favicon.svg           the tab icon (sharp at any size)
//   site/favicon.png           48px, for browsers that can't use the SVG
//   site/apple-touch-icon.png  180px, for "Add to Home Screen" on iPhone
//   site/icon-192.png, icon-512.png                    the app icon on Android and computers
//   site/icon-maskable-192.png, icon-maskable-512.png  the same, with room for Android to crop it
//   site/og.png                1200x630, the picture a pasted link shows
import { writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { markey } from "../src/ui/dom.js";
import { SHARE } from "../src/share.js";

const site = (f) => new URL(`../site/${f}`, import.meta.url);

// Markey's drawing without the outer <svg> tag, so it can sit inside another picture.
const body = markey("happy", 80).replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
// The ground shadow is left out of the icon: at 16px it's only a smudge.
const noShadow = body.replace(/<ellipse cx="40" cy="96"[^>]*\/>/, "");

// The tab icon: Markey on a rounded night-coloured square.
const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <rect width="100" height="100" rx="22" fill="#140a10"/>
  <g transform="translate(14 7) scale(.9)">${noShadow}</g>
</svg>
`;
await writeFile(site("favicon.svg"), icon);

// The home screen icon for Android ("Add to Home Screen", see site/manifest.webmanifest).
// Android cuts every app icon to the phone's own shape (a circle, a squircle...), and only
// promises to keep the middle circle, 80% of the width. So Markey is drawn smaller here.
//
// If you do this: draw him at the tab icon's size (scale .9)
// Then this happens: on a phone with round icons, his arms and bottom tips get cut off.
const maskable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <rect width="100" height="100" fill="#140a10"/>
  <g transform="translate(22 16.4) scale(.7)">${noShadow}</g>
</svg>
`;

// The link preview card: a cinema at night. Marquee-red bar with bulbs, Markey, the name.
const bulbs = Array.from({ length: 30 }, (_, i) => `<i style="left:${20 + i * 40}px"></i>`).join("");
const card = `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Big+Shoulders+Display:wght@900&family=DM+Sans:opsz,wght@9..40,500&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;overflow:hidden;position:relative;color:#fbeee4;
  background:radial-gradient(900px 520px at 24% 58%,#3a1420 0%,#140a10 70%)}
.bar{position:absolute;left:0;right:0;height:38px;background:linear-gradient(180deg,#e8343e,#b01e35);box-shadow:0 3px 0 #0008}
.bar.top{top:0}.bar.bot{bottom:0;box-shadow:0 -3px 0 #0008}
.bar i{position:absolute;top:13px;width:12px;height:12px;border-radius:50%;background:#ffd23f;box-shadow:0 0 12px 3px #ffd23f99}
.m{position:absolute;left:96px;top:118px;filter:drop-shadow(0 18px 30px #000a)}
.t{position:absolute;left:452px;top:150px;right:40px}
h1{font:900 122px/1 "Big Shoulders Display",Impact,sans-serif;letter-spacing:.5px;text-transform:uppercase}
h1 b{color:#e8343e;font-weight:900}
.rule{width:150px;height:8px;border-radius:4px;background:#ffd23f;margin:24px 0 24px}
p{font:500 38px/1.3 "DM Sans",system-ui,sans-serif;color:#d6bcc6;max-width:640px}
</style></head><body>
<div class="bar top">${bulbs}</div><div class="bar bot">${bulbs}</div>
<svg class="m" viewBox="0 0 80 100" width="316" height="395">${body}</svg>
<div class="t"><h1>Movie<b>Markey</b></h1><div class="rule"></div><p>${SHARE.cardLines.join("<br>")}</p></div>
</body></html>`;

// require(), not import, so a Playwright installed outside the project is found too
// (NODE_PATH=$(npm root -g) node scripts/share-art.mjs).
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const shot = async (html, w, h, file) => {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.setContent(html, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: fileURLToPath(site(file)), omitBackground: true });
  await page.close();
};
const iconPage = (px, square, art = icon) => `<body style="margin:0;background:${square ? "#140a10" : "transparent"}">
  <div style="width:${px}px;height:${px}px">${(square ? art.replace('rx="22"', 'rx="0"') : art).replace("<svg ", '<svg width="100%" height="100%" ')}</div></body>`;
try {
  await shot(iconPage(48, false), 48, 48, "favicon.png");
  await shot(iconPage(180, true), 180, 180, "apple-touch-icon.png"); // iPhone rounds the corners itself
  for (const px of [192, 512]) {
    await shot(iconPage(px, false), px, px, `icon-${px}.png`);
    await shot(iconPage(px, true, maskable), px, px, `icon-maskable-${px}.png`);
  }
  await shot(card, 1200, 630, "og.png");
} finally {
  await browser.close();
}
console.log("Wrote site/favicon.svg, favicon.png, apple-touch-icon.png, icon-192.png, icon-512.png, icon-maskable-192.png, icon-maskable-512.png, og.png");
