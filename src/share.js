// What a browser tab and a pasted link show for MovieMarkey: the tab icon, and the
// card (picture, name, one line) that iMessage, Discord, X and the rest draw.
// build.mjs puts these tags into the website's <head> (v2 only; the Claude artifact
// has no address to share). The pictures live in site/ and are drawn by
// scripts/share-art.mjs.

// The site's public address. Chat apps fetch the preview picture from their own
// servers, so that ONE link must be a full address; a relative path shows a blank card.
// When the move to moviemarkey.com is finished, change this line and nothing else here.
export const SITE_URL = "https://titusmacphee7-debug.github.io/MovieMarkey/";

export const SHARE = {
  title: "MovieMarkey",
  // The same pitch as the sign-in screen.
  description: "Track what you've watched, mark what you want to see, and swap picks with friends.",
  // The same pitch as printed on the preview picture, one beat per line.
  cardLines: ["Track what you've watched.", "Mark what you want to see.", "Swap picks with friends."],
  imageAlt: "Markey, a smiling red bookmark, beside the name MovieMarkey on a dark cinema background",
};

// The tab icon. Relative paths, so it works at any address the site is served from.
export const ICON_TAGS = `<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="icon" href="favicon.png" type="image/png" sizes="48x48">
<link rel="apple-touch-icon" href="apple-touch-icon.png">`;

const attr = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

export function shareTags() {
  const image = `${SITE_URL}og.png`;
  return `${ICON_TAGS}
<meta name="theme-color" content="#b01e35">
<meta name="description" content="${attr(SHARE.description)}">
<link rel="canonical" href="${SITE_URL}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${attr(SHARE.title)}">
<meta property="og:title" content="${attr(SHARE.title)}">
<meta property="og:description" content="${attr(SHARE.description)}">
<meta property="og:url" content="${SITE_URL}">
<meta property="og:image" content="${image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${attr(SHARE.imageAlt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${attr(SHARE.title)}">
<meta name="twitter:description" content="${attr(SHARE.description)}">
<meta name="twitter:image" content="${image}">
<meta name="twitter:image:alt" content="${attr(SHARE.imageAlt)}">`;
}
