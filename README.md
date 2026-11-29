# SafetyGuard — Next.js + Express + Socket.IO

Live SOS location sharing + real-time admin response dashboard, built with **Next.js (App Router) + Tailwind CSS** on a single-process **Express + Socket.IO** server.

## What it does

- **User view (`/`)** — "Feeling unsafe? We're right with you." Enter your full name (required), phone (optional), gender (defaults Female), tap the big red SOS button. Your live GPS is shared with the response team; tap again ("I'M SAFE") to stop. Shows Speed, Distance, Position, nearest police station, live Leaflet radar map, "Check my GPS first", and a "Simulate movement (test mode)" simulator that walks from Dhaka centre.
- **Admin view (`/admin`)** — password login (`ADMIN_PASSWORD` checked server-side), then a Leaflet / OpenStreetMap live map centred on Dhaka with SOS start markers, red movement trails, live position markers, police station markers, and a left panel "Active SOS Alerts • LIVE" with one card per alert (name, gender, phone, coords, distance, speed, breadcrumbs, started time, nearest police + Show on map / Directions, Follow auto-pan, Logout). A 3-tone beep plays when a new alert arrives.
- Footer: Police **999**, Women helpline **109**, © 2026 ShurokkhaAI.

## Run locally

```bash
npm install
cp .env.example .env   # then edit ADMIN_PASSWORD in .env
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

The test connects with Socket.IO, emits `sos-location`, checks that `update-admin` comes back with a server-computed `nearestPolice`, sends a second point and checks the trail/distance grow, then `stop-sos` and checks `/api/health` reports 0 active alerts. Exit code 0 = pass.

## Change the admin password

Edit `.env`:

```
ADMIN_PASSWORD=your-strong-password-here
```

Restart the server. `POST /api/admin/login` checks the password server-side (constant-time SHA-256 compare) and sets an `httpOnly` cookie session (`sg_admin`, 12 h). Five wrong attempts from one IP locks logins for 15 minutes.

## Deploy — read this first

**Do NOT deploy to Vercel serverless.** Socket.IO keeps live alerts in server memory, and serverless functions do not share memory between requests. Deploy on a **long-running Node server** instead:

| Platform | How |
|---|---|
| **Render** | New → Web Service → connect repo → Build `npm install && npm run build`, Start `npm start`. Set `ADMIN_PASSWORD`, `NODE_ENV=production`, `CORS_ORIGIN=https://your-domain` in Environment. |
| **Railway** | New Project → deploy repo → Build `npm run build`, Start `npm start`, set the same env vars. `PORT` is provided automatically. |
| **Fly.io** | `fly launch` → `fly deploy`, set secrets with `fly secrets set ADMIN_PASSWORD=...` |
| **VPS (Ubuntu)** | `npm install && npm run build`, `npm start` behind nginx, or `pm2 start server.js -- --production`. |

## Update the police stations

Edit `data/police-stations.json` — each entry is `{ "name", "lat", "lng", "phone" }`. Restart the server to reload.

> ⚠️ The 15 stations shipped are **approximate sample data** for Dhaka. Coordinates are approximate and phone numbers are intentionally left blank — **verify every station's exact location and phone number before production use**. In a real emergency always call **999**.

## Project structure

```
safetyguard-nodejs-flat/
  package.json                 next, react, react-dom, tailwindcss, leaflet, express, socket.io, cookie-parser, dotenv
  .env.example                 PORT, ADMIN_PASSWORD, CORS_ORIGIN, NODE_ENV
  .gitignore                   node_modules, .next, .env
  next.config.mjs              Next.js config
  tailwind.config.js           Tailwind CSS config
  postcss.config.js            PostCSS config
  server.js                    Custom Express + Socket.IO + Next.js server
  data/police-stations.json    15 Dhaka stations (approximate sample data)
  lib/
    geo.js                     Haversine distance, formatting, escaping helpers
    socket.js                  Singleton Socket.IO client
  components/
    Navbar.jsx                 Top navigation bar (/ and /admin only)
    SosMap.jsx                 Client-only Leaflet radar map for user view
    AdminMap.jsx               Client-only Leaflet command map for admin view
    AdminLoginModal.jsx        Admin password modal
  app/
    globals.css                Tailwind directives + custom SafetyGuard & Leaflet styles
    layout.jsx                 Root layout + Plus Jakarta Sans (next/font/google)
    page.jsx                   User SOS view (/)
    admin/page.jsx             Admin response dashboard (/admin)
  test/socket-smoke.js         socket.io-client smoke test (npm test)
```
