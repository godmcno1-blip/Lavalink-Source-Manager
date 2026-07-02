export interface TrackInfo {
  identifier: string;
  isSeekable: boolean;
  author: string;
  length: number;
  isStream: boolean;
  position: number;
  title: string;
  uri: string | null;
  artworkUrl: string | null;
  isrc: string | null;
  sourceName: string;
}

export interface Track {
  encoded: string;
  info: TrackInfo;
  pluginInfo: Record<string, never>;
  userData: Record<string, never>;
}

export interface EqualizerBand {
  band: number;
  gain: number;
}

export interface KaraokeFilter {
  level?: number;
  monoLevel?: number;
  filterBand?: number;
  filterWidth?: number;
}

export interface TimescaleFilter {
  speed?: number;
  pitch?: number;
  rate?: number;
}

export interface TremoloFilter {
  frequency?: number;
  depth?: number;
}

export interface VibratoFilter {
  frequency?: number;
  depth?: number;
}

export interface RotationFilter {
  rotationHz?: number;
}

export interface DistortionFilter {
  sinOffset?: number;
  sinScale?: number;
  cosOffset?: number;
  cosScale?: number;
  tanOffset?: number;
  tanScale?: number;
  offset?: number;
  scale?: number;
}

export interface ChannelMixFilter {
  leftToLeft?: number;
  leftToRight?: number;
  rightToLeft?: number;
  rightToRight?: number;
}

export interface LowPassFilter {
  smoothing?: number;
}

export interface Filters {
  volume?: number;
  equalizer?: EqualizerBand[];
  karaoke?: KaraokeFilter | null;
  timescale?: TimescaleFilter | null;
  tremolo?: TremoloFilter | null;
  vibrato?: VibratoFilter | null;
  rotation?: RotationFilter | null;
  distortion?: DistortionFilter | null;
  channelMix?: ChannelMixFilter | null;
  lowPass?: LowPassFilter | null;
  pluginFilters?: Record<string, unknown>;
}

export interface VoiceState {
  token: string;
  endpoint: string;
  sessionId: string;
}

export interface PlayerState {
  time: number;
  position: number;
  connected: boolean;
  ping: number;
}

export interface PlayerJSON {
  guildId: string;
  track: Track | null;
  volume: number;
  paused: boolean;
  state: PlayerState;
  voice: VoiceState;
  filters: Filters;
}

export type TrackEndReason =
  | "finished"
  | "loadFailed"
  | "stopped"
  | "replaced"
  | "cleanup";

export interface Exception {
  message: string | null;
  severity: "common" | "suspicious" | "fault";
  cause: string;
}
