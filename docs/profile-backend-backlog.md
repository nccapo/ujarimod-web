# Player profile: backend backlog

The web profile (`/player/:handle`, `src/pages/profile/`) was rebuilt on
2026-12-13 to the layout of a large chess site's member page: header card,
sticky tabs, and the Overview, Games, Stats and Awards tabs. It shows only
data the backend serves today. Each section below is a function the page
needs but the backend does not have yet. Every entry names:

- the owning service;
- a proposed contract (a draft: proto changes go through the proto registry first);
- where the data comes from;
- the slot in the UI that is waiting for it;
- a priority.

**Priorities**

- **P1** fixes something on the page that is approximate today.
- **P2** adds a block the reference page has and ours leaves out.
- **P3** is a new product area.

**Read before planning a backfill.** The game stream keeps events for 168h
(`UJR_GAME_STREAM_MAX_AGE`, `ujarimod-game/internal/config/config.go:26`).
A new Projections column can only be rebuilt from the last ~7 days of
events. Older rows must come from the owning service's tables
(`rating.calculations`, `game.*`) through a one-off backfill job, or stay
empty (OPEN-V03 / OPEN-P02).

## Contents

| # | Function | Owner | Priority |
|---|---|---|---|
| 1 | Rating history query | Rating | P1 |
| 2 | Rating change and opponent rating on each game | Projections | P1 |
| 3 | Final position on each game | Projections | P1 |
| 4 | Filters on `player.games` (pool, result, colour, origin) | Projections | P1 |
| 5 | Record per pool and per colour | Projections | P1 |
| 6 | Peak rating per pool | Rating | P2 |
| 7 | Pool rank and percentile | Projections | P2 |
| 8 | Public Ranking standing and awards | Gateway, Rating | P2 |
| 9 | A player's tournament history | Tournament | P2 |
| 10 | Head-to-head record | Projections | P2 |
| 11 | Presence and ongoing game | Gateway, Game | P2 |
| 12 | Public "joined" date | Identity | P2 |
| 13 | Avatar upload | Identity | P2 |
| 14 | Country / flag | Identity | P2 |
| 15 | Bio / status line | Identity | P3 |
| 16 | Profile edit endpoint | Identity | P2 |
| 17 | Direct challenge | Matchmaking | P2 |
| 18 | Friends / follow | new Social | P3 |
| 19 | Messages | new Social | P3 |
| 20 | Report a profile without a game | Fair Play | P3 |
| 21 | Accuracy and game review | new Analysis | P3 |
| 22 | Opening (ECO) per game | Game or Projections | P3 |
| 23 | Achievements | new | P3 |
| 24 | Puzzles, daily streak, Daily pool | new | P3 |
| 25 | Profile views | Projections | P3 |


## Status: #1–#10 built (2026-12-13)

Built on the `profile-backend` branch of proto-registry, Rating,
Projections, Tournament and Gateway (one pull request each). Where the
as-built contract differs from the proposal below, **the table wins**.

