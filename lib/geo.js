import policeData from '../data/police-stations.json';

export const DHAKA = [23.8103, 90.4125];
const STATIONS = policeData.stations || [];

export function getDistanceMeters(a, b, c, d) {
  const lat1 = +a;
  const lng1 = +b;
  const lat2 = +c;
  const lng2 = +d;
  if ([lat1, lng1, lat2, lng2].some(Number.isNaN)) return 0;
  const r = (x) => (x * Math.PI) / 180;
  const R = 6371e3;
  const dLat = r(lat2 - lat1);
  const dLon = r(lng2 - lng1);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function findNearestPoliceLocal(lat, lng) {
  if (lat == null || lng == null || !STATIONS.length) return null;
  let best = null;
  for (const s of STATIONS) {
    const distanceMeters = Math.round(getDistanceMeters(lat, lng, s.lat, s.lng));
    if (!best || distanceMeters < best.distanceMeters) {
      best = {
        name: s.name,
        lat: s.lat,
        lng: s.lng,
        phone: s.phone || '',
        distanceMeters,
      };
    }
  }
  return best;
}

export function fmtDist(m) {
  return m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m || 0)} m`;
}

export function esc(s) {
  if (!s) return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function timeAgo(ts) {
  if (!ts) return 'Just now';
  if (typeof ts === 'string') return ts;
  const d = Math.floor((Date.now() - ts) / 1000);
  if (d < 5) return 'Just now';
  if (d < 60) return `${d}s ago`;
  if (d < 3600) return `${Math.floor(d / 60)}m ago`;
  return `${Math.floor(d / 3600)}h ago`;
}
