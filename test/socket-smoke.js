/**
 * Socket smoke test — run against a LOCAL SafetyGuard server.
 *
 * Usage:
 *   1. In one terminal:  npm start          (http://localhost:3000)
 *   2. In another:       npm test           (or: node test/socket-smoke.js)
 *   3. Optionally:       PORT=4000 node test/socket-smoke.js
 *
 * What it proves:
 *   - Socket.IO connects on a long-running Node server.
 *   - Emitting 'sos-location' gets an 'update-admin' back containing
 *     the sender's own entry with a nearestPolice computed by the server.
 *   - A second point grows pathHistory / distanceTraveled.
 *   - 'stop-sos' removes the alert from activeAlerts (verified via an admin socket).
 *
 * Exit code 0 = pass, 1 = fail.
 */
'use strict';

const { io } = require('socket.io-client');

const PORT = Number(process.env.PORT || 3000);
const URL = process.env.SMOKE_URL || `http://localhost:${PORT}`;
const TIMEOUT_MS = 15000;

let failures = 0;
function check(label, ok, extra) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${extra ? ' — ' + extra : ''}`);
  if (!ok) failures += 1;
}

const socket = io(URL, { transports: ['polling', 'websocket'], reconnection: false });
const timer = setTimeout(() => {
  console.log('FAIL  timed out after ' + TIMEOUT_MS + 'ms');
  process.exit(1);
}, TIMEOUT_MS);

let sawOwnEntry = false;
let sawSecondPoint = false;
let step = 0;

socket.on('connect', () => {
  check('socket connects', true, 'id=' + socket.id);
  socket.emit('sos-location', {
    name: 'Smoke Test',
    gender: 'Female',
    phone: 'N/A',
    lat: 23.8103,
    lng: 90.4125,
    speed: 0,
  });
  step = 1;
});

socket.on('update-admin', (data) => {
  const entry = data && data[socket.id];
  if (step === 1 && entry) {
    sawOwnEntry = true;
    check('update-admin contains own entry', true);
    check(
      'nearestPolice present',
      Boolean(entry.nearestPolice && entry.nearestPolice.name),
      entry.nearestPolice
        ? `${entry.nearestPolice.name} (${entry.nearestPolice.distanceMeters} m)`
        : 'none',
    );
    check(
      'startLocation recorded',
      Boolean(entry.startLocation && entry.startLocation.lat === 23.8103),
      JSON.stringify(entry.startLocation),
    );
    check(
      'pathHistory starts with 1 point',
      Array.isArray(entry.pathHistory) && entry.pathHistory.length === 1,
    );
    // Second point ~130 m away: trail + distance must grow.
    // Wait 700 ms: the server rate-limits sos-location to 2/sec.
    step = 2;
    setTimeout(
      () =>
        socket.emit('sos-location', {
          name: 'Smoke Test',
          gender: 'Female',
          phone: 'N/A',
          lat: 23.8112,
          lng: 90.4134,
          speed: 12.5,
        }),
      700,
    );
  } else if (
    step === 2 &&
    entry &&
    Array.isArray(entry.pathHistory) &&
    entry.pathHistory.length >= 2
  ) {
    sawSecondPoint = true;
    check('second point grows pathHistory', true, `${entry.pathHistory.length} pts`);
    check(
      'distanceTraveled > 0',
      (entry.distanceTraveled || 0) > 0,
      Math.round(entry.distanceTraveled || 0) + ' m',
    );
    check('speed recorded', entry.speed === 12.5, String(entry.speed));
    step = 3;
    socket.emit('stop-sos');
    setTimeout(finish, 800);
  }
});

socket.on('initial-data', (data) => {
  check('initial-data received', data && typeof data === 'object');
});

socket.on('connect_error', (err) => {
  check('socket connects', false, err.message);
  clearTimeout(timer);
  process.exit(1);
});

function verifyClearedViaAdmin() {
  return new Promise((resolve) => {
    const admin = io(URL, { transports: ['polling', 'websocket'], reconnection: false });
    let joined = false;
    admin.on('connect', () => {
      joined = true;
      admin.emit('join-admin');
    });
    admin.on('initial-data', (data) => {
      if (!joined) return;
      admin.disconnect();
      resolve(Boolean(data && !data[socket.id]));
    });
    admin.on('connect_error', () => resolve(false));
    setTimeout(() => {
      admin.disconnect();
      resolve(false);
    }, 4000);
  });
}

async function finish() {
  if (finish.done) return;
  finish.done = true;
  clearTimeout(timer);

  const cleared = await verifyClearedViaAdmin();
  check('admin sees alert removed after stop-sos', cleared);
  check('own entry seen', sawOwnEntry);
  check('second point seen', sawSecondPoint);

  console.log(
    failures === 0 ? '\nSMOKE TEST PASSED' : `\nSMOKE TEST FAILED (${failures} failure(s))`,
  );
  socket.disconnect();
  process.exit(failures === 0 ? 0 : 1);
}