| # | As built |
|---|---|
| 1 | Socket `rating.history { player_id, rating_pool, since?, limit≤500, bucket? }`; `GET /public/v1/players/{handle}/ratings/{pool}/history?since=&limit=&bucket=day`. Reply `{ points: [{ at, rating, deviation, display_rating, status, game_id, games }], has_more }`, oldest first; `limit` keeps the newest points. `bucket=DAY` keeps the last game of each Asia/Tbilisi day. `games` is the player's count of rated games in the pool after that point. HTTP `since` takes a date (Tbilisi midnight) or RFC 3339. |
| 2 | `GameSummary.rating` and `opponent_rating`, each `{ display_rating, display_delta }` (fields 13, 14), unset for casual games. Older games: run `rating rating-republish` once (it replays every calculation as `rating.updated` with `republished=true`; Projections stores them). |
| 3 | `GameSummary.final_fen` (field 15). Only games finished after the Projections deploy (and the 168h stream window) have it; **older games stay empty**: keep the `game.record` fallback in `BoardThumb` for an empty `final_fen`. A backfill needs a Game decision (see below). |
| 4 | `player.games` and `/public/v1/players/{handle}/games` take `rating_pool`, `outcome` (WIN/DRAW/LOSS), `color` (WHITE/BLACK), `origin_type` (FRIENDLY/TOURNAMENT), `rated` (bool), `tournament_id`, `opponent_id`, and reply `total`. Pool = time control category; casual games have one too. |
| 5 | Card `records: [{ pool, color, games, wins, draws, losses }]`: pool UNSPECIFIED = all games, color UNSPECIFIED = both; only cells with games. Streaks, average ply and terminations are not built. |
| 6 | `Rating.peak_display_rating` and `peak_at` (the first game that reached the peak), on the card's ratings too. |
| 7 | Card `pool_ranks: [{ pool, rank, ranked_players, percentile }]`, only for ESTABLISHED ratings. `percentile` = share of established players at or below, one decimal (100 for the top). |
| 8 | `GET /public/v1/players/{handle}/ranking?include_history=true`, the same body as `ranking.player`. |
| 9 | Socket `tournament.player-history { player_id, limit≤50, cursor }`; `GET /public/v1/players/{handle}/tournaments?cursor=&limit=`. Reply `{ tournaments: [{ tournament_id, name, category, status, time_control, rounds, starts_at, completed_at, entry_status, after_round, final, place, place_to, points_half, games_played, players }], next_cursor }`, newest start first. Withdrawn, disqualified and cancelled entries are included; `place` is 0 until a round closes. |
| 10 | Socket `player.head-to-head { player_id, opponent_id }` → `{ record, by_pool, last_game_at }`. Socket only: the card is about the viewer. |

A block between the viewer and the player (Q31/Q40) hides the player on the
socket: history and tournaments answer empty and head-to-head a zero record,
as for a player who never played.

Built on the `profile-backend` branches; merge order and rollout:
proto-registry first (the service CIs check out its default branch), then
Rating (migration 0004), Projections (migration 0003), one run of
`rating rating-republish`, Tournament, and the Gateway last.

### Web integration (done, 2026-12-13)

The profile uses every read above, through `Reader` (`src/lib/reads.ts`):
the socket when signed in, the public routes when signed out.

| # | Where it shows |
|---|---|
| 1 | Overview rating cards: one point per Tbilisi day. Stats tab chart: 30 days, 90 days, 1 year or everything, with an axis, dates and a hover tooltip; the Stats overview draws all three pools. |
| 2 | Each game row: "name (rating before the game)". Rating cards and the Stats header: the newest game's change. Games tab footer: rating after the game and its change. |
| 3 | Games tab board thumbnails. An empty `final_fen` still falls back to `game.record`, signed in only. |
| 4 | Games tab filters: pool, result, colour and type (rated, casual, tournament), plus `?opponent=`. They live in the URL, and the count is `total`. |
| 5 | Stats tab: the results for all games, White and Black. |
| 6 | Overview "best rating" badge; Stats ranks row "highest". |
| 7 | Stats ranks row: rank and percentile ("—" until the rating is ESTABLISHED). |
| 8 | Awards tab, signed out too. |
| 9 | Overview "Tournaments", and the Awards tab's full tournament history with paging. |
| 10 | Overview "Your games": the exact record, by pool, and a link to the Games tab filtered to those games. |

**Older Gateways.** A Gateway older than these PRs answers `UNKNOWN_TYPE`
on the socket and 404 on the public routes. The page detects this with
`unsupported()` and falls back to what it did before:

- the results trend in place of the rating chart;
- head-to-head counted from the viewer's last 100 games;
- Ranking awards in place of the tournament history;
- filters and results counted from the loaded games, with the count saying so.

So the web can ship before or after the backend rollout.

### Not done yet (follow-ups from the 2026-12-13 session)

**Waiting for an owner decision**

- **#11 presence and ongoing game:** OPEN-I02/V04, and spectating is
  deferred (P04), so `game_id` of a live game cannot be shown yet.
- **#12 joined date, #14 country, #15 bio, #16 profile edit:** the OPEN-I02
  public allowlist is "handle, ratings, games, title badge"; each new public
  field needs the owner to extend it (Identity owns the data).
