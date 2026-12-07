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

## 2. Database (10 minutes)

```
npm install -g supabase
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase db push
```

`db push` runs `supabase/migrations/0001_init.sql`. Done when: the Supabase dashboard shows
the tables `profiles`, `people`, `friendships`, `reviews`, `recs`, `movies`, `details`, `markey_usage`.

If you do this: edit tables in the dashboard by hand
Then this happens: the file and the real database drift apart, and the tests stop proving anything. Change the SQL file, then push.

## 3. Sign-in providers (20 minutes each)

In Supabase: **Authentication → Providers**. Turn on Google and Azure (Microsoft). Each one
walks you through making an app on that company's site and pasting two values back.
Done when: you can sign in to a test page with each.

## 4. Secrets for the server functions (5 minutes)

Keys go into Supabase, never into the code or the page:

```
supabase secrets set TMDB_TOKEN=... SITE_URL=https://titusmacphee7-debug.github.io
```

`.env.example` lists every name. Never commit a real `.env`: it's in `.gitignore`.

## 5. Deploy the server functions (5 minutes)

```
npm run v2:shared
supabase functions deploy movies
```

Don't deploy `markey`: that's the AI, and it would need a paid key.

`v2:shared` copies the shared logic (prompts, limits, checks) into the functions first.
Done when: the functions show as Active in the dashboard.

## 6. Keep Supabase awake (2 minutes)

Free Supabase projects pause after a week with little activity. A free GitHub Actions job
(`.github/workflows/keep-alive.yml`) reads one row twice a week so that never happens. To turn it on,
in GitHub: **Settings → Secrets and variables → Actions**, add `SUPABASE_URL` and
`SUPABASE_ANON_KEY` (both are on the Supabase dashboard under Project Settings → API). The anon
key is safe to store there: it's the same public key the website uses.

## 7. Still to build (with Claude, in the repo)

- [ ] Sign-in screen and `connect.js` picking `createSupabaseAdapter`
- [ ] Markey's AI buttons hidden (they already hide when no AI is available)
- [ ] Posters from TMDB on cards, with the TMDB credit and logo in About
- [ ] "Import from v1" screen using `src/v2/import-v1.js`
- [ ] Privacy Policy and Terms pages, from the drafts in Claude Docs, with the blanks filled in
- [ ] GitHub Pages workflow that builds and publishes the site
