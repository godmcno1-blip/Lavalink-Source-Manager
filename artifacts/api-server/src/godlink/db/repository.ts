import { withReconnect } from "./pool";
import type { RowDataPacket } from "mysql2/promise";

export interface StoredPlayerRow extends RowDataPacket {
  session_id: string;
  guild_id: string;
  encoded_track: string | null;
  identifier: string | null;
  position: number;
  paused: number;
  volume: number;
  filters: string | null;
  voice_token: string | null;
  voice_endpoint: string | null;
  voice_session_id: string | null;
}

export async function upsertSession(
  sessionId: string,
  clientName: string | null,
  userId: string | null,
): Promise<void> {
  await withReconnect((pool) =>
    pool.query(
      `INSERT INTO godlink_sessions (session_id, client_name, user_id, connected)
       VALUES (?, ?, ?, 1)
       ON DUPLICATE KEY UPDATE client_name = VALUES(client_name), user_id = VALUES(user_id), connected = 1`,
      [sessionId, clientName, userId],
    ),
  );
}

export async function setSessionResuming(
  sessionId: string,
  resuming: boolean,
  timeoutSeconds: number,
): Promise<void> {
  await withReconnect((pool) =>
    pool.query(
      `UPDATE godlink_sessions SET resuming = ?, resume_timeout_seconds = ? WHERE session_id = ?`,
      [resuming ? 1 : 0, timeoutSeconds, sessionId],
    ),
  );
}

export async function markSessionDisconnected(sessionId: string): Promise<void> {
  await withReconnect((pool) =>
    pool.query(`UPDATE godlink_sessions SET connected = 0 WHERE session_id = ?`, [sessionId]),
  );
}

export async function getResumableSession(sessionId: string): Promise<RowDataPacket | null> {
  const [rows] = await withReconnect((pool) =>
    pool.query<RowDataPacket[]>(
      `SELECT * FROM godlink_sessions WHERE session_id = ? AND resuming = 1`,
      [sessionId],
    ),
  );
  return rows[0] ?? null;
}

export async function upsertPlayer(params: {
  sessionId: string;
  guildId: string;
  encodedTrack: string | null;
  identifier: string | null;
  position: number;
  paused: boolean;
  volume: number;
  filters: unknown;
  voiceToken: string | null;
  voiceEndpoint: string | null;
  voiceSessionId: string | null;
}): Promise<void> {
  await withReconnect((pool) =>
    pool.query(
      `INSERT INTO godlink_players
        (session_id, guild_id, encoded_track, identifier, position, paused, volume, filters, voice_token, voice_endpoint, voice_session_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
        encoded_track = VALUES(encoded_track),
        identifier = VALUES(identifier),
        position = VALUES(position),
        paused = VALUES(paused),
        volume = VALUES(volume),
        filters = VALUES(filters),
        voice_token = VALUES(voice_token),
        voice_endpoint = VALUES(voice_endpoint),
        voice_session_id = VALUES(voice_session_id)`,
      [
        params.sessionId,
        params.guildId,
        params.encodedTrack,
        params.identifier,
        params.position,
        params.paused ? 1 : 0,
        params.volume,
        params.filters ? JSON.stringify(params.filters) : null,
        params.voiceToken,
        params.voiceEndpoint,
        params.voiceSessionId,
      ],
    ),
  );
}

export async function deletePlayer(sessionId: string, guildId: string): Promise<void> {
  await withReconnect((pool) =>
    pool.query(`DELETE FROM godlink_players WHERE session_id = ? AND guild_id = ?`, [
      sessionId,
      guildId,
    ]),
  );
}

export async function deleteAllPlayersForSession(sessionId: string): Promise<void> {
  await withReconnect((pool) =>
    pool.query(`DELETE FROM godlink_players WHERE session_id = ?`, [sessionId]),
  );
}

export async function listPlayersForSession(sessionId: string): Promise<StoredPlayerRow[]> {
  const [rows] = await withReconnect((pool) =>
    pool.query<StoredPlayerRow[]>(`SELECT * FROM godlink_players WHERE session_id = ?`, [
      sessionId,
    ]),
  );
  return rows;
}

export async function recordStats(stats: {
  players: number;
  playingPlayers: number;
  uptimeMs: number;
  memoryUsed: number;
  memoryFree: number;
  cpuSystemLoad: number;
  cpuLavalinkLoad: number;
}): Promise<void> {
  await withReconnect((pool) =>
    pool.query(
      `INSERT INTO godlink_stats_history
        (players, playing_players, uptime_ms, memory_used, memory_free, cpu_system_load, cpu_lavalink_load)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        stats.players,
        stats.playingPlayers,
        stats.uptimeMs,
        stats.memoryUsed,
        stats.memoryFree,
        stats.cpuSystemLoad,
        stats.cpuLavalinkLoad,
      ],
    ),
  );
}