- **#13 avatar:** needs object storage and a moderation decision.
- **#17 direct challenge:** OPEN-M03 is explicitly deferred ("the Gateway
  accepts no such command").
- **#20 Fair Play status on the profile:** what Fair Play may make public is
  undecided.
- **#18, #19, #21–#25:** new services or P3 product areas; not started.
- **`final_fen` for games older than the Projections deploy:**
  `game.record` answers only `caller_service = gateway` with a PLAYER actor.
  Either Game lets Projections read it (and the NATS user of Projections may
  request `ujr.query.game.record.v1`), or Game gets a republish command for
  its finished games, like `rating rating-republish`. Until then the web keeps
  the `game.record` fallback for an empty `final_fen`.

**Left to do, no decision needed**

- The Bible (`ujarimod/docs`, Georgian and `docs/en`) does not describe the
  new queries and fields yet: `rating-ranking.md` (history, peak, republish),
  `read-projections.md` (game ratings, final position, filters, records,
  pool ranks, head to head), `gateway-client.md` (the new socket types and
  public routes) and Tournament's player history.
- #5's optional extras (streaks, average ply, wins by termination) are not
  built.

**Found on the way, not caused by this work**

- The dev database `ujr_tournament_test` is broken: `schema_migrations` says
  version 6 but `tournament.organizer_blocks` (0005) is missing. The tests
  ran on a new `ujr_tournament_profile_test`.
- Integration tests that fake a service on the shared dev NATS race the real
  services when those run locally (e.g. Tournament's
  `TestHoldResumeAndCancelOnHold` fails because the real Game answers). Run
  them against a separate `nats-server -js` or stop the services first.
- `golangci-lint run --build-tags=integration` reports two old findings:
  De Morgan in Tournament's `challenger_integration_test.go:100`, and an
  unchecked `resp.Body.Close` in the Gateway's
  `readmodels_integration_test.go:132`. `make lint` is clean.

---

## 1. Rating history query: P1

- **Owner:** Rating.
- **Contract:** `rating.history` (Gateway socket type and `GET /public/v1/players/{handle}/ratings/{pool}/history`).
  - Request: `{ player_id, pool, since?, limit≤500 }`.
  - Reply: `{ points: [{ at, rating, rd, display_rating, game_id }] }`, oldest first.
- **Data:** already stored.
  - `rating.calculations` has `after_rating` and `after_rd` per game, with an index on `(player_id, pool, created_at DESC)`.
  - Join `rating.inputs` to get `game_id`.
  - No backfill is needed.
- **UI waiting for it:**
  - **Overview rating cards:** the 56px line chart. Today they show "N games · status" over a flat bar (`RatingCard` in `parts.tsx`).
  - **Stats tab:** the 214px chart, which today plots a running results score (`trend()` in `lib/profile.ts`). The ranks row also gains "Highest" and "Lowest".
- **Notes:** a day-bucketed variant (`bucket=day`) keeps the reply small for active players.

## 2. Rating change and opponent rating on each game: P1

- **Owner:** Projections (with a proto change to `GameSummary`).
- **Contract:** add to `ujr.projections.v1.GameSummary`:
  - `int32 rating_after = 13;`
  - `int32 rating_delta = 14;`
  - `int32 opponent_rating = 15;`
  - `int32 opponent_rating_delta = 16;`

  Unrated games leave them unset.
- **Data:**
  - `RatingUpdated.display_delta` and `rating` are already published once per player per game (`rating.proto:79`), and Projections drops them today.
  - Consume them and update the game row by `game_id`.
  - Backfill rows older than 7 days from `rating.calculations` (`before_rating`, `after_rating`, `opponent_rating`).
- **UI waiting for it:**
  - **Game tables:** "name (rating)" next to each player. The reference shows it and ours shows the name only.
  - **Overview rating cards and Stats header:** the red or green delta with an arrow.
  - **Games tab:** a "rating change" item in each row's footer.

## 3. Final position on each game: P1

- **Owner:** Projections.
- **Contract:** `GameSummary.final_fen = 17` (string).
- **Data:** `GameFinished.final_snapshot.fen` (`game/v1/events.proto:102`), which Projections drops today. Backfill older games from `game.record`.
- **UI waiting for it:** Games tab board thumbnails.
  - Today `BoardThumb` calls `game.record` once per visible row: two at a time, signed-in only, finished games only.
  - With the field the boards cost nothing and also show to signed-out visitors.

