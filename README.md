# VolleyManagement

[![CI](https://github.com/kkamilll/VolleyManagement/actions/workflows/ci.yml/badge.svg)](https://github.com/kkamilll/VolleyManagement/actions/workflows/ci.yml)

Web application for running a volleyball team: schedule and attendance, matches, tactics, trainings and club fees. One installation can host many separate clubs. The interface is in Polish.

![Team roster](docs/screenshot.png)

## Features

- **Dashboard:** to-do list for each player, next event, setup guide for new users
- **Schedule:** trainings, matches and tournaments with attendance
- **Competitions:** league table, results, player statistics, VolleyStation report import
- **Tactics and trainings:** interactive court board, match and training plans, drills
- **Fees:** payment status, team treasury, Excel export (payments are recorded, not processed)
- **Administration:** roster, permissions, season archive with reports, JSON backups, help page (`/pomoc`)

| Role | Access |
| --- | --- |
| Player | Attendance, tactics, statistics, own fees |
| Coach | Also schedule, trainings, tactics, announcements and roster |
| Manager, Captain | Full access to the club |
| SuperAdmin | All clubs (`/superadmin`) |

## Getting started

Requires Node.js 18.18 or newer.

```bash
npm install
npm run dev    # http://localhost:3000
```

| Command | Description |
| --- | --- |
| `npm test`, `npm run test:coverage` | Unit and integration tests |
| `npm run test:e2e` | Browser tests; first run `npx playwright install chromium` |
| `npm run typecheck`, `npm run lint` | Type and code checks |

| Demo account | Password |
| --- | --- |
| `kierownik@volley.pl` (manager) | `haslo123` |
| `trener@volley.pl` (coach) | `haslo123` |
| `zawodnik@volley.pl` (player) | `haslo123` |
| `admin` (SuperAdmin, development only) | `admin123` |

New players join the demo club with the code `DEMO-CLUB-CODE`.

## Configuration

Set these in `.env.local` or in the hosting provider's settings (see [`.env.example`](.env.example)).

| Variable | Description |
| --- | --- |
| `JWT_SECRET` | Session signing key; **required in production** |
| `MONGODB_URI`, `MONGODB_DB_NAME` | MongoDB Atlas connection; leave empty to use local JSON files |
| `SUPERADMIN_EMAIL`, `SUPERADMIN_PASSWORD` | SuperAdmin account; without a password it is disabled in production |
| `VOLLEY_DATA_DIR` | Directory for local JSON files (default `./data`) |

## Hosting

| | Where | Database | What it takes |
| --- | --- | --- | --- |
| **Now** | Your computer | JSON files | `npm run dev` |
| **Can be** | Render | MongoDB Atlas | connect the repository and set `MONGODB_URI` |
| **Can be** | Own server (VPS) | MongoDB Atlas or JSON files | Node.js, a domain and HTTPS (Caddy or Nginx) |

Build with `npm ci && npm run build`, start with `npm start`. A new database contains demo accounts with public passwords, so secure them before sharing the address.

Step by step (Render, own server, moving data): [docs/hosting.md](docs/hosting.md). Open tasks: [TODO.md](TODO.md).

## Security

Sessions in HttpOnly cookies, bcrypt password hashes, rate-limited login and registration, CSRF origin checks, sessions revoked after a password change. Each club has its own document or file, chosen from the signed session and never from client input.

## Architecture

Next.js 14, React 18, TypeScript, Tailwind CSS, MongoDB Atlas, Vitest, Playwright.

```
src/app/          pages and API routes
src/components/   shared interface
src/context/      signed-in user and active club
src/lib/          domain logic, database, permissions
tests/            unit, integration and browser tests
```

## Author

[Kamil](https://github.com/kkamilll). All rights reserved.
