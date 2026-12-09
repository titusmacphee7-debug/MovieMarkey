# Setting up v2, step by step

The code for v2's database, server functions, TMDB movie data and v1 import already exists
and is tested (`tests/v2.test.js`, `tests/sql.test.js`). What's left needs accounts that only
you can make. Do these in order. Each step says what you'll have when it's done.

## The free plan

v2 costs nothing to run. Every service below is on a free tier, and three rules keep it that way:

- **No money, no ads.** TMDB's free API and the free hosting are for non-commercial projects only.
- **No Apple sign-in.** It needs a paid Apple Developer account (about $99 a year). Google and Microsoft are free.
- **Markey's AI is off.** On our own site, AI is charged per request. TMDB gives every movie an
  overview, cast and poster for free, and For You never used AI. The code for AI stays in the
  repo (`supabase/functions/markey`), switched off, in case you ever want it.

## 1. Free accounts (about 20 minutes)

| Account | What it's for | Cost |
| --- | --- | --- |
| [Supabase](https://supabase.com) | Database and sign-in | Free plan: 2 projects, 500 MB each |
| [TMDB](https://www.themoviedb.org/settings/api) | Posters, movie details, cast | Free for non-commercial use, with credit |
| Google Cloud and Microsoft Entra | The "Sign in with" buttons | Free |
| GitHub (you have it) | Hosts the website on GitHub Pages | Free |

Done when: you can log in to each.

## 2. Database: done (Dec 8, 2026)

Project **Moviemarkey** in the **Nodewell** organization (free plan, region us-east-2).
Claude set it up through the Supabase connector:

- Ran every file in `supabase/migrations/` in order (`0001_init`, `0002_heartbeat`, `0003_speed`).
- Supabase's security check: 0 problems. Speed check: only "index not used yet" notes,
  which go away once people use the site.
- The website's public settings are in `src/v2/config.js`.

To change the database later: add a NEW numbered file in `supabase/migrations/`, run
`npm test` (the SQL tests run every file in order), then ask Claude to apply it.

If you do this: edit tables in the dashboard by hand
Then this happens: the files and the real database drift apart, and the tests stop proving anything.

## 3. Sign-in: Google done (Dec 8, 2026)

- **Google:** Google Cloud project `moviemarkey`, OAuth client "MovieMarkey website"
  (JavaScript origin `https://titusmacphee7-debug.github.io`, redirect
  `https://bzrdmpwpobqgackirbao.supabase.co/auth/v1/callback`). Turned on in Supabase.
- **Email and password sign-up: off.** MovieMarkey only signs people in with Google
  (and later Microsoft), so the unused door is closed.
- **Supabase URL settings:** Site URL `https://titusmacphee7-debug.github.io/MovieMarkey/`,
  allowed redirect `https://titusmacphee7-debug.github.io/MovieMarkey/**`.
- **Before friends sign up:** Google's sign-in screen is in "Testing" mode, which only lets
  listed test users in. In Google Cloud: Google Auth Platform → Audience → **Publish app**.
  Basic sign-in (name, email, photo) needs no review from Google.
- **Microsoft: later, optional.** Same idea, in Microsoft Entra; Supabase calls it "Azure".

## 4. Secrets for the server functions: `TMDB_TOKEN` done, `SITE_URL` to do

Secrets go into Supabase, never into the code, the page or a chat. Claude can open the form
for each one (the value goes straight into the Supabase dashboard, Claude never sees it):

| Name | Value |
| --- | --- |
| `TMDB_TOKEN` | TMDB's "API Read Access Token" (needs the TMDB account) |
| `SITE_URL` | `https://titusmacphee7-debug.github.io` (not saved yet: add before launch) |

## 5. Server functions: `movies` done

`movies` is deployed (search and details from TMDB). It works once `TMDB_TOKEN` and `SITE_URL`
are set. To redeploy after a change: `npm run v2:shared`, then ask Claude to deploy it.

Don't deploy `markey`: that's the AI, and it would need a paid key.

The functions use Supabase's new keys (`supabase/functions/_lib/keys.ts`). The old "anon" and
"service_role" keys stop working at the end of 2026.

## 6. Keep Supabase awake (2 minutes): to do

Free Supabase projects pause after a week with little activity. A free GitHub Actions job
(`.github/workflows/keep-alive.yml`) reads the one-row `heartbeat` table twice a week. To turn
it on, in GitHub: **Settings → Secrets and variables → Actions**, add two secrets:

| Name | Value |
| --- | --- |
| `SUPABASE_URL` | `https://bzrdmpwpobqgackirbao.supabase.co` |
| `SUPABASE_PUBLISHABLE_KEY` | the `sb_publishable_...` value in `src/v2/config.js` |

Both are public (the website uses them too), so they're fine to copy from the repo.

## 7. Still to build (with Claude, in the repo)

- [ ] Sign-in screen and `connect.js` picking `createSupabaseAdapter`
- [ ] Markey's AI buttons hidden (they already hide when no AI is available)
- [ ] Posters from TMDB on cards, with the TMDB credit and logo in About
- [ ] "Import from v1" screen using `src/v2/import-v1.js`
- [ ] Privacy Policy and Terms pages, from the drafts in Claude Docs, with the blanks filled in
- [ ] GitHub Pages workflow that builds and publishes the site
