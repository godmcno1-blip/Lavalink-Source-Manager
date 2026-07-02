import type { IncomingMessage } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import { randomUUID } from "node:crypto";
import { config } from "../config";
import { logger } from "../../lib/logger";
import { playerManager } from "../players/playerManager";
import * as repository from "../db/repository";

interface SessionSocket {
  sessionId: string;
  userId: string;
  clientName: string;
  socket: WebSocket;
  resumeTimeout: NodeJS.Timeout | null;
}

export class SessionManager {
  private sessions = new Map<string, SessionSocket>();
  private startedAt = Date.now();
  private wss: WebSocketServer;

  constructor() {
    this.wss = new WebSocketServer({ noServer: true });
    playerManager.setDispatch((sessionId, payload) => this.dispatch(sessionId, payload));
  }

  handleUpgrade(req: IncomingMessage, socket: import("node:stream").Duplex, head: Buffer): void {
    const authHeader = req.headers["authorization"];
    if (authHeader !== config.password) {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      socket.destroy();
      return;
    }

    this.wss.handleUpgrade(req, socket, head, (ws) => {
      this.onConnection(ws, req);
    });
  }

  private onConnection(ws: WebSocket, req: IncomingMessage): void {
    const userId = String(req.headers["user-id"] ?? "");
    const clientName = String(req.headers["client-name"] ?? "unknown");
    const resumeSessionId = req.headers["session-id"] ? String(req.headers["session-id"]) : null;

    let sessionId = resumeSessionId;
    let resumed = false;

    if (sessionId && this.sessions.has(sessionId)) {
      const existing = this.sessions.get(sessionId)!;
      if (existing.resumeTimeout) clearTimeout(existing.resumeTimeout);
      existing.socket = ws;
      resumed = true;
    } else {
      sessionId = randomUUID();
      this.sessions.set(sessionId, {
        sessionId,
        userId,
        clientName,
        socket: ws,
        resumeTimeout: null,
      });
    }

    void repository.upsertSession(sessionId, clientName, userId);

    logger.info({ sessionId, userId, clientName, resumed }, "GodLink session connected");

    ws.send(
      JSON.stringify({
        op: "ready",
        resumed,
        sessionId,
      }),
    );

    ws.on("message", (raw) => this.handleClientMessage(sessionId!, raw.toString()));

    ws.on("close", () => this.handleDisconnect(sessionId!));

    ws.on("error", (err) => {
      logger.warn({ err, sessionId }, "GodLink session socket error");
    });
  }

  private handleClientMessage(_sessionId: string, _raw: string): void {
    // GodLink's WS channel is server -> client only for events/updates, per the
    // Lavalink v4 protocol; clients drive state exclusively via the REST API.
  }

  private handleDisconnect(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;

    void repository.markSessionDisconnected(sessionId);

    repository.getResumableSession(sessionId).then((row) => {
      const resumeTimeoutSeconds = (row?.["resume_timeout_seconds"] as number) ?? 0;

      if (row && resumeTimeoutSeconds > 0) {
        logger.info({ sessionId, resumeTimeoutSeconds }, "GodLink session resumable, awaiting reconnect");
        session.resumeTimeout = setTimeout(() => {
          void playerManager.destroyAllForSession(sessionId);
          void repository.deleteAllPlayersForSession(sessionId);
          this.sessions.delete(sessionId);
        }, resumeTimeoutSeconds * 1000);
      } else {
        void playerManager.destroyAllForSession(sessionId);
        this.sessions.delete(sessionId);
      }
    });
  }

  async setResuming(sessionId: string, resuming: boolean, timeoutSeconds: number): Promise<void> {
    await repository.setSessionResuming(sessionId, resuming, timeoutSeconds);
  }

  dispatch(sessionId: string, payload: Record<string, unknown>): void {
    const session = this.sessions.get(sessionId);
    if (!session || session.socket.readyState !== WebSocket.OPEN) return;
    session.socket.send(JSON.stringify(payload));
  }

  sessionExists(sessionId: string): boolean {
    return this.sessions.has(sessionId);
  }

  getUptimeMs(): number {
    return Date.now() - this.startedAt;
  }

  broadcastStats(stats: Record<string, unknown>): void {
    for (const sessionId of this.sessions.keys()) {
      this.dispatch(sessionId, { op: "stats", ...stats });
    }
  }
}

export const sessionManager = new SessionManager();
