'use client';

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { DHAKA, esc, fmtDist } from '../lib/geo';

function createPin(size, inner, bg, border, glow) {
  return L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
    html: `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${bg};border:2.5px solid ${border};box-shadow:0 0 14px ${glow};display:flex;align-items:center;justify-content:center;font-size:${size * 0.45}px">${inner}</div>`,
  });
}

export default function SosMap({ lat, lng, pathHistory, nearestPolice, isSOS }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layersRef = useRef({
    userMarker: null,
    trailLine: null,
    policeMarker: null,
    policeLine: null,
  });

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const center = lat != null && lng != null ? [lat, lng] : DHAKA;
    const map = L.map(containerRef.current, {
      zoomControl: true,
      attributionControl: false,
    }).setView(center, 15);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
    }).addTo(map);

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layersRef.current = {
        userMarker: null,
        trailLine: null,
        policeMarker: null,
        policeLine: null,
      };
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || lat == null || lng == null) return;

    const cur = [+lat, +lng];
    const layers = layersRef.current;

    const userIcon = createPin(
      34,
      isSOS ? '🚨' : '📍',
      isSOS ? 'radial-gradient(circle,#f43f5e,#081226)' : 'linear-gradient(135deg,#06b6d4,#081226)',
      '#fff',
      isSOS ? 'rgba(244,63,94,.85)' : 'rgba(34,211,238,.8)',
    );

    if (layers.userMarker) {
      layers.userMarker.setLatLng(cur);
      layers.userMarker.setIcon(userIcon);
    } else {
      layers.userMarker = L.marker(cur, { icon: userIcon }).addTo(map);
    }

    const pts =
      Array.isArray(pathHistory) && pathHistory.length > 0
        ? pathHistory.map((p) => (Array.isArray(p) ? [+p[0], +p[1]] : [+p.lat, +p.lng]))
        : [cur];

    if (pts.length > 1) {
      if (layers.trailLine) {
        layers.trailLine.setLatLngs(pts);
      } else {
        layers.trailLine = L.polyline(pts, {
          color: '#ef4444',
          weight: 4,
          opacity: 0.9,
          className: 'live-trail',
        }).addTo(map);
      }
    } else if (layers.trailLine) {
      map.removeLayer(layers.trailLine);
      layers.trailLine = null;
    }

    if (nearestPolice && nearestPolice.lat != null && nearestPolice.lng != null) {
      const pp = [+nearestPolice.lat, +nearestPolice.lng];
      const policeIcon = createPin(
        32,
        '🚓',
        'linear-gradient(135deg,#1d4ed8,#081226)',
        '#93c5fd',
        'rgba(37,99,235,.9)',
      );
      const phone = nearestPolice.phone || '999';
      const popupHtml = `<div style="font-size:12px;min-width:190px"><b style="color:#38bdf8">🚓 ${esc(nearestPolice.name)}</b><div style="color:#94a3b8;margin:3px 0">${fmtDist(nearestPolice.distanceMeters)} away</div><div><a href="tel:${esc(phone)}" style="color:#34d399;font-weight:600;text-decoration:none">📞 ${esc(phone)}</a></div></div>`;

      if (layers.policeMarker) {
        layers.policeMarker.setLatLng(pp);
        layers.policeMarker.setPopupContent(popupHtml);
      } else {
        layers.policeMarker = L.marker(pp, { icon: policeIcon }).addTo(map).bindPopup(popupHtml);
      }

      if (layers.policeLine) {
        layers.policeLine.setLatLngs([cur, pp]);
      } else {
        layers.policeLine = L.polyline([cur, pp], {
          color: '#38bdf8',
          weight: 2,
          opacity: 0.85,
          dashArray: '6, 8',
        }).addTo(map);
      }

      map.fitBounds(L.latLngBounds([cur, pp]), { padding: [32, 32], maxZoom: 15 });
    } else {
      if (layers.policeMarker) {
        map.removeLayer(layers.policeMarker);
        layers.policeMarker = null;
      }
      if (layers.policeLine) {
        map.removeLayer(layers.policeLine);
        layers.policeLine = null;
      }
      map.setView(cur, 15);
    }
  }, [lat, lng, pathHistory, nearestPolice, isSOS]);

  return (
    <div className="w-full h-48 rounded-2xl overflow-hidden border border-blue-400/25 relative">
      <div ref={containerRef} className="w-full h-full z-[1]" />
    </div>
  );
}
