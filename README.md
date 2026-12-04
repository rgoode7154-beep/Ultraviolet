# Ionium

Ionium is a CSS-styled React browser shell with embedded Ultraviolet and Scramjet proxy engines. It uses Vite for the static frontend and includes an Express/Wisp server for self-hosted deployments.

## Requirements

- Node.js 20 or newer
- npm
- A modern browser with Service Worker support

## Install and run

```sh
npm install
npm run dev
```

`npm run dev` builds the Ultraviolet assets, builds the frontend, and starts the local server on port `3000`. To run the server after building:

```sh
npm run build
npm start
```

Set `PORT` to change the server's listening port. The server exposes `/healthz` for a basic health check.

## Proxy engines and transport

The project currently consumes Ultraviolet, Scramjet, Bare-Mux, Epoxy, Libcurl, and Wisp from the versions in `package.json`. `npm run build:uv` creates the Ultraviolet browser bundles; the Vite build produces the frontend in `web-dist/`. Scramjet and transport assets are copied into `public/` during the UV build.

The browser UI lets you select Scramjet or Ultraviolet per active tab. Scramjet uses Epoxy; Ultraviolet uses Bare-Mux with the selected Epoxy or Libcurl transport. Both engines use the configured Wisp WebSocket endpoint. Their service workers use separate `/scram/` and `/uv/` scopes and activate immediately.

To use a custom Wisp endpoint, open **Settings → Wisp server** and enter a `ws://` or `wss://` URL. A secure (`https://`) Ionium deployment requires `wss://`. Without a custom endpoint, the browser uses the local `/wisp/` route when available.

To test a fork of one of these packages, update the corresponding dependency in `package.json` to the fork's published package or Git URL, then run `npm install` and `npm run build`. The repository does not currently declare external Git submodules.

## Deploy

For a self-hosted deployment, build and run the included Node server:

```sh
npm ci
npm run build
npm start
```

The server serves `web-dist/`, static proxy assets, and the Wisp WebSocket route. Configure your reverse proxy to forward both HTTP requests and WebSocket upgrades, and set `PORT` as needed. For a static-only deployment, publish `web-dist/` and configure a reachable Wisp endpoint in Ionium's settings; static hosting does not provide the included Wisp server.

The included Wisp server disables direct-IP, loopback/private-IP, and UDP-stream access by default. Review the Wisp deployment policy and keep these restrictions in place when exposing the service publicly.

## Browser data

Tabs and their clean target URLs, pin state, bookmarks, browsing history, and preferences are stored locally in the browser's `localStorage`. Tabs can be reordered by dragging and duplicated or pinned from the right-click menu. Data is not synchronized to a server. The New Tab dashboard clock uses the browser's local time zone and supports 12/24-hour display, seconds, and long/short date formats.

Direct YouTube watch, Shorts, and live-stream links open through YouTube's standard embed player. Ionium keeps the original URL in tab history; it does not bypass YouTube sign-in, age, or other access restrictions.

For YouTube pages, the browser toolbar also provides a direct-open link that opens the original URL in a new tab outside the proxy. This is a fallback for cases where YouTube does not accept the proxy connection.

## Project layout

- `src/` — React browser shell, styling, and Ultraviolet source
- `public/` — static proxy assets and app icon
- `build.js` — builds Ultraviolet and stages proxy assets
- `server.js` — Express static server and Wisp WebSocket route
- `vite.config.js` — frontend build configuration
