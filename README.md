# Board Game Collection Manager

A Next.js application for managing your board game collection with collaborative game picking features.

## Features

- Keeps your collection in the app; imports games from BoardGameGeek when you ask
- Gets game details from BoardGameGeek (official XML API v2)
- Displays game covers, titles, year, player count, and playtime
- Responsive grid layout (6 columns on desktop, 2 on mobile)
- Print-optimized CSS with proper page breaks
- Real-time collaborative game sessions with Socket.IO
- Multiple collection support

## Requirements

- Node 24
- **BGG_TOKEN**: A BoardGameGeek API token is required. Register an application at BoardGameGeek to obtain one.

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Set up environment variables:

   ```bash
   cp .env.example .env.local
   # Edit .env.local and add your BGG_TOKEN
   ```

3. Generate the Prisma client and set up the database:

   ```bash
   npx prisma generate
   npx prisma migrate dev
   ```

   Run `npx prisma generate` again after the schema changes.

## Usage

### Development

Run the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to view your collection.

### Build

Build for production:

```bash
npm run build
npm start
```

## Running with Docker

### Pull the Image

```bash
docker pull ghcr.io/blackjid/board-game-collection:latest
```

### Run the Container

```bash
docker run -d \
  --name board-game-geek \
  -p 3000:3000 \
  -v bgg-data:/data \
  -e BGG_TOKEN=your-token-here \
  ghcr.io/blackjid/board-game-collection:latest
```

This will:

- Start the app on port 3000
- Persist the SQLite database in a Docker volume called `bgg-data`
- Automatically run database migrations on startup

### Environment Variables

| Variable | Default | Description |
| -------- | ------- | ----------- |
| `BGG_TOKEN` | **required** | BoardGameGeek XML API v2 bearer token |
| `BGG_REFRESH_DAYS` | `30` | Games scraped longer ago than this are refreshed, up to 20 an hour. `0` turns it off |
| `DATA_PATH` | `/data` | Directory for the SQLite database |
| `DATABASE_URL` | `file:/data/games.db` | SQLite database connection string |
| `PORT` | `3000` | Port the server listens on |
| `BASE_URL` | (the address in use) | Public URL for session QR codes, join links and canonical list URLs (e.g., `https://games.example.com`). Must start with `http://` or `https://`. Read at runtime. `NEXT_PUBLIC_BASE_URL` still works. |
| `DISABLE_SCHEDULER` | (off) | `1`, `true`, `yes` or `on` stops the game refresh and resuming scrape jobs, for local servers. Starting a scrape by hand still works through all pending jobs. |
| `PRISMA_QUERY_LOG` | (off) | `1` logs every database query. |
| `SESSION_EXPIRY_DAYS` | `30` | Auth session lifetime in days. Uses sliding expiration — sessions renew automatically on activity. |
| `TRUST_PROXY` | `0` | Number of reverse proxies in front of the app (`1` behind one ingress). The client IP for rate limits is then read from `X-Forwarded-For`. Set it only if the app is reachable through those proxies alone. |
| `SETUP_TOKEN` | (generated) | Secret needed to create the first admin in production, 20+ characters. Unset: one is printed to the server log. |

### Health Checks

- `GET /api/health`: the process is up (liveness).
- `GET /api/ready`: the database answers and can be written (readiness).

A database lock can stall the server for up to 5 seconds, so give probes
`timeoutSeconds: 10` and `failureThreshold: 3` or more. On shutdown the server
stops accepting connections at once. Behind a load balancer, add a short
`preStop` sleep (about 5 seconds) so traffic moves away first.

### Exports and Manual Backups

Signed-in users can export plays and the collection as CSV or JSON from the
Plays page (admins also from Settings → Data). The collection export includes
previously owned games, acquisition dates and collection notes. CSV uses `;` and
decimal commas when the browser's locale writes decimals with a comma.

