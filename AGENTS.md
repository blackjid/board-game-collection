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
| Database | SQLite via Prisma ORM (libSQL adapter in production) |
| Styling | Tailwind CSS v4 |
| UI Components | shadcn/ui (New York style) |
| Theming | next-themes (light/dark/system) |
| Testing | Vitest + Testing Library |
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
├── page.tsx                    # Server Component (data fetching)
├── layout.tsx                  # Root layout
├── globals.css                 # Global styles + Tailwind
├── api/
│   └── [resource]/
│       ├── route.ts            # API handlers (GET, POST, PATCH, DELETE)
│       └── route.test.ts       # Co-located test file
├── [feature]/
│   └── page.tsx                # Feature pages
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
| Types | PascalCase interfaces | `GameData`, `SyncResult` |

---

## Code Patterns

### Server/Client Component Split

Server components fetch data; client components handle interactivity:

```tsx
// app/page.tsx (Server Component)
import { getActiveGames } from "@/lib/games";
import { HomeClient } from "@/components/HomeClient";

export const dynamic = "force-dynamic";

export default async function Home() {
  const games = await getActiveGames();
  return <HomeClient games={games} />;
}
```

```tsx
// components/HomeClient.tsx (Client Component)
"use client";

import { useState } from "react";

export function HomeClient({ games }: { games: GameData[] }) {
  const [filter, setFilter] = useState("");
  // Interactive logic here
}
```

### Client Bundle and List Data

- Client components never import a value from `lib/games.ts` (it reaches Prisma). Pure helpers and types live in `lib/game-data.ts`; `lib/client-bundle.test.ts` enforces this.
- Home and list pages send `GameListData` (`toListGames()`): no descriptions or image arrays. Play data is added for signed-in viewers only.
- Their search, filters, sort and grouping live in the URL (`lib/list-view.ts`, `useListView`), written with `history.replaceState`: no server round trip. Anything pending must be written before a navigation starts.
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

- Logging and editing a play share one form, `components/PlayFormDialog.tsx`; `LogPlayDialog` and `EditPlayDialog` only supply its start values and save.
- Client UI for signed-in users only asks `useSignedIn()` (`lib/signed-in.ts`), so visitors get no dead buttons. It is not a security check: the API still authorizes.

### API Route Pattern

```tsx
// app/api/[resource]/route.ts
import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const filter = searchParams.get("filter");

  const data = await prisma.model.findMany({ where: { ... } });
  return NextResponse.json({ data });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    // Validation
    if (!body.required) {
      return NextResponse.json(
        { error: "Field required" },
        { status: 400 }
      );
    }

    const result = await prisma.model.create({ data: body });
    return NextResponse.json({ result });
  } catch (error) {
    console.error("Error:", error);
    return NextResponse.json(
      { error: "Operation failed" },
      { status: 500 }
    );
  }
}
```

### Route Errors and Input

- Wrap handlers: `export const POST = apiRoute("Failed to ...", handler)` (`lib/api-route.ts`). It maps `HttpError`/`AuthError` to their status, Prisma not-found to 404, constraint errors to 400/409, and logs the rest as 500.
- Read bodies with `readJson(request)`, never `request.json()`; validate with `check()`, `checkLength()` and `isText()`.
- Throw typed errors from `lib/http-error.ts` (`AuthError`, `HttpError`); don't match error message strings.

### Data Access Layer Pattern (lib/)

- Keep Prisma queries in server modules. Use `lib/games.ts` for games and `lib/collections.ts` for collections and lists.
- Read the primary with `getPrimaryCollection()`. Only initialization paths should call `getOrCreatePrimaryCollection()`. SQLite enforces at most one primary with the partial unique index `Collection_one_primary`. Preserve this SQL index when rebuilding the Collection table.
- Import `GameData`, `transformGame` and other pure display helpers from `lib/game-data.ts`. Keep this module safe for client bundles.
- Use `parseJsonArray` from `lib/json-array.ts` for stored string arrays. It returns an empty array for missing, malformed or non-string data. Validate required values before writes. Never recompute a persisted pick winner if saved results are unreadable.
- Scheduled maintenance in `lib/maintenance.ts` preserves completed picks, the last sync attempt and the last successful sync.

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
- Don't add a `loading.tsx` (or Suspense boundary) above a page that calls `notFound()`: Next streams a 200 instead of a 404

