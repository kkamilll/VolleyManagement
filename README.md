# VolleyManagement

[![CI](https://github.com/kkamilll/VolleyManagement/actions/workflows/ci.yml/badge.svg)](https://github.com/kkamilll/VolleyManagement/actions/workflows/ci.yml)
![Next.js](https://img.shields.io/badge/Next.js-14-black?logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Tests](https://img.shields.io/badge/tests-Vitest%20%2B%20Playwright-6e9f18)

Web application for running a volleyball team: schedule and attendance, matches, tactics, trainings and club fees. One installation can host many clubs, each in its own isolated workspace. The interface is in Polish and works on desktop and mobile.

## Features

- **Dashboard** — a to-do list for each player, the next event, and a step-by-step setup guide for new users
- **Schedule** — trainings, matches and tournaments with attendance declarations
- **Competitions** — league table, results and player statistics, including VolleyStation report import
- **Tactics and trainings** — interactive court board, match plans, training plans with drills and materials
- **Fees** — payment status, team treasury and Excel export (payments are recorded, not processed)
- **Club administration** — roster, permissions, season archive with printable reports, JSON backups
- **Help page** (`/pomoc`) — what to do first, where to find things, glossary

| Role | Access |
|---|---|
| **Player** | Declares attendance, views tactics, statistics and own fees |
| **Coach** | Also manages the schedule, trainings, tactics, announcements and roster |
| **Manager** / **Captain** | Full access to the club |
| **SuperAdmin** | Manages all clubs (`/superadmin`) |

Permissions can also be granted to individual members.

## Getting started

Requires Node.js 18.18+.

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Without a database configured, the app creates demo data in `data/`.

| Demo account | Password |
|---|---|
| `kierownik@volley.pl` (manager) | `haslo123` |
| `trener@volley.pl` (coach) | `haslo123` |
| `zawodnik@volley.pl` (player) | `haslo123` |

New players join the demo club with the code `DEMO-CLUB-CODE`. In development, the SuperAdmin signs in as `admin` / `admin123`.

## Configuration

Set these in `.env.local` or in the hosting provider's settings:

| Variable | Description |
|---|---|
| `JWT_SECRET` | Session signing key; **required in production** |
| `MONGODB_URI`, `MONGODB_DB_NAME` | MongoDB Atlas connection; leave empty to use local JSON files |
| `SUPERADMIN_EMAIL`, `SUPERADMIN_PASSWORD` | SuperAdmin credentials; without a password this login is disabled in production |
| `VOLLEY_DATA_DIR` | Directory for local JSON files (default `./data`) |

## Architecture

**Stack:** Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS, MongoDB Atlas, Vitest, Playwright.

```text
Browser ──► middleware.ts ──► API routes (src/app/api) ──► lib/db.ts ──► MongoDB Atlas
            session, CSRF,      validation and                per-club     └─ fallback: data/*.json
            body size           permissions                   cache
```

```text
src/
  app/          pages and API routes
  components/   shared UI
  context/      signed-in user and active club
  lib/          domain logic, database, permissions, parsers
tests/
  unit/         pure logic
  integration/  API routes on a temporary database
  e2e/          browser scenarios, desktop and mobile
```

- **Club isolation:** each club has its own document or file, chosen from the signed session and never from client input.
- **One permission model:** `lib/permissions.ts` drives both the UI and the API.
- **Security:** httpOnly JWT cookies, bcrypt password hashes, rate-limited login and registration, CSRF origin checks, and sessions revoked after a password change or club suspension.

## Testing

```bash
npm run typecheck && npm run lint
npm test                 # unit and integration
npm run test:coverage
npm run test:e2e         # first run: npx playwright install chromium
```

Tests use separate data directories and never touch `data/`. GitHub Actions runs all checks on every push and pull request.

---

All rights reserved.