## 4. Filters on `player.games`: P1

- **Owner:** Projections (and the matching Gateway route).
- **Contract:** add optional filters to `player.games` and `/public/v1/players/{handle}/games`:
  - `pool` (BULLET/BLITZ/RAPID)
  - `outcome` (WIN/DRAW/LOSS)
  - `color`
  - `origin_type`
  - `rated`
  - `tournament_id`

  Also return `total` for the filter.
- **Data:** columns already on the Projections game table. Add a composite index `(player_id, pool, finished_at DESC)`.
- **UI waiting for it:** the Games tab pool sub-tabs and the result dropdown.
  - Today they filter on the client over the pages loaded so far, and the count reads "N games loaded".
  - With server filters, paging inside a filter is exact.

## 5. Record per pool and per colour: P1

- **Owner:** Projections.
- **Contract:** add `repeated PoolRecord records` to the `player.get` card.
  - `PoolRecord { pool, color (UNSPECIFIED = all), games, wins, draws, losses }`.
  - Optionally add `longest_win_streak`, `current_streak`, `avg_ply`, `wins_by_termination map<Termination,int32>`.
- **Data:** a counter row updated by the same consumer that writes the game row. Backfill by aggregating the game table; this does not need the stream.
- **UI waiting for it:** the Stats tab.
  - The win/draw/loss tabs (All / White / Black) and "Advanced stats" today count from up to the last 200 games, with the caption "based on the last N games".
  - Only "overall, all colours" is exact today (`card.record`).

## 6. Peak rating per pool: P2

- **Owner:** Rating.
- **Contract:** add `peak_display_rating` and `peak_at` to `ujr.rating.v1.Rating`.
- **Data:** `max(after_rating)` from `rating.calculations`, kept up to date on apply.
- **UI waiting for it:**
  - **Stats tab ranks row:** "Highest rating (date)".
  - **Overview badges:** a "Best Blitz: 1720" item.

## 7. Pool rank and percentile: P2

- **Owner:** Projections.
- **Contract:** add to each rating on the card: `pool_rank` and `percentile` (0–100, with one decimal).
- **Data:** the leaderboard table already ranks by display rating (`LeaderboardRow.rank`, ties share a rank). Percentile = rank / established players in the pool.
- **UI waiting for it:** the Stats tab ranks row, "Global rank #N" and "Percentile N%". The reference shows both, and ours shows status and RD instead.

## 8. Public Ranking standing and awards: P2

- **Owner:** Gateway (route) and Rating (`ranking.player` already exists).
- **Contract:** `GET /public/v1/players/{handle}/ranking?include_history=true`, the same body as the socket's `ranking.player`.
- **Data:** already served on the socket, signed in only.
- **UI waiting for it:** the Awards tab for signed-out visitors and crawlers.
  - Today signed-out visitors see the card's Ranking row and a login prompt in place of the award grid.
  - The Overview "Tournaments" block is in the same position (signed-in only).

## 9. A player's tournament history: P2

- **Owner:** Tournament.
- **Contract:** `tournament.player_history { player_id, cursor, limit≤50 }`.
  - Returns `[{ tournament_id, name, category, starts_at, finished_at, place, place_to, score, games, status }]`.
  - Includes tournaments with no Ranking award.
- **Data:** Tournament's registrations and standings tables.
- **UI waiting for it:** the Overview right column, "Tournaments".
  - The reference has "Clubs" in this slot; we show tournaments instead.
  - Today the list is built from `ranking.player` awards, so it only shows tournaments that paid points.
  - A future "Tournaments" sub-tab on the Games tab needs it too.

## 10. Head-to-head record: P2

- **Owner:** Projections.
- **Contract:** `player.head_to_head { player_id, opponent_id }`.
  - Returns `{ games, wins, draws, losses, last_game_at, by_pool[] }`.
  - Public, because results are public.