---

### Plays, Players & Paging

- Show a play's player as the linked player's `displayName`, else the stored
  name (`transformGamePlay` does this).
- Tracked players are found or created only inside `createGamePlay` /
  `updateGamePlay` (`track: true`), in the save's transaction. Don't create them
  from the play dialogs.
- A play that cannot be saved throws `PlayError` (`lib/play-error.ts`, 400/409);
  its message is shown to the user. Names match with `playerNameKey`.
- Long lists page by cursor (`lib/cursor.ts`, order `date desc, id desc`) and
  count in the database. Play lists use `usePagedPlays`, which keeps loaded pages
  across `router.refresh()`.
- "The games on the home page" (and its counts) is `homeGamesWhere` in
  `lib/games.ts`.
- Statistics live in `lib/stats.ts`: a play counts once, players are grouped by
  id (never name), guests are never ranked, wins only from plays with a winner,
  dates in UTC. Show player names with `getPlayerLabels` / `PlayerName`, so
  namesakes are told apart. Play statistics are for logged-in users only.

---

## Database Patterns

### Prisma Schema Conventions

```prisma
model Game {
  id          String   @id           // BGG game ID (not auto-generated)
  name        String

  // JSON arrays stored as strings (SQLite limitation)
  categories  String?                // JSON: ["Strategy", "Family"]
  mechanics   String?                // JSON: ["Dice Rolling", "Hand Management"]

  // Timestamps
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  // Indexes for common queries
  @@index([status])
}
```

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

All game lists (BGG-synced collections, manual curated lists) use a single `Collection` model. This provides a unified abstraction for managing games across different sources.

**Key concepts:**

- **Collection types**: `bgg_sync` (automatically synced from BGG) or `manual` (user-curated)
- **Primary collection**: At most one collection has `isPrimary: true`. It is displayed by default
- **Game membership**: Games belong to collections via `CollectionGame` junction table
- **Active games**: A game is "active" (visible) if it belongs to at least one collection

```prisma
model Collection {
  id                  String   @id @default(uuid())
  name                String
  type                String   @default("manual")  // "bgg_sync" | "manual"
  isPrimary           Boolean  @default(false)

  // BGG sync settings (only for type="bgg_sync")
  bggUsername         String?
  syncSchedule        String   @default("manual")
  autoScrapeNewGames  Boolean  @default(true)
  lastSyncedAt        DateTime?

  games               CollectionGame[]
}

model CollectionGame {
  collectionId String
  gameId       String
  addedBy      String   @default("manual")  // "sync" | "manual"
  addedAt      DateTime @default(now())

  collection   Collection @relation(...)
  game         Game       @relation(...)

  @@id([collectionId, gameId])
}
```

**Previously owned games:** a link with `removedAt` set is history, not membership.

- Every query of what a collection holds now must use `OWNED` (or `NOT_PREVIOUSLY_OWNED` for lists not built from links) from `lib/ownership.ts`
- A sync marks only `addedBy: "sync"` links without a contributor, and never deletes. It marks nothing from an incomplete BGG list, and holds removals for an admin to confirm when they are large (`lib/held-removals.ts`) or the first ever (`Collection.tracksRemovals`)
- Whatever is claimed or changed by hand (adding again, "I still own this", "Keep these", clearing the BGG username) makes the link `manual`, out of the sync's reach
- Removing by hand from the primary collection keeps a link that has a date or notes, as previously owned
- Notes, acquisition date and the "Previously owned" filter are for signed-in viewers only
- Anonymous relation lists use `visibility.ownedIds`; `gameIds` only decides whether a game page opens

**Querying active games:**

```tsx
// Get games in primary collection
const primaryCollection = await getPrimaryCollection();
if (!primaryCollection) return [];

const games = await prisma.collectionGame.findMany({
  where: { collectionId: primaryCollection.id, ...OWNED },
  include: { game: true },
});

// Check if a game is "active" (in any collection)
const isActive = game.collections.length > 0;
```

**Adding/removing from collections:**

