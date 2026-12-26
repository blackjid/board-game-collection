// Shared Socket.IO event types for collaborative pick sessions

export interface PlayerInfo {
  id: string;
  name: string;
  isHost: boolean;
  status: "picking" | "done";
  progress: number;
}

/** Full public state of a session; safe to send to every player. */
export interface SessionInfo {
  code: string;
  hostName: string;
  status: "active" | "completed" | "cancelled";
  startedAt: string | null;
  totalGames: number;
  players: PlayerInfo[];
}

// Events from client to server. Every state change goes through the REST API;
// the socket only subscribes. Identity comes from the handshake cookie.
export interface ClientToServerEvents {
  "join-session": (data: { sessionCode: string; playerId: string }) => void;
}

// Events from server to client
export interface ServerToClientEvents {
  "session-update": (data: SessionInfo) => void;
  /** The tie-break changed: read the results again */
  "results-update": () => void;
  "error": (data: { message: string; retry?: boolean }) => void;
}

// Socket data stored on connection
export interface SocketData {
  sessionCode?: string;
  playerId?: string;
}
