---
name: play-dl play-audio requirement
description: play-dl unconditionally requires play-audio at module load, even if its playback features are never used
---

`play-dl`'s `WebmSeeker` module does a top-level `require("play-audio")` that executes as soon as `play-dl` is imported anywhere — this happens regardless of whether you actually use play-dl's local audio playback API.

**Why:** esbuild will fail the bundle build if `play-audio` isn't resolvable, and at runtime `require("play-audio")` throws `MODULE_NOT_FOUND` if it's marked as an esbuild `external` without actually being installed.

**How to apply:** If a project uses `play-dl` for track resolution/search only (not local playback), install `play-audio` as a real dependency anyway so the import succeeds. `play-audio` itself tries `play-opus` first and falls back to `opusscript` for its Opus codec — so as long as `opusscript` is already a dependency, you don't need to install `play-opus` (a native module). Keep `play-opus` in esbuild's `external` array so the bundler doesn't try to resolve it, but do NOT external `play-audio` — it needs to be a real, installed package.
