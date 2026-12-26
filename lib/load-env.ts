// Side-effect module: load .env* the way Next.js does. server.ts must import it
// first, because lib/prisma reads DATABASE_URL when it is imported, which is
// before next() would load the files.
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");
