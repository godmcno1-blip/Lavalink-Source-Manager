import { GuildPlayer } from "./player";
import type { Filters, Track, VoiceState } from "../protocol/types";
import { toTrackJSON } from "../protocol/trackCodec";
import { decodeTrack } from "../protocol/trackCodec";
import { loadItem } from "../sources/resolver";

export interface DispatchFn {
  (sessionId: string, payload: Record<string, unknown>): void;
}

export class PlayerManager {
  private sessions = new Map<string, Map<string, GuildPlayer>>();
  private dispatch: DispatchFn = () => {};

  setDispatch(fn: DispatchFn): void {
    this.dispatch = fn;
  }

  private getOrCreateSessionMap(sessionId: string): Map<string, GuildPlayer> {
    let map = this.sessions.get(sessionId);
    if (!map) {
      map = new Map();
      this.sessions.set(sessionId, map);
    }
    return map;
  }

  listPlayers(sessionId: string): GuildPlayer[] {
    return Array.from(this.getOrCreateSessionMap(sessionId).values());
  }

  getPlayer(sessionId: string, guildId: string): GuildPlayer | null {
    return this.sessions.get(sessionId)?.get(guildId) ?? null;
  }

  getOrCreatePlayer(sessionId: string, guildId: string, userId: string): GuildPlayer {
    const map = this.getOrCreateSessionMap(sessionId);
    let player = map.get(guildId);
    if (!player) {
      player = new GuildPlayer(sessionId, guildId, userId);
      this.attachEvents(player);
      map.set(guildId, player);
    }
    return player;
  }

  private attachEvents(player: GuildPlayer): void {
    player.on("trackStart", (track: Track) => {
      this.dispatch(player.sessionId, {
        op: "event",
        type: "TrackStartEvent",
        guildId: player.guildId,
        track,
      });
    });

    player.on("trackEnd", (track: Track, reason: string) => {
      this.dispatch(player.sessionId, {
        op: "event",
        type: "TrackEndEvent",
        guildId: player.guildId,
        track,
        reason,
      });
    });

    player.on("trackException", (track: Track | null, message: string) => {
      this.dispatch(player.sessionId, {
        op: "event",
        type: "TrackExceptionEvent",
        guildId: player.guildId,
        track,
        exception: { message, severity: "common", cause: "GodLink playback error" },
      });
    });

    player.on("trackStuck", (track: Track, thresholdMs: number) => {
      this.dispatch(player.sessionId, {
        op: "event",
        type: "TrackStuckEvent",
        guildId: player.guildId,
        track,
        thresholdMs,
      });
    });

    player.on("connectionUpdate", () => {
      this.dispatch(player.sessionId, {
        op: "playerUpdate",
        guildId: player.guildId,
        state: player.toJSON().state,
      });
    });
  }

  async destroyPlayer(sessionId: string, guildId: string): Promise<void> {
    const map = this.sessions.get(sessionId);
    const player = map?.get(guildId);
    if (!player) return;
    await player.destroy();
    map?.delete(guildId);
  }

  async destroyAllForSession(sessionId: string): Promise<void> {
    const map = this.sessions.get(sessionId);
    if (!map) return;
    await Promise.all(Array.from(map.values()).map((p) => p.destroy()));
    this.sessions.delete(sessionId);
  }

  broadcastPlayerUpdates(): void {
    for (const [sessionId, players] of this.sessions) {
      for (const player of players.values()) {
        this.dispatch(sessionId, {
          op: "playerUpdate",
          guildId: player.guildId,
          state: player.toJSON().state,
        });
      }
    }
  }

  countPlayers(): { total: number; playing: number } {
    let total = 0;
    let playing = 0;
    for (const players of this.sessions.values()) {
      for (const player of players.values()) {
        total++;
        if (player.track && !player.paused) playing++;
      }
    }
    return { total, playing };
  }

  async resolveTrackInput(input: {
    encoded?: string | null;
    identifier?: string;
  }): Promise<Track | null> {
    if (input.encoded) {
      const info = decodeTrack(input.encoded);
      return toTrackJSON(info);
    }
    if (input.identifier) {
      const result = await loadItem(input.identifier);
      if (result.loadType === "track") {
        return result.data as Track;
      }
      if (result.loadType === "search") {
        const tracks = result.data as Track[];
        return tracks[0] ?? null;
      }
      throw new Error(`Could not resolve identifier: ${input.identifier}`);
    }
    return null;
  }
}

export const playerManager = new PlayerManager();
export type { Filters, VoiceState };
