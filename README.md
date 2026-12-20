# VolleyManagement

[![CI](https://github.com/kkamilll/VolleyManagement/actions/workflows/ci.yml/badge.svg)](https://github.com/kkamilll/VolleyManagement/actions/workflows/ci.yml)
![Next.js](https://img.shields.io/badge/Next.js-14-black?logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Tests](https://img.shields.io/badge/tests-Vitest%20%2B%20Playwright-6e9f18)

Web application for managing volleyball teams and multi-club portals. Built with Next.js 14, TypeScript, Tailwind CSS, and MongoDB Atlas, designed for both mobile and desktop browsers.

Each club operates in an isolated workspace with its own roster, schedule, matches, tactics, finances, theme, crest, and invite code.

---

## Features

### Multi-Club & Accounts
- **Portal administration (`/superadmin`)** — create, edit, suspend, and delete clubs; inspect club statistics, database size, and member lists; add users directly to any club; regenerate invite codes; reset passwords; send global announcements; export JSON backups.
- **Authentication (`/login`, `/register`)** — JWT cookie sessions with `bcryptjs` password hashing. Players can join via club invite code or be added directly by club staff/SuperAdmin.
- **Password management** — self-service password change in the user profile modal, plus password reset by club managers (`/team`) and SuperAdmin (`/superadmin`).

### Team & Match Operations
- **Dashboard (`/`)** — upcoming match summary, venue links (Google Maps), quick attendance declaration, fees status, and pinned announcements.
- **Schedule & attendance (`/events`)** — list and calendar views for league matches, trainings, friendlies, and tournaments with one-click attendance tracking.
- **Competitions (`/rozgrywki`)** — league standings, schedules, set scores, match reports, player statistics (with VolleyStation import), plus separate tabs for friendlies and tournaments.
- **Tactics board (`/taktyka`)** — interactive court with drag-and-drop players, drawing tools, Libero/Middle Blocker toggle, portrait/landscape modes, video/image attachments, and player visibility controls.
- **Training planner (`/trening`)** — session planning with calendar view, drill library, materials, and comments.
- **Roster (`/team`)** — player and staff profiles (number, position, height, phone, stats), direct member creation, profile editing, and quick invite code copy.
- **Finances (`/fees`)** — fee tracking, BLIK payment info, payment confirmation, club treasury balance, and Excel export (`.xlsx`).
- **Gallery (`/galeria`)** — match, friendly, and tournament photo albums with fullscreen viewer.
- **Club admin (`/admin`)** — granular user permissions, season archiving with printable reports (`/admin/raport-sezonu`), and JSON import/export.

---

## Roles & Permissions

| Role | Access |
|---|---|
| **SuperAdmin** (`/superadmin`) | Manage all clubs, view club details and rosters, create users, reset passwords, manage invite codes, broadcast announcements, export backups |
| **Manager** (`KIEROWNIK`) | Full management of own club: roster (add/edit/reset passwords), matches, standings, finances, tactics, trainings, permissions, and season archives |
| **Coach** (`TRENER`) | Manage tactics, trainings, schedule, roster additions, announcements, and invite code sharing |
| **Player** (`ZAWODNIK`) | View schedule, stats, gallery, and shared tactics; submit attendance; pay fees; edit own profile and password |

---

## Tech Stack

- **Framework:** Next.js 14 (App Router, Route Handlers, Middleware), React 18, TypeScript (strict)
- **Styling:** Tailwind CSS, Lucide Icons, installable PWA
- **Database:** MongoDB Atlas (`app_state` collection with per-club isolation) with a local JSON fallback (`data/`), so the app runs with zero setup
- **Auth & security:** JWT in httpOnly cookies, `bcryptjs`, rate limiting, CSRF origin check, session revocation on password change
- **Other:** `xlsx` (SheetJS) for Excel export, `tesseract.js` for OCR of league tables
- **Testing:** Vitest (unit + API integration), Playwright (end-to-end, desktop and mobile), GitHub Actions CI

---

## Architecture

```text
Browser ──► middleware.ts ──► Route Handlers (src/app/api/**) ──► lib/db.ts ──► MongoDB Atlas
            (session gate,      (validation + permission           (per-club     └─ fallback: data/*.json
             CSRF, body limit)   checks via lib/permissions.ts)     cache)
```

- **Multi-tenancy:** each club has its own document (`club_<id>`) or JSON file. The club is taken from the signed session token, never from client input. Only the platform SuperAdmin can switch clubs.
- **Shared permission model:** `lib/permissions.ts` has no server imports, so the same rules decide what the UI shows and what the API allows.
- **Season archive:** a season can be archived as a snapshot, browsed read-only (`x-season-id` header or cookie), restored or deleted.

---

## Project Structure

```text
src/
  app/            # Pages and Next.js API routes
  components/     # Shared UI (Navbar, modals, planners, guards)
  context/        # AuthContext and ClubContext
  lib/            # Database, auth, permissions, clubs registry, parsers, types
  middleware.ts   # Route protection, CSRF and body-size checks
tests/
  unit/           # Pure logic: permissions, parsers, rate limiter, URL sanitising, middleware
  integration/    # API route handlers against an isolated temporary database
  e2e/            # Playwright browser scenarios (desktop + mobile)
public/           # Static assets and PWA manifest
```

---

## Getting Started

Requires **Node.js 18.18+** and **npm**.

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Without `MONGODB_URI` the app creates a local demo database in `data/` on first start.

### Demo accounts

All demo accounts use the password `haslo123`:

| Role | E-mail |
|---|---|
| Manager | `kierownik@volley.pl` |
| Coach | `trener@volley.pl` |
| Player | `zawodnik@volley.pl` |

New players can join the demo club with the invite code `DEMO-CLUB-CODE`. In development the SuperAdmin logs in as `admin` / `admin123`.

### Production build

```bash
npm run build
npm run start
```

---

## Testing

| Command | What it runs |
|---|---|
| `npm test` | Unit and integration tests (Vitest) |
| `npm run test:watch` | Vitest in watch mode |
| `npm run test:coverage` | Tests with a V8 coverage report in `coverage/` |
| `npm run test:e2e` | Playwright end-to-end tests (run `npx playwright install chromium` once first) |
| `npm run typecheck` / `npm run lint` | TypeScript and ESLint |

- **Unit tests** cover the permission model, the VolleyStation import parsers (schedules, match reports, standings), own-team matching, the rate limiter, URL sanitising, JWT handling and the middleware.
- **Integration tests** call the real API route handlers (login, registration, password change, fee payments, permissions, events, season archive). Every test file gets its own temporary data directory, so tests never touch `data/`. They also check that clubs are isolated from each other and that a suspended club loses access.
- **End-to-end tests** start the app on port 3100 with a separate `.e2e-data/` directory and run login, registration and smoke tests of every main page in desktop and mobile viewports.

GitHub Actions (`.github/workflows/ci.yml`) runs typecheck, lint and tests with coverage, then a production build and the Playwright suite, on every push and pull request.

---

## Security

- `JWT_SECRET` and `SUPERADMIN_PASSWORD` **must** be set in production. Without `SUPERADMIN_PASSWORD`, SuperAdmin login is disabled.
- Login is limited to 10 failed attempts per IP + login per 15 minutes; registration to 10 attempts per IP per hour.
- Members of a suspended club lose access immediately, including existing sessions.
- Changing the password revokes sessions issued before the change.
- Mutating API requests from another origin are rejected (CSRF), and request bodies are limited to 25 MB.
- Password hashes are stripped from user data returned by the API and from season archive snapshots; URLs entered by users are sanitised before rendering (`lib/safe-url.ts`).

---

## Environment Variables

Create a `.env.local` file for local development or configure these variables in Vercel (**Settings -> Environment Variables**):

```env
# MongoDB Atlas connection string (leave empty to use local data/ JSON files)
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/volleyhub?retryWrites=true&w=majority
MONGODB_DB_NAME=volleyhub

# Secret key for signing JWT session cookies
JWT_SECRET=your-long-random-secret

# Portal SuperAdmin credentials (/superadmin)
SUPERADMIN_EMAIL=admin@yourdomain.com
SUPERADMIN_PASSWORD=your-strong-password

# Optional: custom directory for the local JSON database (default: ./data)
VOLLEY_DATA_DIR=
```

When deploying to Vercel with MongoDB Atlas, make sure `0.0.0.0/0` is allowed in Atlas **Network Access** so serverless functions can connect.

---

All rights reserved.
