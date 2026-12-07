# Prepza Server

Production-ready REST API for the **Prepza** platform — Express 5 + TypeScript + MongoDB + Better Auth.

This service owns authentication and the /api/v1 endpoints. Keep the existing MongoDB database and Better Auth secret when migrating existing accounts and sessions.

The Next.js app in D:/all-tools routes authentication and versioned API requests to this service. See [Frontend connection](#frontend-connection) for local setup.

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


## Frontend connection

The Prepza Next.js app forwards /api/auth/* and /api/v1/* to this server.
Server-rendered pages also check sessions through this server. Browser requests
use the frontend origin, so the browser can send the session cookie to both
pages and API routes.

1. Configure this repository using .env.example, then run npm.cmd run dev
   from PowerShell. The default backend URL is http://localhost:5000.
2. Start the Next.js app in D:/all-tools on http://localhost:3000.
3. Verify http://localhost:5000/api/health reports the database as up.
   Visit http://localhost:3000/api/auth/get-session to verify the frontend
   can reach the auth API. A signed-out request returns null.

Set PREPZA_API_URL in the Next.js environment before building and running the
frontend when the backend uses a different origin. Set FRONTEND_URL on this
server to the browser-facing frontend origin.

### CV Builder API

All CV routes use the existing Better Auth session cookie.

- `GET /api/v1/cvs` lists the signed-in user's saved CV titles.
- `POST /api/v1/cvs` creates or duplicates a CV from `{ cv }`.
- `GET /api/v1/cvs/:id` opens one saved CV.
- `PUT /api/v1/cvs/:id` updates a CV with `{ cv, revision }`.
- `DELETE /api/v1/cvs/:id` deletes a CV with `{ revision }`.
