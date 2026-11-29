/**
 * SafetyGuard — Node.js server (Express + Socket.IO + Next.js)
 * ============================================================
 * Live SOS location sharing + admin response dashboard.
 *
 * Single-process architecture (safe for Render / Railway / Fly.io / VPS):
 *  - Express serves REST endpoints (/api/health, /api/admin/*)
 *  - Socket.IO handles real-time SOS tracking (activeAlerts in memory)
 *  - Next.js App Router handles all non-API page routes (/ and /admin)
 */
'use strict';

require('dotenv').config();

const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const cookieParser = require('cookie-parser');
const express = require('express');
const next = require('next');
const { Server } = require('socket.io');

// ---------------------------------------------------------------- config ---
const PORT = Number(process.env.PORT || 3000);
const NODE_ENV = process.env.NODE_ENV || 'development';
const dev = !process.argv.includes('--production') && NODE_ENV !== 'production';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';
const CORS_ORIGIN = (process.env.CORS_ORIGIN || '*').trim();
const ADMIN_COOKIE = 'sg_admin';
const ADMIN_TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

if (ADMIN_PASSWORD === 'admin123') {
  console.warn(
    '[warn] ADMIN_PASSWORD is still the dev default. Set a strong ' +
      'ADMIN_PASSWORD in .env before any real use.',
  );
}
if (NODE_ENV === 'production' && ADMIN_PASSWORD === 'admin123') {
  console.warn('[warn] Running in production with the default admin password!');
}

// Police stations (approximate sample data — verify before production).
const policeData = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'data', 'police-stations.json'), 'utf8'),
);
const POLICE_STATIONS = policeData.stations || [];

// ------------------------------------------------------------ admin auth ---
// Issued tokens live in memory; a restart logs every admin out.
const adminTokens = new Set();

function hashPassword(pw) {
  return crypto.createHash('sha256').update(String(pw)).digest();
}

// Constant-time comparison so password checking does not leak by timing.
function passwordMatches(candidate) {
  const a = hashPassword(candidate);
  const b = hashPassword(ADMIN_PASSWORD);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function isAdminRequest(req) {
  const token = req.cookies && req.cookies[ADMIN_COOKIE];
  return Boolean(token) && adminTokens.has(token);
}

function issueAdminToken(res) {
  const token = crypto.randomBytes(32).toString('hex');
  adminTokens.add(token);
  // Token is httpOnly: frontend JavaScript can never read it.
  res.cookie(ADMIN_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: NODE_ENV === 'production',
    maxAge: ADMIN_TOKEN_TTL_MS,
    path: '/',
  });
  // Expire the token server-side too.
  setTimeout(() => adminTokens.delete(token), ADMIN_TOKEN_TTL_MS).unref();
  return token;
}

// Simple in-memory login rate limit: 5 failed attempts per IP per 15 min.
const loginAttempts = new Map(); // ip -> { count, resetAt }
function loginBlocked(ip) {
  const now = Date.now();
  const rec = loginAttempts.get(ip);
  if (!rec) return false;
  if (now > rec.resetAt) {
    loginAttempts.delete(ip);
    return false;
  }
  return rec.count >= 5;
}
function recordFailedLogin(ip) {
  const now = Date.now();
  const rec = loginAttempts.get(ip) || { count: 0, resetAt: now + 15 * 60 * 1000 };
  rec.count += 1;
  loginAttempts.set(ip, rec);
}

// ------------------------------------------------------------------ geo ---
function haversineMeters(lat1, lng1, lat2, lng2) {
  const r = (x) => (x * Math.PI) / 180;
  const R = 6371e3;
  const dLat = r(lat2 - lat1);
  const dLon = r(lng2 - lng1);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function nearestPolice(lat, lng) {
  const sorted = POLICE_STATIONS.map((s) => ({
    name: s.name,
    lat: s.lat,
    lng: s.lng,
    phone: s.phone || '',
    distanceMeters: Math.round(haversineMeters(lat, lng, s.lat, s.lng)),
  })).sort((a, b) => a.distanceMeters - b.distanceMeters);
  return {
    nearest: sorted[0] || null,
    nearby: sorted.slice(0, 5),
  };
}

// ------------------------------------------------------------- app setup ---
const nextApp = next({ dev });
const handle = nextApp.getRequestHandler();

const app = express();
app.disable('x-powered-by'); // do not advertise the stack
app.use('/api', express.json({ limit: '16kb' }));
app.use(cookieParser());

// Small set of security headers (helmet-style, no extra dependency).
app.use((req, res, nextFn) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'no-referrer-when-downgrade');
  res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains');
  nextFn();
});

// In-memory live alerts, keyed by socket.id.
const activeAlerts = {};

// ---------------------------------------------------------------- routes ---
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'safetyguard',
    uptimeSeconds: Math.round(process.uptime()),
    activeAlerts: Object.keys(activeAlerts).length,
    policeStations: POLICE_STATIONS.length,
    timestamp: new Date().toISOString(),
  });
});

app.post('/api/admin/login', (req, res) => {
  const ip = req.ip || 'unknown';
  if (loginBlocked(ip)) {
    return res
      .status(429)
      .json({ ok: false, error: 'Too many attempts. Try again in 15 minutes.' });
  }
  const { password } = req.body || {};
  if (typeof password !== 'string' || !passwordMatches(password)) {
    recordFailedLogin(ip);
    return res.status(401).json({ ok: false, error: 'Incorrect password.' });
  }
  loginAttempts.delete(ip);
  issueAdminToken(res);
  return res.json({ ok: true });
});