```tsx
// Add game to collection
await prisma.collectionGame.upsert({
  where: {
    collectionId_gameId: { collectionId, gameId },
  },
  create: { collectionId, gameId, addedBy: "manual" },
  update: {},
});

// Remove game from collection
await prisma.collectionGame.deleteMany({
  where: { collectionId, gameId },
});
```

---

## Authentication & Authorization

### Session Flow

1. User logs in via `/api/auth/login`
2. Server puts a random token in the `session_id` cookie; `Session.id` stores only
   its SHA-256 (`hashSessionToken`). A password change deletes the user's other
   sessions
3. Middleware checks cookie for protected routes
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
```

### Checking a Password

Anything that verifies a typed password (login, password change) goes through `checkPassword()` in `lib/password-check.ts`, which rate limits and gates it. A wrong *current* password answers 400: clients read 401 as an expired session.

### Middleware Protection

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

```tsx
// proxy.ts
const ADMIN_PAGES = ["/settings"];
const PROTECTED_API_PREFIXES = ["/api/games", "/api/collection", "/api/settings"];

// Admin pages redirect to /login
// Protected APIs return 401 for mutating methods (POST, PATCH, DELETE)
// GET requests are public (collection viewing)
```

### Visibility (lib/visibility.ts)

Never serve collections or games without checking the viewer:

- `canViewCollection(collection, user, token)` - any logged-in user sees
  everything; anonymous sees public, primary, or the share-token collection.
- `getVisibility(user, token)` - collection/game ids an anonymous viewer may
  see (`null` = unrestricted); use it for game queries.
- `shareToken` is sent to admins only (API responses and client props).
- Server pages must not pass anonymous users data they may not read (props are
  serialized to the browser).
- In-app game links use `useGameHref()` so share-token visitors keep access.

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
signed-in or public, and fails when one is missing from the lists (or a listed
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

### Configuration

The project is configured with:
- **Style**: New York (cleaner, more modern)
- **Base Color**: Stone (matches dark theme)
- **CSS Variables**: Enabled for theming
- **Icon Library**: Lucide React

Configuration file: `components.json`

### Adding New Components

```bash
# Add a single component
npx shadcn@latest add button

# Add multiple components
npx shadcn@latest add dialog dropdown-menu tabs
```

### Available Components

Currently installed components in `components/ui/`:
- `button.tsx` - Buttons with variants (default, destructive, outline, secondary, ghost, link)
- `input.tsx` - Text inputs
- `label.tsx` - Form labels
- `card.tsx` - Card containers (Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter)
- `dialog.tsx` - Modal dialogs
- `select.tsx` - Dropdown selects
- `switch.tsx` - Toggle switches
- `badge.tsx` - Status badges
- `checkbox.tsx` - Checkboxes
- `separator.tsx` - Visual separators
- `avatar.tsx` - User avatars
- `dropdown-menu.tsx` - Dropdown menus
- `context-menu.tsx` - Right-click context menus
- `command.tsx` - Command palette / combobox
- `popover.tsx` - Popovers
- `scroll-area.tsx` - Scrollable areas
- `sheet.tsx` - Slide-out panels/drawers (mobile navigation)
- `breadcrumb.tsx` - Breadcrumb navigation
- `tabs.tsx` - Tab navigation
- `sonner.tsx` - Toasts (mounted once in `app/layout.tsx`)
- `multi-select.tsx` - Custom multi-select component (uses Command + Popover)

### Custom Components

#### MultiSelect

A multi-select dropdown built on Command + Popover:

```tsx
import { MultiSelect } from "@/components/ui/multi-select";

const options = [
  { value: "option1", label: "Option 1" },
  { value: "option2", label: "Option 2" },
];

<MultiSelect
  options={options}
  selected={selectedValues}
  onChange={setSelectedValues}
  placeholder="Select items..."
/>
```

#### useRowSelection Hook

For bulk selection in tables/lists:

```tsx
import { useRowSelection } from "@/components/ui/multi-select";

