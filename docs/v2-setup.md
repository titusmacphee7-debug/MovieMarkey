# Setting up v2, step by step

The code for v2's database, server functions, TMDB movie data and v1 import already exists
and is tested (`tests/v2.test.js`, `tests/sql.test.js`). What's left needs accounts that only
you can make. Do these in order. Each step says what you'll have when it's done.

## 1. Accounts (about 30 minutes)

| Account | What it's for | Cost |
| --- | --- | --- |
| [Supabase](https://supabase.com) | Database and sign-in | Free tier |
| [Vercel](https://vercel.com) | Hosts the website | Free tier |
| [TMDB](https://www.themoviedb.org/settings/api) | Posters, movie details, cast | Free (non-commercial) |
| [Anthropic Console](https://console.anthropic.com) | Markey's AI | Pay per use; set a monthly limit |
| [Apple Developer](https://developer.apple.com) | Sign in with Apple | About $99 a year. Optional: launch with Google and Microsoft first |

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

In Supabase: **Authentication → Providers**. Turn on Google and Azure (Microsoft), and later
Apple. Each one walks you through making an app on that company's site and pasting two
values back. Done when: you can sign in to a test page with each.

## 4. Secrets for the server functions (5 minutes)

Keys go into Supabase, never into the code or the page:

```
supabase secrets set ANTHROPIC_API_KEY=... TMDB_TOKEN=... SITE_URL=https://your-site.vercel.app
```

`.env.example` lists every name. Never commit a real `.env`: it's in `.gitignore`.

## 5. Deploy the server functions (5 minutes)

```
npm run v2:shared
supabase functions deploy markey
supabase functions deploy movies
```

`v2:shared` copies the shared logic (prompts, limits, checks) into the functions first.
Done when: the functions show as Active in the dashboard.

## 6. Still to build (with Claude, in the repo)

- [ ] Sign-in screen and `connect.js` picking `createSupabaseAdapter`
- [ ] `ai/claude.js` calling the `markey` function instead of Claude
- [ ] Posters from TMDB on cards, with the TMDB credit and logo in About
- [ ] "Import from v1" screen using `src/v2/import-v1.js`
- [ ] Privacy Policy and Terms pages, from the drafts in Claude Docs, with the blanks filled in
- [ ] Deploy to Vercel
