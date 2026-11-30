# Club Music

The installable app for our weekly album club. Rate this week's pick, add yours when it's your turn, and see the leaderboard by season.

It runs on any phone: open the link, then add it to the home screen. It opens full screen with its own icon, remembers who you are, and keeps working when the signal is bad.

## How it fits together

- **This repo (GitHub Pages)** holds the app itself: `index.html`, the icon, `manifest.webmanifest` (name, icon, colors) and `sw.js` (offline support and faster loading).
- **Supabase is the database and server** (moved from the Google Sheet in Nov 2026). Postgres holds everything (`supabase/migrations`), and one Edge Function, `supabase/functions/api`, answers the app. It takes the same requests the old Apps Script API did, so the app only needed a new address in `config.js`.
- **Locked down:** row level security is on for every table with no policies, the `club` schema isn't exposed to Supabase's public API, and the browser key can't read anything. Only the `api` function touches the data, and who is saving always comes from the session. The deploy job checks this every time.
- **Sign in:** tap your name, get a 6 digit code at your Gmail, type it in. Sessions last 120 days from the last time the phone used the app. Codes still come from Jonathan's Gmail through a tiny leftover Apps Script (`apps-script/Mailer.gs`).
- **The Google Sheet is retired.** It stays as a frozen copy of the data up to the move.

## Supabase setup (one time)

1. Create a project at supabase.com (name `club-music`, West US) and save the database password.
2. Add these repo secrets (Settings > Secrets and variables > Actions):
   - `SUPABASE_ACCESS_TOKEN` (Supabase > Account > Access Tokens)
   - `SUPABASE_PROJECT_REF` (the id in the project's URL, after `/project/`)
   - `SUPABASE_DB_PASSWORD`
3. Run **Deploy to Supabase** from the Actions tab (it also runs on every push that changes `supabase/`). It tests the API against a throwaway Postgres, applies database changes, deploys the function, and checks the database can't be read from outside.
4. Put `https://<project ref>.supabase.co/functions/v1/api` in `config.js` as `apiUrl` and bump `VERSION` in `sw.js`.

**Nightly job** (`supabase-nightly.yml`): pings the project so the Free plan never pauses it, and saves an encrypted backup of the database as a workflow artifact for 30 days (restore steps are at the top of that file).

**Testing locally:** start a Postgres, apply the migration, then
`CLUB_TEST=1 FORCE_IMPORT=yes DB_URL=postgres://... deno test -A supabase/tests/api_test.ts`.

## Heard it before (bonus shares)

On their turn, after locking in an album nobody has heard, a member can also share one album they already know (Add Album tab, "Heard it before?"). It shows up next to their pick on that Thursday, and everyone can rate it, pick songs and comment, but it stays out of the leaderboard, stats and "still to rate" lists. Shares are rows in the `albums` table with kind `share` (ids from 100000 up, as on the old Shared Albums tab).

## Making changes

- The app is `index.html` (page outline and start up), `app.css` (styles) and `app.js` (everything else). After a change, bump `VERSION` in `sw.js` and put the same value in the `?v=` of the `app.css` and `app.js` links in `index.html`, so phones pick up the new copy together.
- Server changes go in `supabase/functions/api/` (and database changes as a new file in `supabase/migrations/`). Pushing to `main` deploys them automatically.

## The mailer (Apps Script)

`apps-script/` mirrors the small Apps Script project that sends sign in codes from Jonathan's Gmail. It's just `Mailer.gs`, plus the private `Members.gs` (from the `MEMBERS_GS` secret) and `MailerSecret.gs` (made from `SUPABASE_DB_PASSWORD`). The rest of the old sheet app was removed on Nov 30, 2026; the Google Sheet stays as a frozen copy.

- **Deploy to Apps Script** (`.github/workflows/deploy-apps-script.yml`) runs on every push to `main` that changes `apps-script/`. It uploads the files with clasp, publishes a new version of the **Github** deployment (the address `MAILER_URL` points at), then checks the mailer answers and refuses a wrong secret.
- **Pull from Apps Script** (`.github/workflows/pull-apps-script.yml`) copies the live project back into `apps-script/`. Run it from the Actions tab after editing anything by hand in the script editor; otherwise the next deploy stops rather than overwrite it.

If the deploy ever fails with a login error, run `clasp login` again on a computer and replace the `CLASPRC_JSON` secret.
