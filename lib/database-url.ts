import path from "path";

// Priority: DATABASE_URL > DATA_PATH/games.db > local prisma/dev.db
export function getDatabaseUrl() {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }
  if (process.env.DATA_PATH) {
    return `file:${process.env.DATA_PATH}/games.db`;
  }
  // Default for local development - use absolute path based on cwd
  return `file:${path.resolve(process.cwd(), "prisma", "dev.db")}`;
}
