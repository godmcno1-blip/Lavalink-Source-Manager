# GodLink

GodLink is a standalone, production-grade Node.js audio node server that speaks the Lavalink v4 REST/WebSocket protocol, so it works as a drop-in backend for any existing Lavalink v4 client library on Discord bots. It is a from-scratch implementation (not a port of Lavalink's Java/Kotlin source) that connects directly to Discord's Voice Gateway, resolves and streams audio (YouTube/SoundCloud/HTTP), and applies audio filters via ffmpeg — all without a dashboard, without Java, and without a reverse proxy in front of it.

Branding: "GodLink by JoydeepMCPE — Powered by JoydeepMCPE" (shown in the startup banner and `/v4/info`).

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run GodLink (binds to `PORT`, defaults to workflow-assigned port)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- Required secrets: `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` (external MySQL — NOT the Replit Postgres DB), `GODLINK_PASSWORD` (the `Authorization` header value Lavalink clients must send), `SESSION_SECRET`

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- Server: Express 5 + raw `ws` WebSocket server (mounted at `/v4/websocket` via manual HTTP upgrade handling, since Lavalink's protocol requires headers Express alone can't intercept)
- DB: **external MySQL** via `mysql2` (user explicitly requires MySQL, not the Replit-managed Postgres database)
- Audio: `play-dl` (source resolution), `ffmpeg` (decode/filter graph, preinstalled system-wide), `opusscript` (Opus encode), `libsodium-wrappers` (Discord voice RTP encryption)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/api-server/src/godlink/` — all GodLink logic
  - `config.ts` — env var loading/validation
  - `db/` — MySQL pool, migrations, repository (sessions, players, stats history, settings)
  - `protocol/` — Lavalink v4 wire types + track encode/decode codec
  - `sources/resolver.ts` — track search/resolution (youtube/soundcloud/http)
  - `audio/` — Discord Voice Gateway client, ffmpeg-based filter graph, Opus frame source
  - `players/` — `GuildPlayer` (per-guild playback state machine) and `playerManager` (session→player registry)
  - `ws/sessionManager.ts` — WS upgrade auth, session resume, dispatch
  - `rest/routes.ts` — full Lavalink v4 REST surface
- `artifacts/api-server/src/app.ts` / `index.ts` — Express app wiring + HTTP server + WS upgrade + stats broadcast loop

## Architecture decisions

- Built from scratch to speak the Lavalink v4 protocol rather than porting Lavalink's Java source — chosen so the whole stack stays pure Node/TypeScript with no JVM dependency.
- Track encoding uses a custom base64url JSON codec, not Java-binary-compatible with real Lavalink `encoded` tracks — round-trips correctly within GodLink but won't decode tracks encoded by real Lavalink instances (documented in `protocol/trackCodec.ts`).
- Routeplanner endpoints intentionally return `501/500 not implemented` rather than faking success, since there's no IP-rotation infrastructure behind this server — honesty over silent fallback.
- Filter approximations (karaoke/distortion/rotation) are implemented via ffmpeg's available `-af` graph and documented as approximations, not bit-exact Lavaplayer equivalents.
- Repurposed the existing `api-server` artifact (kind `api`) as GodLink itself, mounted at `/` (previewPath and route both changed from `/api` to `/`) instead of creating a separate artifact, since no dashboard/UI is needed.

## Product

- Full Lavalink v4 REST surface: `/version`, `/v4/info`, `/v4/stats`, `/v4/loadtracks`, `/v4/decodetrack(s)`, player CRUD, session `PATCH`.
- Full WS session protocol: resume support, `playerUpdate`/`stats`/`event` dispatches (`TrackStartEvent`, `TrackEndEvent`, `TrackExceptionEvent`, `TrackStuckEvent`, `WebSocketClosedEvent`).
- Real Discord Voice Gateway v4 connection per guild player (IDENTIFY → SELECT_PROTOCOL → UDP IP discovery → SESSION_DESCRIPTION → RTP encrypted audio).
- Player controls: play/pause/seek/volume/filters, all persisted to MySQL so state survives restarts.

## User preferences

- MySQL only for persistence — user explicitly refused switching to Postgres, even though Replit's built-in DB is Postgres. Use the external MySQL server via `mysql2`.
- No dashboard/web panel, no reverse proxy, no Java — pure Node.js implementation.
- No placeholders/stubs for "core" functionality; unimplemented features (e.g. routeplanner) must fail explicitly rather than fake success.

## Gotchas

- `play-dl`'s bundled `play-audio` dependency unconditionally `require()`s `play-opus` at module load time even though GodLink never uses play-dl's local playback feature — `play-audio` must be installed as a real dependency (it falls back to `opusscript`, already a dependency, when `play-opus` isn't present) and `play-opus` itself must stay in esbuild's `external` list so the build doesn't fail trying to bundle a module that's never actually needed at runtime.
- After changing `index.ts`/server code, verify no orphaned `node dist/index.mjs` process is still holding the port before restarting the workflow — `pnpm run dev` rebuilds then restarts but a previous run's `node` process can outlive the workflow restart and cause `EADDRINUSE`; kill it manually (`ps aux | grep index.mjs`) if that happens.
- Discord Voice Gateway (raw v4 protocol), UDP IP discovery, and RTP encryption are implemented directly (no discord.js voice library) — see `audio/voiceGateway.ts`.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
