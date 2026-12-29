# Hosting

The app needs a running Node.js server, so GitHub Pages cannot host it. Use Node.js 22 (the MongoDB driver requires 20.19 or newer).

## Comparison

| | On your computer | Render + MongoDB Atlas | Own server (VPS) |
| --- | --- | --- | --- |
| Database | JSON files in `data/` | MongoDB Atlas | MongoDB Atlas or JSON files |
| Enabled by | empty `MONGODB_URI` | `MONGODB_URI` set | either |
| HTTPS | not needed | provided | Caddy or Nginx |

Switching to MongoDB needs no code changes, only `MONGODB_URI`. JSON files are enough for one copy of the app on one server.

Without a permanent disk, JSON files disappear after a restart. On such hosting always set `MONGODB_URI`.

## Option A: Render + MongoDB Atlas

1. Create a cluster in [MongoDB Atlas](https://www.mongodb.com/atlas), add a database user, allow connections from Render in Network Access and copy the connection string.
2. In [Render](https://render.com) create a **Web Service** from this repository:
   - build command: `npm ci --include=dev && npm run build`
   - start command: `npm start`
3. Set the environment variables:

| Variable | Value |
| --- | --- |
| `NODE_VERSION` | `22` |
| `MONGODB_URI` | connection string from Atlas |
| `JWT_SECRET` | long random value, see below |
| `SUPERADMIN_EMAIL`, `SUPERADMIN_PASSWORD` | your administrator account |
| `DEFAULT_CLUB_INVITE_CODE` | your own code; set it **before the first start** |

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"    # JWT_SECRET
```

Without `JWT_SECRET` everyone is signed out after each restart.

## Option B: own server

Put the same variables (except `NODE_VERSION`) in `.env.local`, then:

```bash
npm ci
npm run build
npm start -- -H 127.0.0.1 -p 3000
```

Keep it running with systemd or pm2. [Caddy](https://caddyserver.com/) adds HTTPS by itself:

```
club.example.com {
  reverse_proxy 127.0.0.1:3000
}
```

To stay on JSON files, leave `MONGODB_URI` empty, point `VOLLEY_DATA_DIR` to a directory outside the repository and run a single instance.

## After the first start

A new database contains a demo club whose passwords are public in the README. Before you share the address:

1. Sign in with the SuperAdmin account and open `/superadmin`.
2. In the demo club reset the password of **every** account (8 `@volley.pl` addresses). Accounts cannot be deleted in the app.
3. Create your own club in `/superadmin`.

## Moving data and backups

- **Moving:** on the first connection to an empty MongoDB database the app copies the clubs from the local `data/` directory. Run it once on your computer with `MONGODB_URI` set and open `/superadmin`, which loads every club.
- **Backups:** the JSON backup in the administration panel covers one club and contains no passwords. For a full copy use `mongodump`, or copy the data directory while the app is stopped.
