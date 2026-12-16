# ujarimod-web

First version of the Ujarimod web client: passwordless sign-in (an emailed code or magic link, or Google), choosing a handle and, in the closed beta, entering an invitation code on the first login, a TOTP step for every account with a role (an Organizer sets it up at login), the Friendly queue, playing a game on a board with clocks, draw offers and resignation, player profiles with recent games, the leaderboard, Swiss tournaments (list, detail, register/withdraw, pairings, standings, the player's current tournament game; an admin can create one) the notifications inbox with the optional-email preference, the Ujarimod Ranking table and a player's points breakdown, a finished game's move list with PGN download, a public (signed-out) player card and handle search, and draft rules, privacy and terms pages. Georgian UI. Design notes: Bible `web-client.md`.

Stack: Vite 7, React 19, TypeScript, React Router 7, [chessground](https://github.com/lichess-org/chessground) (GPL-3.0) for every board (`src/lib/Ground.tsx`: `Ground` for the live game with click or drag moves, premoves, a promotion picker (a promotion premove becomes a queen), arrows, last-move and check highlights; `BoardView` for boards to look at, with arrows on a finished game), and [chess.js](https://github.com/jhlywa/chess.js) (BSD-2) to check a move locally before it is sent. The server stays the authority: every move goes to Game through the Gateway, and the board always shows the newest snapshot by `game_version`.

## License

GPL-3.0-or-later, see [LICENSE](LICENSE). The web client is free software: players who load it may get, change and share its source. The backend services are separate programs that talk to it over the Gateway's protocol and are not covered by this license. The piece sets keep their own licenses (`src/assets/pieces/README.md`).

## Run locally

The dev stack (`../ujarimod/dev/compose.yaml`) and the services must be running — at least Identity (:8082), Gateway (:8080, default `identity` auth mode), Game, Matchmaking, Rating, Projections and Notifications, which sends the login code (Mailpit http://127.0.0.1:8025; or run Identity with `UJR_IDENTITY_DEV_LOG_VERIFY_TOKENS=true` and read the code from its log). With `UJR_IDENTITY_INVITE_ONLY=true` a first login needs a code from `identity invite create`.

```bash
npm ci
npm run dev        # http://localhost:5173
```

The dev server proxies `/v1` to Identity, and `/ws` and `/public` (signed-out reads) to the Gateway, so the page, the API and the socket share one origin and the refresh cookie (path `/v1/session`, HttpOnly, SameSite=Strict) works. Run Identity with `UJR_IDENTITY_COOKIE_SECURE=false` on plain http. Other targets: `UJR_WEB_IDENTITY_URL`, `UJR_WEB_GATEWAY_URL`.

**Playing alone:** `node scripts/sparring-bot.mjs --pool 3+2 [--casual] [--games 3] [--invite <code>]` creates a bot account (it reads its login code from Mailpit), joins that queue and plays random legal moves, preferring captures and checks. `--tournament <id>` registers the bot for that tournament instead and plays every game it is assigned until the tournament ends.

**Trying tournaments:** grant a test account the admin role (`identity role grant <email> admin <reason>`, see the Identity README); it then sees a create form in the admin panel under Tournaments (category Open 100 / Masters / Grand Slam, never Challenger, which only an Organizer creates on `/organizer`, OPEN-T06 decided 2026-12-15; a series id such as `kalanda`, whose next edition replaces the previous one's points). Tournament refuses a start sooner than `UJR_TOURNAMENT_MIN_LEAD_TIME` (20 minutes by default) and closes registration 15 minutes before it.

```bash
npm test           # unit tests (vitest)
npm run build      # typecheck + production bundle in dist/
```

**Admin smoke test** (Playwright, `e2e/admin.smoke.ts`): signs an admin in with TOTP in a real browser and walks the admin panel — users (search, suspend/restore, admin role, TOTP enroll/reset, own-card lock), invitations (create, the code shown once, revoke, audited), audit filters and CSV, Organizer verifications, suspending Organizer status from the user card (with a stale-dialog refusal, and locked on an admin-Organizer's own card), Fair Play (decision, sanction revoke/restore, a version conflict, revision), tournaments (no Challenger for admins; on the panel's tournament page `/admin/tournaments/:id`: live removal from a participant row, undo disqualification, result correction with the badge and original result, hold/resume and a version conflict; the public page's link there; cancel from the list), incidents (pause/resume, two-step Friendly cancel) and an account closure rendered as a deleted player. It needs the isolated end-to-end stack from the Bible, never the dev stack (it makes accounts and grants admin roles):

```bash
UJR_PLATFORM_DIR=<folder with the service repos> ../ujarimod/dev/e2e/stack.sh up   # web :8188, Mailpit :8126, admin TOTP on
npm run smoke      # starts its own Vite on :5180 against the stack; about a minute
../ujarimod/dev/e2e/stack.sh down
```

It uses the installed Google Chrome (`UJR_SMOKE_BROWSER=chromium` after `npx playwright install chromium` for Playwright's own), headless unless `UJR_SMOKE_HEADED=1`. Other knobs: `UJR_SMOKE_PORT` (5180), `UJR_SMOKE_STACK` (http://localhost:8188), `UJR_SMOKE_MAILPIT` (http://127.0.0.1:8126), `UJR_SMOKE_PROJECT` (compose project `ujarimod-e2e`, whose Identity container runs the operator CLI), `UJR_ENGINE` (podman). The tests run in order and share one signed-in page, so run the whole file. A failure leaves a screenshot and a trace under `test-results/` (`npx playwright show-trace <trace.zip>`).

CI (`.github/workflows/ci.yml`) runs `npm ci`, the typecheck, the tests and the build on every push and pull request to `main`.

## How it talks to the backend

| Concern | How |
|---|---|
| Login | `/login`: email → `POST /v1/login/email` → 6-digit code → `POST /v1/login/code`; the email's magic link opens `/login/link#token=…`. Google is a full-page visit to `/v1/login/google/start` (button shown only when `GET /v1/login/options` says so); Identity sends the browser back to `/login/done` (cookie set), `/login/signup#ticket=…` or `/login#error=…`. A first login continues on `/login/signup` (handle, optional display name, invitation code in the beta), an account with a role on `/login/totp`, and an Organizer without TOTP on `/login/totp/setup` (manual key and otpauth link, no QR yet, then a first code). Tickets travel in router state or the fragment and are wiped from the address bar |
| Session | Access token in memory only, renewed through `POST /v1/session/refresh` a minute before expiry; a reload signs back in from the cookie. A socket closed with `session revoked` (logout elsewhere, suspension) ends in the login page once refresh fails |
| Socket | One WebSocket per tab (`ujr.client.v1`); requests matched by `request_id`; reconnect with jittered backoff, then re-authenticate and re-subscribe |
| Commands | Envelope (`command_id`, `issued_at`, `expires_at`) created once; on a lost game reply the client asks `command.status` before anything else. Tournament and notification commands have no `command.status`: a lost reply (`UNKNOWN`, socket gone, `RECOVERY_REQUIRED`) resends the same envelope unchanged and the service answers with its stored outcome |
| Requests | At most 6 in flight per socket, the rest wait in the client: the Gateway refuses more than its bound (8) with `OVERLOADED` |
| Game state | Snapshot from `game.subscribe`, then `game.updated`; only a higher `game_version` replaces the shown one; clocks count down locally from the snapshot's receive time |
| Result | After `FINISHED` the outcome, termination and, for a rated game, the rating change (`rating.display_delta` → `display_rating`; provisional from the player's card) come from `player.games` (Projections); the row is re-read for up to 20 s while it or its rating is missing. „კიდევ ერთი“ opens `/play/online` with the game's pool and rated choice in router state, which starts the search once. Analysis and review are their own pages (`/game/:id/analysis`, `/review`); their ← goes back to the game |
| Ranking | `/ranking`: `ranking.get` pages by the opaque `next_cursor`; the player's own line comes from their card's `ranking` row. `/player/:handle#ranking`: `ranking.player` (Rating, at its own clock) lists awards with category, place, status and validity, history on request |
| Finished games | `/game/:id/moves`: `game.record` — Game answers for FINISHED games only (live ones are refused, so no spectating, launch-scope §3.2); the board replays the server's SAN, the end is the server's FEN; PGN export with the seven-tag roster, `TimeControl`, `Termination`, UTC date/time and `%clk` comments |
| Signed out | `/player/:handle`, `/players?q=` and `/ranking` read `GET /public/v1/…` (handles, ratings, games, Ranking points; no display names); move lists and the Ranking breakdown need a sign-in |
| Freshness | A Projections reply older than 60 s per source shows "last updated N minutes ago" (OPEN-V02 proposal); an idle platform also ages, so the text claims no lag it cannot prove |
| Legal | `/rules`, `/privacy`, `/terms` and the footer links carry Georgian DRAFT text marked „პროექტი — დასამტკიცებელია“ until the owner approves the wording |
| Tournaments | `tournament.list` per tab (open, upcoming, running, finished), `tournament.get`, `pairings`, `standings` (half points shown as ½); the page re-reads every 10 s while the tournament can change, because other boards' results are not pushed. `tournament.assignments` (re-read on its push hint) drives the "your game is waiting" banner and tells the board page its colour |
| Inbox | Unread badge from `notification.inbox` and the `notification.changed` hint; a hint never brings back an older count (highest `inbox_sequence` and `read_version` win). Mark read by item or up to the inbox sequence |

## Not yet

English UI, spectating, game history replay, Fair Play reports in the UI, tournament cancel for admins, sound, mobile layout polish, analysis (Browser Analysis).

## Analysis engine

`/game/:id/analysis` runs Stockfish in the browser (Bible: `browser-analysis.md`, ADR-005). The engine is the unmodified Stockfish.js 19.0.2 lite single-threaded build, vendored in `public/engine/stockfish-19.0.2/` with its licence and `SOURCE.txt` (checksums and the exact source). It loads only when a player switches it on, and it needs no COOP/COEP headers.

To upgrade: put the new `.js`/`.wasm` pair in a new versioned folder (never overwrite one that has shipped, so cached copies stay correct), check that its SHA-256 matches the upstream release, update `SOURCE.txt` and `COPYING.txt`, and change `ENGINE_DIR` in `src/pages/Analysis.tsx`.
