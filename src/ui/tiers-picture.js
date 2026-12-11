// Tier list maker: "Save as picture". Draws the list onto a canvas (a blank picture the
// browser lets code paint on), shows it, and offers Download and Share.
// Everything happens in your browser: the picture is never uploaded anywhere.
// Where each thing goes is worked out by pictureLayout in logic/tiers.js.
//
// Real posters come from TMDB. A browser only lets a page SAVE a picture that contains
// another site's image if that site says it's allowed (called CORS), so each poster is
// asked for with crossOrigin = "anonymous".
// If you do this: load the posters without crossOrigin
// Then this happens: the canvas shows them fine, but the browser marks it "tainted" and
// refuses to turn it into a file, so Download gives nothing.
// A poster that can't be loaded that way gets the drawn stand-in (genre colours + title).
import { genreColour, posterUrl } from "./dom.js";
import { pictureLayout, fileName } from "../logic/tiers.js";

const DISPLAY = `"Big Shoulders Display", Impact, "Arial Narrow", sans-serif`;
const BODY = `"DM Sans", system-ui, sans-serif`;
const LOAD_WAIT = 8000; // ms to wait for one poster before using the stand-in

export const pictureOpen = () => Boolean(document.querySelector(".tl-pic"));

function loadPoster(url) {
  return new Promise((done) => {
    if (!url || typeof Image === "undefined") { done(null); return; }
    const img = new Image();
    const timer = setTimeout(() => done(null), LOAD_WAIT);
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => { clearTimeout(timer); done(img); };
    img.onerror = () => { clearTimeout(timer); done(null); };
    img.src = url;
  });
}

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

// Breaks a title into lines that fit the width, at most `max` lines ("…" if it's longer).
function wrap(c, text, width, max) {
  const lines = [];
  let line = "";
  for (const word of String(text).split(/\s+/)) {
    const tryLine = line ? `${line} ${word}` : word;
    if (c.measureText(tryLine).width <= width || !line) line = tryLine;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  if (lines.length > max) {
    lines.length = max;
    let last = lines[max - 1];
    while (last.length > 1 && c.measureText(`${last}…`).width > width) last = last.slice(0, -1);
    lines[max - 1] = `${last}…`;
  }
  return lines;
}

// The stand-in poster: the movie's genre colours with its title, like the drawn posters.
function drawStandIn(c, m, t) {
  const g = c.createLinearGradient(t.x, t.y, t.x + t.w, t.y + t.h);
  g.addColorStop(0, genreColour(m.genres?.[0]));
  g.addColorStop(1, genreColour(m.genres?.[1] || m.genres?.[0]));
  c.fillStyle = g;
  c.fillRect(t.x, t.y, t.w, t.h);
  const shade = c.createLinearGradient(0, t.y + t.h * 0.3, 0, t.y + t.h);
  shade.addColorStop(0, "rgba(0,0,0,0)");
  shade.addColorStop(1, "rgba(0,0,0,.6)");
  c.fillStyle = shade;
  c.fillRect(t.x, t.y, t.w, t.h);
  const size = Math.max(9, Math.round(t.w * 0.17));
  c.font = `800 ${size}px ${DISPLAY}`;
  c.fillStyle = "#fff";
  c.textAlign = "left";
  c.textBaseline = "alphabetic";
  const pad = Math.round(t.w * 0.08);
  const lines = wrap(c, m.title.toUpperCase(), t.w - pad * 2, 5);
  let y = t.y + t.h - pad - (lines.length - 1) * size;
  for (const line of lines) { c.fillText(line, t.x + pad, y, t.w - pad * 2); y += size; }
}

// Fills the tile with the poster, cropped from the middle so it isn't squashed.
function drawCover(c, img, t) {
  const scale = Math.max(t.w / img.naturalWidth, t.h / img.naturalHeight);
  const sw = t.w / scale;
  const sh = t.h / scale;
  c.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, t.x, t.y, t.w, t.h);
}