Admins can also download the whole database in Settings → Data. Keep that file
private: it holds password hashes, email addresses, share links, saved locations
and notes. Login sessions are removed from it.

To restore it, stop the app, then as root in the data directory:

```bash
mv games.db games.db.old                  # keep it until the restore works
cp board-games-backup-<date>.db games.db
chown --reference=games.db.old games.db   # the app must be able to write it
rm -f games.db-wal games.db-shm games.db-journal
```

Start the same app version or a newer one. A file the app cannot write (for
example one left owned by root) stops logins; `/api/ready` then fails.

### Backups Before Migrations

When an update has database migrations to apply, the container first copies the
database to `games.db.pre-migration-<time>.bak` next to it (the latest 3 are
kept). It does not start if the copy or the migration fails.

To restore a snapshot, stop the app, then in the data directory:

```bash
cp games.db.pre-migration-<time>.bak games.db.restore
rm -f games.db-wal games.db-shm games.db-journal  # belong to the old database
mv games.db.restore games.db
```

Then run the previous image, or the new one once the cause is fixed.

The app also refuses to start if `games.db` is missing or empty while snapshots
exist. To start empty on purpose, move the `games.db.pre-migration-*.bak` files
out of the data directory too.

### Primary collection upgrade

The database allows at most one primary collection. Before upgrading an older
database, check for conflicting primaries with this read-only query.

```sql
SELECT id, name, bggUsername FROM Collection WHERE isPrimary = 1;
```

Zero or one row needs no action. With multiple rows, the migration stops before
changing the schema. Back up the database and choose the primary collection.
Clear the primary flag on the others while preserving their game memberships.
If Prisma recorded a failed migration, verify the failure was on the first
statement (`Collection_one_primary`) and no changes were applied before running
`npx prisma migrate resolve --rolled-back 20261227010302_tighten_collection_and_session_indexes`
against that database. Then retry the upgrade.

### Scheduled cleanup

The scheduler clears expired logins and active picks with no activity for 30 days.
Completed picks are kept.

### Development with Custom Base URL

For local network testing (e.g., testing on your phone):

```bash
BASE_URL=http://192.168.1.100:3000 npm run dev
```

### Using a Custom Data Directory

Mount a host directory instead of a Docker volume:

```bash
docker run -d \
  --name board-game-geek \
  -p 3000:3000 \
  -v /path/to/your/data:/data \
  -e BGG_TOKEN=your-token-here \
  ghcr.io/blackjid/board-game-collection:latest
```

### View Logs

```bash
docker logs -f board-game-geek
```

### Stop and Remove

```bash
docker stop board-game-geek
docker rm board-game-geek
```

## Printing

1. Open the site in your browser
2. Click "Print Collection" or press `Ctrl+P` / `Cmd+P`
3. The print styles will hide navigation and optimize the grid for paper

## Configuration

Add games with "Add Games" on the home page. To import from a BoardGameGeek account, go to Settings → BoardGameGeek, enter the username and choose from the games missing here. Nothing is removed, and nothing is sent to BoardGameGeek.

## Project Structure

```text
├── app/           # Pages ((main), (settings), login) and API routes (api/)
├── components/    # React components (ui/ holds shadcn/ui)
├── lib/           # Business logic and data access (bgg/ is the BGG client)
├── prisma/        # Database schema and migrations
├── types/         # Shared TypeScript types
├── e2e/           # Playwright smoke tests
├── server.ts      # Custom server: Next.js and Socket.IO
└── proxy.ts       # Session cookie check and renewal
```

## Tech Stack

- [Next.js 16](https://nextjs.org/) - React framework
- [Tailwind CSS v4](https://tailwindcss.com/) - Styling
- [Prisma](https://www.prisma.io/) - Database ORM (SQLite)
- [Socket.IO](https://socket.io/) - Real-time communication
- [TypeScript](https://www.typescriptlang.org/) - Type safety
