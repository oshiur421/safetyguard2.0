'use client';

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { DHAKA, esc, fmtDist, timeAgo } from '../lib/geo';

function pin(size, inner, bg, border, glow) {
  return L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
    html: `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${bg};border:2.5px solid ${border};box-shadow:0 0 14px ${glow};display:flex;align-items:center;justify-content:center;font-size:${size * 0.45}px">${inner}</div>`,
  });
}

const startIcon = () =>
  pin(34, '🏁', 'linear-gradient(135deg,#10b981,#047857)', '#fff', 'rgba(16,185,129,.8)');

const liveIcon = (g) => {
  const c = g === 'Female' ? '#f43f5e' : g === 'Male' ? '#3b82f6' : '#a855f7';
  return pin(40, '🚨', `radial-gradient(circle,${c},#081226)`, '#fff', c);
};

const policeIcon = () =>
  pin(38, '🚓', 'linear-gradient(135deg,#1d4ed8,#081226)', '#93c5fd', 'rgba(37,99,235,.9)');

const pathOf = (u) => {
  const p = (u.pathHistory || []).map((x) => (Array.isArray(x) ? [+x[0], +x[1]] : [+x.lat, +x.lng]));
  return p.length ? p : [[+u.lat, +u.lng]];
};

function startPopup(u, s) {
  return `<div style="font-size:12px;min-width:170px"><b style="color:#34d399">🟢 SOS started here</b>
    <div style="margin-top:4px">${esc(u.name)}</div>
    <div style="color:#94a3b8">🕒 ${(u.startLocation && u.startLocation.time) || 'Unknown'}</div>
    <div style="color:#64748b;font-family:monospace;font-size:11px">${(+s[0]).toFixed(6)}, ${(+s[1]).toFixed(6)}</div></div>`;
}

function livePopup(u) {
  return `<div style="font-size:12px;min-width:210px"><b style="color:#f87171;font-size:14px">🚨 ${esc(u.name)}</b>
    <div style="color:#cbd5e1;margin:4px 0">📱 ${esc(u.phone)} | ${esc(u.gender)}</div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;background:rgba(8,18,38,.9);border:1px solid rgba(56,189,248,.25);border-radius:8px;padding:8px;font-size:11px">
      <div><span style="color:#94a3b8;display:block">Distance</span><b style="color:#38bdf8">${fmtDist(u.distanceTraveled)}</b></div>
      <div><span style="color:#94a3b8;display:block">Speed</span><b style="color:#fbbf24">${u.speed || 0} km/h</b></div>
      <div><span style="color:#94a3b8;display:block">Points</span><b style="color:#34d399">${(u.pathHistory && u.pathHistory.length) || 1}</b></div>
      <div><span style="color:#94a3b8;display:block">Updated</span><b>${timeAgo(u.timestamp)}</b></div></div>
    <a href="https://www.google.com/maps?q=${u.lat},${u.lng}" target="_blank" rel="noopener noreferrer" style="color:#38bdf8;font-size:11px;font-weight:600;display:inline-block;margin-top:6px">Open in Google Maps ↗</a></div>`;
}

