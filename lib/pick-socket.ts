// Socket.IO side of pick sessions: room membership, presence and host handover.
// Sockets only subscribe; state changes go through the REST API.
import type { Server } from "socket.io";
import type { ClientToServerEvents, ServerToClientEvents, SocketData } from "./socket-events";
import {
  broadcastSession,
  findMember,
  isHostPlayer,
  secretsFromHeader,
  transferHost,
} from "./pick-sessions";

// How long a disconnected host keeps the role. Long, because hosts leave the
// app to send the code to friends.
const DEFAULT_HOST_GRACE_MS = 60_000;

export type PickServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  SocketData
>;

/** Wire up the handlers. Returns a function that stops the handover timers. */
export function attachPickSockets(
  io: PickServer,
  hostGraceMs = parseInt(process.env.PICK_HOST_GRACE_MS || "", 10) || DEFAULT_HOST_GRACE_MS
): () => void {
  const hostTimers = new Map<string, NodeJS.Timeout>();
  let stopped = false;

  // API routes broadcast through this
  (globalThis as unknown as { io: PickServer }).io = io;

  function isConnected(code: string, playerId: string): boolean {
    const room = io.sockets.adapter.rooms.get(code) ?? [];
    return [...room].some((id) => io.sockets.sockets.get(id)?.data.playerId === playerId);
  }

  // After the grace period, hand the host role over if the host is still away
  function scheduleHostCheck(code: string): void {
    if (stopped || hostTimers.has(code)) return;
    const timer = setTimeout(async () => {
      hostTimers.delete(code);
      try {
        if (await transferHost(code, (id) => isConnected(code, id))) {
          await broadcastSession(code);
        }
      } catch (error) {
        console.error("Error transferring host:", error);
      }
    }, hostGraceMs);
    hostTimers.set(code, timer);
  }

  function cancelHostCheck(code: string): void {
    clearTimeout(hostTimers.get(code));
    hostTimers.delete(code);
  }

  io.on("connection", (socket) => {
    console.log("Client connected:", socket.id);

    socket.on("join-session", async (data) => {
      try {
        const code = String(data?.sessionCode ?? "").toUpperCase();
        const playerId = String(data?.playerId ?? "");
        const secrets = secretsFromHeader(socket.handshake.headers.cookie, code);
        const member = playerId ? await findMember(code, secrets, playerId) : null;
        // Joining a room after disconnecting would leave a ghost in it
        if (socket.disconnected) return;
        if (!member) {
          socket.emit("error", { message: "You are not a player in this session" });
          return;
        }

        socket.join(code);
        socket.data.sessionCode = code;
        socket.data.playerId = member.playerId;
        if (member.isHost) cancelHostCheck(code);
        await broadcastSession(code);
        // Also covers a host who never came back (e.g. after a server restart)
        scheduleHostCheck(code);
      } catch (error) {
        console.error("Error joining session:", error);
        socket.emit("error", { message: "Failed to join session", retry: true });
      }
    });

    socket.on("disconnect", async () => {
      console.log("Client disconnected:", socket.id);
      const { sessionCode: code, playerId } = socket.data;
      if (!code || !playerId || stopped) return;
      try {
        // The host gets a full grace period, not what is left of an older timer
        if (await isHostPlayer(playerId)) cancelHostCheck(code);
      } catch (error) {
        console.error("Error checking host:", error);
      }
      scheduleHostCheck(code);
    });
  });

  return () => {
    stopped = true;
    hostTimers.forEach(clearTimeout);
    hostTimers.clear();
  };
}
