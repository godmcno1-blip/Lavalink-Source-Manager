import { spawn, type ChildProcessByStdio } from "node:child_process";
import type { Readable } from "node:stream";
import { EventEmitter } from "node:events";
// eslint-disable-next-line @typescript-eslint/no-var-requires
const OpusScript = require("opusscript") as new (
  sampleRate: number,
  channels: number,
  application: number,
) => { encode(buffer: Buffer, frameSize: number): Buffer };

const SAMPLE_RATE = 48000;
const CHANNELS = 2;
const FRAME_SAMPLES = 960; // 20ms @ 48kHz
const FRAME_BYTES = FRAME_SAMPLES * CHANNELS * 2; // 16-bit PCM
const OPUS_APPLICATION_AUDIO = 2049;

/**
 * Spawns ffmpeg to decode+filter a source stream into raw PCM, then encodes
 * each 20ms window into an Opus frame ready for RTP transmission.
 */
export class OpusFrameSource extends EventEmitter {
  private ffmpeg: ChildProcessByStdio<null, Readable, Readable> | null = null;
  private encoder = new OpusScript(SAMPLE_RATE, CHANNELS, OPUS_APPLICATION_AUDIO);
  private buffer = Buffer.alloc(0);
  private destroyed = false;

  start(streamUrl: string, startPositionMs: number, filterGraph: string | null): void {
    const args = [
      "-hide_banner",
      "-loglevel",
      "error",
      "-reconnect",
      "1",
      "-reconnect_streamed",
      "1",
      "-reconnect_delay_max",
      "5",
      ...(startPositionMs > 0 ? ["-ss", (startPositionMs / 1000).toFixed(3)] : []),
      "-i",
      streamUrl,
      ...(filterGraph ? ["-af", filterGraph] : []),
      "-f",
      "s16le",
      "-ar",
      String(SAMPLE_RATE),
      "-ac",
      String(CHANNELS),
      "pipe:1",
    ];

    const proc = spawn("ffmpeg", args, { stdio: ["ignore", "pipe", "pipe"] });
    this.ffmpeg = proc;

    proc.stdout.on("data", (chunk: Buffer) => this.onData(chunk));
    proc.stderr.on("data", (chunk: Buffer) => {
      const text = chunk.toString();
      if (text.trim()) this.emit("stderr", text);
    });

    proc.on("close", (code) => {
      if (!this.destroyed) {
        this.emit("end", code);
      }
    });

    proc.on("error", (err) => this.emit("error", err));
  }

  private onData(chunk: Buffer): void {
    this.buffer = Buffer.concat([this.buffer, chunk]);

    while (this.buffer.length >= FRAME_BYTES) {
      const frame = this.buffer.subarray(0, FRAME_BYTES);
      this.buffer = this.buffer.subarray(FRAME_BYTES);
      try {
        const opus = this.encoder.encode(Buffer.from(frame), FRAME_SAMPLES);
        this.emit("frame", opus);
      } catch (err) {
        this.emit("error", err);
      }
    }
  }

  destroy(): void {
    this.destroyed = true;
    this.ffmpeg?.kill("SIGKILL");
    this.ffmpeg = null;
  }
}