export default function AdminMap({ alerts, followedUserId, flyTarget }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layersRef = useRef({
    startMarkers: {},
    liveMarkers: {},
    pathLines: {},
    policeMarkers: {},
    policeLines: {},
  });

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current).setView(DHAKA, 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors | SafetyGuard',
      maxZoom: 19,
    }).addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layersRef.current = {
        startMarkers: {},
        liveMarkers: {},
        pathLines: {},
        policeMarkers: {},
        policeLines: {},
      };
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const data = alerts || {};
    const entries = Object.entries(data);
    const active = new Set(entries.map(([id]) => id));
    const { startMarkers, liveMarkers, pathLines, policeMarkers, policeLines } = layersRef.current;

    [startMarkers, pathLines, liveMarkers, policeLines].forEach((collection) => {
      Object.keys(collection).forEach((id) => {
        if (!active.has(id)) {
          map.removeLayer(collection[id]);
          delete collection[id];
        }
      });
    });

    Object.keys(policeMarkers).forEach((id) => {
      if (!active.has(id)) {
        policeMarkers[id].forEach((m) => map.removeLayer(m));
        delete policeMarkers[id];
      }
    });

    if (followedUserId && data[followedUserId]) {
      map.panTo([data[followedUserId].lat, data[followedUserId].lng], {
        animate: true,
        duration: 0.6,
      });
    }

    entries.forEach(([id, u]) => {
      const path = pathOf(u);
      const start = path[0];
      const cur = [+u.lat, +u.lng];

      if (startMarkers[id]) {
        startMarkers[id].setLatLng(start);
        startMarkers[id].setPopupContent(startPopup(u, start));
      } else {
        startMarkers[id] = L.marker(start, { icon: startIcon() })
          .addTo(map)
          .bindPopup(startPopup(u, start), { maxWidth: 240 });
      }

      if (pathLines[id]) {
        pathLines[id].setLatLngs(path);
      } else {
        pathLines[id] = L.polyline(path, {
          color: '#ef4444',
          weight: 5,
          opacity: 0.9,
          lineJoin: 'round',
          lineCap: 'round',
          className: 'live-trail',
        }).addTo(map);
      }

      if (liveMarkers[id]) {
        liveMarkers[id].setLatLng(cur);
        liveMarkers[id].setIcon(liveIcon(u.gender));
        liveMarkers[id].setPopupContent(livePopup(u));
      } else {
        liveMarkers[id] = L.marker(cur, { icon: liveIcon(u.gender) })
          .addTo(map)
          .bindPopup(livePopup(u), { maxWidth: 280 });
      }

      if (u.nearestPolice) {
        const np = u.nearestPolice;
        const pp = [+np.lat, +np.lng];
        const tip = `🚓 ${fmtDist(np.distanceMeters)} to ${esc(np.name)}`;

        if (policeLines[id]) {
          policeLines[id].setLatLngs([cur, pp]);
          policeLines[id].setTooltipContent(tip);
        } else {
          policeLines[id] = L.polyline([cur, pp], {
            color: '#38bdf8',
            weight: 2.5,
            opacity: 0.85,
            dashArray: '6, 8',
          }).addTo(map);
          policeLines[id].bindTooltip(tip, { direction: 'center' });
        }

        (policeMarkers[id] || []).forEach((m) => map.removeLayer(m));
        policeMarkers[id] = [];
        const stations =
          u.nearbyPoliceList && u.nearbyPoliceList.length ? u.nearbyPoliceList : [np];
        stations.forEach((s) => {
          const phone = s.phone || '999';
          policeMarkers[id].push(
            L.marker([+s.lat, +s.lng], { icon: policeIcon() })
              .addTo(map)
              .bindPopup(
                `<div style="font-size:12px;min-width:200px"><b style="color:#38bdf8">🚓 ${esc(s.name)}</b>
                <div style="color:#94a3b8;margin:4px 0">${fmtDist(s.distanceMeters)} from user</div>
                <div style="margin-bottom:4px"><a href="tel:${esc(phone)}" style="color:#34d399;font-weight:600;text-decoration:none">📞 ${esc(phone)}</a></div>
                <a href="https://www.google.com/maps/dir/${u.lat},${u.lng}/${s.lat},${s.lng}" target="_blank" rel="noopener noreferrer" style="color:#38bdf8;font-size:11px;font-weight:600">↗ Directions</a></div>`,
                { maxWidth: 280 },
              ),
          );
        });
      }

      if (entries.length === 1 && !followedUserId) {
        map.flyTo(cur, 15, { duration: 1 });
      }
    });
  }, [alerts, followedUserId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyTarget) return;
    if (flyTarget.bounds) {
      map.fitBounds(L.latLngBounds(flyTarget.bounds), { padding: [60, 60], maxZoom: 16 });
    } else if (flyTarget.lat != null && flyTarget.lng != null) {
      map.flyTo([+flyTarget.lat, +flyTarget.lng], flyTarget.zoom || 17, { duration: 0.8 });
    }
  }, [flyTarget]);

  return (
    <div className="flex-1 relative hidden sm:block">
      <div id="admin-map" ref={containerRef} className="absolute inset-0" />
      <div className="absolute top-4 right-4 z-[1000] panel p-3 text-[11px] text-slate-200 space-y-1.5">
        <div>🏁 SOS start point</div>
        <div>🔴 Movement trail</div>
        <div>🚨 Current position</div>
        <div>🚓 Police station</div>
      </div>
    </div>
  );
}
