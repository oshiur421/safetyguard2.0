'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import AdminLoginModal from '../../components/AdminLoginModal';
import { getSocket } from '../../lib/socket';
import { fmtDist, timeAgo } from '../../lib/geo';

const AdminMap = dynamic(() => import('../../components/AdminMap'), { ssr: false });

export default function AdminPage() {
  const [adminUnlocked, setAdminUnlocked] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [alerts, setAlerts] = useState({});
  const [followedUserId, setFollowedUserId] = useState(null);
  const [flyTarget, setFlyTarget] = useState(null);
  const [, setTick] = useState(0);

  const knownAlertIdsRef = useRef(new Set());
  const audioCtxRef = useRef(null);

  function playAlertBeep() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtxRef.current) audioCtxRef.current = new Ctx();
      const ctx = audioCtxRef.current;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const t = ctx.currentTime;
      o.connect(g);
      g.connect(ctx.destination);
      o.type = 'sine';
      o.frequency.setValueAtTime(880, t);
      o.frequency.setValueAtTime(660, t + 0.1);
      o.frequency.setValueAtTime(880, t + 0.2);
      g.gain.setValueAtTime(0.3, t);
      g.gain.exponentialRampToValueAtTime(0.01, t + 0.4);
      o.start(t);
      o.stop(t + 0.4);
    } catch {
      /* audio not available — ignore */
    }
  }

  useEffect(() => {
    document.body.classList.add('overflow-hidden');
    return () => {
      document.body.classList.remove('overflow-hidden');
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 15000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('sg-admin-auth', { detail: { authenticated: adminUnlocked } }),
    );
  }, [adminUnlocked]);

  useEffect(() => {
    const onLogoutEvent = () => handleLogout();
    window.addEventListener('sg-admin-logout', onLogoutEvent);
    return () => window.removeEventListener('sg-admin-logout', onLogoutEvent);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/admin/status')
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        if (d.authenticated) {
          setAdminUnlocked(true);
          setShowModal(false);
        } else {
          setAdminUnlocked(false);
          setShowModal(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAdminUnlocked(false);
          setShowModal(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    function handleInitialData(data) {
      const safe = data || {};
      knownAlertIdsRef.current = new Set(Object.keys(safe));
      setAlerts(safe);
    }

    function handleUpdateAdmin(data) {
      const safe = data || {};
      const ids = Object.keys(safe);
      for (const id of ids) {
        if (!knownAlertIdsRef.current.has(id)) {
          playAlertBeep();
          break;
        }
      }
      knownAlertIdsRef.current = new Set(ids);
      setAlerts(safe);
      setFollowedUserId((prev) => (prev && !safe[prev] ? null : prev));
    }

    socket.on('initial-data', handleInitialData);
    socket.on('update-admin', handleUpdateAdmin);

    return () => {
      socket.off('initial-data', handleInitialData);
      socket.off('update-admin', handleUpdateAdmin);
    };
  }, []);

  function handleLoginSuccess() {
    setAdminUnlocked(true);
    setShowModal(false);
    // Reconnect so the WebSocket handshake sends the new sg_admin httpOnly cookie.
    const socket = getSocket();
    if (socket) {
      socket.disconnect();
      socket.connect();
    }
  }

  async function handleLogout() {
    try {
      await fetch('/api/admin/logout', { method: 'POST' });
    } finally {
      knownAlertIdsRef.current.clear();
      setAlerts({});
      setFollowedUserId(null);
      setAdminUnlocked(false);
      setShowModal(true);
      const socket = getSocket();
      if (socket) {
        socket.disconnect();
        socket.connect();
      }
    }
  }

  function toggleFollowUser(id) {
    setFollowedUserId((prev) => {
      if (prev === id) return null;
      const u = alerts[id];
      if (u) {
        setFlyTarget({ lat: u.lat, lng: u.lng, zoom: 17, ts: Date.now() });
      }
      return id;
    });
  }

  const entries = Object.entries(alerts || {});

  return (
    <>
      <section id="admin-view" className="h-[calc(100vh-76px)] mt-3">
        <div className="flex h-full">
          <aside className="w-full sm:w-[420px] shrink-0 border-r border-blue-400/20 flex flex-col bg-[#040d26]">
            <div className="px-5 py-4 border-b border-blue-400/20 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-2.5 h-2.5 rounded-full bg-red-500 blink" />
                <h2 className="font-bold text-white">Active SOS Alerts</h2>
                <span className="min-w-[22px] h-[22px] px-1.5 rounded-full bg-red-500/20 text-red-400 text-xs font-bold border border-red-500/30 flex items-center justify-center">
                  {entries.length}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-[10px] text-cyan-300 font-bold flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 blink" />
                  LIVE
                </span>
                {adminUnlocked && (
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="px-2.5 py-1 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-300 text-[11px] font-semibold border border-slate-700 transition"
                  >
                    Logout
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
              {!entries.length ? (
                <div className="flex flex-col items-center justify-center h-full text-center opacity-70">
                  <p className="text-4xl mb-2">🛡️</p>
                  <p className="text-slate-300 font-bold">No active alerts</p>
                  <p className="text-slate-500 text-xs mt-1">
                    All clear — monitoring in real time.
                  </p>
                </div>
              ) : (
                entries.map(([id, u]) => {
                  const pts = (u.pathHistory && u.pathHistory.length) || 1;
                  const isF = u.gender === 'Female';
                  const isM = u.gender === 'Male';
                  const border = isF
                    ? 'border-rose-500/40'
                    : isM
                      ? 'border-cyan-500/40'
                      : 'border-purple-500/40';
                  const gc = isF
                    ? 'text-rose-400'
                    : isM
                      ? 'text-cyan-400'
                      : 'text-purple-400';
                  const following = followedUserId === id;
                  const np = u.nearestPolice;

                  return (
                    <div
                      key={id}
                      onClick={() =>
                        setFlyTarget({ lat: u.lat, lng: u.lng, zoom: 17, ts: Date.now() })
                      }
                      className={`panel !rounded-2xl p-4 cursor-pointer border ${border} pop`}
                    >
                      <div className="flex items-start justify-between mb-2">
                        <div className="flex items-center gap-2">
                          <span className="text-lg">
                            {isF ? '♀️' : isM ? '♂️' : '⚧'}
                          </span>
                          <span className="font-bold text-sm text-white">{u.name}</span>
                        </div>
                        <span
                          className={`text-[10px] ${gc} font-bold uppercase px-2.5 py-0.5 rounded-full border border-slate-700 bg-[#030a1f]/80`}
                        >
                          {u.gender}
                        </span>
                      </div>

                      <div className="text-xs text-slate-300 space-y-1">
                        <div>📞 {u.phone}</div>
                        <div className="font-mono text-slate-400">
                          📍 {(+u.lat).toFixed(5)}, {(+u.lng).toFixed(5)}
                        </div>
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-2 row p-2.5 text-xs">
                        <div>
                          <span className="text-[10px] text-slate-500 block">Distance</span>
                          <b className="text-cyan-300 font-mono">
                            {fmtDist(u.distanceTraveled)}
                          </b>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-500 block">Speed</span>
                          <b className="text-amber-400 font-mono">{u.speed || 0} km/h</b>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-500 block">Breadcrumbs</span>
                          <b className="text-emerald-400 font-mono">{pts} pts</b>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-500 block">Started</span>
                          <b className="text-slate-300 font-mono">
                            {(u.startLocation && u.startLocation.time) || 'Just now'}
                          </b>
                        </div>
                      </div>

                      {np && (
                        <div className="mt-3 row p-3 text-xs border-blue-400/40">
                          <div className="flex items-center justify-between mb-1.5">
                            <b className="text-blue-300">🚓 Nearest police station</b>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 font-mono">
                              {fmtDist(np.distanceMeters)} away
                            </span>
                          </div>
                          <div className="font-bold text-white text-[13px] flex items-center justify-between">
                            <span>{np.name}</span>
                            <a
                              href={`tel:${np.phone || '999'}`}
                              onClick={(e) => e.stopPropagation()}
                              className="text-[11px] text-cyan-400 font-mono ml-2"
                            >
                              📞 {np.phone || '999'}
                            </a>
                          </div>
                          <div className="mt-2.5 flex gap-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setFlyTarget({
                                  bounds: [
                                    [+u.lat, +u.lng],
                                    [+np.lat, +np.lng],
                                  ],
                                  ts: Date.now(),
                                });
                              }}
                              className="flex-1 py-1.5 rounded-lg bg-blue-600/30 hover:bg-blue-600/50 text-blue-200 border border-blue-500/40 text-[11px] font-bold"
                            >
                              🗺️ Show on map
                            </button>
                            <a
                              href={`https://www.google.com/maps/dir/${u.lat},${u.lng}/${np.lat},${np.lng}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="flex-1 py-1.5 rounded-lg bg-[#030a1f] text-cyan-300 border border-cyan-500/30 text-[11px] font-bold text-center"
                            >
                              ↗ Directions
                            </a>
                          </div>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFollowUser(id);
                        }}
                        className={`w-full mt-3 py-1.5 rounded-lg text-xs font-semibold border border-cyan-500/20 text-slate-300 bg-[#030a1f]/80 ${
                          following ? 'following' : ''
                        }`}
                      >
                        {following
                          ? '🎯 Following (auto-pan on)'
                          : '🎥 Follow user (auto-pan)'}
                      </button>

                      <div className="mt-2.5 flex items-center justify-between text-xs pt-2 border-t border-blue-400/15">
                        <a
                          href={`https://www.google.com/maps?q=${u.lat},${u.lng}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="font-bold text-cyan-400"
                        >
                          Open in Google Maps ↗
                        </a>
                        <span className="text-[11px] text-slate-500">
                          {timeAgo(u.timestamp)}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>

          {adminUnlocked ? (
            <AdminMap
              alerts={alerts}
              followedUserId={followedUserId}
              flyTarget={flyTarget}
            />
          ) : (
            <div className="flex-1 relative hidden sm:flex items-center justify-center bg-[#030a1f]">
              <p className="text-sm text-slate-500">Authenticate to view live response map</p>
            </div>
          )}
        </div>
      </section>

      <AdminLoginModal isOpen={showModal} onSuccess={handleLoginSuccess} />
    </>
  );
}
