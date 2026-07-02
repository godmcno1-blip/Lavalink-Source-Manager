---
name: GodLink external MySQL persistence
description: GodLink (Lavalink v4-compatible Node server) uses an external MySQL database, not Replit's built-in Postgres
---

GodLink persists sessions, players, and stats history to an **external MySQL server** (credentials in `DB_HOST`/`DB_PORT`/`DB_NAME`/`DB_USER`/`DB_PASSWORD` secrets), connected via `mysql2`.

**Why:** The user explicitly refused converting to Postgres when offered Replit's built-in database, insisting on keeping their existing external MySQL host.

**How to apply:** Any future schema or persistence work on GodLink must stay MySQL-compatible (MySQL SQL dialect, `mysql2` driver) — do not suggest or default to Replit's Postgres integration for this project. When entering DB credentials with special characters (passwords with `+`, `^`, etc.), verify exact characters via a JDBC connection string if available (it percent-encodes special chars unambiguously) rather than trusting a screenshot's rendered font, which can confuse similar-looking characters (0/O, l/I/1, S/5, Z/2, */^).
