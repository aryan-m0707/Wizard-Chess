# Play with Friends

## Local preview

With Node 22.12+ and npm, run `npm ci` in the project root. Keep two terminals open.

1. `npm run rooms` starts local Workers emulation on 127.0.0.1:8787 and creates an ignored .dev.vars signing secret on first use.
2. `npm run build` then `npm run preview -- --host 127.0.0.1 --port 4185` serves [the game](http://127.0.0.1:4185/).

Use two browser profiles or one normal and one private window. In **Play with Friends**, enter a guest name, select a hall, color and clock, then create a room. Share the link or code privately. Both players select **Ready**. Starting replaces the local match. The opponent button opens rename, draw and resignation controls. Rematching requires both players and swaps colors.

## Private Beta (Cloudflare Workers + Static Assets)

The current private beta hosts both the static `dist/` frontend and the SQLite Durable Object room backend on a single free-tier Cloudflare Worker:

- **URL:** `https://wizard-chess-rooms.aryan-wizard-chess.workers.dev`
- **Access restriction:** Gated by the `BETA_CODE` Worker secret via a signed `HttpOnly; Secure; SameSite=Lax` cookie (`wc_beta`, 30-day TTL). Unauthenticated HTML/API/asset/WebSocket requests are blocked (`401`/`403`), and `robots.txt` + `X-Robots-Tag: noindex, nofollow` prevent indexing.
- **Inviting friends:** Share the `#room=<code>` invite link and the private `BETA_CODE` separately. The invite fragment is preserved across the beta gate login and automatically opens **Play with Friends** with the code filled in.
- **Secrets (never commit):**
  - `npx wrangler secret put GUEST_SECRET` — signs anonymous guest seat tokens (rotating invalidates existing seats).
  - `npx wrangler secret put BETA_CODE` — controls private beta access (rotating invalidates existing beta cookies).
- **Local launcher:** `run.bat` prepares `.dev.vars` (`GUEST_SECRET` + local `ORIGINS`), starts `npm run rooms` on `127.0.0.1:8787`, waits until ready, and launches Vite dev (`--force`) on `127.0.0.1:5173` from live source so outdated builds are never loaded.
- **Redeploy after updates:** `npm run build && npx wrangler deploy`

## First hosted release (alternate split Netlify + Worker setup)

These steps publish services. Only run them when ready to release.

1. Create a free Cloudflare Workers project/account and reserve the Netlify site name. Set `ORIGINS` in wrangler.jsonc to the exact HTTPS game origin, with no trailing slash. Separate multiple permitted origins by commas. Remove local origins in production.
2. From the project root run `npx wrangler login`, then `npx wrangler deploy`. The SQLite Durable Object binding and initial migration are in wrangler.jsonc. Until the secret is set, the Worker rejects sessions.
3. Run `npx wrangler secret put GUEST_SECRET` and enter an independently generated random secret of at least 32 bytes, encoded as hex. Keep it only in the Worker secret store. Rotating it invalidates guest credentials. Do not upload .dev.vars.
4. Set Netlify's public build variable `VITE_ROOM_SERVER` to the deployed Worker origin, e.g. `https://wizard-chess-rooms.YOUR-SUBDOMAIN.workers.dev`, without a trailing slash. Set build command `npm run build` and publish directory `dist`. Rebuild after changing the origin. Test the published invitation on two independent profiles.

[SQLite Durable Objects free limits](https://developers.cloudflare.com/durable-objects/platform/pricing/) apply. Monitor requests, CPU, storage and duration. The free plan has hard quotas. [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/) and [Netlify Vite settings](https://docs.netlify.com/build/frameworks/framework-setup-guides/vite/) cover the deployment commands.

## Session and clock rules

A server-signed opaque guest credential in browser storage owns a seat. Names are display text. Clearing storage loses that identity. A new connection for the same seat replaces the old one. The invitation grants access to the open seat. Keep it private. The Worker verifies credentials before forwarding a principal to the room. Future login providers can map verified users to the same principal.

Each room persists move history, position, turn, and clock anchors. The server starts both clocks only after both boards load. Each legal move earns the configured increment. To allow for presentation, charging the next player begins after 0.9 seconds for a move or 4.5 seconds for a capture. Menus, loss of focus and connection failures never pause the server clock. After a disconnect the game retries and restores the last committed position. If disconnected before confirmation, check the recovered position before retrying a move.

Lobbies and completed rounds expire after 30 minutes, loading rooms after 3 minutes, and unlimited games after 24 hours without a move. A timed player can lose on time while offline. The Worker uses WebSocket events, a 20-second heartbeat and deadline alarms. No per-frame messages are sent.

## Recheck

Run `node --test scripts/test-*.mjs`. With both local services running, Python Playwright and Edge installed, run `python scripts/test-room-wire.py` and `python scripts/test-friends.py`. The latter uses isolated test-page instrumentation and writes only temporary views under node_modules. For offline regressions use `python scripts/test-phase5.py` and `python scripts/test-environment-menu.py 4185`.
