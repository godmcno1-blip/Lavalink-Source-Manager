---
name: Stale process holds port after workflow restart
description: A workflow restart can leave an orphaned node process bound to the port, causing EADDRINUSE on the next run
---

When a Node server's `dev` script does `build && start` (spawning a fresh `node dist/*.mjs` process each run), restarting the workflow doesn't always terminate the previous run's child `node` process — it can be left running in the background, still bound to the port.

**Why:** The workflow's restart signal reaches the top-level `pnpm` process, but nested `sh -c` / grandchild `node` processes can outlive it if they aren't part of the same process group cleanup, leading to `EADDRINUSE: address already in use` on the next restart even though the workflow itself reports success.

**How to apply:** If a restarted workflow immediately fails with `EADDRINUSE` right after a previously-successful startup (e.g. DB connected, schema migrated, then crash on `listen`), check `ps aux | grep <entrypoint>` for a lingering process from the prior run and `kill -9` it before restarting again.
