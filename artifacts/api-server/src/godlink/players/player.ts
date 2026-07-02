import { EventEmitter } from "node:events";
import { VoiceGateway } from "../audio/voiceGateway";
import { OpusFrameSource } from "../audio/opusFrameSource";
import { buildFilterGraph } from "../audio/filters";
import { resolvePlayableStream } from "../sources/resolver";
import { decodeTrack } from "../protocol/trackCodec";
import { config } from "../config";
import { logger } from "../../lib/logger";
import type { Filters, PlayerJSON, Track, TrackEndReason, VoiceState } from "../protocol/types";
import * as repository from "../db/repository";

const SILENCE_FRAME = Buffer.from([0xf8, 0xff, 0xfe]);

export class GuildPlayer extends EventEmitter {
  track: Track | null = null;
  volume = 100;
  paused = false;
  filters: Filters = {};
  voice: VoiceState | null = null;
  position = 0;
  connected = false;
  ping = -1;

  private voiceGateway: VoiceGateway | null = null;
  private frameSource: OpusFrameSource | null = null;
  private frameTimer: NodeJS.Timeout | null = null;
  private playStartedAtMs = 0;
  private playStartPositionMs = 0;
  private lastFrameAt = 0;
  private stuckCheckTimer: NodeJS.Timeout | null = null;

  constructor(
    public readonly sessionId: string,
    public readonly guildId: string,
    public readonly userId: string,
  ) {
    super();
  }

  toJSON(): PlayerJSON {
    return {
      guildId: this.guildId,
      track: this.track,
      volume: this.volume,
      paused: this.paused,
      state: {
        time: Date.now(),
        position: this.currentPositionMs(),
        connected: this.connected,
        ping: this.ping,
      },
      voice: this.voice ?? { token: "", endpoint: "", sessionId: "" },
      filters: this.filters,
    };
  }

  private currentPositionMs(): number {
    if (!this.track || this.paused || this.playStartedAtMs === 0) {
      return this.position;
    }
    return this.playStartPositionMs + (Date.now() - this.playStartedAtMs);
  }

  async updateVoice(voice: VoiceState): Promise<void> {
    this.voice = voice;
    this.voiceGateway?.destroy();
    this.voiceGateway = new VoiceGateway({
      guildId: this.guildId,
      userId: this.userId,
      sessionId: voice.sessionId,
      token: voice.token,
      endpoint: voice.endpoint,
    });

    this.voiceGateway.on("ready", () => {
      this.connected = true;
      this.emit("connectionUpdate");
      if (this.track && !this.paused) {
        this.startFrameSource(this.currentPositionMs());
      }
    });

    this.voiceGateway.on("close", () => {
      this.connected = false;
      this.emit("connectionUpdate");
    });

    await this.voiceGateway.connect();
    await this.persist();
  }

  async playTrack(track: Track | null, startTimeMs = 0): Promise<void> {
    this.stopFrameSource();

    if (this.track) {
      this.emit("trackEnd", this.track, "replaced" as TrackEndReason);
    }

    this.track = track;
    this.position = startTimeMs;
    this.playStartPositionMs = startTimeMs;

    if (!track) {
      await this.persist();
      return;
    }

    this.emit("trackStart", track);

    if (this.connected) {
      this.startFrameSource(startTimeMs);
    }

    await this.persist();
  }

  private startFrameSource(startPositionMs: number): void {
    this.stopFrameSource();
    if (!this.track) return;

    const info = decodeTrack(this.track.encoded);
    const filterGraph = buildFilterGraph({ ...this.filters, volume: this.volume / 100 });

    resolvePlayableStream(info)
      .then((streamUrl) => {
        if (!this.track) return;

        const source = new OpusFrameSource();
        this.frameSource = source;
        this.playStartedAtMs = Date.now();
        this.playStartPositionMs = startPositionMs;
        this.lastFrameAt = Date.now();

        const frameQueue: Buffer[] = [];
        source.on("frame", (frame: Buffer) => {
          frameQueue.push(frame);
          this.lastFrameAt = Date.now();
        });

        source.on("error", (err: Error) => {
          logger.error({ err, guildId: this.guildId }, "GodLink audio pipeline error");
          this.emit("trackException", this.track, err.message);
        });

        source.on("end", () => {
          const finishedTrack = this.track;
          this.stopFrameSource();
          if (finishedTrack) {
            this.emit("trackEnd", finishedTrack, "finished" as TrackEndReason);
          }
        });

        source.start(streamUrl, startPositionMs, filterGraph);
        this.voiceGateway?.setSpeaking(true);

        this.frameTimer = setInterval(() => {
          const frame = frameQueue.shift();
          if (frame) {
            this.voiceGateway?.sendOpusFrame(frame);
          } else if (Date.now() - this.lastFrameAt > 4000 && this.track) {
            this.emit("trackStuck", this.track, Date.now() - this.lastFrameAt);
          }
        }, config.frameIntervalMs);
      })
      .catch((err: Error) => {
        logger.error({ err, guildId: this.guildId }, "Failed to resolve playable stream");
        if (this.track) {
          this.emit("trackException", this.track, err.message);
          this.emit("trackEnd", this.track, "loadFailed" as TrackEndReason);
        }
        this.track = null;
      });
  }

  private stopFrameSource(): void {
    if (this.frameTimer) {
      clearInterval(this.frameTimer);
      this.frameTimer = null;
    }
    if (this.frameSource) {
      this.frameSource.destroy();
      this.frameSource = null;
    }
    if (this.track) {
      this.position = this.currentPositionMs();
    }
    this.playStartedAtMs = 0;
    this.voiceGateway?.setSpeaking(false);
  }

  async setPaused(paused: boolean): Promise<void> {
    if (paused === this.paused) return;

    if (paused) {
      this.position = this.currentPositionMs();
      this.stopFrameSource();
      for (let i = 0; i < 5; i++) {
        this.voiceGateway?.sendOpusFrame(SILENCE_FRAME);
      }
    } else if (this.track && this.connected) {
      this.startFrameSource(this.position);
    }

    this.paused = paused;
    await this.persist();
  }

  async seek(positionMs: number): Promise<void> {
    if (!this.track) return;
    this.position = positionMs;
    if (this.connected && !this.paused) {
      this.startFrameSource(positionMs);
    }
    await this.persist();
  }

  async setVolume(volume: number): Promise<void> {
    this.volume = volume;
    if (this.connected && this.track && !this.paused) {
      this.startFrameSource(this.currentPositionMs());
    }
    await this.persist();
  }

  async setFilters(filters: Filters): Promise<void> {
    this.filters = filters;
    if (this.connected && this.track && !this.paused) {
      this.startFrameSource(this.currentPositionMs());
    }
    await this.persist();
  }

  async destroy(): Promise<void> {
    this.stopFrameSource();
    this.voiceGateway?.destroy();
    this.voiceGateway = null;
    await repository.deletePlayer(this.sessionId, this.guildId);
  }

  private async persist(): Promise<void> {
    await repository.upsertPlayer({
      sessionId: this.sessionId,
      guildId: this.guildId,
      encodedTrack: this.track?.encoded ?? null,
      identifier: this.track?.info.identifier ?? null,
      position: this.currentPositionMs(),
      paused: this.paused,
      volume: this.volume,
      filters: this.filters,
      voiceToken: this.voice?.token ?? null,
      voiceEndpoint: this.voice?.endpoint ?? null,
      voiceSessionId: this.voice?.sessionId ?? null,
    });
  }
}