const {
  selectedIds,
  selectedItems,
  selectedCount,
  toggleItem,
  toggleAll,
  clearSelection,
  isSelected,
  allSelected,
  someSelected,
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
  <ContextMenuTrigger asChild>
    <div className="flex items-center ...">
      {/* Item content */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
            <MoreVertical className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <ItemActions />
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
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

### Theming

CSS variables are defined in `app/globals.css`. The project uses a dark theme by default with stone colors and amber accents:

```css
:root {
  --background: #0c0a09;        /* Stone-950 */
  --foreground: #fafaf9;        /* Stone-50 */
  --card: #1c1917;              /* Stone-900 */
  --primary: #d97706;           /* Amber-600 */
  --destructive: #dc2626;       /* Red-600 */
  --muted: #292524;             /* Stone-800 */
  /* ... more variables */
}
```

Use semantic color classes from shadcn instead of raw Tailwind colors:

```tsx
// Good - semantic colors
<div className="bg-card text-card-foreground" />
<span className="text-muted-foreground" />
<Button className="bg-primary" />

// Also acceptable - raw Tailwind for custom needs
<div className="bg-stone-900 text-stone-400" />
```

---

## UI & Styling Guidelines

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

The app uses a stone color palette with amber accents. Colors are defined as CSS variables that change between themes.

Status text uses `text-success`, `text-warning`, `text-info` or `text-destructive`, never palette shades 200-500. `app/contrast.test.ts` checks the contrast of the CSS variables in both themes. The values are in `app/globals.css`; the list below is only a guide.

**Light theme (`:root`):**
- Background: stone-50 (`#fafaf9`)
- Cards: white (`#ffffff`)
- Borders: stone-200 (`#e7e5e4`)

**Dark theme (`.dark`):**
- Background: stone-950 (`#0c0a09`)
- Cards: stone-900 (`#1c1917`)
- Borders: stone-800 (`#292524`)

**Shared accents:**
- Primary: amber, darker in light theme; dark text on it in dark theme
- Destructive: red-600 (`#dc2626`)
- Ring/focus: amber-500 (`#f59e0b`)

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

Include print-optimized styles:

```tsx
<div className="
  bg-stone-900 print:bg-white
  text-white print:text-black
  print:hidden           /* Hide from print */
">
```

### Button Patterns

```tsx
// Primary action
<button className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white font-medium rounded-lg transition-colors">

// Secondary action
<button className="px-4 py-2 bg-stone-700 hover:bg-stone-600 text-white rounded-lg transition-colors">

// Danger/destructive
<button className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white rounded-lg transition-colors">

// Disabled state
<button disabled className="... disabled:opacity-50 disabled:cursor-not-allowed">
```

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
const games = await client.getCollection("username");
const details = await client.getGameDetails("174430");
const searchResults = await client.search("Gloomhaven");
```

### BggClient Interface

All clients implement the same interface:

```tsx
interface BggClient {
  clientType: "xmlapi2";
  getGameDetails(gameId: string): Promise<BggGameDetails | null>;
  getGamesDetails(gameIds: string[], options?: GameDetailsOptions): Promise<BggGameDetails[]>;
  getCollection(username: string): Promise<BggCollectionItem[]>;
  urgentRequest<T>(task: () => Promise<T>, maxWaitMs: number): Promise<T>;  // BGG calls made elsewhere
  search(query: string, limit?: number): Promise<BggSearchResult[]>;
  getHotGames(): Promise<BggHotItem[]>;
}
```

### Image Sources

`getGamesDetails(ids, { versions: true })` also returns `galleryImages`: edition box art (different languages, printing runs). These are stored in `availableImages` and used for thumbnail selection in the image editor.

### Request Rules

- Every BGG request goes through the client's queue (`lib/bgg/request-queue.ts`): starts 500ms apart, one background request at a time, plus at most one user-facing (`urgent`) one. Never `fetch` BGG directly.
- A scrape never renames a game: the collection sync and the user's list own the name.
- One `thing` request carries up to 20 games: batch with `scrapeGames()`, never loop over single games.
- A scrape never replaces stored data with empty values, or touches `selectedThumbnail` / `componentImages`.

### Setting Up XML API v2

1. Register your application at https://boardgamegeek.com/applications
2. Create a token after approval (may take a week)
3. Add the token to your environment:

```bash
# .env.local
BGG_TOKEN=your-bearer-token-here
```

### Benefits of XML API v2

- **Official support**: Stable API, less likely to break unexpectedly
- **Rate limiting handled**: Requests are queued, 500ms apart
- **Smaller Docker image**: No Playwright/Chromium dependencies
- **Structured data**: No HTML scraping required

### File Structure

```
lib/bgg/
├── types.ts           # BggClient interface and shared types
├── client.ts          # getBggClient() factory function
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
- release-please keeps a release PR open. Merging it publishes the image first (one build, tagged `X.Y.Z`, `X.Y`, `latest` and short SHA), and only then tags `vX.Y.Z` and creates the GitHub release. If that CI run fails there is no release: run it again. Never edit `CHANGELOG.md`, `.release-please-manifest.json` or the version in `package.json` by hand
- Other merges push no image. To try `main` before a release, run the CI workflow by hand on `main`: it publishes `latest` and the short SHA
- Pull requests only build the image (no push) if they change the Docker files or `ci.yml`, or are the release PR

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

   // Good (in lib/games.ts)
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

14. **Don't use Prisma in middleware** - Middleware runs in Edge Runtime which doesn't support Prisma
   ```tsx
   // Bad - middleware.ts
   import prisma from "@/lib/prisma";

   export async function middleware(request: NextRequest) {
     const data = await prisma.collection.findUnique(...); // ❌ Won't work in Edge Runtime
   }

   // Good - move database logic to API routes
   // middleware.ts - only handle routing/cookies
   export async function middleware(request: NextRequest) {
     const sessionId = request.cookies.get("session_id")?.value;
     // Simple checks only, no database queries
   }

   // route.ts - handle database queries
   export async function GET(request: NextRequest) {
     const collection = await prisma.collection.findUnique(...); // ✅ Works in Node.js runtime
     // Check permissions here
   }
   ```

14. **Don't use useState for data that should sync after router.refresh()** - Use `useSyncedState` from `@/lib/hooks`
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
| `DATABASE_URL` | `file:./dev.db` | SQLite database path |
| `DATA_PATH` | `/data` | Data directory (Docker) |
| `PORT` | `3000` | Server port |
| `BASE_URL` | (auto) | Public URL for QR codes/join links, read at runtime via `getBaseUrl()` (server only; `NEXT_PUBLIC_BASE_URL` is the old name) |
| `DISABLE_SCHEDULER` | (off) | `1`/`true`/`yes`/`on`: no scheduled syncs, game refresh or resumed scrape jobs (use for local servers with a token; a scrape started by hand still drains pending jobs) |
| `PRISMA_QUERY_LOG` | (off) | `1`: log database queries |
| `BGG_TOKEN` | **required** | BGG XML API v2 bearer token |
| `BGG_REFRESH_DAYS` | `30` | Age after which games are refreshed (`lib/bgg-refresh.ts`); `0` = off |
| `TRUST_PROXY` | `0` | Reverse proxies in front of the app (e.g. `1` behind one ingress). The client IP is then read from `X-Forwarded-For`. `0` ignores the header, so there is no per-IP login limit. Set it only if the app is reachable through those proxies alone and they append the header. |
| `SETUP_TOKEN` | (generated) | Secret required to create the first admin in production. Unset or under 20 characters: generated and printed to the server log. Ignored once a user exists. |
| `SESSION_EXPIRY_DAYS` | `30` | Auth session lifetime in days. Uses sliding expiration. |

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

Probes: `/api/health` (liveness), `/api/ready` (readiness).

CI runs the amd64 image of the release PR, and of PRs that change the Docker files, with `scripts/smoke-image.sh`
(read-only root, uid 1000, empty volume and upgrade of an old database).

---

## Common Tasks

### Adding a New API Endpoint

1. Create `app/api/[route]/route.ts`
2. Create co-located `route.test.ts`
3. Export named functions: `GET`, `POST`, `PATCH`, `DELETE`
4. Use `NextRequest`/`NextResponse`
5. Add to middleware if protected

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

### Adding shadcn/ui Components

1. Run `npx shadcn@latest add [component-name]`
2. Component is added to `components/ui/[component].tsx`
3. Import and use: `import { Button } from "@/components/ui/button"`
4. Customize styling via className or by editing the component file
5. Use `cn()` utility from `@/lib/utils` for conditional classes
