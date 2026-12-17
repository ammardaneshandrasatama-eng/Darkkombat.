# Dark Kombat - release kit
- public/   game (index.html) + PWA files (manifest, sw.js, icons)
- server/   online server (Node 18+, zero dependencies) + test.mjs (19 checks)
- android/  Capacitor config for the Play Store build
- build.py  bakes your server URL into the game and makes the itch.io zip
- PRIVACY.md  privacy policy template (Play Store requires one)

## 1. Online server
`cd server && node server.js` (env: PORT, DATA_FILE, MM_SCALE). Needs a long-running Node host with WebSockets over HTTPS (VPS, Fly.io, Railway, Render...). Keep DATA_FILE on a persistent disk. You need a public wss:// URL. Endpoints: GET /health, GET /api/lb, POST /api/botresult, WS /ws.
Matchmaking: when a player presses FIGHT the server searches for another player who also pressed FIGHT, for up to 60 s (rank window +-6 stars until 25 s, +-15 until 45 s, then anyone). Two players waiting at the same time are paired immediately. If nobody is found after 60 s the server automatically gives a rank-matched bot (one-time ticket). Tune with env SEARCH_MS / WIDEN1_MS / WIDEN2_MS. PvP is lockstep (inputs relayed, seeded RNG) and verified by both clients + state hashes every 120 frames.

## 2. Build
`python3 build.py wss://your-server.example.com` -> dist/dark-kombat-itch.zip + dist/android-www/

## 3. itch.io
New project -> Kind: HTML -> upload dist/dark-kombat-itch.zip -> "played in the browser" -> viewport 960x540 -> enable fullscreen + mobile friendly.

## 4. Google Play (Capacitor)
cd android && npm install && npx cap add android && npx cap sync android && npx cap open android
In Android Studio set applicationId, versionCode, icons and sensorLandscape orientation, then build a signed AAB and upload it. In Play Console: privacy policy URL (host PRIVACY.md), Data safety form (anonymous ID + player name + gameplay stats sent to your server), content rating, required target API level.

## Why online does nothing on itch.io
Online only works when (1) the server above is running on a public host AND (2) the game was built with its URL: `python3 build.py wss://your-server...` (use wss://, itch.io is HTTPS). Uploading public/index.html or the plain dark-kombat.html as-is has no server, so only offline bots are used. In the game open Settings > TES KONEKSI (CONNECTION TEST): it shows the server URL, HTTP health, WebSocket status and the exact problem. For quick tests you can also open the page with `?server=wss://your-server...`.
Free hosts (Render free etc.) sleep when idle - the first request can take ~30-60 s to wake the server, and the data file is lost on redeploy unless you attach a persistent disk.

## Known limits
Bot-match results are reported by the client (server limits: +6 stars/day, minimum duration, one-time tickets). A determined cheater can still abuse bot matches. Web fonts are not bundled (system monospace fallback).
