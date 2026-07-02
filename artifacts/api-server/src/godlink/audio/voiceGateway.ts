import WebSocket from "ws";
import dgram from "node:dgram";
import { EventEmitter } from "node:events";
import sodium from "libsodium-wrappers";
import { logger } from "../../lib/logger";

const VOICE_OP = {
  IDENTIFY: 0,
  SELECT_PROTOCOL: 1,
  READY: 2,
  HEARTBEAT: 3,
  SESSION_DESCRIPTION: 4,
  SPEAKING: 5,
  HEARTBEAT_ACK: 6,
  RESUME: 7,
  HELLO: 8,
  RESUMED: 9,
  CLIENTS_CONNECT: 11,
  SESSION_UPDATE: 13,
};

const PREFERRED_MODES = ["aead_xchacha20_poly1305_rtpsize", "xsalsa20_poly1305_lite", "xsalsa20_poly1305"];

export interface VoiceCredentials {
  guildId: string;
  userId: string;
  sessionId: string;
  token: string;
  endpoint: string;
}

/**
 * Implements the client side of Discord's Voice Gateway v4 protocol so that
 * GodLink can send real audio to a voice channel, exactly like a bot's voice
 * client would - GodLink connects on the bot's behalf using the voice
 * server/session credentials forwarded by the bot in the player `voice` payload.
 */
export class VoiceGateway extends EventEmitter {
  private ws: WebSocket | null = null;
  private udp: dgram.Socket | null = null;
  private heartbeatInterval: NodeJS.Timeout | null = null;
  private ssrc = 0;
  private secretKey: Uint8Array | null = null;
  private encryptionMode: string | null = null;
  private ip = "";
  private port = 0;
  private sequence = 0;
  private timestamp = 0;
  private nonce = 0;
  public ready = false;

  constructor(private readonly credentials: VoiceCredentials) {
    super();
  }

  async connect(): Promise<void> {
    await sodium.ready;
    const endpoint = this.credentials.endpoint.replace(/^wss?:\/\//, "");
    this.ws = new WebSocket(`wss://${endpoint}/?v=4`);

    this.ws.on("open", () => {
      this.send(VOICE_OP.IDENTIFY, {
        server_id: this.credentials.guildId,
        user_id: this.credentials.userId,
        session_id: this.credentials.sessionId,
        token: this.credentials.token,
      });
    });

    this.ws.on("message", (data) => this.handleMessage(JSON.parse(data.toString())));

    this.ws.on("close", (code, reason) => {
      this.ready = false;
      logger.warn({ code, reason: reason.toString() }, "GodLink voice gateway closed");
      this.emit("close", code);
    });

    this.ws.on("error", (err) => {
      logger.error({ err }, "GodLink voice gateway error");
      this.emit("error", err);
    });
  }

  private send(op: number, d: unknown): void {
    this.ws?.send(JSON.stringify({ op, d }));
  }

  private handleMessage(msg: { op: number; d: Record<string, unknown> }): void {
    switch (msg.op) {
      case VOICE_OP.HELLO: {
        const interval = Number(msg.d["heartbeat_interval"]);
        this.heartbeatInterval = setInterval(() => this.send(VOICE_OP.HEARTBEAT, Date.now()), interval);
        break;
      }
      case VOICE_OP.READY: {
        this.ssrc = Number(msg.d["ssrc"]);
        this.ip = String(msg.d["ip"]);
        this.port = Number(msg.d["port"]);
        const modes = msg.d["modes"] as string[];
        this.encryptionMode = PREFERRED_MODES.find((m) => modes.includes(m)) ?? modes[0] ?? null;
        void this.discoverIpAndSelectProtocol();
        break;
      }
      case VOICE_OP.SESSION_DESCRIPTION: {
        const key = msg.d["secret_key"] as number[];
        this.secretKey = new Uint8Array(key);
        this.ready = true;
        this.emit("ready");
        break;
      }
      case VOICE_OP.RESUMED: {
        this.ready = true;
        this.emit("ready");
        break;
      }
      default:
        break;
    }
  }

  private async discoverIpAndSelectProtocol(): Promise<void> {
    this.udp = dgram.createSocket("udp4");

    const discoveryPacket = Buffer.alloc(74);
    discoveryPacket.writeUInt16BE(1, 0);
    discoveryPacket.writeUInt16BE(70, 2);
    discoveryPacket.writeUInt32BE(this.ssrc, 4);

    this.udp.once("message", (msg) => {
      const address = msg.subarray(8, msg.indexOf(0, 8)).toString("utf8");
      const port = msg.readUInt16BE(msg.length - 2);

      this.send(VOICE_OP.SELECT_PROTOCOL, {
        protocol: "udp",
        data: {
          address,
          port,
          mode: this.encryptionMode,
        },
      });
    });

    this.udp.send(discoveryPacket, this.port, this.ip);
  }

  /**
   * Encrypts and sends a single 20ms Opus frame as an RTP packet.
   */
  sendOpusFrame(opusFrame: Buffer): void {
    if (!this.udp || !this.secretKey || !this.encryptionMode) {
      return;
    }

    const header = Buffer.alloc(12);
    header[0] = 0x80;
    header[1] = 0x78;
    header.writeUInt16BE(this.sequence, 2);
    header.writeUInt32BE(this.timestamp, 4);
    header.writeUInt32BE(this.ssrc, 8);

    let encrypted: Buffer;
    let suffix = Buffer.alloc(0);

    if (this.encryptionMode === "aead_xchacha20_poly1305_rtpsize") {
      const nonceBuf = Buffer.alloc(24);
      nonceBuf.writeUInt32BE(this.nonce, 0);
      const box = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(
        opusFrame,
        header,
        null,
        nonceBuf.subarray(0, 24),
        this.secretKey,
      );
      encrypted = Buffer.from(box);
      suffix = Buffer.alloc(4);
      suffix.writeUInt32BE(this.nonce, 0);
    } else {
      const nonceBuf = Buffer.alloc(24);
      nonceBuf.writeUInt32BE(this.nonce, 0);
      const box = sodium.crypto_secretbox_easy(opusFrame, nonceBuf, this.secretKey);
      encrypted = Buffer.from(box);
      if (this.encryptionMode === "xsalsa20_poly1305_lite") {
        suffix = Buffer.alloc(4);
        suffix.writeUInt32BE(this.nonce, 0);
      }
    }

    this.nonce = (this.nonce + 1) >>> 0;
    const packet = Buffer.concat([header, encrypted, suffix]);
    this.udp.send(packet, this.port, this.ip);

    this.sequence = (this.sequence + 1) & 0xffff;
    this.timestamp = (this.timestamp + 960) >>> 0;
  }

  setSpeaking(speaking: boolean): void {
    this.send(VOICE_OP.SPEAKING, { speaking: speaking ? 1 : 0, delay: 0, ssrc: this.ssrc });
  }

  destroy(): void {
    if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
    this.udp?.close();
    this.ws?.close();
    this.ready = false;
  }
}
