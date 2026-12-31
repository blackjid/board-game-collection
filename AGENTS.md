# AGENTS.md - AI Coding Assistant Context

> This file provides context for AI coding assistants (Cursor, Claude, Copilot, etc.) working on this project.

## Self-Updating Context

**Important**: When receiving instructions that define new standards, design patterns, architectural decisions, or conventions for this project, AI agents should:

1. Implement the requested changes
2. **Propose updates to this AGENTS.md file** to document the new patterns

This ensures future AI sessions have access to the latest project conventions. Examples of when to update this file:

- New coding conventions or style guidelines
- Architectural decisions (e.g., "always use X pattern for Y")
- New libraries or tools added to the stack
- Changes to testing strategies
- New API patterns or data access patterns
- UI/UX standards updates

When proposing AGENTS.md updates, add to the relevant section or create a new section if needed.

---

## Project Overview

**Board Game Collection Manager** - A Next.js application for managing BoardGameGeek collections with collaborative game picking features.

### Tech Stack

| Layer | Technology |
|-------|------------|
| Framework | Next.js 16 (App Router) |
| Language | TypeScript (strict mode) |
| Runtime | Node 24 (Dockerfile, CI, `mise.toml`, `engines`, `@types/node` move together) |
| Database | SQLite via Prisma ORM (libSQL adapter) |
| Styling | Tailwind CSS v4 |
| UI Components | shadcn/ui (New York style) on Base UI (`@base-ui/react`) |
| Theming | next-themes (light/dark/system) |
| Testing | Vitest + Testing Library |
| 3D | three.js (only the year's film, loaded on demand) |
| Real-time | Socket.IO |
| Auth | Cookie-based sessions (bcrypt) |
| BGG API | Official XML API v2 (requires BGG_TOKEN) |

### Architecture Pattern

```
┌─────────────────────────────────────────────────────────────┐
│                    Custom Server (server.ts)                 │
│              Next.js + Socket.IO on same port                │
└─────────────────────────────────────────────────────────────┘
                              │
        ┌─────────────────────┼─────────────────────┐
        ▼                     ▼                     ▼
   ┌─────────┐         ┌───────────┐         ┌───────────┐
   │  Pages  │         │ API Routes│         │ Socket.IO │
   │ (SSR)   │         │  (REST)   │         │ (Realtime)│
   └────┬────┘         └─────┬─────┘         └─────┬─────┘
        │                    │                     │
        └────────────────────┼─────────────────────┘
                             ▼
                    ┌─────────────────┐
                    │   lib/ Layer    │
                    │ (Business Logic)│
                    └────────┬────────┘
                             ▼
                    ┌─────────────────┐
                    │  Prisma Client  │
                    │    (SQLite)     │
                    └─────────────────┘
```

### Process-wide state

`server.ts` and each Next.js bundle load their own copy of a `lib/` module, all in one process. Keep state that must be unique (Prisma client, scrape worker, BGG client and its rate limiter) on `globalThis`, and don't rely on class identity across copies (`BggError` defines `Symbol.hasInstance`).

---

## Development Commands

```bash
# Development (custom server with Socket.IO)
npm run dev

# Development (Next.js only, no Socket.IO)
npm run dev:next

# Build for production
npm run build

# Start production server
npm start

# Run tests
npm test              # Watch mode
npm run test:run      # Single run
npm run test:coverage # With coverage

# Linting
npm run lint

# Type checking (generates route types, then tsc)
npm run typecheck

# End-to-end smoke tests: production build, throwaway database, no BGG
npm run test:e2e
```

---

## File Structure & Naming Conventions

```
app/
├── layout.tsx                  # Root layout
├── globals.css                 # Global styles + Tailwind
├── (main)/page.tsx             # Home page (Server Component); route groups
├── (settings)/settings/        #   (main) and (settings) add no URL segment
├── api/
│   └── [resource]/
│       ├── route.ts            # API handlers (GET, POST, PATCH, DELETE)
│       └── route.test.ts       # Co-located test file
├── login/page.tsx              # Pages outside the groups
│
components/
├── [Name].tsx                  # React component (PascalCase)
├── [Name].test.tsx             # Co-located test
│
lib/
├── [name].ts                   # Utility module (camelCase)
├── [name].test.ts              # Co-located test
├── prisma.ts                   # Singleton Prisma client
│
proxy.ts                        # Cookie check and renewal (Next.js Proxy)
server.ts                       # Custom server (Next.js + Socket.IO)
│
types/
└── [name].ts                   # TypeScript interfaces
│
prisma/
├── schema.prisma               # Database schema
└── migrations/                 # Migration history
```

### Naming Patterns

| Type | Convention | Example |
|------|------------|---------|
| Components | PascalCase | `GameCard.tsx`, `HomeClient.tsx` |
| Client Components | `*Client.tsx` suffix | `HomeClient.tsx`, `GameDetailClient.tsx` |
| Lib modules | camelCase | `auth.ts`, `games.ts` |
| API routes | kebab-case folders | `scrape-active/route.ts` |
| Tests | `.test.ts(x)` suffix | `auth.test.ts`, `GameCard.test.tsx` |
| Types | PascalCase interfaces | `GameData`, `BggComparison` |

---

## Code Patterns

### Server/Client Component Split

Server components fetch data. Client components (`"use client"`) take it as props and handle interaction:

```tsx
// app/(main)/page.tsx (Server Component, simplified)
export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await getCurrentUser();
  const games = await getActiveGames(await getVisibility(user));
  return <HomeClient games={toListGames(games)} />;
}
```

### Client Bundle and List Data

- Client components never import a value from `lib/games.ts` (it reaches Prisma). Pure helpers and types live in `lib/game-data.ts`; `lib/client-bundle.test.ts` enforces this.
- Home and list pages send `GameListData` (`toListGames()`): no descriptions or image arrays. Play data is added for signed-in viewers only.
- Their search, filters, sort and grouping live in the URL (`lib/list-view.ts`, `useListView`), written with `history.replaceState`: no server round trip. Anything pending must be written before a navigation starts.
- Shelf and list fold expansions under their base game ("+n") by default; `group=0` turns it off. A search or filter unfolds them, print shows them all, the table lists every game.
- On these pages a play with a game as an expansion counts as a play of that expansion (`lib/play-summary.ts`).

### Syncing Local State with Server Data (useSyncedState)

When client components need to:
1. Maintain local state for optimistic updates (e.g., deleting an item from a list)
2. Refresh data after dialog actions via `router.refresh()`

Use the `useSyncedState` hook instead of `useState`. This ensures local state syncs with new prop values when the server re-renders.

**Problem:** `useState(initialValue)` only uses `initialValue` on mount. After `router.refresh()`, the server component re-fetches data, but the client's local state remains stale.

**Solution:**

```tsx
// Bad - local state won't update after router.refresh()
const [plays, setPlays] = useState(initialPlays);

// Good - syncs with prop changes from server
import { useSyncedState } from "@/lib/hooks";
const [plays, setPlays] = useSyncedState(initialPlays);
```

**Full example with dialog callback:**

```tsx
import { useSyncedState } from "@/lib/hooks";

export function PlaysClient({ plays: initialPlays }: Props) {
  const router = useRouter();
  const [plays, setPlays] = useSyncedState(initialPlays);

  // Local delete still works (optimistic update)
  const handleDelete = async (id: string) => {
    setPlays(plays.filter(p => p.id !== id));
    await fetch(`/api/plays/${id}`, { method: "DELETE" });
  };

  return (
    <>
      {/* List of plays */}
      <LogPlayDialog
        open={showDialog}
        onOpenChange={setShowDialog}
        onPlayLogged={() => {
          router.refresh(); // Triggers server re-fetch
          // useSyncedState ensures local state syncs with new data
        }}
      />
    </>
  );
}
```

**When to use:**
- Client components that receive data from server components as props
- Components that call `router.refresh()` after mutations (dialog actions, form submissions)
- Components that also need local state mutations (optimistic updates, local filtering)

**When NOT to use:**
- Components that don't need `router.refresh()` behavior
- Simple useState with no server synchronization needs

### Play Form and Signed-in UI

- Logging and editing a play share one form, `components/PlayFormDialog.tsx`; `LogPlayDialog` and `EditPlayDialog` only supply its start values and save. It holds all state and rules; its parts are in `PlayFormParts.tsx`. It is one form on every width: people are chips, a summary stands by the button, and wider windows only get smaller sizes (`md:`).
- Client UI for signed-in users only asks `useSignedIn()` (`lib/signed-in.ts`), so visitors get no dead buttons. It is not a security check: the API still authorizes.

### API Route Pattern

```tsx
// app/api/[resource]/route.ts
import { NextRequest, NextResponse } from "next/server";
import { denyUnlessAdmin } from "@/lib/api-auth";
import { apiRoute, check, isText, readJson } from "@/lib/api-route";

export const POST = apiRoute("Failed to create thing", async (request: NextRequest) => {
  const denied = await denyUnlessAdmin();
  if (denied) return denied;

  const body = await readJson(request);
  check(isText(body.name, 200), "Name is required");

  const thing = await createThing(body.name); // business logic lives in lib/
  return NextResponse.json({ thing });
});
```

- Wrap handlers in `apiRoute` (`lib/api-route.ts`). It maps `HttpError`/`AuthError` to their status, Prisma not-found to 404, constraint errors to 400/409, and logs the rest as 500.
- Read bodies with `readJson(request)`, never `request.json()`; validate with `check()`, `checkLength()` and `isText()`.
- Throw typed errors from `lib/http-error.ts` (`AuthError`, `HttpError`); don't match error message strings.

### Data Access Layer Pattern (lib/)

- Keep Prisma queries in server modules. Use `lib/games.ts` for games and `lib/collections.ts` for collections and lists.
- Read the primary with `getPrimaryCollection()`. Only initialization paths should call `getOrCreatePrimaryCollection()`. SQLite enforces at most one primary with the partial unique index `Collection_one_primary`. Preserve this SQL index when rebuilding the Collection table.
- Import `GameData`, `transformGame` and other pure display helpers from `lib/game-data.ts`. Keep this module safe for client bundles.
- Use `parseJsonArray` from `lib/json-array.ts` for stored string arrays. It returns an empty array for missing, malformed or non-string data. Validate required values before writes. Never recompute a persisted pick winner if saved results are unreadable.
- Scheduled maintenance in `lib/maintenance.ts` preserves completed picks.

---

## Requests, Errors & Confirmations

Never call `fetch` on our API from client code, and never use `alert()` / `confirm()`.

```tsx
import { apiFetch } from "@/lib/api-client";      // throws ApiError on non-2xx
import { toastError } from "@/lib/toast-error";   // failure with no dialog to show it in
import { ErrorNote } from "@/components/ErrorNote"; // inline: dialogs, forms, failed loads
import { useConfirm } from "@/components/useConfirm";

const [confirm, confirmDialog] = useConfirm();    // render {confirmDialog} once
if (!(await confirm({ title: "Delete?", destructive: true }))) return;
await apiFetch(`/api/x/${id}`, { method: "DELETE" }); // inside try/catch
```

- Dialogs close only on success; otherwise they show `<ErrorNote error={error} />`
- Optimistic updates roll back on failure
- Bulk actions use `settleEach`: report "2 of 5 failed", keep the failed ones selected
- A failed load shows `<ErrorNote onRetry>`, never an empty state
- A 401 shows "session expired" with a login link (handled by both helpers)
- Typed BGG errors go through `explainBggError`
- No success toasts for trivial actions
- Words on screen are in sentence case ("Log play", "Sign in" / "Sign out"). A dialog's button says what its title says ("Add player"), or "Save" for an edit. Only optional fields are marked
- Don't add a `loading.tsx` (or Suspense boundary) above a page that calls `notFound()`: Next streams a 200 instead of a 404

---

### Plays, Players & Paging

- Show a play's player as the linked player's `displayName`, else the stored
  name (`transformGamePlay` does this).
- `PlayerName` marks a tracked player with a piece in their colour; a guest (a
  play row without `playerId`) has no mark. The shape, meeple or pawn, is one
  choice for the whole collection (`Collection.playerPiece` of the primary,
  Settings → Customization): draw it with `PlayerPiece`, never your own. The colour
  is `playerColor()` of the player's place in `getPlayerLabels()`; it repeats
  after seven, so never use it alone to say who someone is.
- Guests become players only through `trackGuests` (`lib/guests.ts`), from
  Settings → Players or the name in a play (`TrackGuestsDialog`, admins). It never
  guesses who a namesake is, and keeps the name stored in the play.
- `Player.userId` says which user a player is (one to one, set by admins). "You"
  comes from it (`getPlayerIdOfUser`), never from comparing names.
- Names that tell namesakes apart come from `labelPlayers` (`lib/player-name.ts`,
  client-safe). Settings → Players shows a notice while `unclearNamesakes` finds
  some, never once full names tell them apart.
- `GamePlayData.milestones` ("First play", "Best score") is worked out from all
  plays of the game (`lib/play-milestones.ts`), only in pages of plays. Whether
  a high or a low score is good is read from who won; unclear means no best score.
- The calendar of the plays page is beside the list from `lg`, and behind a button
  in the header below it.
- Tracked players are found or created only inside `createGamePlay` /
  `updateGamePlay` (`track: true`), in the save's transaction. Don't create them
  from the play dialogs.
- A play that cannot be saved throws `PlayError` (`lib/play-error.ts`, 400/409);
  its message is shown to the user. Names match with `playerNameKey`.
- A play's day and month are its UTC date (`lib/play-day.ts`). What the plays
  page says about all plays (calendar, month counts, winners) comes from
  `getPlaySummary` (`lib/play-calendar.ts`), never from the loaded pages. Filters
  (`?game=`, `?player=`) are applied by the server; list or timeline (`?view=`)
  only changes the URL.
- Long lists page by cursor (`lib/cursor.ts`, order `date desc, id desc`) and
  count in the database. Play lists use `usePagedPlays`, which keeps loaded pages
  across `router.refresh()`.
- `GamePlay.outcome` is null (competitive), `coop_won`, `coop_lost` or `team`;
  winners follow it (`applyOutcome`, `lib/play-result.ts`). Co-op counts in a
  player's own wins and win rate (a loss included), never in rankings between
  players. An edit that omits `score`, `team` or `outcome` keeps them.
- "The games on the home page" (and its counts) is `homeGamesWhere` in
  `lib/games.ts`.
- Statistics live in `lib/stats.ts`: a play counts once, players are grouped by
  id (never name), guests are never ranked, wins only from plays with a winner,
  dates in UTC. Show player names with `getPlayerLabels` / `PlayerName`, so
  namesakes are told apart. Play statistics are for logged-in users only.
- `/stats` shows one year (the latest by default) or `?year=all`; the H-index
  and "Never played" are always over all time.
- "Year in review" (`/stats/review?year=`, `lib/year-review.ts`) is about the whole
  collection, never one user. Nothing of it is stored. The running year opens on
  December 1. A fact with too little behind it is null or empty, and its section is
  left out. Never rank wins there.
- The picture to share (`lib/year-picture.ts`) is drawn in the browser. Names of
  people are off until asked for; places, lists and notes are never in it. Its covers
  go through `/_next/image`, or the canvas could not be read.
- Its film, behind "Play": `lib/year-film.ts` writes the script (what, when) from the
  review and is tested without drawing; `components/year-review/film/stage.ts` draws
  any moment of it from the time alone. three.js is imported only there, on the tap:
  never import it, or `stage.ts`, statically from a page. New scenes set their own
  length in the script, never a fixed time in the drawing.
  Its one stage is the shelves: a name above a shelf means what stands on it is theirs.
  People are named in words, never shown by a sign or a colour.
- `MovingLight` is decoration over a still backdrop: it stops off screen, after 20
  seconds, and does not start with reduced motion.

---

## Database Patterns

### Prisma Schema Conventions

`prisma/schema.prisma` is the source of truth. `Game.id` is the BGG id (not generated); other models use `cuid()`. JSON arrays are stored as strings (SQLite limitation). Index the common queries.

### JSON-in-SQLite Pattern

SQLite doesn't support native arrays. Store as JSON strings and parse in TypeScript:

```tsx
// Storing
await prisma.game.update({
  where: { id },
  data: {
    categories: JSON.stringify(["Strategy", "Family"]),
  },
});

// Retrieving with parseJsonArray from "@/lib/json-array"
const categories = parseJsonArray(game.categories);
```

### Unified Collection Model

All game lists use a single `Collection` model. **The app owns what the collection holds**: no sync, no schedule. BoardGameGeek supplies game details, and games to import when an admin asks.

**Key concepts:**

- **Collection types**: `manual` or `automatic` (a "smart list", below). An older primary may still say `bgg_sync`: find it with `isPrimary`, never by type
- **Primary collection**: At most one collection has `isPrimary: true`. It is displayed by default
- **Game membership**: Games belong to collections via `CollectionGame` junction table
- **Active games**: A game is "active" (visible) if a collection holds it now

**Previously owned games:** a link with `removedAt` set is history, not membership.

- Every query of what a collection holds now must use `OWNED` (or `NOT_PREVIOUSLY_OWNED` for lists not built from links) from `lib/ownership.ts`
- Removing by hand from the primary collection keeps a link that has a date or notes, as previously owned
- Two separate actions, never one dialog with a choice: "No longer owned" is reversible, so it happens at once with an Undo toast (`lib/remove-from-collection.ts`); "Delete game" is red, lists what is erased and cannot be undone (`DeleteGameDialog`, `lib/delete-game.ts`). A collection manager cannot delete a game with plays someone else logged
- The home page shows every game of the primary collection, with details or not (`homeGamesWhere`)
- On the game page, `OwnershipPanel` only shows the record; its actions are in the header's "..." (`OwnershipMenu`), the same menu as everywhere
- Hand-made lists keep such a game (and count it): its cover alone is faded (`coverFade`, `components/GameFlags.tsx`), always with the words "Previously owned". A game never owned gets neither
- Notes, acquisition date, the "Previously owned" filter and that mark (`previouslyOwned`) are for signed-in viewers only
- Anonymous relation lists use `visibility.ownedIds`; `gameIds` only decides whether a game page opens

**Importing from BoardGameGeek** (Settings → BoardGameGeek, admins): `compareWithBgg` (`lib/bgg-import.ts`) only lists what is missing here. The ticked games are added through the same bulk route as everywhere else. Never add, rename or remove a game because of what a BGG account lists.

**Importing plays** (same page, admins): `lib/bgg-plays.ts` previews the public play log of an account, then reads it again and saves only the ticked entries, in one transaction. `GamePlay.bggPlayId` keeps an entry from being imported twice; an entry with a quantity becomes that many plays ("123", "123-2"). An imported player row keeps the name BGG had, which is how the next import knows who it was. Its games are added without owning them.

These columns are unused, kept so an older version still runs on the database: `Collection.syncSchedule`, `autoScrapeNewGames`, `lastSyncedAt`, `lastAttemptAt`, `nextAttemptAt`, `syncFailureCount`, `heldRemovals`, `tracksRemovals`, `CollectionGame.addedBy` and the `SyncLog` table.

**Smart lists** (`type: "automatic"`) store no games: one rule per list, in
`autoRuleType` / `autoRuleConfig`, selects from the home page's games
(`homeGamesWhere`), so a public one never shows more games than the home page.

- To add a rule: its label, setting and words in `SMART_RULES`, its sentence in
  `ruleSentence` (`lib/smart-list-rules.ts`,
  client-safe), its selection in `SELECT` (`lib/smart-lists.ts`). Set `usesPlays`
  if it reads play history (the dialogs warn before such a list is shared).
- Get games and counts only through `lib/smart-lists.ts`. An unknown or broken
  stored rule selects nothing.
- Single games can't be added or removed: routes that write links call
  `assertChosenByHand()`.

**Locked lists** (`isLocked`, hand-made lists only) guard against mistakes; they are not a permission.

- Routes that add or remove games, or delete the list, call `assertUnlocked()` (`lib/list-lock.ts`, 409). Contributors, name and sharing stay editable, a copy is unlocked.
- Deleting a game takes it out of locked lists too: `DeleteGameDialog` names them.
- Only those who may edit lists are told that a list is locked.

**Wishlists** (`isWishlist`, hand-made lists only) hold games wanted, not owned (`lib/wishlist.ts`).

- They never count as owning a game: "in any collection" is `IN_A_COLLECTION` (`lib/ownership.ts`), and `visibility.ownedIds` leaves them out.
- Routes that add games call `assertNotOwned()` for a wishlist, and `fulfilWishes()` for the primary collection: a game that joins it leaves every wishlist, locked ones too.
- No picker, contributors or copy.

**Loans** (`Loan`, `lib/loans.ts`): a game of the collection lent to a player, with a day and a note.

- One open loan (`returnedAt` null) per game, enforced by the partial unique index `Loan_one_open`. Preserve this SQL index when rebuilding the table.
- A lent game is still owned: it stays in every list, says "Lent to ..." (`GameFlags`; a badge by the title on its own page) and is found by the "Lent out" filter. The pickers leave it out (`withoutLent()`).
- Who has a game is for signed-in viewers only, like notes. Collection managers lend and take back; "returned" happens at once, with Undo (`lib/return-game.ts`).

### Ask (AI, read-only)

Being built (BLK-177). `OPENAI_API_KEY` turns it on: without it nothing about it exists or shows (`askEnabled()`, `lib/ai-key.ts`), its routes answer 404. Settings → Ask (admins) has who can ask, the model and the limits.

- Models, prices and choices are in `lib/ai-models.ts` (client-safe). Prices are ours to keep up to date: the limits count with them.
- The key is read from the environment only. Never store it, log it or send it to a browser.
- Every request to a provider is `reserveUsage()` first, `settleUsage()` after (`lib/ai-usage.ts`). A request that never settles counts at its most. `AiUsage` never holds what was asked.
- A question is a REST call that answers 202; the answer is a job of the server (`lib/chat-jobs.ts`), followed over `/api/chats/[id]/stream` and saved as it grows. Leaving the page never stops it; `stopAnswer()` does. `server.ts` ends the jobs before it closes HTTP, or their streams would hold it.
- Chats (`lib/chats.ts`) belong to one person: every function takes the owner. One answer at a time for each person; the partial unique index `ChatMessage_one_running` (keep it when rebuilding the table) guards each chat. After 30 days without use a chat counts as archived; the app deletes none. Backups leave chats out.
- `lib/ask-answer.ts` writes one answer: it asks the model, looks up what it wants, asks again. What it may look up is `lib/ask-tools.ts`: reading only, what every signed-in person sees, never saved places, share links or emails (a test checks). A new lookup goes there. `lib/openai.ts` is the only file that knows OpenAI; errors it throws never quote the request or the key.
- A game in an answer is `[[id|name]]`. `GameMarks` (`lib/game-marks.ts`) keeps only games the model was really given. `toBlocks()` (`lib/answer-text.ts`) reads an answer for the screen, also half written; `components/ask/Answer.tsx` shows it. Nothing in it but its games is a link. A line that begins with a game is a card: its cover, players, time and rating come from the app (`lib/answer-games.ts`), never from the model.
- **Rulebooks** (`lib/rulebooks.ts`): the PDF is in `rulebooks/` beside the database, its text by page in `RulebookPage`. A game can have several. Files are not in backups, so a book can have its text and no file. `/ask/rulebooks` and its writes are for collection managers with "Ask" (`requireRulebookPage`, `requireRulebookEditor`); house rules are in `HouseRules`, apart from `Game`, whose rows also go to visitors.
- A chat is about all games, or about one (`Chat.gameId`; begins at `/ask/game/[gameId]`, "Ask" on the game's page). Then all its rulebooks and house rules go along with each question. What it says about rules is quoted from them: `ruleChecker` (`lib/rule-marks.ts`) keeps only quotes that are really there, anything else shows "Not confirmed in the rulebook". Without a rulebook it does not guess rules.
- A PDF is read only by `readPdf` (`lib/pdf-text.ts`): `pdf-text.mjs` in a process of its own, without secrets and with few rights. The image has only the parts of `pdfjs-dist` that read text (Dockerfile, checked by `smoke-image.sh`).
- The server downloads what someone links to only through `openLink` (`lib/public-download.ts`): https, public addresses only, also after a redirect. Never `fetch` such a link.
- `/api/rulebooks` is left out of the proxy's matcher: Next passes on only 10 MB of a body that goes through it.
- Tests never call a provider. Try real answers with invented games and people only.
- Chat routes begin with `requireAsker()` (`lib/chat-route.ts`), pages with `requireAskPage()` (`lib/ask-page.ts`).
- The pages are `/ask`, `/ask/archived`, `/ask/game/[gameId]` and `/ask/[id]`. `useLiveAnswer` follows an answer and survives a lost connection. A chat has the field at the bottom instead of the `TabBar`. Before someone's first question `BeforeYouAsk` says what is sent and to whom: keep it true when that changes.
- Chats someone opened can be read offline. After a change the server made by itself, call `savedPagesChanged()` (`lib/saved-pages.ts`), or the old copy stays.
- Show "Ask" only where `canAsk(user)` (`lib/ai-settings.ts`) is true; client components ask `useHasAsk()`.

**Querying active games:**

```tsx
// Get games in primary collection
const primaryCollection = await getPrimaryCollection();
if (!primaryCollection) return [];

const games = await prisma.collectionGame.findMany({
  where: { collectionId: primaryCollection.id, ...OWNED },
  include: { game: true },
});
```

**Adding/removing from collections:**

```tsx
// Add: also revives a previously owned link (REVIVED, lib/ownership.ts)
await prisma.collectionGame.upsert({
  where: { collectionId_gameId: { collectionId, gameId } },
  create: { collectionId, gameId },
  update: { ...REVIVED },
});

// Remove: use removeLinks(), it keeps history on the primary collection
await removeLinks(tx, collection.isPrimary, links);
```

---

## Authentication & Authorization

### Session Flow

1. User logs in via `/api/auth/login`
2. Server puts a random token in the `session_id` cookie; `Session.id` stores only
   its SHA-256 (`hashSessionToken`). A password change deletes the user's other
   sessions
3. `proxy.ts` checks that the cookie exists on protected routes
4. API routes validate session and check admin role

### Auth Utility Functions (lib/auth.ts)

```tsx
// Get current user (returns null if not logged in)
// Never writes cookies (read-only during rendering): proxy.ts renews the
// session cookie, getSessionFromCookie only extends the DB row
const user = await getCurrentUser();

// Require authentication (throws if not logged in)
const user = await requireAuth();

// Require admin role (throws if not admin)
const admin = await requireAdmin();

// Require an admin or a collection manager
const editor = await requireCollectionManager();
```

### Roles

`lib/roles.ts` (client-safe) names them: `user`, `manager` ("Collection manager") and `admin`.

- Editing games, lists and their sharing: `denyUnlessCollectionManager()` in handlers, `canManageCollection(user)` in pages and components
- Users, settings, the BGG connection, backups, and the primary collection's own name and sharing: admins only

### Checking a Password

Anything that verifies a typed password (login, password change) goes through `checkPassword()` in `lib/password-check.ts`, which rate limits and gates it. A wrong *current* password answers 400: clients read 401 as an expired session.

### Proxy (proxy.ts)

**The proxy (`proxy.ts`) is NOT authentication.** It only checks that a
`session_id` cookie exists; any value passes. Every protected route handler
(and server page) must validate the session itself:

```tsx
import { denyUnlessAdmin } from "@/lib/api-auth"; // or denyUnlessUser

export async function DELETE() {
  const denied = await denyUnlessAdmin(); // 401 no valid session, 403 not admin
  if (denied) return denied;
  // ...
}
```

`requireAuth()` throws `Unauthorized`; `requireAdmin()` throws `Unauthorized`
without a valid session and `Forbidden` for non-admins.

For requests without the cookie, `proxy.ts` redirects `ADMIN_PAGES` to `/login`
and answers 401 to `POST`/`PATCH`/`DELETE` under `PROTECTED_API_PREFIXES`. It
also renews the session cookie on page loads (`RENEWABLE_PAGES`: add new dynamic
pages there).

### Visibility (lib/visibility.ts)

Never serve collections or games without checking the viewer:

- `canViewCollection(collection, user, token)` - any logged-in user sees
  everything; anonymous sees public, primary, or the share-token collection.
- `getVisibility(user, token)` - collection/game ids an anonymous viewer may
  see (`null` = unrestricted); use it for game queries.
- `shareToken` is sent only to those who may edit the collection (API responses and client props).
- Server pages must not pass anonymous users data they may not read (props are
  serialized to the browser).
- In-app game links use `useGameHref()` so share-token visitors keep access.
- Page metadata follows page visibility: load through the same check as the page,
  use `pageMetadata()` (`lib/page-metadata.ts`), and give no `path` when a share
  token is used.

### Login hardening

- New passwords: `passwordError()` (`lib/password-policy.ts`): 10+ characters, at
  most 72 bytes. Login never applies it, older shorter passwords keep working.
- Look users up with `findUserByEmail()` (`lib/users.ts`), store `normalizeEmail()`.
- Login is rate limited in memory (`lib/rate-limit.ts`, single pod). Per IP: 20
  failures / 15 min. Per account: after 10 failures one shared attempt per 10s,
  plus the first 5 of each IP (IPv6 /48; 100 such extra tries per account). A
  browser that logged in before (`login_device` cookie, `lib/login-device.ts`)
  has its own budget. Others can still be kept out while an attack lasts.
- Password checks in flight are capped (`lib/password-gate.ts`): 503 when full.
  Hash and compare with `lib/auth.ts` (`@node-rs/bcrypt`, async, off the main
  thread), never a JS bcrypt.
- `createSession(userId, passwordHash)` returns null if the password changed
  since it was verified. Demoting or deleting a user calls `assertAdminRemains()`
  in the same transaction.
- Client IPs come only from `getClientIp()` (`lib/client-ip.ts`), which needs
  `TRUST_PROXY`.

### Security Headers

Set in `next.config.ts` for every Next response. `Referrer-Policy` is
`same-origin` because share tokens are in URLs; map tiles send the origin
(OpenStreetMap requires a Referer). The full CSP is **Report-Only**: add new
external image/script/API hosts there.

### First User Flow

The first registered user automatically becomes admin. Registration is then
disabled; admins create additional users. In production, creating the first admin
needs a setup token (`lib/setup-token.ts`): `SETUP_TOKEN`, else a random one
printed to the server log when the login page is first opened.

---

## Testing Conventions

### Test Structure

```tsx
// *.test.ts
import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock dependencies at top
vi.mock("@/lib/prisma", () => ({
  default: { model: { findMany: vi.fn() } },
}));

import prisma from "@/lib/prisma";
import { functionUnderTest } from "./module";

describe("module", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ============================================================================
  // Section Header (use comment blocks for organization)
  // ============================================================================

  describe("functionUnderTest", () => {
    it("should do expected behavior", async () => {
      // Arrange
      vi.mocked(prisma.model.findMany).mockResolvedValue([...]);

      // Act
      const result = await functionUnderTest();

      // Assert
      expect(result).toEqual(...);
      expect(prisma.model.findMany).toHaveBeenCalledWith(...);
    });
  });
});
```

### Shared Fixtures

Build database rows and `GameData` with the factories in `test/factories.ts` (`dbGame`, `gameData`, `dbCollection`, `dbCollectionGame`, `scrapeJob`, `queueStatus`) and pass only the fields the test cares about. A new model field then changes one file.

```tsx
import { dbGame } from "@/test/factories";

vi.mocked(prisma.game.findUnique).mockResolvedValue(dbGame({ id: "123", name: "Wingspan" }));
```

### Component Testing

```tsx
import { render, screen, fireEvent } from "@testing-library/react";

// Mock Next.js modules
vi.mock("next/link", () => ({
  default: ({ children, href }) => <a href={href}>{children}</a>,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

// Create mock data factories
const createMockGame = (overrides = {}): GameData => ({
  id: "1",
  name: "Test Game",
  ...overrides,
});
```

### New API Handlers Must Be Classified

`app/api/authorization.test.ts` lists every exported route handler as admin,
collection manager, signed-in or public, and fails when one is missing from the lists (or a listed
one is gone). Decide who may call a new handler, then add it.

### Real Database Tests

Behaviour that lives in the database (cascades, constraints, transactions, who
sees what) is tested in `*.db.test.ts` with `createTestDb()` from `test/db.ts`
and `vi.unmock("@/lib/prisma")`.

### End-to-End Tests (e2e/)

Playwright smoke flows (`*.spec.ts`; vitest only runs `*.test.ts`). Locally they
drive the installed Google Chrome; CI installs Chromium and runs them on pull
requests. Port 3424 (`E2E_PORT` to change). `e2e/seed.ts` fills a temporary
database with invented games without images; a test fails if the browser asks
another host for anything. Keep this to a few main flows: details belong in
vitest.

### Global Mocks (vitest.setup.ts)

Prisma and Next.js navigation are mocked globally. Don't re-mock unless you need different behavior.

---

## shadcn/ui Component Library

This project uses [shadcn/ui](https://ui.shadcn.com/) for UI components. Components are installed in `components/ui/` and can be customized.

### Base UI, not Radix

The primitives are hand-ported to Base UI; don't add `@radix-ui/*` packages.

- Render another element with `render={<Link href="/x" />}` (children go on the outer part); there is no `asChild`. A button-like Base UI part that renders a non-button needs `nativeButton={false}`. A link in a menu is `DropdownMenuLinkItem`.
- `Select` needs `items`, or the trigger shows the raw value. Its `onValueChange` value can be `null`.
- `Checkbox` takes `indeterminate` as its own prop.
- `AlertDialogAction` does not close the dialog; close it through `open`.
- `components/ui/context-menu.tsx`, `initial-focus.ts`, `alert-dialog.tsx`, `backdrop-layer.ts` and the end of `globals.css` hold fixes for focus, long press, click-through and `space-y` margins; keep them when porting.
- State attributes are `data-open`, `data-closed`, `data-popup-open`, `data-checked`, `data-active`; popup CSS variables are `--anchor-width`, `--available-height`, `--transform-origin`.
- In tests, open menus and selects with `fireEvent.click`, choose an option with `pickOption` (`test/pick-option.ts`).

### Configuration

The project is configured with:
- **Style**: New York (cleaner, more modern)
- **Base Color**: Stone (matches dark theme)
- **CSS Variables**: Enabled for theming
- **Icon Library**: Lucide React

Configuration file: `components.json`

### Adding New Components

`npx shadcn add` writes Radix components under the `new-york` style: port what it adds to Base UI, keeping our classes and sizes. Don't regenerate with the `base-nova` style.

```bash
# Add a single component
npx shadcn@latest add button

# Add multiple components
npx shadcn@latest add dialog dropdown-menu tabs
```

### Available Components

The installed components are the files in `components/ui/`: alert-dialog, avatar,
badge, button, card, checkbox, collapsible, context-menu, dialog,
dropdown-menu, input, label, popover, scroll-area, select, separator, sheet,
sidebar, skeleton, sonner (toasts, mounted once in `app/layout.tsx`), switch,
tabs, tooltip. `autocomplete` is custom (Base UI Autocomplete).

### Custom Components

#### Autocomplete

A search box over a list of actions, used inside a `PopoverContent` by the
player, contributor and location pickers. It never filters: pass the rows to
show. A row is a group of actions (`{ heading?, actions }`) or any node
(loading, error, separator). Give results that do not answer the current text
`stale: true`, so Enter cannot take them.

#### useRowSelection Hook

For bulk selection in tables/lists:

```tsx
import { useRowSelection } from "@/lib/hooks";

const {
  selectedIds,
  selectedItems,
  selectedCount,
  toggleItem,
  toggleAll,
  clearSelection,
  isSelected,
} = useRowSelection({
  items: games,
  getItemId: (game) => game.id,
});
```

#### Context Menu for List Actions

For lists with row-level actions, use both ContextMenu (right-click) and DropdownMenu (kebab button) to provide the same actions through multiple interaction patterns:

```tsx
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@/components/ui/context-menu";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { MoreVertical } from "lucide-react";

// Create a reusable actions component for both menus
const ItemActions = ({ asContext = false }: { asContext?: boolean }) => {
  const MenuItem = asContext ? ContextMenuItem : DropdownMenuItem;
  return (
    <>
      <MenuItem onClick={() => handleEdit(item)}>Edit</MenuItem>
      <MenuItem onClick={() => handleDelete(item)}>Delete</MenuItem>
    </>
  );
};

// Wrap each list item
<ContextMenu>
  <ContextMenuTrigger className="flex items-center ...">
    {/* Item content */}
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="sm" className="h-8 w-8 p-0" />}
      >
        <MoreVertical className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <ItemActions />
      </DropdownMenuContent>
    </DropdownMenu>
  </ContextMenuTrigger>
  <ContextMenuContent>
    <ItemActions asContext />
  </ContextMenuContent>
</ContextMenu>
```

### Dialogs and Bulk Changes

- Dialog width: `sm:max-w-*` on `DialogContent`. A plain `max-w-*` loses to the base `sm:max-w-lg`.
- Fields go in `<form onSubmit={onFormSubmit(save)}>` (`lib/utils.ts`) so Enter saves; other buttons get `type="button"`.
- Adding, removing or assigning games in a list goes through `updateListGames` (`lib/collection-requests.ts`): one request, all or nothing.
- List changes accept up to `MAX_BULK_GAMES` games per request. Show the limit in the selection UI and disable list actions until the visible selection fits.
- Bulk removal and contributor changes apply to current members. Adding may revive a previously owned game. Report the number of games changed.

### Usage Patterns

**Use shadcn/ui components instead of custom elements:**

```tsx
// Good - use shadcn Button
import { Button } from "@/components/ui/button";
<Button variant="destructive" size="sm">Delete</Button>

// Bad - custom button styles
<button className="px-4 py-2 bg-red-600 ...">Delete</button>
```

**Use semantic variants:**

```tsx
// Primary action
<Button>Save Changes</Button>

// Secondary action
<Button variant="secondary">Cancel</Button>

// Destructive action
<Button variant="destructive">Delete</Button>

// Ghost/subtle action
<Button variant="ghost">Edit</Button>
```

**Use the cn() utility for conditional classes:**

```tsx
import { cn } from "@/lib/utils";

<div className={cn(
  "base-classes",
  isActive && "active-classes",
  isDisabled && "disabled-classes"
)} />
```

## UI & Styling Guidelines

### Design Rules

The approved design is a private canvas: https://claude.ai/artifact/LweqUM3eJJDSdF5LcAYznz (owner's account). Where it and the app differ, the app is right.

- Beautiful and usable, never flashy: covers bring the colour, the rest stays calm.
- Build from the shared parts below before making a new one. If a page needs something new, extend the shared part.
- Covers are never cropped or stretched on cards and pages (small list thumbnails: see Game Thumbnail Pattern).
- Wide windows: one layout, centred, equal side margins. No careless blank space.
- The strip of all player numbers is only on the game page; elsewhere use `PlayerTag`.
- Expansions fold into their base game by default, and a search still finds them.
- A choice that changes who can see something applies on Save, never on selection.
- The boards' data is sample data. Never drop a feature because a board does not show it: put it in the "..." menu.
- Touch targets are at least 40px on phones. Nothing is reachable by hover or long press alone.
- Large visual change or new page: agree on a mock-up first, then build.
- Before you finish, look at the real app at 390, 1440 and 1920px, dark and light, with long names and with no data.

### Theming System

The app supports light, dark, and system themes via `next-themes`. Theme preference is stored in localStorage and respects system preferences.

**Key files:**
- `components/ThemeProvider.tsx` - Wraps the app with next-themes provider
- `components/ThemeSwitcher.tsx` - Dropdown to switch themes (in sidebar footer)
- `app/globals.css` - CSS variables for light (`:root`) and dark (`.dark`) themes

**Adding a new theme:**
1. Add CSS variables under a new class (e.g., `.theme-sepia`) in `globals.css`
2. Add the theme to `ThemeProvider` via the `themes` prop
3. Add the option to `ThemeSwitcher` dropdown

**Using theme-aware colors:**
```tsx
// Good - use semantic CSS variable colors
<div className="bg-background text-foreground" />
<div className="bg-card text-card-foreground" />
<span className="text-muted-foreground" />

// Also good - use Tailwind dark: variant for specific overrides
<div className="bg-white dark:bg-stone-900" />
```

### Color System

Stone palette with amber accents. The values are CSS variables in `app/globals.css`: light in `:root`, dark in `.dark`. The default theme is dark.

- Use semantic classes (`bg-card`, `text-muted-foreground`, `bg-primary`), not palette colors.
- Status text uses `text-success`, `text-warning`, `text-info` or `text-destructive`, never palette shades 200-500.
- `app/contrast.test.ts` checks the contrast of the variables in both themes.

### Responsive Pattern

Mobile-first with Tailwind breakpoints:

```tsx
<div className="
  p-3 sm:p-4 md:p-6      /* Padding scales up */
  text-sm sm:text-base    /* Text scales up */
  grid-cols-2 sm:grid-cols-4 md:grid-cols-6  /* Grid adjusts */
">
```

### Print Styles

Printing always uses the light theme (`app/globals.css`). Hide screen-only controls with `print:hidden`.

### Shared Page Parts

- `PageHeader`: the one header of a page (`title` is the h1, `count`, `back`,
  `leading` before the title; controls as children, the "..." menu last). One
  row, no second toolbar: on phones the controls are icon buttons with an
  `aria-label`. Printing keeps only the title.
- Way back: `useBack` (`lib/use-back.ts`), which `back` on `PageHeader` uses. It
  leads to the page the reader came from, as they left it; the given link is only
  for those who came from outside. Never hardcode one. Leave a page that is gone,
  or only passed through (login, joining a session), with `router.replace`, and
  call `markGone(path)` when a page is deleted or its address changes.
- Width: header and content take the same `width` (`PageHeader` prop,
  `pageWidth()` in `lib/page-width.ts`). `capped` (1208px, centred): plays,
  statistics, a game. `narrow` (776px): settings, profile. None: lists of games
  use the full width. Never add columns to fill a wide window. Page contents
  use `pageWidth()` too, so their edges line up with the header.
- Phones (below `md`): `TabBar` floats at the bottom with the sections
  (`nav-entries.ts`, shared with the sidebar) and "More" (`MoreMenu`). Visitors
  have it too (Games, More); it is not there on a game, in a chat, in the picker, on Profile and Settings, or for who
  came by a share link. Beside it is always the round search button
  (`data-bar-button`, `PhoneSearch`), whose field replaces the bar and stays above
  the keyboard. It always searches the games: lists of games narrow themselves,
  other pages show what is found over them (`PageSearch`, `/api/search`), on Plays
  with the plays of those games too, and closing it leaves the page as it was. Both use the `glass` surface
  (globals.css), for things that float over content on phones only. Room for them
  is `--tab-bar`. `PageHeader` puts its controls in one capsule. Rare actions, such as
  "Pick a game", are in the "..." menu.
- A button at the top of a phone never opens something at the bottom: short
  choices open under it. Menus, selects and pickers share one phone look
  (`components/ui/phone-menu.ts`, 44px rows): change it there, never per menu. A menu
  shows all its rows without scrolling: with no room beside its button it covers it
  (`makeRoom`).
- A game on the shelf is one card, the same on every width (`GameCard`): below the cover
  its name (two lines), rating and "..." in one row, then players at the left edge and
  time at the right. Nothing but the "+n" and the checkbox is over the cover.
- A game has one "..." menu (`GameMenuItems`): the same items, order and words on a card,
  a row, the table, a right-click and the game page. An item shows when its handler is
  given; those about the collection's copy, with their dialogs, come from
  `useGameActions`. Add an action there, never to one place only. Menu labels are two or
  three words, without counts or names. What deletes comes after a line, in every menu.
- Dialogs on a phone get their look from `app/globals.css`, never per dialog. One
  that asks or informs is a card in the middle. One with fields takes
  `fullOnPhone` on `DialogContent`: the whole screen, X at the left,
  `DialogHeader` and `DialogFooter` always in sight. What is between them goes in a
  `DialogBody` (inside the `form`, if there is one): the only part that scrolls.
  Headings, segmented choices and rows are those of `components/ui/phone-form.ts`.
- Buttons and fields take their height from `--button-height` and `--field-height`
  (40 and 44px on a phone). `size="sm"` stays 32px: give it `max-md:h-10` when it
  is not in a table or a dense row.
- Filter and order are one full screen on a phone (`FilterPopover`), so the "..."
  menu there has no sorting. No count of games is shown on the page, not
  even for a search or filters: it is in the list of lists and on the filter
  screen's button, and a screen reader hears it. The line under the title
  (`FilterSummary`) has the filters only. `PageHeader` hides its `count` on every
  phone page.
- What may not fit a phone's width and need not be seen all at once (filters, chosen
  games, winners) is one `scroll-row` (globals.css), from edge to edge: it scrolls
  sideways and fades where there is more. What is filled in, as people in a form, wraps.
- "More", the last in the `TabBar`, has on a phone what the sidebar's foot has on
  wider windows: profile, settings, theme, install, sign in and out. A new page or
  option about the reader or the app goes there; its page takes `phoneBack`. Who
  someone is (name, email, role, password) is one page, Profile: never "account". The "..." menu at the top is about
  the list or page on screen only: nothing about the app goes there.
- Settings on a phone starts with a page of its sections (`SettingsIndex`; the sections
  are in `components/settings-sections.ts`, shared with the desktop sidebar). A section
  leads back to it, and it leads out of Settings. Short facts and actions are one row
  (`SettingGroup inline`).
- A person picker shows everyone before anything is typed, who plays most first
  (`useFrequentPlayers`). A button that only leads to another step says "Next".
- Counts in words use `counted()` (`lib/utils.ts`), never "play(s)". A question to delete
  names what goes ("Delete Ann?") and says what stays.
- `sheetLabel` on `PageHeader` puts a chevron by the title that opens the sidebar
  as a panel under it. Never build links from the URL's `?token=`.
- Installed on an iPhone or iPad, the app is drawn behind the clock and battery: what
  touches the top of the screen leaves `--safe-top` free (globals.css; 0 in a browser).
  `e2e/installed.spec.ts` checks it with a pretend status bar.
- A phone change must leave desktop as it is: use `max-md:` classes, and compare
  768px and wider before and after.
- `PlayerTag`: a game's player counts (wording and rules: `playerTag()` in
  `lib/player-count.ts`).
- `Rating`: the number in one of five colours (`--rating-1..5`,
  `lib/rating.ts`), no box.
- Settings sections render `SettingsPage` and `SettingGroup`; their lists use
  `ListRow` and `ListMenu` (`app/(settings)/settings/`). While rows are selected,
  pass `selection` to `SettingsPage`: the header becomes the selection bar, so
  nothing in the list moves.

### Installing and Offline

- `public/sw.js` keeps the pages and covers someone opened, and shows them when the server fails or takes over 5s. `/`, `/plays` and `/pick` are kept without being opened (`components/OfflineSupport.tsx`, which also shows the offline line). It runs in production builds only: test with `e2e/offline.spec.ts`.
- Saved pages are private data. They are erased on sign in, sign out and when the viewer changes; URLs with `?token=` are never saved. Keep it so.
- A new page that should open offline goes in `SAVED_PAGES`; the query parameters its server code reads go in `SERVER_PARAMS`. Raise `VERSION` when the format of what is saved changes.
- Don't enable Next's `experimental.useOffline`: it holds navigations until the network returns, so the saved page would never open.
- A play logged without a connection waits in `localStorage` (`lib/waiting-plays.ts`), under the user who logged it, and is sent when the server answers. Log plays through `logPlay()`, never by a POST of your own. Every try carries the same `clientId` (unique in the database), so it is saved once; `loggedBy` keeps it from being logged as whoever signed in since. A refused play stays, with the reason. After a play is kept, don't call `router.refresh()`: without a connection it reloads the page. The line on top is about the connection alone; what waits is counted on the way to the plays page (`WaitingBadge`) and listed there and on the game's page (`WaitingPlays`).
- "Keep the collection on this device" (Profile, per user and device) saves everything `getOfflinePages` (`lib/offline-pages.ts`) lists: add a new kind of page there too. `lib/offline-copy.ts` runs it, `COPY` in `public/sw.js` holds it. The copy is never trimmed, goes on sign out, and is refreshed when the app opens and it is over 6 hours old.
- Data the play form needs offline goes in `SAVED_DATA` (`public/sw.js`). A saved answer ignores the query, so the client filters it (`AddPlayer`).
- "Install app" in the sidebar (`components/InstallApp.tsx`) shows until the app is installed: the browser's own offer is not reliable.

### Game Thumbnail Pattern

**Always use the `GameThumbnail` component** for displaying game images/thumbnails, unless the specific use case requires different behavior (e.g., small list item thumbnails where cropping is acceptable).

The `GameThumbnail` component displays images with:
- **No cropping** (`object-contain`) - preserves the natural aspect ratio
- **Blurred background** - fills the container with a saturated, blurred version of the same image
- **Consistent styling** - drop shadow, vignette overlay for depth

```tsx
import { GameThumbnail, GameThumbnailIcons } from "@/components/GameThumbnail";

// Basic usage with size preset
<GameThumbnail src={game.image} alt={game.name} size="lg" />

// Full width with custom aspect ratio
<GameThumbnail
  src={game.image}
  alt={game.name}
  size="full"
  aspectRatio="4/3"
/>

// With custom fallback icon
<GameThumbnail
  src={game.image}
  alt={game.name}
  size="md"
  fallbackIcon={GameThumbnailIcons.star}
/>

// With hover scale effect (for interactive cards)
<GameThumbnail
  src={game.image}
  alt={game.name}
  size="lg"
  hoverScale
/>
```

**Size presets:**
- `sm` (48x48px) - Small thumbnails
- `md` (64x64px) - Medium thumbnails (default)
- `lg` (96x96px) - Large thumbnails
- `xl` (128x128px) - Extra large thumbnails
- `full` - Fills container, use with `aspectRatio` prop

**When NOT to use GameThumbnail:**
- Small list items where `object-cover` cropping is acceptable
- Gallery/picker thumbnails where uniform sizing is more important than preserving aspect ratio
- Background images or decorative uses

---

## Real-time Features (Socket.IO)

### Server Setup (server.ts)

Socket.IO runs on the same port as Next.js via custom server, at `/api/socketio`.
On shutdown call `io.close()` first (it also closes the HTTP server), then
`closeIdleConnections()`; closing HTTP first hangs on open sockets.

### Pick sessions

- **The socket only subscribes.** Every state change is a REST call
  (`/api/pick/sessions/[code]/*`) handled by one transaction in
  `lib/pick-sessions.ts`, followed by `broadcastSession()`. Never trust or relay a
  client payload.
- **Events** (`lib/socket-events.ts`): `join-session` from the client;
  `session-update` (full public snapshot) and `error` from the server.
- **Identity**: a random per-player secret in the httpOnly `pick_<CODE>` cookie,
  only its SHA-256 stored (`PickSessionPlayer.secretHash`). `playerId` is public:
  it selects a secret, never proves identity. Never return `secretHash`.
- **UI phase** is derived from server state (`status`, `startedAt`, player
  `status`, voted games); refetch on every socket `connect`.
- A disconnected host's role passes to the longest-joined connected player after
  `PICK_HOST_GRACE_MS` (default 60s). Socket handlers live in `lib/pick-socket.ts`.
- Session creation keeps only game ids the caller can see (`getVisibility`);
  list pickers must send their `shareToken`.
- `server.ts` imports `./lib/load-env` first so `.env*` applies to Prisma.

---

## BGG Client Architecture

The project uses an abstraction layer to interact with BoardGameGeek APIs, supporting two implementations:

### Client Types

The application uses the official BoardGameGeek XML API v2 for all BGG data:

| Client | API | Authentication |
|--------|-----|----------------|
| `XmlApi2Client` | Official XML API v2 | Bearer token (BGG_TOKEN required) |

### Client Selection

The client is automatically selected based on environment configuration:

```tsx
import { getBggClient } from "@/lib/bgg";

// Returns XmlApi2Client (requires BGG_TOKEN to be set)
const client = getBggClient();

// Use the client interface
const { games, complete } = await client.getCollection("username");
const details = await client.getGameDetails("174430");
const hits = await client.search("Gloomhaven"); // names only; pages: lib/bgg-search.ts
```

### BggClient Interface

All clients implement the same interface:

```tsx
interface BggClient {
  clientType: "xmlapi2";
  getGameDetails(gameId: string): Promise<BggGameDetails | null>;
  getGamesDetails(gameIds: string[], options?: GameDetailsOptions): Promise<BggGameDetails[]>;
  getCollection(username: string): Promise<BggCollection>; // { games, complete }
  search(query: string, timeoutMs?: number): Promise<BggSearchHit[]>;
  getHotGames(): Promise<BggHotItem[]>;
}
```

### Image Sources

`getGamesDetails(ids, { versions: true })` also returns `galleryImages`: edition box art (different languages, printing runs). These are stored in `availableImages` and used for thumbnail selection in the image editor.

### Request Rules

- Every BGG request goes through the client's queue (`lib/bgg/request-queue.ts`): starts 500ms apart, one background request at a time, plus at most one user-facing (`urgent`) one. Never `fetch` BGG directly.
- A scrape never renames a game: whoever added it chose the name.
- One `thing` request carries up to 20 games: batch with `scrapeGames()`, never loop over single games.
- A scrape never replaces stored data with empty values, or touches `selectedThumbnail` / `componentImages`.

### Searching

- `searchBggGames` (`lib/bgg-search.ts`) ranks, pages and caches. BGG's search returns every match in alphabetical order, with expansions twice: never cut its list short, and key rows by a unique id.
- BGG searches names only. When a query finds no name, its first or last words are tried as the designer, 100 games at a time.
- The website's own search (`boardgamegeek.com/search`) refuses servers: use the XML API only.

### Setting Up XML API v2

1. Register your application at https://boardgamegeek.com/applications
2. Create a token after approval (may take a week)
3. Add the token to your environment:

```bash
# .env.local
BGG_TOKEN=your-bearer-token-here
```

### File Structure

```
lib/bgg/
├── types.ts           # BggClient interface and shared types
├── client.ts          # getBggClient() factory function
├── request-queue.ts   # Rate limiting and priorities
├── errors.ts          # BggError
├── xmlapi2-client.ts  # Official XML API v2 implementation
└── index.ts           # Public exports
```

---

## Commit Messages & Pull Requests

Keep commit messages and PR descriptions concise:

- **Commit subject**: One line, imperative mood (e.g., "feat: add theme support")
- **Commit body**: Optional. Only add if the "why" isn't obvious from the subject
- **PR description**: Brief summary (1-3 bullets max). Skip lengthy explanations

```bash
# Good - simple and clear
feat: add light/dark theme support

# Avoid - overly detailed
feat: add light/dark theme support with next-themes

- Add ThemeProvider wrapper using next-themes for SSR-safe theme switching
- Add ThemeSwitcher component in sidebar footer with Light/Dark/System options
- Split CSS variables into light (:root) and dark (.dark) themes
- Update scrollbar and focus styles to use CSS variables
- Update AGENTS.md with theming documentation
```

---

### Releases

- PRs are squash-merged, so the **PR title is the commit on `main`** and must be a conventional commit. `feat:`, `fix:`, `perf:`, `refactor:` and `docs:` show in the changelog; `chore:`, `ci:`, `build:` and `test:` do not
- release-please keeps a release PR open. Merging it publishes the image first (one build, tagged `X.Y.Z`, `X.Y` and short SHA, plus `latest` as below), and only then tags `vX.Y.Z` and creates the GitHub release. If that CI run fails there is no release: run it again. Never edit `CHANGELOG.md`, `.release-please-manifest.json` or the version in `package.json` by hand
- Every other merge to `main` publishes `latest` and the short SHA, to try `main` before a release. `latest` goes only to the head of `main`, so an older run never moves it back. Running the CI workflow by hand on `main` publishes it again
- Pull requests only build the image (no push) if they change the Docker files or `ci.yml`. The release PR does not build

---

## Quality Checks (Always Do)

AI agents **MUST** perform these checks after making code changes:

### 1. Run the Linter

After creating or modifying code files, **always run the linter** to catch issues:

```bash
npm run lint
```

Fix any errors before committing. Warnings are acceptable but should be minimized.

### 2. Run Tests

After making changes, run tests to ensure nothing is broken:

```bash
npm run test:run      # Single run
# or for specific files:
npm run test:run -- path/to/file.test.ts
```

### 3. Check for TypeScript Errors

The linter and tests don't type check, so **always run**:

```bash
npm run typecheck
```

CI runs it, and `next build` fails on type errors (tests included). Don't silence errors with `any`, `@ts-ignore` or `ignoreBuildErrors`.

### Workflow Summary

Before committing any code changes:
1. ✅ Run `npm run lint` - fix all errors
2. ✅ Run `npm run test:run` - ensure all tests pass
3. ✅ Run `npm run typecheck` - fix all errors
4. ✅ Fix any linter warnings if reasonable
5. ✅ Commit with a descriptive message

---

## Don't Do (Anti-Patterns)

### Avoid These Patterns

1. **Don't use `getServerSession` or next-auth** - Use `getCurrentUser()` from `lib/auth.ts`

2. **Don't create new Prisma instances** - Import singleton from `lib/prisma.ts`
   ```tsx
   // Bad
   const prisma = new PrismaClient();

   // Good
   import prisma from "@/lib/prisma";
   ```

3. **Don't parse JSON in API routes** - Use lib layer transform functions
   ```tsx
   // Bad (in route.ts)
   const categories = JSON.parse(game.categories);

   // Good (in lib/game-data.ts)
   function transformGame(game) {
     return { ...game, categories: parseJsonArray(game.categories) };
   }
   ```

4. **Don't hardcode theme colors** - Use semantic CSS variables (`bg-background`, `text-foreground`, `bg-card`) or Tailwind's `dark:` variant instead of hardcoding specific colors

5. **Don't put business logic in API routes** - Extract to lib/ modules

6. **Don't skip the `"use client"` directive** - Required for components with hooks or browser APIs

7. **Don't use relative imports for project files** - Use `@/` alias
   ```tsx
   // Bad
   import { auth } from "../../lib/auth";

   // Good
   import { auth } from "@/lib/auth";
   ```

8. **Don't store arrays directly in Prisma** - SQLite requires JSON strings

9. **Don't modify schema.prisma without creating a migration** - Always run `npx prisma migrate dev --name description` after schema changes. Verify the migration file exists in `prisma/migrations/` before committing. Without migration files, changes won't apply in production.

10. **Don't hardcode port 3000** - Use `process.env.PORT || "3000"`

11. **Don't forget `dynamic = "force-dynamic"`** - Required for pages with auth/dynamic data

12. **Don't use `isVisible` on Game model** - Game visibility is determined by collection membership
   ```tsx
   // Bad - isVisible field no longer exists
   await prisma.game.findMany({ where: { isVisible: true } });

   // Good - query via collections
   const collectionGames = await prisma.collectionGame.findMany({
     where: { collectionId: primaryCollection.id, ...OWNED },
     include: { game: true },
   });
   ```

13. **Don't create documentation files proactively** - Only create documentation (README, API docs, guides, etc.) when explicitly requested by the user

14. **Don't query the database in `proxy.ts`** - It runs on the Node.js runtime, but Next.js means it for quick checks only, not data fetching or session validation. Do that in route handlers and pages

15. **Don't use useState for data that should sync after router.refresh()** - Use `useSyncedState` from `@/lib/hooks`
   ```tsx
   // Bad - local state won't update after dialog actions call router.refresh()
   const [plays, setPlays] = useState(initialPlays);

   // Good - syncs with new prop values from server
   import { useSyncedState } from "@/lib/hooks";
   const [plays, setPlays] = useSyncedState(initialPlays);
   ```

---

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `DATABASE_URL` | from `DATA_PATH`, else `prisma/dev.db` | SQLite database URL (`file:...`) |
| `DATA_PATH` | (unset; `/data` in Docker) | Data directory |
| `PORT` | `3000` | Server port |
| `BASE_URL` | (auto) | Public URL for QR codes/join links, read at runtime via `getBaseUrl()` (server only; `NEXT_PUBLIC_BASE_URL` is the old name) |
| `DISABLE_SCHEDULER` | (off) | `1`/`true`/`yes`/`on`: no game refresh or resumed scrape jobs (use for local servers with a token; a scrape started by hand still drains pending jobs) |
| `PRISMA_QUERY_LOG` | (off) | `1`: log database queries |
| `BGG_TOKEN` | **required** | BGG XML API v2 bearer token |
| `OPENAI_API_KEY` | (unset) | OpenAI key for "Ask", paid by use. Unset: "Ask" is off and hidden |
| `BGG_REFRESH_DAYS` | `30` | Age after which games are refreshed (`lib/bgg-refresh.ts`); `0` = off |
| `TRUST_PROXY` | `0` | Reverse proxies in front of the app (e.g. `1` behind one ingress). The client IP is then read from `X-Forwarded-For`. `0` ignores the header, so there is no per-IP login limit. Set it only if the app is reachable through those proxies alone and they append the header. |
| `SETUP_TOKEN` | (generated) | Secret required to create the first admin in production. Unset or under 20 characters: generated and printed to the server log. Ignored once a user exists. |
| `SESSION_EXPIRY_DAYS` | `30` | Auth session lifetime in days. Uses sliding expiration. |
| `PICK_HOST_GRACE_MS` | `60000` | Wait before a disconnected pick host's role passes on |
| `NEXT_PUBLIC_REPO_URL` | this repository | Repository link in Settings → About (read at build time) |

---

## Docker Deployment

Multi-stage Dockerfile with:
1. **deps** - Install all dependencies, generate Prisma client
2. **builder** - Build Next.js, compile TypeScript server
3. **runner** - Minimal Node.js runtime

Entrypoint runs migrations before starting, after copying the database if any are
pending (`docker-snapshot.mjs`):
```bash
node docker-snapshot.mjs
npx prisma migrate deploy
node dist/server.js
```

The root filesystem may be read-only: write only to `DATA_PATH` and `/tmp`. Resized
images are cached in `/tmp/next-cache` (`.next/cache` links there, 500 MB at most).

Probes: `/api/health` (liveness), `/api/ready` (readiness).

CI runs the amd64 image with `scripts/smoke-image.sh` (read-only root, uid 1000,
empty volume and upgrade of an old database): every published image before it is
tagged, and PRs that change the Docker files.

---

## Common Tasks

### Adding a New API Endpoint

1. Create `app/api/[route]/route.ts`
2. Create co-located `route.test.ts`
3. Export named functions: `GET`, `POST`, `PATCH`, `DELETE`
4. Use `NextRequest`/`NextResponse`
5. Check access in the handler (`lib/api-auth.ts`); add a new prefix with protected writes to `proxy.ts`

### Adding a New Page

1. Create `app/[route]/page.tsx` (Server Component)
2. Create `components/[Feature]Client.tsx` if interactive
3. Fetch data in server component, pass to client
4. Add `export const dynamic = "force-dynamic"` if using auth

### Adding a New Database Model

1. Update `prisma/schema.prisma`
2. **Run `npx prisma migrate dev --name description`** - This generates a migration file
3. **Verify a new migration folder was created** in `prisma/migrations/` before committing
4. Create lib functions in `lib/[model].ts`
5. Add transform functions for JSON fields if needed

> **IMPORTANT**: Always run `prisma migrate dev` after schema changes, not `prisma db push`.
> The migration file is required for production deployments. Without it, schema changes
> won't be applied to the production database.

### Writing Tests

1. Create `*.test.ts` next to source file
2. Mock Prisma/Next.js (already global in vitest.setup.ts)
3. Use `vi.mocked()` for type-safe mock returns
4. Follow describe/it structure with section comments
