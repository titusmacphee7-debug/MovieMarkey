// The QR code of your friend link (src/logic/qr.js and the Friends tab).
//
// The fingerprints below come from codes that were read back correctly by a real QR
// reader (jsQR) and that match, square for square, what the well-known "qrcode" library
// draws. If one changes, the code on the page may no longer scan: don't just update the
// fingerprint, scan the new code with a phone first.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { JSDOM } from "jsdom";
import { qrMatrix, qrSvg } from "../src/logic/qr.js";
import { friendLinkFor } from "../src/v2/friend-link.js";
import { friendsView } from "../src/ui/views/friends.js";
import { buildCtx } from "../src/ui/derive.js";
import { validatePerson } from "../src/logic/validate.js";

const ME = "0b6b9c1e-6a8d-4a37-9a51-8c1b2a3d4e5f";
const LINK = friendLinkFor(ME, "https://moviemarkey.com/");
const rows = (grid) => grid.map((r) => r.map((v) => (v ? "#" : ".")).join(""));
const print = (grid) => createHash("sha256").update(rows(grid).map((r) => r.replaceAll("#", "1").replaceAll(".", "0")).join("\n")).digest("hex").slice(0, 16);

test("QR: the smallest code is exactly the one a real reader reads as 'hi'", () => {
  assert.deepEqual(rows(qrMatrix("hi")), [
    "#######..####.#######",
    "#.....#..##.#.#.....#",
    "#.###.#.##.##.#.###.#",
    "#.###.#.##..#.#.###.#",
    "#.###.#.#..##.#.###.#",
    "#.....#.##..#.#.....#",
    "#######.#.#.#.#######",
    "........#.###........",
    "#.#####.....#.#####..",
    ".###.#.#..#.#..#....#",
    "..##..##.#.#.#..####.",
    "###.#....#.....##.#..",
    "###.#.#....#.#..#.#.#",
    "........#..####..#..#",
    "#######...#.#.##...#.",
    "#.....#.#######..#..#",
    "#.###.#.#...#..#..#..",
    "#.###.#.###.#..#..#..",
    "#.###.#.#..#.#..###..",
    "#.....#..##....##.#..",
    "#######.#.##.#..####.",
  ]);
});

test("QR: a friend link and the longest text allowed still make the checked codes", () => {
  assert.equal(LINK, `https://moviemarkey.com/?friend=${ME}#friends`);
  const link = qrMatrix(LINK);
  assert.equal(link.length, 37);
  assert.equal(print(link), "7c451d94d0b1acbc");
  const longest = qrMatrix("y".repeat(180));
  assert.equal(longest.length, 53);
  assert.equal(print(longest), "5c4477b494bd6ca2");
});

test("QR: text that is too long gives nothing, never a broken code", () => {
  assert.equal(qrMatrix("y".repeat(181)), null);
  assert.equal(qrSvg("y".repeat(181)), "");
});

test("QR: the picture is dark squares on white with a blank border", () => {
  const svg = qrSvg(LINK, { label: "QR code of your friend link" });
  assert.match(svg, /viewBox="0 0 45 45"/, "37 squares plus 4 blank on every side");
  assert.match(svg, /<rect width="45" height="45" fill="#fff"\/>/);
  assert.match(svg, /fill="#000"/);
  assert.doesNotMatch(svg, /https?:\/\/(?!www\.w3\.org)/, "the picture is drawn here, not fetched from anywhere");
});

// The Friends tab with a pretend store. friendQr is what the "Show QR code" button sets.
function friendsDoc(friendQr, platform = "web") {
  const state = {
    rev: 1, mode: "shared", platform, meId: ME,
    me: validatePerson({ joinedAt: 1 }), myReviews: {}, people: new Map(), added: new Map(),
  };
  const ctx = buildCtx({ store: { state }, profiles: new Map(),
    ui: { friend: null, friendLink: "", friendQr, inviteHidden: false, peopleQ: "", peopleAll: false, feedAll: false } });
  return new JSDOM(friendsView(ctx)).window.document;
}

test("Friends: the QR code is hidden until you ask, then opens under the button you pressed", () => {
  const closed = friendsDoc(null);
  assert.equal(closed.querySelector(".qr"), null);
  const buttons = [...closed.querySelectorAll('[data-action="friend-qr"]')];
  assert.deepEqual(buttons.map((b) => [b.dataset.at, b.textContent, b.getAttribute("aria-expanded")]),
    [["top", "Show QR code", "false"], ["invite", "Show QR code", "false"]]);

  const top = friendsDoc({ link: LINK, at: "top" });
  assert.equal(top.querySelectorAll(".qr").length, 1, "one code, not one per button");
  assert.equal(top.querySelector(".invite .qr"), null);
  assert.equal(top.querySelector('[data-at="top"]').textContent, "Hide QR code");
  assert.equal(top.querySelector('[data-at="invite"]').textContent, "Show QR code");
  assert.equal(top.querySelector(".qr").outerHTML.includes(qrSvg(LINK).match(/d="([^"]+)"/)[1]), true, "it is the code of my own friend link");

  const invite = friendsDoc({ link: LINK, at: "invite" });
  assert.equal(invite.querySelectorAll(".qr").length, 1);
  assert.ok(invite.querySelector(".invite .qr"));
});

test("Friends: no QR button on the Claude version, which has no friend links", () => {
  assert.equal(friendsDoc(null, "claude").querySelector('[data-action="friend-qr"]'), null);
});
