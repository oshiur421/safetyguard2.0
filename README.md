# SafetyGuard — Next.js + Express + Socket.IO

Live SOS location sharing + real-time admin response dashboard, built with **Next.js (App Router) + Tailwind CSS** on a single-process **Express + Socket.IO** server.

## What it does

- **User view (`/`)** — "Feeling unsafe? We're right with you." Enter your full name (required), phone (optional), gender (defaults Female), tap the big red SOS button. Your live GPS is shared with the response team; tap again ("I'M SAFE") to stop. Shows Speed, Distance, Position, nearest police station with clickable `tel:` call button, live Leaflet radar map, "Check my GPS first", and a "Simulate movement (test mode)" simulator that walks from Dhaka centre.
- **Admin view (`/admin`)** — direct access at `/admin` (hidden from the public `/` navbar), displaying a Leaflet / OpenStreetMap live map centred on Dhaka with SOS start markers, red movement trails, live position markers, police station markers with clickable `tel:` links, and a left panel "Active SOS Alerts • LIVE" with one card per alert (name, gender, phone, coords, distance, speed, breadcrumbs, started time, nearest police + Show on map / Directions, Follow auto-pan). A 3-tone beep plays when a new alert arrives.
- Footer: Police **999**, Women helpline **109**, © 2026 ShurokkhaAI.

## Run locally

```bash
npm install
cp .env.example .env
npm run build
npm start              # http://localhost:3000
```

Open `http://localhost:3000/` for the user view and `http://localhost:3000/admin` for the admin dashboard.

Dev mode (Next.js Fast Refresh): `npm run dev`

## Smoke test

```bash
# terminal 1
npm start
# terminal 2
npm test
```

The test connects with Socket.IO, emits `sos-location`, checks that `update-admin` comes back with a server-computed `nearestPolice`, sends a second point and checks the trail/distance grow, then emits `stop-sos` and verifies via an admin socket (`join-admin`) that the alert is removed. Exit code 0 = pass.

## Deploy — read this first

**Do NOT deploy the Socket.IO server to Vercel serverless.** Vercel ignores `server.js` and serverless functions do not run persistent Socket.IO WebSockets or share in-memory `activeAlerts`. Deploy on a **long-running Node server** instead (or host `server.js` on Render and point Vercel's `NEXT_PUBLIC_SOCKET_URL` to your Render URL):

| Platform | How |
|---|---|
| **Render (Recommended — single service)** | New → Web Service → connect repo → Build `npm install && npm run build`, Start `npm start`. Set `NODE_ENV=production`, `CORS_ORIGIN=https://your-domain` in Environment. |
| **Vercel Frontend + Render Backend** | Deploy `server.js` on Render with `CORS_ORIGIN=https://your-vercel-app.vercel.app`, then set `NEXT_PUBLIC_SOCKET_URL=https://your-render-app.onrender.com` in Vercel Environment Variables and redeploy. |
| **Railway** | New Project → deploy repo → Build `npm run build`, Start `npm start`, set the same env vars. `PORT` is provided automatically. |
| **Fly.io** | `fly launch` → `fly deploy`. |
| **VPS (Ubuntu)** | `npm install && npm run build`, `npm start` behind nginx, or `pm2 start server.js -- --production`. |

## Update the police stations

Edit `data/police-stations.json` — each entry is `{ "name", "lat", "lng", "phone" }`. Restart the server to reload.

> ⚠️ The 15 stations shipped use **approximate Dhaka coordinates** with DMP Duty Officer phone numbers — **verify every station's exact location and phone number before production use**. In a real emergency always call **999**.

## Project structure

```
safetyguard-nodejs-flat/
  package.json                 next, react, react-dom, tailwindcss, leaflet, express, socket.io, dotenv
  .env.example                 PORT, CORS_ORIGIN, NODE_ENV
  .gitignore                   node_modules, .next, .env
  next.config.mjs              Next.js config
  tailwind.config.js           Tailwind CSS config
  postcss.config.js            PostCSS config
  server.js                    Custom Express + Socket.IO + Next.js server
  data/police-stations.json    15 Dhaka stations with DMP Duty Officer phone numbers
  lib/
    geo.js                     Haversine distance, formatting, escaping helpers
    socket.js                  Singleton Socket.IO client
  components/
    Navbar.jsx                 Top navigation bar (public / hides /admin link)
    SosMap.jsx                 Client-only Leaflet radar map for user view
    AdminMap.jsx               Client-only Leaflet command map for admin view
  app/
    globals.css                Tailwind directives + custom SafetyGuard & Leaflet styles
    layout.jsx                 Root layout + Plus Jakarta Sans (next/font/google)
    page.jsx                   User SOS view (/)
    admin/page.jsx             Admin response dashboard (/admin)
  test/socket-smoke.js         socket.io-client smoke test (npm test)
```
