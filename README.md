# Prepza Server

Production-ready REST API for the **Prepza** platform — Express 5 + TypeScript + MongoDB + Better Auth.

This service owns authentication and the `/api/v1` domain endpoints. It shares the **same MongoDB database and the same Better Auth secret** as the Next.js frontend (`D:\all-tools`), so a session created in either application is valid in the other.

> **Scope note:** this repository contains the backend only. No frontend file has been modified. The exact frontend changes required to talk to this server are documented in [§15 Frontend integration guide](#15-frontend-integration-guide-documented-not-applied) — apply them only after reviewing them.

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
| Runtime | Node.js | ≥ 20 (verified on 24.18.0) |
| Language | TypeScript (CommonJS, `strict`) | 5.9.3 |
| HTTP | Express | 5.3.0 |
| Validation | Zod | 4.6.7 |
| Auth | Better Auth + `@better-auth/mongo-adapter` | 1.7.29 |
| Database | MongoDB driver | 7.10.0 |
| Security | Helmet, CORS | 8.3.0 / 2.8.6 |
| Access log | Morgan (re-emitted as structured JSON) | 1.12.1 |
| Dev / build | `tsx watch` / `tsc` | 4.23.15 / 5.9.3 |
| Lint | ESLint flat config + `typescript-eslint` | 10.16.0 / 8.74.0 |

Versions are pinned to match the frontend so both apps resolve the same Better Auth behaviour.

## 3. Prerequisites

- Node.js 20+ and npm
- A MongoDB Atlas connection string (the frontend's `MONGODB_URL`)
- The frontend repo available locally if you want to run both apps (`D:\all-tools`)

## 4. Installation

```bash
cd D:\Prepza-Server
npm install

# create your local env file (already done in this workspace)
copy .env.example .env      # then fill in real values

npm run dev                 # http://localhost:5000
```

`.env` is git-ignored. **Never commit it.** `.env.example` contains placeholders only.

## 5. Environment variables

| Key | Required | Default | Description |
| --- | --- | --- | --- |
| `NODE_ENV` | no | `development` | `development` \| `test` \| `production` |
| `PORT` | no | `5000` | HTTP port |
| `MONGODB_URI` | **yes** | – | Full connection string. Must **not** contain a database name in its path. |
| `DB_NAME` | no | `tools` | Database name. **Must stay `tools`** to share the frontend's data. |
| `BETTER_AUTH_SECRET` | **yes** | – | ≥ 32 chars. **Must be byte-identical** to the frontend's value. |
| `BETTER_AUTH_URL` | **yes** | – | Public URL of *this* backend, e.g. `http://localhost:5000` |
| `FRONTEND_URL` | **yes** | – | Allowed browser origin, e.g. `http://localhost:3000` |
| `REQUEST_TIMEOUT_MS` | no | `10000` | Server request timeout (1000–120000) |
| `CORS_CREDENTIALS` | no | `true` | Send `Access-Control-Allow-Credentials` |
| `TRUST_PROXY` | no | `false` | Set `true` behind nginx/Cloudflare so `req.ip` is the real client |

Validation rules:

- Unknown keys in the schema are rejected; unrelated OS/npm variables in `process.env` are ignored (only declared keys are parsed).
- On failure the process exits with `1` and prints **field names + zod messages only** — never values, never the whole environment.

## 6. Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | `tsx watch src/server.ts` — auto-restart on change |
| `npm run build` | `tsc -p tsconfig.json` → `dist/` |
| `npm start` | `node dist/server.js` (run `npm run build` first) |
| `npm run lint` | `eslint .` |
| `npm run typecheck` | `tsc --noEmit` |

## 7. Project structure

```
D:\Prepza-Server
├── .env                      # local secrets (git-ignored)
├── .env.example              # documented template
├── eslint.config.js
├── tsconfig.json
├── package.json
└── src/
    ├── app.ts                # Express app: helmet → CORS → log → /api/auth → body parser → routes → 404 → errors
    ├── server.ts             # connect DB → listen → graceful shutdown
    ├── config/
    │   ├── env.ts            # zod-validated, fail-fast, secret-safe
    │   └── database.ts       # single MongoClient, connect/close/ping
    ├── lib/
    │   └── auth.ts           # betterAuth() + mongodbAdapter (mirrors frontend lib/auth.ts)
    ├── middlewares/
    │   ├── auth.middleware.ts      # attachSession / requireAuth
    │   ├── validate.middleware.ts  # zod validate() + body-parser error mapping
    │   ├── error.middleware.ts     # single {success,message,errors} error funnel
    │   └── not-found.middleware.ts # 404
    ├── modules/
    │   ├── health/           # health.routes.ts, health.controller.ts
    │   ├── users/            # users.routes.ts, users.controller.ts, users.service.ts, users.schemas.ts
    │   └── preferences/      # preferences.routes.ts, .controller.ts, .service.ts, .schemas.ts
    ├── routes/
    │   └── index.ts          # /api/health, /api/v1/users, /api/v1/users/preferences
    ├── types/
    │   └── express.d.ts      # Request.user / Request.session augmentation
    └── utils/
        ├── ApiError.ts       # typed operational errors
        ├── ApiResponse.ts    # {success,message,data} helper
        ├── asyncHandler.ts   # promise rejection → next(err)
        ├── headers.ts        # node headers → WHATWG Headers
        └── logger.ts         # structured JSON logger with redaction
```

Middleware order in `app.ts` is deliberate:

1. `helmet` → 2. `cors` → 3. access log → **4. `/api/auth` (before any body parser)** → 5. `express.json` → 6. routes → 7. 404 → 8. error handler.

Better Auth is mounted **before** the body parser because it parses its own payloads and must see the raw stream.

## 8. API reference

Base URL: `http://localhost:5000`

### 8.1 Health

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | no | Liveness + readiness. `200` when MongoDB answers, `503` when not. |

```jsonc
// 200
{ "success": true, "message": "Service is healthy",
  "data": { "status": "ok", "service": "prepza-server", "environment": "development",
            "uptimeSeconds": 42, "timestamp": "2026-12-05T08:11:28.450Z",
            "checks": { "database": "up" } } }
```

### 8.2 Auth (Better Auth pass-through)

Mounted at `/api/auth` and **not wrapped** — these responses use Better Auth's native `{ message, code }` shape and native status codes.

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/auth/sign-up/email` | no | `{ name, email, password }` |
| `POST` | `/api/auth/sign-in/email` | no | `{ email, password }` |
| `POST` | `/api/auth/sign-out` | cookie | Revokes session, clears cookie |
| `GET` | `/api/auth/get-session` | cookie | `{ session, user }` or `null` |
| `POST` | `/api/auth/update-user` | cookie | `{ name?, image? }` |
| … | any other Better Auth route | – | Full Better Auth surface is available |

Password rules mirror the frontend: `minPasswordLength: 8`, `autoSignIn: true`.

### 8.3 Users

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/users/me` | required | Current user profile |
| `PATCH` | `/api/v1/users/me` | required | Update `name` and/or `image` |

```jsonc
// GET /api/v1/users/me — 200
{ "success": true, "message": "Profile fetched",
  "data": { "id": "6b13c730fb967d2fc5bb3d20", "name": "Prepza Smoke",
            "email": "prepza-smoke@example.com", "image": null,
            "emailVerified": false, "createdAt": "…", "updatedAt": "…" } }

// PATCH /api/v1/users/me  body: { "name": "New Name" }  — 200
{ "success": true, "message": "Profile updated", "data": { /* same shape */ } }
```

`email` is **not** updatable here — the body schema is `strictObject`, so `{"email": …}` is rejected with `400` instead of being silently dropped.

### 8.4 Preferences

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/users/preferences` | required | Current preferences (defaults if none stored) |
| `PATCH` | `/api/v1/users/preferences` | required | Partial update; at least one field required |

```jsonc
// GET — 200
{ "success": true, "message": "Preferences fetched",
  "data": { "language": "en", "theme": "system", "fontSize": "normal" } }

// PATCH — 200     body: { "theme": "dark", "fontSize": "large" }
{ "success": true, "message": "Preferences updated",
  "data": { "language": "bn", "theme": "dark", "fontSize": "large" } }
```

Allowed values: `language: "en" | "bn"`, `theme: "light" | "dark" | "system"`, `fontSize: "normal" | "large"`.

### 8.5 Not found

```jsonc
// 404
{ "success": false, "message": "Route not found: GET /api/v1/unknown", "errors": [] }
```

## 9. Response contract & status codes

**Success**

```json
{ "success": true, "message": "…", "data": <object|array|null> }
```

**Error**

```json
{ "success": false, "message": "…", "errors": ["field: reason", "…"] }
```

Status codes used by `/api/v1` and `/api/health`:

| Code | When |
| --- | --- |
| `400` | Zod validation failure, malformed/oversized JSON, empty PATCH |
| `401` | Missing/expired/revoked session |
| `403` | Origin not in the CORS allow-list |
| `404` | Unknown route |
| `409` | Conflict (reserved for unique-constraint style failures) |
| `500` | Unexpected failure — generic message only |
| `503` | Health check when MongoDB is unreachable |

`errors[]` is `[]` for non-validation failures. **No response ever contains a stack trace** (dev and production alike) — full detail goes to the logs only.

> `/api/auth/*` is a Better Auth pass-through and keeps Better Auth's own contract, e.g. `401 {message:"Invalid email or password", code:"INVALID_EMAIL_OR_PASSWORD"}` and `422 {message:"User already exists…", code:"USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL"}` on duplicate sign-up.

## 10. Authentication

- Session cookie: `better-auth.session_token` — `HttpOnly`, `Path=/`, `SameSite=Lax`, `Secure` derived from the `BETTER_AUTH_URL` scheme.
- `requireAuth` resolves the session via `auth.api.getSession({ headers })` and returns `401` when absent.
- **Shared secret**: `BETTER_AUTH_SECRET` is identical to the frontend's, so cookies minted by either app verify in the other.
- **Shared database**: `DB_NAME=tools`, so `user` / `session` / `account` / `verification` are the same collections.
- `trustedOrigins` = `FRONTEND_URL` + `BETTER_AUTH_URL`, which is what lets a browser on `http://localhost:3000` POST to `http://localhost:5000/api/auth/*` with credentials.

Verified end-to-end: a cookie issued by this server at `localhost:5000` was accepted by the running Next.js frontend at `localhost:3000` (`GET /api/auth/get-session` → `200`, returning the profile this server had just updated).

## 11. Database

- One shared `MongoClient` (driver pooling) — `src/config/database.ts`.
- `connectDatabase()` runs `ping` **before** `server.listen`, so a bad connection string fails at startup rather than on the first request.
- `DB_NAME` is applied via `client.db(name)`; the URI must not embed a database name.
- `pingDatabase()` backs `GET /api/health`.
- Extra collection written by this app: `user_preferences` (`_id` = Better Auth user id string, `language`, `theme`, `fontSize`, `createdAt`, `updatedAt`).
- Better Auth creates its own indexes (`user_email_uidx`, `session_token_uidx`, `session_userId_idx`, `account_userId_idx`, `verification_identifier_idx`) on first boot.

## 12. Security

| Control | Implementation |
| --- | --- |
| Secrets | Never logged, never returned, never committed. `.env` is git-ignored; `.env.example` has placeholders. |
| Env validation errors | Print field **names** only, never values. |
| CORS | Explicit origin allow-list + `credentials: true`. A disallowed `Origin` is answered `403`, not silently stripped of headers. |
| CSRF | Better Auth origin/CSRF checks on all state-changing auth routes. |
| Headers | Helmet (`X-Content-Type-Options`, `X-Frame-Options`, HSTS, `Referrer-Policy`, …); `X-Powered-By` disabled; CSP off because this is a JSON API, not a page host. |
| Body size | `express.json({ limit: "100kb" })` → `400` when exceeded. |
| Input validation | Zod on every `PATCH`; `strictObject` for profile updates; enums for preferences. |
| Error leakage | Single error funnel; 5xx responses are generic; stack traces are never serialised. |
| Log redaction | Logger deep-redacts `password*`, `token*`, `secret*`, `cookie`, `authorization`, `sessionToken`, `apiKey`, … at any depth, plus circular/depth guards. Access logs record only `hasSessionCookie: true/false`. |
| Timeouts | `requestTimeout`, `headersTimeout`, `keepAliveTimeout` configured; slowloris protection. |
| Shutdown | `SIGINT`/`SIGTERM` drain the server and close the pool with a 10 s forced-exit guard. |

## 13. Logging

Every line is one JSON object on stdout (errors on stderr):

```json
{"time":"2026-12-05T08:11:28.450Z","level":"info","msg":"http request","service":"prepza-server",
 "env":"development","detail":{"method":"GET","path":"/api/health","status":200,
 "responseTimeMs":"44.5","userAgent":"curl/8.22.0","hasSessionCookie":false,"ip":"::1"}}
```

- Query strings are stripped from the logged path (`?token=…` can never be logged).
- Startup logs `Database connected`, `Express app created`, `Server listening`.
- Shutdown logs `Shutdown started` / `Shutdown complete`.
- `NODE_ENV=production` raises the level to `info` (debug lines are dropped).

## 14. Error handling

```
route → asyncHandler → next(err)
                       ├─ ApiError            → its own status + message
                       ├─ ZodError            → 400 "Validation failed" + field issues
                       ├─ body-parser error   → 400 (invalid JSON / too large)
                       └─ anything else       → 500 generic + structured log entry
```

5xx causes are logged as structured objects (never interpolated into a response).

## 15. Frontend integration guide (documented, not applied)

**No frontend file has been changed.** To point the Next.js app at this server, apply the following yourself.

### 15.1 New environment variables (frontend `.env`)

```dotenv
# browser → this backend's REST endpoints
NEXT_PUBLIC_API_URL=http://localhost:5000

# browser → this backend's Better Auth endpoints
NEXT_PUBLIC_AUTH_URL=http://localhost:5000
```

`NEXT_PUBLIC_*` values are embedded into the client bundle — **never put a secret in them**. The existing `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` and `MONGODB_URL` stay server-side and unchanged.

> In production set `NEXT_PUBLIC_AUTH_URL` / `NEXT_PUBLIC_API_URL` to the real HTTPS backend origin, and set this server's `BETTER_AUTH_URL` to the same value (it must match, otherwise cookies are minted for the wrong origin).

### 15.2 `lib/auth-client.ts` — send browser auth calls to the backend

```ts
// before
import { createAuthClient } from "better-auth/react"
export const authClient = createAuthClient()

// after
import { createAuthClient } from "better-auth/react"
export const authClient = createAuthClient({
  baseURL: process.env.NEXT_PUBLIC_AUTH_URL,
})
```

Better Auth's client already sends `credentials: "include"`, and this server's CORS allow-list already admits `FRONTEND_URL`, so cross-origin cookie auth works without further changes.

### 15.3 `lib/session.ts` — server-side session reads

`auth.api.getSession({ headers })` reads the **cookie**, and the cookie is host-scoped (port is ignored), so a session issued by `localhost:5000` is automatically visible to `localhost:3000`. Because the secret and database are shared, the existing code keeps working **unchanged**:

```ts
export const getSession = cache(async () => {
  return auth.api.getSession({ headers: await headers() })   // no change required
})
```

Two options:

- **Option A (recommended, zero changes):** keep `lib/auth.ts` and `lib/session.ts` exactly as they are. They already point at DB `tools` with the shared secret.
- **Option B:** make the frontend read sessions from this server instead, by passing the backend base URL:

  ```ts
  auth.api.getSession({ headers: await headers(), baseURL: process.env.NEXT_PUBLIC_AUTH_URL })
  ```

  Only do this if you want a single session authority; it adds a network hop to every server component render.

### 15.4 Calling the REST endpoints

```ts
const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/v1/users/me`, {
  credentials: "include",            // required — the session lives in a cookie
  headers: { "Content-Type": "application/json" },
});
const json = await res.json();       // { success, message, data }
```

`GET /api/health` needs no credentials.

### 15.5 Checklist

- [ ] `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_AUTH_URL` added to frontend `.env`
- [ ] `createAuthClient({ baseURL: … })` in `lib/auth-client.ts`
- [ ] `lib/auth.ts` still uses `MONGODB_URL` + `DATABASE_NAME = "tools"`
- [ ] Backend `BETTER_AUTH_SECRET` identical to frontend's
- [ ] Backend `FRONTEND_URL` matches the frontend origin exactly (scheme + port)
- [ ] `credentials: "include"` on every cross-origin fetch

## 16. Verification results

All checks below were executed against the running server (development mode, real Atlas database) — no mocked or skipped assertions.

| # | Check | Result |
| --- | --- | --- |
| 1 | `GET /api/health` | `200`, `checks.database = "up"` |
| 2 | `POST /api/auth/sign-up/email` | `200`, session cookie set |
| 3 | `POST /api/auth/sign-in/email` | `200`, `redirect: false` |
| 4 | `GET /api/auth/get-session` (cookie) | `200`, `{session, user}` |
| 5 | `GET /api/v1/users/me` (cookie) | `200`, profile payload |
| 6 | `GET /api/v1/users/me` (no cookie) | `401` `{success:false,…}` |
| 7 | `PATCH /api/v1/users/me {"name":…}` | `200`, persisted |
| 8 | `PATCH … {"email":…}` | `400` `Unrecognized key: "email"` |
| 9 | `PATCH … {}` | `400` `Provide at least one field to update` |
| 10 | `PATCH … {"name":"x"}` | `400` `name must be at least 2 characters` |
| 11 | `GET /api/v1/users/preferences` (new user) | `200` defaults `en / system / normal` |
| 12 | `PATCH {"language":"bn"}` | `200` |
| 13 | `PATCH {"theme":"dark","fontSize":"large"}` | `200` |
| 14 | `PATCH {"language":"fr"}` | `400` `Invalid option: expected one of "en"\|"bn"` |
| 15 | `PATCH {}` | `400` |
| 16 | `GET …/preferences` after PATCH | `200` — values persisted |
| 17 | `POST /api/auth/sign-out` | `200` |
| 18 | `GET /api/v1/users/me` after sign-out | `401` |
| 19 | `GET /api/v1/unknown` | `404` |
| 20 | `OPTIONS` preflight, allowed origin | `204` + `Access-Control-Allow-Origin` + credentials |
| 21 | `OPTIONS` preflight, blocked origin | `403` `Origin is not allowed` |
| 22 | Malformed JSON body | `400` `Invalid JSON in request body` (no stack) |
| 23 | Wrong password | `401` `INVALID_EMAIL_OR_PASSWORD` (Better Auth) |
| 24 | Duplicate sign-up | `422` `USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL` (Better Auth) |
| 25 | Production build (`npm run build` + `node dist/server.js`) | boots, serves, generic errors only |
| 26 | Cross-app session: cookie from `:5000` → frontend `:3000` | `200`, returns the profile this server just updated |

Also run locally before shipping:

```bash
npm run typecheck   # passes
npm run lint        # passes
npm run build       # passes
```

Test data created during verification was removed from the shared database afterwards (`user`, `session`, `account`, `user_preferences` restored to their original counts).

## 17. Production deployment

```bash
npm ci
npm run build
NODE_ENV=production npm start
```

Required production settings:

```dotenv
NODE_ENV=production
PORT=5000
MONGODB_URI=mongodb+srv://…          # or the driver-standard string, no DB name in the path
DB_NAME=tools
BETTER_AUTH_SECRET=<the same 32+ char secret as the frontend>
BETTER_AUTH_URL=https://api.yourdomain.com   # must be the public HTTPS origin
FRONTEND_URL=https://www.yourdomain.com      # exact origin, no trailing slash
TRUST_PROXY=true                             # behind a load balancer
```

Checklist:

- [ ] HTTPS everywhere — cookies are `Secure` only when `BETTER_AUTH_URL` is `https:`
- [ ] `.env` never committed; secrets injected by the platform's secret store
- [ ] MongoDB IP access list allows the host
- [ ] Reverse proxy sets `X-Forwarded-For` and `TRUST_PROXY=true`
- [ ] `/api/health` wired into the load balancer / uptime probe (`200` = healthy, `503` = take out of rotation)
- [ ] Log shipping for the JSON stdout stream

> **Cross-site note:** the session cookie is `SameSite=Lax`. `localhost:3000` → `localhost:5000` and `www.x.com` → `api.x.com` are *same-site*, so it is sent automatically (with `credentials: "include"`). If the frontend and backend end up on **different registrable domains** (e.g. `*.vercel.app` → `yourdomain.com`), `Lax` cookies will not be sent cross-site — serve both under one parent domain, or front them with a same-origin reverse proxy.

## 18. Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `Invalid environment configuration: - MONGODB_URI: …` | Missing/typo'd variable | Fix `.env`; the message lists field **names** only |
| `MongoServerSelectionError: connection … closed` | TLS/params lost from the URI, or Atlas IP allow-list | Keep the original query string (`?ssl=true&replicaSet=…&authSource=…`) in `MONGODB_URI`; check the Atlas network access list |
| `EADDRINUSE: address already in use :::5000` | Another `npm run dev` (or the built server) is already listening | Stop the other process, or set a different `PORT` |
| `401` although you just signed in | Cookie not sent | Use `credentials: "include"`; check `FRONTEND_URL` matches the browser origin exactly |
| `403 Origin is not allowed` | Origin outside the allow-list | Add/fix `FRONTEND_URL` (scheme + port must match) |
| Session valid on one app, rejected on the other | `BETTER_AUTH_SECRET` differs | Make both `.env` files use the identical secret |
| Empty `user`/`session` collections after switching DBs | `DB_NAME` changed | Set `DB_NAME=tools` to keep sharing the frontend's data |
| `User already exists` on sign-up | Better Auth native `422` | Expected — see §9 |

---

### Repository conventions

- Response shapes are produced **only** by `src/utils/ApiResponse.ts` / `ApiError.ts`.
- No `any` in application code (`@typescript-eslint/no-explicit-any` is an error).
- No `console.log` outside config/startup modules.
- Frontend changes are documented here, never applied silently.