// Draws the whole picture. Hands back the canvas.
//   movieOf  (id) -> the movie, or null
export async function drawPicture(list, movieOf, { site = "" } = {}) {
  const L = pictureLayout(list);
  // Twice the size for sharp phones, unless the list is so long the picture would be huge.
  const k = L.height * 2 <= 6000 ? 2 : 1;
  const canvas = document.createElement("canvas");
  canvas.width = L.width * k;
  canvas.height = L.height * k;
  const c = canvas.getContext("2d");
  if (!c) throw new Error("no canvas");
  c.scale(k, k);
  try { await Promise.all([document.fonts.load(`800 60px ${DISPLAY}`), document.fonts.load(`700 16px ${BODY}`)]); } catch { /* the fallback fonts are fine */ }

  const tiles = L.rows.flatMap((r) => r.tiles);
  const size = tiles[0] && tiles[0].w * k > 154 ? "w342" : "w154";
  const imgs = new Map(await Promise.all(tiles.map(async (t) => [t.id, await loadPoster(posterUrl(t.id, size))])));

  // The night-cinema ground, with a red glow behind the title.
  c.fillStyle = "#140a10";
  c.fillRect(0, 0, L.width, L.height);
  const glow = c.createRadialGradient(L.pad + 120, 0, 0, L.pad + 120, 0, 620);
  glow.addColorStop(0, "rgba(232,52,62,.34)");
  glow.addColorStop(1, "rgba(232,52,62,0)");
  c.fillStyle = glow;
  c.fillRect(0, 0, L.width, Math.min(L.height, 640));

  // Title
  c.textBaseline = "alphabetic";
  c.textAlign = "left";
  c.fillStyle = "#e8343e";
  c.font = `700 15px ${BODY}`;
  c.fillText("T I E R   L I S T", L.pad, 44);
  c.fillStyle = "#fbeee4";
  c.font = `800 60px ${DISPLAY}`;
  c.fillText(list.title.toUpperCase(), L.pad, 102, L.width - L.pad * 2 - 190);
  c.textAlign = "right";
  c.fillStyle = "#d6bcc6";
  c.font = `500 17px ${BODY}`;
  c.fillText(`${L.total} movie${L.total === 1 ? "" : "s"} ranked`, L.width - L.pad, 102);

  for (const r of L.rows) {
    // the row
    c.fillStyle = "#1f1119";
    roundRect(c, r.x, r.y, r.w, r.h, 12);
    c.fill();
    // its coloured letter
    c.save();
    roundRect(c, r.x, r.y, r.w, r.h, 12);
    c.clip();
    c.fillStyle = r.colour;
    c.fillRect(r.x, r.y, r.label, r.h);
    c.restore();
    c.fillStyle = "#1b0b10";
    c.textAlign = "center";
    c.font = `800 72px ${DISPLAY}`;
    c.fillText(r.key, r.x + r.label / 2, r.y + r.h / 2 + 18);
    c.font = `700 13px ${BODY}`;
    c.fillText(r.word.toUpperCase(), r.x + r.label / 2, r.y + r.h / 2 + 42, r.label - 12);
    // its posters
    for (const t of r.tiles) {
      const m = movieOf(t.id);
      if (!m) continue;
      c.save();
      roundRect(c, t.x, t.y, t.w, t.h, 6);
      c.clip();
      const img = imgs.get(t.id);
      if (img) drawCover(c, img, t); else drawStandIn(c, m, t);
      c.restore();
    }
  }

  // Footer: Markey's bookmark and the name.
  const fy = L.height - L.footH / 2 + 6;
  c.fillStyle = "#e8343e";
  c.beginPath();
  c.moveTo(L.pad, fy - 18); c.lineTo(L.pad + 16, fy - 18); c.lineTo(L.pad + 16, fy + 6); c.lineTo(L.pad + 8, fy); c.lineTo(L.pad, fy + 6);
  c.closePath();
  c.fill();
  c.textAlign = "left";
  c.fillStyle = "#fbeee4";
  c.font = `800 24px ${DISPLAY}`;
  c.fillText("MOVIEMARKEY", L.pad + 26, fy + 2);
  if (site) {
    c.textAlign = "right";
    c.fillStyle = "#d6bcc6";
    c.font = `500 15px ${BODY}`;
    c.fillText(`Make yours at ${site}`, L.width - L.pad, fy);
  }
  return canvas;
}

