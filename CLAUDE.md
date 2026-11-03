# ujarimod-web

Web client of the Ujarimod chess platform. The Bible (`../ujarimod/docs`) is the source of truth: `web-client.md`, `gateway-client.md` (protocol), `identity-profile.md`.

- The UI is Georgian; keep strings in the components until an English UI is added.
- Never trust local chess logic for outcomes: chess.js only pre-checks a drag. Show the server snapshot with the highest `game_version`.
- Access tokens stay in memory, never in localStorage. The refresh token is an HttpOnly cookie that only Identity sets.
- Before committing: `npm test` and `npm run build`.