app.get('/api/admin/status', (req, res) => {
  res.json({ authenticated: isAdminRequest(req) });
});

app.post('/api/admin/logout', (req, res) => {
  const token = req.cookies && req.cookies[ADMIN_COOKIE];
  if (token) adminTokens.delete(token);
  res.clearCookie(ADMIN_COOKIE, { path: '/' });
  res.json({ ok: true });
});

app.get('/api/*', (req, res) => res.status(404).json({ error: 'Not found' }));

// All non-API page routes are handled by Next.js App Router (/ and /admin).
app.all('*', (req, res) => handle(req, res));

// ------------------------------------------------------- socket handlers ---
const server = http.createServer(app);
const io = new Server(server, {
  cors:
    CORS_ORIGIN === '*'
      ? { origin: '*', methods: ['GET', 'POST'] }
      : { origin: CORS_ORIGIN.split(',').map((s) => s.trim()), methods: ['GET', 'POST'] },
});

function broadcastToAdmins() {
  // Only admin sockets get the full picture; a normal user must never
  // see other people's SOS alerts.
  for (const [, sock] of io.sockets.sockets) {
    if (sock.data.isAdmin) sock.emit('update-admin', activeAlerts);
  }
}

function validSosPayload(d) {
  if (!d || typeof d !== 'object') return null;
  const lat = Number(d.lat);
  const lng = Number(d.lng);
  const speed = Number(d.speed || 0);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) return null;
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) return null;
  if (!Number.isFinite(speed) || speed < 0 || speed > 300) return null;
  const name = String(d.name || 'Anonymous').trim().slice(0, 80) || 'Anonymous';
  const gender = ['Female', 'Male', 'Other'].includes(d.gender) ? d.gender : 'Other';
  const phone = String(d.phone || 'N/A').trim().slice(0, 20) || 'N/A';
  return { name, gender, phone, lat, lng, speed };
}

io.on('connection', (socket) => {
  // Admin check for sockets: the httpOnly cookie is sent by the browser
  // automatically on same-origin connections.
  const cookieHeader = socket.handshake.headers.cookie || '';
  const match = cookieHeader.match(new RegExp(`${ADMIN_COOKIE}=([^;]+)`));
  socket.data.isAdmin = Boolean(match && adminTokens.has(match[1]));
  if (socket.data.isAdmin) socket.join('admins');

  // Admins get the current alerts on connect; everyone else gets an
  // empty object (their own entry arrives with update-admin after they
  // send their first sos-location).
  socket.emit('initial-data', socket.data.isAdmin ? activeAlerts : {});

  // Per-socket rate limit: at most ~2 location updates per second.
  let lastSosAt = 0;

  socket.on('sos-location', (data) => {
    const now = Date.now();
    if (now - lastSosAt < 500) return; // drop floods, keep the latest flow
    lastSosAt = now;

    const p = validSosPayload(data);
    if (!p) return; // silently ignore invalid coordinates

    const existing = activeAlerts[socket.id];
    const { nearest, nearby } = nearestPolice(p.lat, p.lng);

    if (!existing) {
      // First point: record the start location and start the trail.
      activeAlerts[socket.id] = {
        name: p.name,
        gender: p.gender,
        phone: p.phone,
        lat: p.lat,
        lng: p.lng,
        speed: p.speed,
        distanceTraveled: 0,
        pathHistory: [[p.lat, p.lng]],
        startLocation: {
          lat: p.lat,
          lng: p.lng,
          time: new Date().toLocaleTimeString('en-GB'),
        },
        timestamp: now,
        nearestPolice: nearest,
        nearbyPoliceList: nearby,
      };
    } else {
      const step = haversineMeters(existing.lat, existing.lng, p.lat, p.lng);
      // Ignore sub-4 m jitter.
      if (step >= 4) {
        existing.distanceTraveled += step;
        existing.pathHistory.push([p.lat, p.lng]);
        if (existing.pathHistory.length > 500) existing.pathHistory.shift();
      }
      Object.assign(existing, {
        name: p.name,
        gender: p.gender,
        phone: p.phone,
        lat: p.lat,
        lng: p.lng,
        speed: p.speed,
        timestamp: now,
        nearestPolice: nearest,
        nearbyPoliceList: nearby,
      });
    }

    broadcastToAdmins();
    // The sender also needs their own entry (radar preview reads
    // data[socket.id].nearestPolice). Send it only to them.
    socket.emit('update-admin', { [socket.id]: activeAlerts[socket.id] });
  });

  socket.on('stop-sos', () => {
    if (activeAlerts[socket.id]) {
      delete activeAlerts[socket.id];
      broadcastToAdmins();
    }
  });

  socket.on('disconnect', () => {
    if (activeAlerts[socket.id]) {
      delete activeAlerts[socket.id];
      broadcastToAdmins();
    }
  });
});

// ------------------------------------------------------------------ start ---
nextApp
  .prepare()
  .then(() => {
    server.listen(PORT, () => {
      console.log(`SafetyGuard (${dev ? 'dev' : 'production'}) running at http://localhost:${PORT}`);
      console.log(`  User view:  http://localhost:${PORT}/`);
      console.log(`  Admin:      http://localhost:${PORT}/admin`);
      console.log(`  Health:     http://localhost:${PORT}/api/health`);
      console.log(`  Police stations loaded: ${POLICE_STATIONS.length}`);
    });
  })
  .catch((err) => {
    console.error('Failed to prepare Next.js app:', err);
    process.exit(1);
  });
