# Museum quiz server

Judges the quiz and runs the weekly prize draw. The app never sees correct answers.

- **Player API** (`/api`): starts a pack (needs this week's QR token), deals and times questions, judges answers, creates draw entries, takes the email for the draw.
- **Staff admin** (`/admin`): weekly draws, entry-code lookup, printable QR codes, action log.

## Run locally

1. Start Postgres. Either:
   - Docker: `docker compose up -d` (Postgres on port 5433, user/password/db `quiz`), or
   - an existing Postgres: create a database and point `DATABASE_URL` at it.
2. Install: `npm install`
3. Set the environment variables and start, one line.

   PowerShell (VS Code's default terminal on Windows):

   ```powershell
   $env:PORT="8787"; $env:DATABASE_URL="postgres://quiz:quiz@localhost:5433/quiz"; $env:QR_SECRET="..."; $env:ENTRY_SECRET="..."; $env:ADMIN_USER="staff"; $env:ADMIN_PASSWORD="..."; $env:TIME_ZONE="Europe/Tallinn"; $env:TRUST_PROXY="0"; $env:NODE_ENV="development"; npm run dev
   ```

   CMD:

   ```cmd
   set "PORT=8787" && set "DATABASE_URL=postgres://quiz:quiz@localhost:5433/quiz" && set "QR_SECRET=..." && set "ENTRY_SECRET=..." && set "ADMIN_USER=staff" && set "ADMIN_PASSWORD=..." && set "TIME_ZONE=Europe/Tallinn" && set "TRUST_PROXY=0" && set "NODE_ENV=development" && npm run dev
   ```

The schema is created automatically on start. Admin: http://localhost:8787/admin

## Environment variables

| Variable | Required | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | yes | Postgres connection string |
| `QR_SECRET` | yes, ≥ 32 chars | Signs the weekly QR tokens. Changing it invalidates every printed QR code. |
| `ENTRY_SECRET` | yes, ≥ 32 chars | Signs entry codes and admin form tokens |
| `ADMIN_USER`, `ADMIN_PASSWORD` | yes | Staff login for `/admin` |
| `PORT` | no (8787) | HTTP port |
| `TIME_ZONE` | no (Europe/Tallinn) | Draw weeks run Monday 00:00 – Sunday 23:59 in this zone |
| `TRUST_PROXY` | no (0) | `1` only behind a reverse proxy that sets `X-Forwarded-For` |
| `NODE_ENV` | no | `production` disables `/api/dev/links` and CORS |

Generate a secret: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`

## Weekly routine for staff

1. **Before Monday:** open *QR codes*, print next week's codes, swap them at the exhibits before opening.
   Each code only works during its own week.
2. **Monday or later:** open *Draws*, enter your name (and a witness), press *Draw winner* for the previous week.
   One random winner is picked from everyone who scored 100% and gave an email. All other emails of that week are deleted at once.
3. Email the winner, hand over the prize, press *Prize handed over*. This deletes the winner's email.

*Look up code* checks a code a visitor shows you: genuine or forged, in the draw or not, winner or not.

## Anti-cheating measures

| # | Measure | Where |
| --- | --- | --- |
| 1 | Answers judged on the server; the app gets no correct answers | `questions.ts`, `api.ts` |
| 2 | Only right/wrong is returned; the correct option is never revealed | `POST /answer` |
| 3 | Answer order shuffled per player | `session_questions.answer_order` |
| 4 | Questions dealt at random from each pack's pool | `packs[].questionPool` / `ask` |
| 5 | Weekly-rotating, unguessable QR tokens (HMAC) | `crypto.ts`, `/admin/qr` |
| 6 | One entry per email per week; each pack once per device | DB unique indexes |
| 7 | Entry codes carry a server signature; forged codes fail lookup | `crypto.ts` |
| 8 | Screenshots blocked on the app's end screen (Android; iOS: recording only) | app |
| 9 | Server-side timer (20 s + 3 s network grace); leaving the app counts as wrong | `api.ts`, app |
| 10 | Rate limits per IP, admin brute-force lockout, CSRF checks, admin action log | `rate-limit.ts`, `admin.ts` |

Rate limits are per IP and generous on purpose, since visitors on the museum Wi-Fi share one IP.
