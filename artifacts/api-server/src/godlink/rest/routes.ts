import { Router, type IRouter } from "express";
import os from "node:os";
import { godlinkAuth } from "../middleware/auth";
import { loadItem } from "../sources/resolver";
import { decodeTrack, toTrackJSON } from "../protocol/trackCodec";
import { playerManager } from "../players/playerManager";
import { sessionManager } from "../ws/sessionManager";
import { GODLINK_VERSION, GODLINK_SEMVER } from "../branding";
import { logger } from "../../lib/logger";
import type { Filters, VoiceState } from "../protocol/types";

const router: IRouter = Router();
const startedAt = Date.now();

router.get("/version", (_req, res) => {
  res.type("text/plain").send(`GodLink ${GODLINK_VERSION} (Lavalink v4 protocol compatible)`);
});

router.use(godlinkAuth);

router.get("/v4/info", (_req, res) => {
  res.json({
    version: GODLINK_SEMVER,
    buildTime: startedAt,
    git: { branch: "main", commit: "godlink", commitTime: startedAt },
    jvm: "n/a (Node.js runtime)",
    lavaplayer: "n/a (GodLink native source resolvers)",
    sourceManagers: ["youtube", "soundcloud", "http"],
    filters: [
      "volume",
      "equalizer",
      "karaoke",
      "timescale",
      "tremolo",
      "vibrato",
      "rotation",
      "distortion",
      "channelMix",
      "lowPass",
    ],
    plugins: [],
  });
});

router.get("/v4/stats", async (_req, res) => {
  const { total, playing } = playerManager.countPlayers();
  const mem = process.memoryUsage();
  res.json({
    players: total,
    playingPlayers: playing,
    uptime: sessionManager.getUptimeMs(),
    memory: {
      free: os.freemem(),
      used: mem.heapUsed,
      allocated: mem.heapTotal,
      reservable: os.totalmem(),
    },
    cpu: {
      cores: os.cpus().length,
      systemLoad: os.loadavg()[0] ?? 0,
      lavalinkLoad: 0,
    },
    frameStats: null,
  });
});

router.get("/v4/loadtracks", async (req, res) => {
  const identifier = String(req.query["identifier"] ?? "");
  if (!identifier) {
    res.status(400).json({ loadType: "error", data: { message: "Missing identifier", severity: "common", cause: "GodLink" } });
    return;
  }
  const result = await loadItem(identifier);
  res.json(result);
});

router.get("/v4/decodetrack", (req, res) => {
  try {
    const encoded = String(req.query["encodedTrack"] ?? req.query["track"] ?? "");
    const info = decodeTrack(encoded);
    res.json(toTrackJSON(info));
  } catch (err) {
    res.status(400).json({ message: err instanceof Error ? err.message : "Invalid track" });
  }
});

router.post("/v4/decodetracks", (req, res) => {
  const encodedTracks = req.body as string[];
  try {
    const tracks = encodedTracks.map((encoded) => toTrackJSON(decodeTrack(encoded)));
    res.json(tracks);
  } catch (err) {
    res.status(400).json({ message: err instanceof Error ? err.message : "Invalid track list" });
  }
});

router.get("/v4/sessions/:sessionId/players", (req, res) => {
  const players = playerManager.listPlayers(req.params.sessionId);
  res.json(players.map((p) => p.toJSON()));
});

router.get("/v4/sessions/:sessionId/players/:guildId", (req, res) => {
  const player = playerManager.getPlayer(req.params.sessionId, req.params.guildId);
  if (!player) {
    res.status(404).json({ message: "Player not found" });
    return;
  }
  res.json(player.toJSON());
});

router.patch("/v4/sessions/:sessionId/players/:guildId", async (req, res) => {
  const { sessionId, guildId } = req.params;
  const body = req.body as {
    track?: { encoded?: string | null; identifier?: string };
    position?: number;
    volume?: number;
    paused?: boolean;
    filters?: Filters;
    voice?: VoiceState;
  };

  const userId = String(req.headers["user-id"] ?? "0");
  const player = playerManager.getOrCreatePlayer(sessionId, guildId, userId);

  try {
    if (body.voice) {
      await player.updateVoice(body.voice);
    }

    if (body.track !== undefined) {
      if (body.track === null || (body.track.encoded === null && !body.track.identifier)) {
        await player.playTrack(null);
      } else {
        const track = await playerManager.resolveTrackInput(body.track);
        await player.playTrack(track, body.position ?? 0);
      }
    } else if (body.position !== undefined) {
      await player.seek(body.position);
    }

    if (body.volume !== undefined) {
      await player.setVolume(body.volume);
    }

    if (body.paused !== undefined) {
      await player.setPaused(body.paused);
    }

    if (body.filters !== undefined) {
      await player.setFilters(body.filters);
    }

    res.json(player.toJSON());
  } catch (err) {
    logger.error({ err, sessionId, guildId }, "Failed to update GodLink player");
    res.status(500).json({ message: err instanceof Error ? err.message : "Failed to update player" });
  }
});

router.delete("/v4/sessions/:sessionId/players/:guildId", async (req, res) => {
  await playerManager.destroyPlayer(req.params.sessionId, req.params.guildId);
  res.status(204).send();
});

router.patch("/v4/sessions/:sessionId", async (req, res) => {
  const body = req.body as { resuming?: boolean; timeout?: number };
  await sessionManager.setResuming(
    req.params.sessionId,
    body.resuming ?? false,
    body.timeout ?? 60,
  );
  res.json({ resuming: body.resuming ?? false, timeout: body.timeout ?? 60 });
});

router.get("/v4/routeplanner/status", (_req, res) => {
  res.json({ class: null, details: null });
});

router.post("/v4/routeplanner/free/address", (_req, res) => {
  res.status(500).json({ message: "GodLink does not implement IP rotation; no route planner is configured." });
});

router.post("/v4/routeplanner/free/all", (_req, res) => {
  res.status(500).json({ message: "GodLink does not implement IP rotation; no route planner is configured." });
});

export default router;
