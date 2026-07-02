import type { Filters } from "../protocol/types";

const EQ_BAND_HZ = [
  25, 40, 63, 100, 160, 250, 400, 630, 1000, 1600, 2500, 4000, 6300, 10000, 16000,
];

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Translates a Lavalink Filters object into an ffmpeg `-af` filter chain.
 * Where ffmpeg has no exact equivalent to a Lavalink DSP filter, we use the
 * closest available ffmpeg filter (documented inline) rather than silently
 * dropping the effect - it will sound similar but is not bit-identical to
 * Lavalink's Java DSP implementation.
 */
export function buildFilterGraph(filters: Filters | undefined): string | null {
  if (!filters) {
    return null;
  }

  const chain: string[] = [];

  if (filters.equalizer && filters.equalizer.length > 0) {
    for (const band of filters.equalizer) {
      const hz = EQ_BAND_HZ[band.band];
      if (hz === undefined) continue;
      const gainDb = clamp(band.gain, -0.25, 1.0) * 12;
      chain.push(`equalizer=f=${hz}:t=o:w=1:g=${gainDb.toFixed(3)}`);
    }
  }

  if (filters.timescale) {
    const speed = clamp(filters.timescale.speed ?? 1.0, 0.25, 4.0);
    const pitch = clamp(filters.timescale.pitch ?? 1.0, 0.25, 4.0);
    const rate = clamp(filters.timescale.rate ?? 1.0, 0.25, 4.0);
    // rubberband gives independent, high-quality tempo/pitch control.
    chain.push(`rubberband=tempo=${(speed * rate).toFixed(3)}:pitch=${pitch.toFixed(3)}`);
  }

  if (filters.tremolo) {
    const freq = clamp(filters.tremolo.frequency ?? 2.0, 0.1, 14);
    const depth = clamp(filters.tremolo.depth ?? 0.5, 0, 1);
    chain.push(`tremolo=f=${freq.toFixed(3)}:d=${depth.toFixed(3)}`);
  }

  if (filters.vibrato) {
    const freq = clamp(filters.vibrato.frequency ?? 2.0, 0.1, 14);
    const depth = clamp(filters.vibrato.depth ?? 0.5, 0, 1);
    chain.push(`vibrato=f=${freq.toFixed(3)}:d=${depth.toFixed(3)}`);
  }

  if (filters.rotation && filters.rotation.rotationHz) {
    // Approximates Lavalink's 8D "rotation" effect using an auto-panner.
    chain.push(`apulsator=hz=${clamp(filters.rotation.rotationHz, 0, 5).toFixed(3)}`);
  }

  if (filters.distortion) {
    // Approximation of Lavalink's waveshaping distortion via a bit-crusher.
    const scale = clamp(filters.distortion.scale ?? 1, 0, 5);
    const bits = clamp(Math.round(16 - scale * 8), 4, 16);
    chain.push(`acrusher=bits=${bits}:mode=log:aa=1`);
  }

  if (filters.channelMix) {
    const m = filters.channelMix;
    const ll = m.leftToLeft ?? 1;
    const lr = m.leftToRight ?? 0;
    const rl = m.rightToLeft ?? 0;
    const rr = m.rightToRight ?? 1;
    chain.push(`pan=stereo|c0=${ll}*c0+${rl}*c1|c1=${lr}*c0+${rr}*c1`);
  }

  if (filters.lowPass && filters.lowPass.smoothing) {
    const smoothing = clamp(filters.lowPass.smoothing, 1, 100);
    const cutoffHz = clamp(22000 / smoothing, 200, 20000);
    chain.push(`lowpass=f=${cutoffHz.toFixed(0)}`);
  }

  if (filters.karaoke) {
    const level = clamp(filters.karaoke.level ?? 1.0, 0, 1);
    // Mid-side vocal reduction approximation (no exact ffmpeg karaoke filter).
    chain.push(`stereotools=mlev=1:slev=1:mode=ms>lr:mpan=${(1 - level).toFixed(3)}`);
  }

  const volume = filters.volume ?? 1.0;
  if (volume !== 1.0) {
    chain.push(`volume=${clamp(volume, 0, 5).toFixed(3)}`);
  }

  return chain.length > 0 ? chain.join(",") : null;
}
