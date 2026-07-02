import play from "play-dl";
import { toTrackJSON } from "../protocol/trackCodec";
import type { Track, TrackInfo } from "../protocol/types";
import { logger } from "../../lib/logger";

export type LoadResultType =
  | "track"
  | "playlist"
  | "search"
  | "empty"
  | "error";

export interface LoadResult {
  loadType: LoadResultType;
  data: unknown;
}

function ytVideoToInfo(video: {
  id?: string;
  title?: string;
  channel?: { name?: string } | null;
  durationInSec?: number;
  live?: boolean;
  url?: string;
  thumbnails?: { url: string }[];
}): TrackInfo {
  return {
    identifier: video.id ?? "unknown",
    isSeekable: !video.live,
    author: video.channel?.name ?? "Unknown artist",
    length: video.live ? 0 : (video.durationInSec ?? 0) * 1000,
    isStream: Boolean(video.live),
    position: 0,
    title: video.title ?? "Unknown title",
    uri: video.url ?? null,
    artworkUrl: video.thumbnails?.[video.thumbnails.length - 1]?.url ?? null,
    isrc: null,
    sourceName: "youtube",
  };
}

function soundcloudTrackToInfo(track: {
  id?: number | string;
  name?: string;
  publisher?: { artist?: string } | null;
  user?: { name?: string } | null;
  durationInSec?: number;
  url?: string;
  thumbnail?: string;
}): TrackInfo {
  return {
    identifier: String(track.id ?? "unknown"),
    isSeekable: true,
    author: track.publisher?.artist ?? track.user?.name ?? "Unknown artist",
    length: (track.durationInSec ?? 0) * 1000,
    isStream: false,
    position: 0,
    title: track.name ?? "Unknown title",
    uri: track.url ?? null,
    artworkUrl: track.thumbnail ?? null,
    isrc: null,
    sourceName: "soundcloud",
  };
}

async function directUrlToInfo(url: string): Promise<TrackInfo | null> {
  try {
    const parsed = new URL(url);
    if (!/^https?:$/.test(parsed.protocol)) {
      return null;
    }
    const filename = decodeURIComponent(parsed.pathname.split("/").pop() || url);
    return {
      identifier: url,
      isSeekable: true,
      author: "Unknown artist",
      length: 0,
      isStream: true,
      position: 0,
      title: filename || url,
      uri: url,
      artworkUrl: null,
      isrc: null,
      sourceName: "http",
    };
  } catch {
    return null;
  }
}

export async function loadItem(identifier: string): Promise<LoadResult> {
  try {
    if (identifier.startsWith("ytsearch:")) {
      const query = identifier.slice("ytsearch:".length).trim();
      const results = await play.search(query, { source: { youtube: "video" }, limit: 10 });
      if (results.length === 0) {
        return { loadType: "empty", data: {} };
      }
      const tracks: Track[] = results.map((v) => toTrackJSON(ytVideoToInfo(v)));
      return { loadType: "search", data: tracks };
    }

    if (identifier.startsWith("scsearch:")) {
      const query = identifier.slice("scsearch:".length).trim();
      const results = await play.search(query, { source: { soundcloud: "tracks" }, limit: 10 });
      if (results.length === 0) {
        return { loadType: "empty", data: {} };
      }
      const tracks: Track[] = results
        .filter((r): r is Extract<typeof r, { name?: string }> => true)
        .map((v) => toTrackJSON(soundcloudTrackToInfo(v as never)));
      return { loadType: "search", data: tracks };
    }

    const urlType = await play.validate(identifier).catch(() => false as const);

    if (urlType === "yt_video") {
      const info = await play.video_basic_info(identifier);
      const track = toTrackJSON(ytVideoToInfo(info.video_details));
      return { loadType: "track", data: track };
    }

    if (urlType === "yt_playlist") {
      const playlist = await play.playlist_info(identifier, { incomplete: true });
      const videos = await playlist.all_videos();
      const tracks: Track[] = videos.map((v) => toTrackJSON(ytVideoToInfo(v)));
      return {
        loadType: "playlist",
        data: {
          info: { name: playlist.title ?? "Playlist", selectedTrack: -1 },
          pluginInfo: {},
          tracks,
        },
      };
    }

    if (urlType === "so_track") {
      const info = await play.soundcloud(identifier);
      const track = toTrackJSON(soundcloudTrackToInfo(info as never));
      return { loadType: "track", data: track };
    }

    if (urlType === "so_playlist") {
      const playlist = await play.soundcloud(identifier);
      const tracksRaw = (playlist as unknown as { tracks?: unknown[] }).tracks ?? [];
      const tracks: Track[] = tracksRaw.map((v) => toTrackJSON(soundcloudTrackToInfo(v as never)));
      return {
        loadType: "playlist",
        data: {
          info: {
            name: (playlist as unknown as { name?: string }).name ?? "Playlist",
            selectedTrack: -1,
          },
          pluginInfo: {},
          tracks,
        },
      };
    }

    const direct = await directUrlToInfo(identifier);
    if (direct) {
      return { loadType: "track", data: toTrackJSON(direct) };
    }

    return { loadType: "empty", data: {} };
  } catch (err) {
    logger.error({ err, identifier }, "Failed to load item");
    return {
      loadType: "error",
      data: {
        message: err instanceof Error ? err.message : "Unknown error while loading item",
        severity: "common",
        cause: "GodLink source resolver error",
      },
    };
  }
}

export async function resolvePlayableStream(info: TrackInfo): Promise<string> {
  if (info.sourceName === "youtube" && info.uri) {
    const streamInfo = (await play.stream(info.uri, {
      discordPlayerCompatibility: true,
    })) as { url?: string };
    return streamInfo.url ?? info.uri;
  }

  if (info.uri) {
    return info.uri;
  }

  throw new Error(`Track "${info.title}" has no playable URI`);
}
