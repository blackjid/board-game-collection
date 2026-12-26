// Creates the throwaway database the e2e server runs on
import { execSync } from "node:child_process";
import { hashPassword } from "../lib/auth";
import prisma from "../lib/prisma";
import { ADMIN, GAMES } from "./data";

async function seed() {
  // Never seed a database someone cares about
  if (!process.env.E2E_DB_DIR || !process.env.DATABASE_URL?.includes(process.env.E2E_DB_DIR)) {
    throw new Error("Run the e2e tests with `npm run test:e2e`");
  }
  execSync("npx prisma migrate deploy", { stdio: ["ignore", "ignore", "inherit"] });

  await prisma.user.create({
    data: {
      email: ADMIN.email,
      name: ADMIN.name,
      role: "admin",
      passwordHash: await hashPassword(ADMIN.password),
    },
  });
  // The migrations create the primary collection
  const primary = await prisma.collection.findFirstOrThrow({ where: { isPrimary: true } });
  for (const game of GAMES) {
    // No images: a page must not need the network. Scraped, so nothing is queued
    await prisma.game.create({
      data: { ...game, lastScraped: new Date(), collections: { create: { collectionId: primary.id } } },
    });
  }
  await prisma.$disconnect();
}

seed().catch((error) => {
  console.error(error);
  process.exit(1);
});