const toBlob = (canvas) => new Promise((done, fail) => {
  try { canvas.toBlob((b) => (b ? done(b) : fail(new Error("no picture"))), "image/png"); } catch (e) { fail(e); }
});

// Opens the "Your picture" box: the picture, Download, Share (where the device can) and Close.
export function showPicture({ list, movieOf, toast }) {
  if (pictureOpen()) return;
  const back = document.activeElement;
  const box = document.createElement("div");
  box.className = "tl-pic";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-labelledby", "tl-pic-h");
  box.innerHTML = `<div class="tl-pic-box">
      <h3 id="tl-pic-h">Your tier list picture</h3>
      <div class="tl-pic-img" aria-live="polite"><p class="sub pulse">Drawing your picture…</p></div>
      <div class="btns tl-pic-btns"><button class="btn" data-tl-pic="close">Close</button></div>
      <p class="meta">Made in your browser. Nothing is uploaded.</p>
    </div>`;
  document.body.appendChild(box);
  document.body.classList.add("tl-pic-open");
  box.querySelector("[data-tl-pic=close]").focus();

  let url = "";
  let file = null;
  const close = () => {
    box.remove();
    document.body.classList.remove("tl-pic-open");
    document.removeEventListener("keydown", onKey, true);
    if (url) URL.revokeObjectURL(url);
    back?.focus?.({ preventScroll: true });
  };
  // Esc closes; Tab stays inside the box.
  function onKey(ev) {
    if (ev.key === "Escape") { ev.stopPropagation(); close(); return; }
    if (ev.key !== "Tab") return;
    const stops = [...box.querySelectorAll("a[href],button:not([disabled])")];
    if (!stops.length) return;
    const first = stops[0];
    const last = stops[stops.length - 1];
    if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
    else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
    else if (!box.contains(document.activeElement)) { ev.preventDefault(); first.focus(); }
  }
  document.addEventListener("keydown", onKey, true);
  box.addEventListener("click", async (ev) => {
    if (ev.target === box || ev.target.closest("[data-tl-pic=close]")) { close(); return; }
    if (ev.target.closest("[data-tl-pic=share]") && file) {
      try { await navigator.share({ files: [file], title: list.title }); } catch { /* they closed the share menu */ }
    }
  });

  const site = typeof __V2__ !== "undefined" && __V2__ ? "moviemarkey.com" : "";
  drawPicture(list, movieOf, { site })
    .then(toBlob)
    .then((blob) => {
      if (!box.isConnected) return;
      url = URL.createObjectURL(blob);
      const name = fileName(list.title);
      try { file = new File([blob], name, { type: "image/png" }); } catch { file = null; }
      let canShare = false;
      try { canShare = Boolean(file && navigator.canShare?.({ files: [file] })); } catch { canShare = false; }
      const img = document.createElement("img");
      img.src = url;
      img.alt = `Tier list: ${list.title}`;
      box.querySelector(".tl-pic-img").replaceChildren(img);
      const btns = box.querySelector(".tl-pic-btns");
      const dl = Object.assign(document.createElement("a"), { className: "btn pri", href: url, download: name, textContent: "Download" });
      btns.prepend(dl);
      if (canShare) {
        const sh = Object.assign(document.createElement("button"), { className: "btn", textContent: "Share" });
        sh.dataset.tlPic = "share";
        dl.after(sh);
      }
      box.querySelector(".meta").textContent = "Made in your browser. Nothing is uploaded. On a phone you can also press and hold the picture to save it.";
      dl.focus();
    })
    .catch(() => {
      if (!box.isConnected) return;
      close();
      toast("The picture couldn't be made in this browser. Try Copy as text.");
    });
}
