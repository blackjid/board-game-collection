import { PrismaClient } from "@prisma/client";
import { SafePrismaLibSql } from "./libsql-adapter";
import { getDatabaseUrl } from "./database-url";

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
    log: process.env.PRISMA_QUERY_LOG === "1" ? ["query"] : [],
  });

// Always shared: server.ts and the Next.js route bundles run in one process, and
// one client serialises transactions against SQLite.
globalForPrisma.prisma = prisma;

export default prisma;
