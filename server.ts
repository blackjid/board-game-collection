// Must stay first: loads .env* before lib/prisma reads DATABASE_URL
import "./lib/load-env";
import { createServer, Server as HttpServer } from "http";
import { parse } from "url";
import next from "next";
import { Server } from "socket.io";
import prisma from "./lib/prisma";
import { attachPickSockets, type PickServer } from "./lib/pick-socket";
import { stopAnswers } from "./lib/chat-jobs";
import { stopQueue } from "./lib/scrape-queue";
import { declareDownloadLength } from "./lib/content-length";

const dev = process.env.NODE_ENV !== "production";
const hostname = "localhost";
const port = parseInt(process.env.PORT || "3000", 10);

// Graceful shutdown configuration
const SHUTDOWN_TIMEOUT_MS = 15000; // 15 seconds max wait before forced exit

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

// Server references for graceful shutdown
let httpServer: HttpServer;
let io: PickServer;
let stopPickSockets: (() => void) | undefined;
let isShuttingDown = false;

// Synchronous log function that flushes immediately (important for container environments)
// In non-TTY environments (like Docker/Kubernetes), stdout can be buffered
function logSync(message: string, isError = false): void {
  const timestamp = new Date().toISOString();
  const line = `[${timestamp}] ${message}\n`;
  if (isError) {
    process.stderr.write(line);
  } else {
    process.stdout.write(line);
  }
}

// Graceful shutdown handler
async function gracefulShutdown(signal: string): Promise<void> {
  // Prevent multiple shutdown attempts
  if (isShuttingDown) {
    logSync("Shutdown already in progress...");
    return;
  }
  isShuttingDown = true;

  logSync(`${signal} received. Starting graceful shutdown...`);

  // Set a hard timeout to force exit if graceful shutdown takes too long
  const forceExitTimeout = setTimeout(() => {
    logSync(`Shutdown timeout (${SHUTDOWN_TIMEOUT_MS}ms) exceeded, forcing exit`, true);
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);

  // Prevent the timeout from keeping the process alive if we exit gracefully
  forceExitTimeout.unref();

  try {
    stopPickSockets?.();
    // Stops claiming jobs right away; awaited before the database goes
    const queueStopped = stopQueue().catch((error) =>
      logSync(`Error stopping the scrape queue: ${error}`, true)
    );

    // Before the HTTP server closes: that waits for the open streams of answers
    await stopAnswers();

    // 1. Close Socket.IO first: it disconnects every client and then closes the
    // HTTP server. Closing HTTP first would wait forever on open sockets.
    // Idle keep-alive connections are dropped so they don't hold the close.
    if (io) {
      logSync("Closing Socket.IO and HTTP server...");
      const closing = io.close();
      httpServer.closeIdleConnections();
      await closing;
      logSync("Socket.IO and HTTP server closed");
    }

    // 2. Close Next.js app
    logSync("Closing Next.js app...");
    await app.close();
    logSync("Next.js app closed");

    // 3. Let the scrape worker finish or hand back its job
    await queueStopped;

    // 4. Disconnect the database
    await prisma.$disconnect();

    clearTimeout(forceExitTimeout);
    logSync("Graceful shutdown complete");
    process.exit(0);
  } catch (error) {
    logSync(`Error during graceful shutdown: ${error}`, true);
    clearTimeout(forceExitTimeout);
    process.exit(1);
  }
}

// Register signal handlers
process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));

app.prepare().then(() => {
  httpServer = createServer((req, res) => {
    declareDownloadLength(res);
    const parsedUrl = parse(req.url!, true);
    handle(req, res, parsedUrl);
  });

  io = new Server(httpServer, {
    path: "/api/socketio",
    addTrailingSlash: false,
    cors: {
      origin: dev ? ["http://localhost:3000"] : [],
      methods: ["GET", "POST"],
    },
  });

  stopPickSockets = attachPickSockets(io);

  httpServer.listen(port, () => {
    console.log(`> Ready on http://${hostname}:${port}`);
    console.log(`> Socket.IO server running on /api/socketio`);
  });
});
