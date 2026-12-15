# Jimawi-AboAli

- Arabic RTL fitness app. Keep Arabic copy, mobile touch navigation and the gold/purple profile theme. Do not reintroduce music or YouTube embeds.
- Use Node.js 22, `npm ci`, then `npm start` (default port 8080). For isolated testing set `JIMAWI_DATA_DIR` to an existing temporary directory outside this repository. Never commit runtime data, uploads or secrets.
- `index.html` contains the interface, styles and client scripts. `server.js` serves static assets and routes requests; `community.js` handles accounts, messages and media; `live.js` handles WebRTC signaling. Static hosting alone cannot run these features.
- For cached frontend changes, increment the cache version in `sw.js`. Test RTL on a narrow screen, including registration and returning from dialogs. Check `GET /healthz` and test live video with two devices before claiming it works end-to-end.
- Before submitting changes run `node --check server.js && node --check community.js && node --check live.js && node --check sw.js` and `git diff --check`. Check inline scripts separately.
- Keep hosting on the free tier unless explicitly requested otherwise. Render's local storage is ephemeral; see `HOSTING.md`.
