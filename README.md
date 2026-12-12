# Prepza Server

Production-ready REST API for the **Prepza** platform — Express 5 + TypeScript + MongoDB + Better Auth.

This service owns authentication and the /api/v1 endpoints. Keep the existing MongoDB database and Better Auth secret when migrating existing accounts and sessions.

The sibling `Prepza` Next.js app uses this service for sign-in and Focus Hub. See [Frontend connection](#frontend-connection) for local setup.

---

## Table of contents

1. [Features](#1-features)
2. [Tech stack](#2-tech-stack)
3. [Prerequisites](#3-prerequisites)
4. [Installation](#4-installation)
5. [Environment variables](#5-environment-variables)
6. [Scripts](#6-scripts)
7. [Project structure](#7-project-structure)
8. [API reference](#8-api-reference)
9. [Response contract & status codes](#9-response-contract--status-codes)
10. [Authentication](#10-authentication)
11. [Database](#11-database)
12. [Security](#12-security)
13. [Logging](#13-logging)
14. [Error handling](#14-error-handling)
15. [Frontend integration guide (documented, not applied)](#15-frontend-integration-guide-documented-not-applied)
16. [Verification results](#16-verification-results)
17. [Production deployment](#17-production-deployment)
18. [Troubleshooting](#18-troubleshooting)

---

## 1. Features

- **Better Auth pass-through** at `/api/auth/*` — sign-up, sign-in, sign-out, get-session, update-user, etc., unwrapped, with cookie-based sessions shared with the frontend.
- **User profile** endpoints (`GET`/`PATCH /api/v1/users/me`).
- **Preferences** endpoints (`GET`/`PATCH /api/v1/users/preferences`) with `language` (`en` \| `bn`), `theme` (`light` \| `dark` \| `system`), `fontSize` (`normal` \| `large`).
- **CV Builder** stores private CVs in `user_cvs` with ownership and revision checks.
- **Study Streak & Time Tracker** stores study sessions and daily goals and computes streaks, XP, and calendar totals for Focus Hub.
- **Health check** at `GET /api/health` with a real MongoDB `ping`.
- **Fail-fast environment validation** — the process refuses to start on a bad/missing variable and never prints secret values.
- **Connect-before-listen** — the MongoDB handshake completes before the port is bound.
- **Strict CORS allow-list** with credentialed requests (never `*`).
- **Zod validation** on every mutating endpoint; unknown/protected fields are rejected with `400`.
- **Structured JSON logging** with deep redaction of passwords, tokens, cookies and authorization headers.
- **Graceful shutdown** on `SIGINT`/`SIGTERM` (drain HTTP, close the pool, exit `0`).

## 2. Tech stack

| Concern | Choice | Version |
| --- | --- | --- |
| Runtime | Node.js | 24.x |
| Language | TypeScript (ES modules, `strict`) | 5.9.3 |
| HTTP | Express | 5.3.0 |
| Validation | Zod | 4.6.7 |
| Auth | Better Auth + `@better-auth/mongo-adapter` | 1.7.29 |
| Database | MongoDB driver | 7.10.0 |
| Security | Helmet, CORS | 8.3.0 / 2.8.6 |
| Access log | Morgan (re-emitted as structured JSON) | 1.12.1 |
| Dev / build | `tsx watch` / `tsc` | 4.23.15 / 5.9.3 |
| Lint | ESLint flat config + `typescript-eslint` | 10.16.0 / 8.74.0 |

Versions are pinned to match the frontend so both apps resolve the same Better Auth behaviour.


## Frontend connection

The Prepza Next.js app forwards /api/auth/* and /api/v1/* to this server.
Server-rendered pages also check sessions through this server. Browser requests
use the frontend origin, so the browser can send the session cookie to both
pages and API routes.

1. Configure this repository using .env.example, then run npm.cmd run dev
   from PowerShell. The default backend URL is http://localhost:5000.
2. Start the sibling `Prepza` app on `http://localhost:3000`.
3. Verify http://localhost:5000/api/health reports the database as up.
   Visit http://localhost:3000/api/auth/get-session to verify the frontend
   can reach the auth API. A signed-out request returns null.

Set `PREPZA_API_URL` and `NEXT_PUBLIC_API_URL` before building the frontend
when the backend uses a different origin. The study client makes credentialed
requests to `NEXT_PUBLIC_API_URL`. Set `FRONTEND_URL` on this server to the exact
browser-facing frontend origin. In production, use HTTPS subdomains under
the same parent domain and scope the session cookie to that domain.

### CV Builder API

All CV routes use the existing Better Auth session cookie.

- `GET /api/v1/cvs` lists the signed-in user's saved CV titles.
- `POST /api/v1/cvs` creates or duplicates a CV from `{ cv }`.
- `GET /api/v1/cvs/:id` opens one saved CV.
- `PUT /api/v1/cvs/:id` updates a CV with `{ cv, revision }`.
- `DELETE /api/v1/cvs/:id` deletes a CV with `{ revision }`.

## 8. API reference

The guest Pomodoro runs entirely in the frontend and sends no study
requests. Signing in enables Strict Mode, which uses the endpoints below.
All study endpoints require an authenticated session and return HTTP 401
without one. Successful responses use the standard
`{ success, message, data }` envelope. The optional
`timezone` query parameter accepts an IANA timezone and defaults to
`Asia/Dhaka`. Calendar keys are stored as local dates at session submission.
Use the same timezone across requests for consistent day boundaries.

A met day has a total at or above its saved goal. The current streak ends
today if today's goal is met, or yesterday while today's goal is in progress.
A missed past day breaks the streak. Goal edits apply from today onward.
When today's goal changes, the current and longest streaks reflect the
updated goal. XP and milestones already earned are retained.

Both session sources count toward totals, goals, streaks, and XP. Clients
submit a `pomodoro` session once per completed focus round and a `full`
session when a full study timer is finished. Send only focused seconds
in `durationSeconds` and omit breaks and pauses from that value.
The API rejects future end dates and focus durations longer than the
interval between the supplied timestamps.

XP is awarded per full minute of cumulative study time, plus 50 XP the first
time each day's goal is met. The 7-, 30-, and 100-day milestones award 100,
300, and 1,000 XP once each. Each 500 XP advances the level, starting at level
1. Retrying a session or raising and lowering a goal cannot repeat an award.

| Method | Path | Input and result |
| --- | --- | --- |
| POST | `/api/v1/study/sessions` | JSON with required `source` (`pomodoro` or `full`), ISO timestamps `startedAt` and `endedAt`, integer `durationSeconds`, and optional `subject` of up to 40 characters. Returns the recorded session. Sessions spanning midnight are allocated proportionally across local days. Repeating the same session does not add study time or XP. |
| GET | `/api/v1/study/sessions` | Optional `limit` (1 to 100, default 20) and `cursor` from the previous response. Returns `items` sorted by end time descending, each with its `source`, and `nextCursor` (null on the last page). |
| GET | `/api/v1/study/goal` | Returns `dailyGoalMinutes`, defaulting to 180. |
| PATCH | `/api/v1/study/goal` | JSON with integer `dailyGoalMinutes` (15 to 960). Returns the updated goal. Earlier dates retain their goal snapshots. |
| GET | `/api/v1/study/pomodoro-settings` | Returns the complete Pomodoro settings object. Unset fields use the defaults below. |
| PATCH | `/api/v1/study/pomodoro-settings` | JSON with at least one setting from the table below. Returns the complete updated settings. Omitted fields retain their current values. |
| GET | `/api/v1/study/summary` | Returns `todaySeconds`, `weekSeconds` (Monday through today), `monthSeconds`, `currentStreak`, `longestStreak`, `dailyGoalMinutes`, `goalMetToday`, `xp`, `level`, and `nextMilestone` (a `{ days, xp }` object or null). |
| GET | `/api/v1/study/calendar` | Required inclusive `from` and `to` dates in `YYYY-MM-DD` format. Returns up to 400 daily rows, including zero-study days. Each row has `dateKey`, `totalSeconds`, `goalSecondsSnapshot`, and `goalMet`. |

| Integer setting | Default | Inclusive range |
| --- | --- | --- |
| `focusMinutes` | 25 | 1 to 120 |
| `shortBreakMinutes` | 5 | 1 to 30 |
| `longBreakMinutes` | 15 | 1 to 60 |
| `roundsBeforeLongBreak` | 4 | 2 to 8 |

## 10. Authentication

Set both `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env`, then restart
Prepza-Server to enable Google sign-in. Leaving them empty disables social
sign-in; email and password sign-in stays available.

| Provider | Server environment variables | Callback path |
| --- | --- | --- |
| Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | `/api/auth/callback/google` |

In Google Cloud, open the Web application OAuth client matching
`GOOGLE_CLIENT_ID` and add the complete callback under **Authorized redirect
URIs**. Better Auth derives the callback from `FRONTEND_URL` on Prepza-Server.

| Environment | `FRONTEND_URL` on Prepza-Server | Authorized redirect URI |
| --- | --- | --- |
| Local | `http://localhost:3000` | `http://localhost:3000/api/auth/callback/google` |
| Vercel production | `https://prepza-pi.vercel.app` | `https://prepza-pi.vercel.app/api/auth/callback/google` |

Set `PREPZA_API_URL=https://prepza-server.vercel.app` on the production frontend
so its `/api/auth/*` routes reach Express. Start sign-in on the configured
frontend domain so the OAuth state cookie is available on the callback. Vercel
environment changes take effect on a new deployment.

Restart the server after changing `.env`; the credentials are read once at
startup.

Google sign-in creates the account on first use. Prepza does not verify email
addresses locally, so an address that already has a password account cannot
silently take it over: Google sign-in for that address returns
`account_not_linked`, and the sign-in page tells the user to sign in with
their password instead.

## 11. Database

Study writes use MongoDB transactions across three collections. Use Atlas
or a MongoDB replica set with transaction support for local development.
The standalone server creates the study indexes before accepting requests.
On Vercel, the first study write waits for the same indexes to be ready.

- `study_sessions` stores accepted sessions and their source. Existing sessions without a source are returned as `full`. The newest-first index supports pagination, and a unique user/start/end index guards against duplicate submissions.
- `study_days` stores daily totals and goal snapshots with a unique index on `(userId, dateKey)`. Each day can earn its goal bonus once.
- `study_profiles` stores one profile per user, including the current goal, goal history, XP, longest streak, awarded milestones, and `pomodoroSettings`. Profiles saved before Pomodoro settings were available receive the defaults for any unset fields.

## 16. Verification results

Run `npm run typecheck`, `npm run lint`, and `npm run build`. With a
transaction-capable MongoDB instance and a disposable account, use these
checks to verify the API:

1. Open the frontend as a guest and check the Network panel for zero
   `/api/v1/study` requests while using Pomodoro. Call
   `GET /api/v1/study/summary` directly without a session cookie and confirm
   HTTP 401. Sign in and repeat the call to check the Strict Mode account's
   initial stats.
2. Record time below today's goal with a goal met yesterday. The current
   streak should stay the same. Complete today's goal and check that the
   streak rises by one and XP rises by the study-minute award plus 50.
   Replay the same session and raise then restore the goal to verify that
   the bonus is awarded once.
3. Record a goal met two days ago with no study yesterday and today's goal
   still in progress. Confirm that the current streak is zero.
4. Submit a 600-second session from 23:55 to 00:05 Dhaka time on two
   otherwise empty dates. Confirm that the calendar returns 300 seconds for
   each date and preserves their goal snapshots.

## 17. Production deployment

Vercel uses the Express app exported by `src/app.ts`. Add `MONGODB_URI`,
`BETTER_AUTH_SECRET`, and `FRONTEND_URL` to the Vercel Production environment.
Set `DB_NAME` if the existing database uses a name other than `tools`. Add
the Google credentials when Google sign-in is enabled. `BETTER_AUTH_URL` can
optionally retain an additional trusted origin for existing direct API callers.

After deployment, `GET /` checks that Express is running. `GET /api/health`
checks MongoDB and returns HTTP 200 when the database responds or HTTP 503
when it cannot be reached. If health returns 503, check the database URI,
database user permissions, and whether the MongoDB deployment allows
connections from the Vercel function.
