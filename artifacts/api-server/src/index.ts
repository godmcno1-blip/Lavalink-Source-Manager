import http from "node:http";
import app from "./app";
import { logger } from "./lib/logger";
import { runMigrations } from "./godlink/db/migrate";
import { sessionManager } from "./godlink/ws/sessionManager";
import { playerManager } from "./godlink/players/playerManager";
import { recordStats } from "./godlink/db/repository";
import { GODLINK_BANNER, GODLINK_NOTICE } from "./godlink/branding";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

async function main(): Promise<void> {
  console.log(GODLINK_BANNER);
  logger.info(GODLINK_NOTICE);

  await runMigrations();

  const server = http.createServer(app);

  server.on("upgrade", (req, socket, head) => {
    if (req.url?.split("?")[0] === "/v4/websocket") {
      sessionManager.handleUpgrade(req, socket, head);
    } else {
      socket.destroy();
    }
  });

  setInterval(() => {
    const { total, playing } = playerManager.countPlayers();
    const mem = process.memoryUsage();
    const stats = {
      players: total,
      playingPlayers: playing,
      uptime: sessionManager.getUptimeMs(),
      memory: { free: 0, used: mem.heapUsed, allocated: mem.heapTotal, reservable: 0 },
      cpu: { cores: 1, systemLoad: 0, lavalinkLoad: 0 },
      frameStats: null,
    };
    sessionManager.broadcastStats(stats);
    void recordStats({
      players: total,
      playingPlayers: playing,
      uptimeMs: sessionManager.getUptimeMs(),
      memoryUsed: mem.heapUsed,
      memoryFree: 0,
      cpuSystemLoad: 0,
      cpuLavalinkLoad: 0,
    }).catch((err) => logger.warn({ err }, "Failed to record GodLink stats"));
  }, 60_000);

  server.listen(port, (err?: Error) => {
    if (err) {
      logger.error({ err }, "Error listening on port");
      process.exit(1);
    }

    logger.info({ port }, "GodLink listening (Lavalink v4 protocol compatible)");
  });
}

main().catch((err) => {
  logger.error({ err }, "GodLink failed to start");
  process.exit(1);
});
