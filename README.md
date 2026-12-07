# MovieMarkey

Track movies, rate and review them, build a taste profile, share with friends, and get picks from **Markey**, a little bookmark who knows your taste.

- **Watched**: rate from ½ to 5 stars and write a review
- **Mark it**: save a movie for later (your **Marked** list)
- **Friends**: see each other's taste. Reviews unlock only once you've watched that movie too.
- **For you**: recommendations from your ratings and friends with similar taste (no AI)
- **Ask Markey**: AI picks, heavily limited (see `src/logic/limits.js`)

Live site: https://claude.ai/artifact/GFsWQJMMp46ejoaSUdCSBN

## Where everything lives

```
src/
  index.html            the page shell (header, tabs, empty slots the app fills)
  styles/
    base.css            colours, fonts, header, tab bar, page layout
    components.css      posters, buttons, Markey's bubble, the movie sheet, taste charts
  data/
    movies.js           the starter catalog (~155 well-known movies)
  logic/                pure logic, no page code: easy to test, easy to move to v2
    catalog.js          movie ids, search, cleaning up added movies
    taste.js            taste profile math and taste match %
    privacy.js          the review privacy gate
    recommend.js        the For You algorithm (+ the optional taste starter)
    limits.js           AI usage limits
  store/
    db.js               saving and loading (Claude's database, or this browser only)
  ai/
    claude.js           every request to Claude, plus the Where to watch link
  ui/
    app.js              START HERE: screen state, derived data, every tap
    dom.js              helpers: escaping, posters, stars, icons, Markey's drawing
    sheet.js            the movie sheet (opens when you tap a poster)
    starter.js          the optional taste starter
    privacy.js          the "What we store" panel
    views/              one file per tab: home, search, library, friends, profile (Taste)
tests/
  logic.test.js         tests for everything in src/logic
docs/
  how-it-works.md       how the pieces fit, in plain words
build.mjs               joins src/ into one page: dist/index.html
```

## Commands

```
npm install      # once, to get the build tool
npm test         # run the tests. If one fails, the logic it names is broken.
npm run build    # make dist/index.html, the file that gets published
```

## Moving off Claude later (v2)

Only two files depend on Claude: `src/store/db.js` (saving) and `src/ai/claude.js` (AI).
Everything in `src/logic/` works anywhere.
