import type { Client, Config, TransactionMode } from "@libsql/client";
import { PrismaLibSql } from "@prisma/adapter-libsql";

const SQLITE_BUSY = 5;

function isBusy(error: unknown): boolean {
  const { code, rawCode } = (error ?? {}) as { code?: string; rawCode?: number };
  return code?.startsWith("SQLITE_BUSY") || ((rawCode ?? 0) & 255) === SQLITE_BUSY;
}

/**
 * libSQL (seen in 0.3 to 0.5.29) loses data after a write fails with
 * SQLITE_BUSY: later writes on that connection report success but are never
 * committed. So after such an error, open a new connection before the next
 * operation, and never commit a transaction that hit one.
 *
 * The Prisma adapter runs one operation or transaction at a time, so nothing
 * else is using the connections when they are replaced.
 */
export function withFreshConnectionAfterBusy(client: Client): Client {
  let stale = false;

  const watch = async <T>(operation: () => Promise<T>): Promise<T> => {
    try {
      return await operation();
    } catch (error) {
      if (isBusy(error)) stale = true;
      throw error;
    }
  };
  const run = <T>(operation: () => Promise<T>) =>
    watch(() => {
      if (stale) {
        client.reconnect();
        stale = false;
      }
      return operation();
    });

  const execute = client.execute.bind(client) as (...args: unknown[]) => ReturnType<Client["execute"]>;
  const executeMultiple = client.executeMultiple.bind(client);
  const transaction = client.transaction.bind(client);

  client.execute = ((...args: unknown[]) => run(() => execute(...args))) as Client["execute"];
  client.executeMultiple = (sql) => run(() => executeMultiple(sql));
  client.transaction = async (mode?: TransactionMode) => {
    const tx = await run(() => (mode ? transaction(mode) : transaction()));
    const txExecute = tx.execute.bind(tx);
    const txCommit = tx.commit.bind(tx);
    let busy: unknown;

    tx.execute = async (stmt) => {
      try {
        return await watch(() => txExecute(stmt));
      } catch (error) {
        if (isBusy(error)) busy = error;
        throw error;
      }
    };
    tx.commit = async () => {
      if (busy) {
        await tx.rollback();
        throw busy;
      }
      await watch(txCommit);
    };
    return tx;
  };
  return client;
}

/** Prisma's libSQL adapter, without the lost writes */
export class SafePrismaLibSql extends PrismaLibSql {
  createClient(config: Config): Client {
    return withFreshConnectionAfterBusy(super.createClient(config));
  }
}
