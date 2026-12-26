import { PrismaClient } from "@prisma/client";
import { SafePrismaLibSql } from "./libsql-adapter";
import path from "path";

// Get database URL from environment variables
// Priority: DATABASE_URL > DATA_PATH/games.db > local prisma/dev.db
const getDatabaseUrl = () => {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }
  if (process.env.DATA_PATH) {
    return `file:${process.env.DATA_PATH}/games.db`;
  }
  // Default for local development - use absolute path based on cwd
  return `file:${path.resolve(process.cwd(), "prisma", "dev.db")}`;
};

// How long a query waits for another connection's lock (a backup, a CLI) before
// failing with SQLITE_BUSY. libSQL is synchronous: the process stalls meanwhile.
export const BUSY_TIMEOUT_MS = 5000;

// Keep to one client per process: a second one blocks the thread while it waits
// for the first one's lock, so the first cannot commit until the timeout is up.
// Create libSQL adapter. `timeout` reaches every connection the client opens.
const adapter = new SafePrismaLibSql({
  url: getDatabaseUrl(),
  timeout: BUSY_TIMEOUT_MS,
});

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["query"] : [],
  });

// Always shared: server.ts and the Next.js route bundles run in one process, and
// one client serialises transactions against SQLite.
globalForPrisma.prisma = prisma;

export default prisma;
