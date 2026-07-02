import type { Track, TrackInfo } from "./types";

/**
 * GodLink encodes tracks as base64url(JSON) with a leading version byte.
 * This is GodLink's own wire format (not byte-compatible with Lavalink's Java
 * DataOutput serialization) but round-trips correctly for any client that
 * only ever hands the encoded string back to this same GodLink node, which is
 * how every Lavalink client library uses the `encoded` field.
 */
const CODEC_VERSION = 1;

export function encodeTrack(info: TrackInfo): string {
  const payload = JSON.stringify({ v: CODEC_VERSION, info });
  return Buffer.from(payload, "utf8").toString("base64url");
}

export function decodeTrack(encoded: string): TrackInfo {
  let payload: { v: number; info: TrackInfo };

  try {
    const json = Buffer.from(encoded, "base64url").toString("utf8");
    payload = JSON.parse(json);
  } catch {
    throw new Error("Invalid encoded track string");
  }

  if (!payload || typeof payload !== "object" || !payload.info) {
    throw new Error("Invalid encoded track payload");
  }

  return payload.info;
}

export function toTrackJSON(info: TrackInfo): Track {
  return {
    encoded: encodeTrack(info),
    info,
    pluginInfo: {},
    userData: {},
  };
}