- **Data:** the Projections game table, filtered by opponent. Add an index on `(player_id, opponent_id)`.
- **UI waiting for it:** the Overview "Your games" card.
  - Today it reads the viewer's last 100 games (two pages) and counts the ones against this player, so older games are missed.

## 11. Presence and ongoing game: P2

- **Owner:** Gateway (presence) and Game (`game.player_engagements` exists, internal only).
- **Contract:** `player.presence { player_ids[] }`.
  - Returns `[{ player_id, online, last_seen_at, game_id? }]`.
  - `game_id` only for a public, ongoing game, and only when the player allows spectators.
- **Data:**
  - Gateway knows which sockets are open.
  - Game's `player_engagements` knows who is playing.
- **UI waiting for it:**
  - **Header details:**
    - Today: "Online now" on your own profile; "last game N ago" for others.
    - Planned: "Online / last seen N ago".
  - **A "watch" button** next to "⋯" while the player is in a game.
  - The green dot on avatars elsewhere.
- **Notes:** privacy setting first: "show when I am online" (Identity, see #16).

## 12. Public "joined" date: P2

- **Owner:** Identity.
- **Contract:** add `created_at` (date only) to `/v1/profiles/{id}` and to `PlayerRef` on the public card.
- **Data:** `identity.accounts.created_at`, which `/v1/me` already returns to the owner.
- **UI waiting for it:** the header details row, "Joined <date>". Today it shows on your own profile only.

## 13. Avatar upload: P2

- **Owner:** Identity (with object storage).
- **Contract:**
  - `POST /v1/me/avatar` (multipart, ≤2 MB, JPEG/PNG/WebP). The server re-encodes it to 200×200 and 48×48 and strips metadata.
  - `DELETE /v1/me/avatar`.
  - Add `avatar_url` to `PlayerRef`.
- **Data:** new; `identity-profile.md:173` lists it as a candidate.
- **UI waiting for it:** the 160px header avatar and every 24/48px avatar.
  - `Avatar` (`src/shell/Avatar.tsx`) draws a lettered gradient tile today.
  - It needs an `src` prop.
- **Notes:** moderation and abuse reports apply; review before launch.

## 14. Country / flag: P2

- **Owner:** Identity.
- **Contract:** `country` (ISO 3166-1 alpha-2) on the profile, editable through #16, and public on `PlayerRef`.
- **UI waiting for it:**
  - A flag after the handle in the header (`.pf-name-row`) and in game rows.
  - A country filter on the leaderboard later.

## 15. Bio / status line: P3

- **Owner:** Identity.
- **Contract:** `bio` (≤160 characters, plain text) and `location` (≤64) on the profile.
- **UI waiting for it:**
  - The header, under the real name, where the reference shows a status line.
  - An "About" block at the top of the Overview's right column.
- **Notes:** needs the moderation path from #20.

## 16. Profile edit endpoint: P2

- **Owner:** Identity.
- **Contract:** `PATCH /v1/me/profile`.
  - Fields: `display_name`, `country`, `bio`, `location`, plus privacy flags:
    - `show_real_name`
    - `show_online`
    - `allow_challenges`
    - `allow_messages` (`everyone` | `friends` | `nobody`)
  - Validation errors as `{ code, field }`.
- **Data:** new columns on the Identity profile table.
- **UI waiting for it:** the reference's "Edit Profile" button in the header.
  - Our header shows "Verify title" instead.
  - There is no dead "Edit" button; it appears when this endpoint exists.

## 17. Direct challenge: P2

- **Owner:** Matchmaking (OPEN-M03, deferred).
- **Contract:**
  - `challenge.create { opponent_id, time_control, rated, color }`, which expires in 60s.
  - `challenge.accept`, `challenge.decline`, `challenge.cancel`.
  - Notification to the opponent through the Notification service.
- **Data:** new Matchmaking table. Blocks (`matchmaking.block`) already exist and must refuse the challenge.
- **UI waiting for it:** the green "Challenge" button in the visitor header (the reference has Add Friend, Challenge and ⋯; ours has ⋯ only).

## 18. Friends / follow: P3

- **Owner:** new Social service (or Identity).
- **Contract:**
  - `social.follow` and `social.unfollow` `{ player_id }`.
  - `social.following` and `social.followers` `{ player_id, cursor }`.
  - Counts on the card.
  - Mutual follows count as "friends".
- **UI waiting for it:**
  - The reference's "Friends (N)" grid of 48px avatars. We show "Recent opponents" in that slot.
  - The "Add Friend" button.
  - The followers count in the header.

## 19. Messages: P3

- **Owner:** new Social service.
- **Contract:** conversations and messages over the socket, respecting blocks and `allow_messages`.
- **UI waiting for it:** a "Send message" item in the header "⋯" menu.

## 20. Report a profile without a game: P3

- **Owner:** Fair Play.
- **Contract:** `fairplay.report` today requires a game against the player in the last 24h.
  - Add `subject = PROFILE` with reasons `NAME`, `AVATAR`, `BIO` and no game requirement.
  - Rate-limit to 5 a day per reporter.
- **UI waiting for it:** "Report" in the "⋯" menu.
  - It opens `ReportPlayer` today, which says a game is needed when there is none.

## 21. Accuracy and game review: P3

- **Owner:** new Analysis service (engine workers).
- **Contract:**
  - `analysis.request { game_id }`.
  - `analysis.get { game_id }` returns `{ white_accuracy, black_accuracy, moves: [{ eval_cp, best, class }] }`.
  - Add `accuracy` and `opponent_accuracy` to `GameSummary` once computed.
- **Notes:** see `technical-questions.md:684` (accuracy).
- **UI waiting for it:**
  - **"Accuracy" column:** the reference shows two numbers or a "Review" button; ours always shows "Review", which opens the move list.
  - **Stats tab:** an "Average accuracy" item.

## 22. Opening (ECO) per game: P3

- **Owner:** Game (at finish) or Projections (from moves).
- **Contract:** `GameSummary.opening_eco` and `opening_name`.
- **Data:** classify the first moves against an ECO table when the game finishes.
- **UI waiting for it:**
  - An opening line under the players in Games tab rows.
  - "Top openings as White/Black" in Stats.

## 23. Achievements: P3

- **Owner:** new (or Projections, if derived only from events).
- **Contract:** `player.achievements { player_id }` returns `[{ id, name, tier, earned_at }]`.
  - Rules are versioned (for example: first win, 10/100/1000 games, a 5-win streak, a mate in under 20 moves).
- **UI waiting for it:** the reference's Awards tab "Achievements" grid with category counts. Our Awards tab shows Ranking points and tournament awards in that slot.

## 24. Puzzles, daily streak, Daily pool: P3

These are out of launch scope. A Daily (correspondence) pool needs Game, Matchmaking and Rating work.

**UI waiting for it:**

- the reference's Puzzles rating card and its "Streak" badge;
- a fourth Overview rating card;
- a Stats aside item.

The pool lists in `src/lib/profile.ts` (`POOLS`) are the one place to add it.

## 25. Profile views: P3

- **Owner:** Projections (or Gateway counters).
- **Contract:** `views` on the card, counted once per viewer per day.
- **UI waiting for it:** the header details row, "N views".
- **Notes:** check privacy before counting signed-out visitors.

---

## How the page uses today's backend

| Block | Source | Limits today |
|---|---|---|
| Header: handle, real name, title | `player.get`, `/v1/profiles/{id}` | Real name only when signed in. Joined date only on your own profile. |
| Rating cards, Stats header | `card.ratings[]` | No history (#1), no delta (#2). |
| Game history, Games tab | `player.games` (50 a page) | Filters on the client (#4). Thumbnails cost one `game.record` call each (#3). |
| Stats: win/draw/loss and details | `card.record` plus the last ≤200 games | Exact only for overall + all colours (#5). |
| Badges: Ranking, form, streak | `card.ranking`, recent games | n/a |
| Your games (head-to-head) | The viewer's last 100 games | Approximate (#10). |
| Recent opponents | Recent games | Stand-in for friends (#18). |
| Tournaments, Awards tab | `ranking.player` | Signed in only (#8). Only tournaments with awards (#9). |
| ⋯ menu: block, report, copy link | `matchmaking.block`, `fairplay.report` | Report needs a recent game (#20). |
