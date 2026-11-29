'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { getSocket } from '../lib/socket';
import { DHAKA, findNearestPoliceLocal, fmtDist, getDistanceMeters } from '../lib/geo';

const SosMap = dynamic(() => import('../components/SosMap'), { ssr: false });

const STATUS_CONFIG = {
  tracking: {
    dot: 'w-3 h-3 rounded-full bg-red-500 blink shrink-0',
    title: 'Live — your location is being shared',
    titleClass: 'font-bold text-sm text-red-400',
    sub: 'The response team can see your path and nearest police station.',
    border: 'rgba(239, 68, 68, 0.55)',
  },
  error: {
    dot: 'w-3 h-3 rounded-full bg-amber-500 shrink-0',
    title: 'Can’t find your GPS yet',
    titleClass: 'font-bold text-sm text-amber-400',
    sub: 'Turn on device location and allow it in the browser, or try test mode.',
    border: 'rgba(245, 158, 11, 0.55)',
  },
  idle: {
    dot: 'w-3 h-3 rounded-full bg-slate-500 shrink-0',
    title: 'Ready',
    titleClass: 'font-bold text-sm text-slate-200',
    sub: 'Enter your name below, then tap SOS.',
    border: 'rgba(80, 140, 255, 0.18)',
  },
};

export default function HomePage() {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [gender, setGender] = useState('Female');
  const [nameError, setNameError] = useState(false);

  const [isSOS, setIsSOS] = useState(false);
  const [isSimulating, setIsSimulating] = useState(false);
  const [statusState, setStatusState] = useState('idle');
  const [quickGpsStatus, setQuickGpsStatus] = useState('GPS ready');
  const [coordsDisplay, setCoordsDisplay] = useState('');
  const [simFeedback, setSimFeedback] = useState('');

  const [radarState, setRadarState] = useState('idle'); // 'idle' | 'preview' | 'tracking'
  const [radarCoords, setRadarCoords] = useState('—');
  const [radarSpeed, setRadarSpeed] = useState('0.0 km/h');
  const [radarDistance, setRadarDistance] = useState('0 m');
  const [nearestPolice, setNearestPolice] = useState(null);
  const [mapPos, setMapPos] = useState(null);
  const [pathHistory, setPathHistory] = useState([]);

  const nameInputRef = useRef(null);
  const isSOSRef = useRef(false);
  const isSimulatingRef = useRef(false);
  const watchIdRef = useRef(null);
  const heartbeatRef = useRef(null);
  const simIntervalRef = useRef(null);

  const currentLatRef = useRef(null);
  const currentLngRef = useRef(null);
  const currentSpeedRef = useRef(0);
  const currentDistRef = useRef(0);
  const lastEmittedLatRef = useRef(null);
  const lastEmittedLngRef = useRef(null);

  const simRef = useRef({
    lat: DHAKA[0],
    lng: DHAKA[1],
    steps: 0,
    totalDist: 0,
    lastTime: 0,
  });

  const formRef = useRef({ name: '', phone: '', gender: 'Female' });
  useEffect(() => {
    formRef.current = { name, phone, gender };
  }, [name, phone, gender]);

  function buildPayload(extra) {
    const f = formRef.current;
    return {
      name: f.name.trim() || 'Anonymous',
      gender: f.gender,
      phone: f.phone.trim() || 'N/A',
      ...extra,
    };
  }

  function updateRadarPreview(state, lat, lng, speed, dist, police) {
    setRadarState(state);
    if (state === 'idle') {
      setRadarCoords('—');
      setRadarSpeed('0.0 km/h');
      setRadarDistance('0 m');
      setNearestPolice(null);
      setMapPos(null);
      setPathHistory([]);
      return;
    }
    if (lat != null && lng != null) {
      setRadarCoords(`${(+lat).toFixed(4)}, ${(+lng).toFixed(4)}`);
      setMapPos({ lat: +lat, lng: +lng });
    }
    if (speed !== undefined) {
      setRadarSpeed(`${speed || 0} km/h`);
    }
    if (dist !== undefined) {
      setRadarDistance(fmtDist(dist));
    }
    if (police !== undefined) {
      setNearestPolice(police);
    } else if (lat != null && lng != null && !getSocket()?.connected) {
      setNearestPolice(findNearestPoliceLocal(lat, lng));
    }
  }

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return;

    function handleUpdateAdmin(data) {
      if (socket.id && data && data[socket.id]) {
        const u = data[socket.id];
        if (u.pathHistory) setPathHistory(u.pathHistory);
        if (u.nearestPolice) {
          updateRadarPreview(
            'tracking',
            u.lat,
            u.lng,
            u.speed,
            u.distanceTraveled,
            u.nearestPolice,
          );
        }
      }
    }

    socket.on('update-admin', handleUpdateAdmin);
    return () => {
      socket.off('update-admin', handleUpdateAdmin);
    };
  }, []);

  useEffect(() => {
    return () => {
      clearInterval(heartbeatRef.current);
      clearInterval(simIntervalRef.current);
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
      if (isSOSRef.current) {
        const socket = getSocket();
        socket?.emit('stop-sos');
      }
    };
  }, []);

  function previewCurrentLocation() {
    if (!navigator.geolocation) {
      setQuickGpsStatus('Geolocation not supported');
      return;
    }
    setQuickGpsStatus('Finding your location…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude: lat, longitude: lng, accuracy } = pos.coords;
        currentLatRef.current = lat;
        currentLngRef.current = lng;
        setQuickGpsStatus(`Locked · ±${Math.round(accuracy)} m accuracy`);
        setCoordsDisplay(`📍 ${lat.toFixed(6)}, ${lng.toFixed(6)}`);
        updateRadarPreview('preview', lat, lng, 0, 0);
      },
      () => {
        setQuickGpsStatus('Location blocked — allow it in your browser');
      },
      { enableHighAccuracy: true, timeout: 6000 },
    );
  }

  function startHeartbeat() {
    clearInterval(heartbeatRef.current);
    heartbeatRef.current = setInterval(() => {
      if (isSOSRef.current && currentLatRef.current !== null) {
        const socket = getSocket();
        socket?.emit(
          'sos-location',
          buildPayload({
            lat: currentLatRef.current,
            lng: currentLngRef.current,
            speed: currentSpeedRef.current || 0,
          }),
        );
      }
    }, 3000);
  }

  function startSOS(overrideName) {
    const effectiveName = (overrideName !== undefined ? overrideName : formRef.current.name).trim();
    if (!effectiveName) {
      setNameError(true);
      nameInputRef.current?.focus();
      return;
    }

    setNameError(false);
    isSOSRef.current = true;
    setIsSOS(true);
    lastEmittedLatRef.current = null;
    lastEmittedLngRef.current = null;
    currentDistRef.current = 0;

    setStatusState('tracking');
    updateRadarPreview('tracking', currentLatRef.current, currentLngRef.current, 0, 0);
    startHeartbeat();

    if (!navigator.geolocation) {
      setStatusState('error');
      return;
    }

    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        if (isSimulatingRef.current) return;
        const { latitude: lat, longitude: lng, accuracy, speed } = pos.coords;
        if (typeof accuracy === 'number' && accuracy > 35) return;

        if (lastEmittedLatRef.current !== null) {
          const d = getDistanceMeters(
            lastEmittedLatRef.current,
            lastEmittedLngRef.current,
            lat,
            lng,
          );
          if (d < 4) {
            currentSpeedRef.current = 0;
            setCoordsDisplay(`📍 ${lat.toFixed(6)}, ${lng.toFixed(6)} · Stationary`);
            updateRadarPreview('tracking', lat, lng, 0, currentDistRef.current);
            return;
          }
          currentDistRef.current += d;
        }

        lastEmittedLatRef.current = currentLatRef.current = lat;
        lastEmittedLngRef.current = currentLngRef.current = lng;
        currentSpeedRef.current = speed > 0 ? parseFloat((speed * 3.6).toFixed(1)) : 0;

        setCoordsDisplay(
          `📍 ${lat.toFixed(6)}, ${lng.toFixed(6)} · ${currentSpeedRef.current} km/h`,
        );
        updateRadarPreview(
          'tracking',
          lat,
          lng,
          currentSpeedRef.current,
          currentDistRef.current,
        );

        const socket = getSocket();
        socket?.emit(
          'sos-location',
          buildPayload({ lat, lng, speed: currentSpeedRef.current }),
        );
      },
      () => {
        if (!isSimulatingRef.current && currentLatRef.current === null) {
          setStatusState('error');
        }
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 5000 },
    );
  }

  function stopSimulation() {
    clearInterval(simIntervalRef.current);
    simIntervalRef.current = null;
    isSimulatingRef.current = false;
    setIsSimulating(false);
    setSimFeedback('');
  }

  function stopSOS() {
    isSOSRef.current = false;
    setIsSOS(false);
    stopSimulation();
    clearInterval(heartbeatRef.current);
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    const socket = getSocket();
    socket?.emit('stop-sos');
    setStatusState('idle');
    updateRadarPreview('idle');
    setCoordsDisplay('');
    currentLatRef.current = null;
    currentLngRef.current = null;
    lastEmittedLatRef.current = null;
    lastEmittedLngRef.current = null;
    currentSpeedRef.current = 0;
    currentDistRef.current = 0;
  }

  function toggleSOS() {
    if (isSOSRef.current) stopSOS();
    else startSOS();
  }

  function toggleSimulation() {
    if (isSimulatingRef.current) {
      stopSimulation();
      return;
    }

    let activeName = formRef.current.name;
    if (!isSOSRef.current) {
      if (!activeName.trim()) {
        activeName = `Demo User (${Math.floor(Math.random() * 899 + 100)})`;
        setName(activeName);
        formRef.current = { ...formRef.current, name: activeName };
      }
      startSOS(activeName);
    }

    isSimulatingRef.current = true;
    setIsSimulating(true);
    setStatusState('tracking');

    const startLat = currentLatRef.current !== null ? +currentLatRef.current : DHAKA[0];
    const startLng = currentLngRef.current !== null ? +currentLngRef.current : DHAKA[1];
    currentLatRef.current = lastEmittedLatRef.current = startLat;
    currentLngRef.current = lastEmittedLngRef.current = startLng;
    currentSpeedRef.current = 0;

    simRef.current = {
      lat: startLat,
      lng: startLng,
      steps: 0,
      totalDist: 0,
      lastTime: Date.now(),
    };

    setSimFeedback('🚶 Simulator active…');
    updateRadarPreview('tracking', startLat, startLng, 0, 0);

    const socket = getSocket();
    socket?.emit('sos-location', buildPayload({ lat: startLat, lng: startLng, speed: 0 }));

    simIntervalRef.current = setInterval(() => {
      const sim = simRef.current;
      sim.steps += 1;
      const pLat = sim.lat;
      const pLng = sim.lng;
      const now = Date.now();
      const dt = Math.max(1, (now - sim.lastTime) / 1000);
      sim.lastTime = now;

      sim.lat = +(sim.lat + 0.00025).toFixed(6);
      sim.lng = +(sim.lng + 0.00025).toFixed(6);
      currentLatRef.current = lastEmittedLatRef.current = sim.lat;
      currentLngRef.current = lastEmittedLngRef.current = sim.lng;

      const step = getDistanceMeters(pLat, pLng, sim.lat, sim.lng);
      sim.totalDist += step;
      currentSpeedRef.current = +((step / dt) * 3.6).toFixed(1);

      setCoordsDisplay(
        `📍 ${sim.lat.toFixed(6)}, ${sim.lng.toFixed(6)} · ${currentSpeedRef.current} km/h`,
      );
      setSimFeedback(
        `🚶 Step ${sim.steps} · ${Math.round(sim.totalDist)} m · ${currentSpeedRef.current} km/h`,
      );
      updateRadarPreview(
        'tracking',
        sim.lat,
        sim.lng,
        currentSpeedRef.current,
        sim.totalDist,
      );

      getSocket()?.emit(
        'sos-location',
        buildPayload({ lat: sim.lat, lng: sim.lng, speed: currentSpeedRef.current }),
      );
    }, 1500);
  }

  const banner = STATUS_CONFIG[statusState];

  return (
    <section id="user-view">
      <div
        id="share"
        className="max-w-7xl mx-auto px-4 sm:px-6 pt-10 pb-14 grid lg:grid-cols-12 gap-10 items-start scroll-mt-24"
      >
        {/* Hero / reassurance */}
        <div className="order-2 lg:col-span-6 space-y-7 lg:pt-6">
          <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-blue-400/30 bg-blue-500/10 text-sm text-sky-200 font-medium">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
            Women&apos;s Safety Live Map
          </span>
          <h1 className="text-5xl sm:text-6xl xl:text-7xl font-extrabold tracking-tight leading-[1.05] text-white">
            Feeling unsafe?
            <br />
            <span className="grad">We’re right with you.</span>
          </h1>
          <p className="text-lg text-slate-300 leading-relaxed max-w-xl">
            Enter your name, tap SOS, and the ShurokkhaAI response team sees your live location
            and the nearest police station instantly.
          </p>

          <ol className="space-y-3 max-w-xl">
            <li className="row flex items-center gap-4 p-4">
              <span className="w-10 h-10 shrink-0 rounded-xl bg-blue-500/20 border border-blue-400/30 text-cyan-300 font-bold flex items-center justify-center">
                1
              </span>
              <div>
                <p className="font-bold text-white">Type your name</p>
                <p className="text-sm text-slate-400">
                  Phone number is optional but helps us call you.
                </p>
              </div>
            </li>
            <li className="row flex items-center gap-4 p-4">
              <span className="w-10 h-10 shrink-0 rounded-xl bg-blue-500/20 border border-blue-400/30 text-cyan-300 font-bold flex items-center justify-center">
                2
              </span>
              <div>
                <p className="font-bold text-white">Tap the SOS button</p>
                <p className="text-sm text-slate-400">
                  Allow location when your browser asks.
                </p>
              </div>
            </li>
            <li className="row flex items-center gap-4 p-4">
              <span className="w-10 h-10 shrink-0 rounded-xl bg-blue-500/20 border border-blue-400/30 text-cyan-300 font-bold flex items-center justify-center">
                3
              </span>
              <div>
                <p className="font-bold text-white">Help is guided to you</p>
                <p className="text-sm text-slate-400">
                  Tap “I’m Safe” anytime to stop sharing.
                </p>
              </div>
            </li>
          </ol>

          <div className="flex flex-wrap gap-3 text-sm text-slate-300">
            <span className="row px-4 py-2">🔒 Sharing starts only when you tap</span>
            <span className="row px-4 py-2">🚓 Nearest police station detected</span>
          </div>
        </div>

        {/* Main action card */}
        <div className="order-1 lg:col-span-6">
          <div className="panel p-6 sm:p-8 space-y-6 shadow-2xl shadow-blue-950/60">
            <div className="flex items-start justify-between gap-4 pb-5 border-b border-blue-400/15">
              <div>
                <p className="text-xs font-bold tracking-[.2em] text-cyan-400">EMERGENCY SOS</p>
                <h2 className="text-2xl font-extrabold text-white mt-1">
                  Share your live location
                </h2>
              </div>
              <span
                className={
                  radarState === 'tracking'
                    ? 'shrink-0 text-xs px-3 py-1.5 rounded-full bg-red-500/20 border border-red-500/40 text-red-300 font-semibold flex items-center gap-1.5'
                    : radarState === 'preview'
                      ? 'shrink-0 text-xs px-3 py-1.5 rounded-full bg-cyan-500/20 border border-cyan-500/40 text-cyan-300 font-semibold flex items-center gap-1.5'
                      : 'shrink-0 text-xs px-3 py-1.5 rounded-full bg-slate-900/80 border border-slate-600 text-slate-300 font-semibold flex items-center gap-1.5'
                }
              >
                <span
                  className={
                    radarState === 'tracking'
                      ? 'w-2 h-2 rounded-full bg-red-500 blink'
                      : radarState === 'preview'
                        ? 'w-2 h-2 rounded-full bg-cyan-400'
                        : 'w-2 h-2 rounded-full bg-slate-500'
                  }
                />
                <span>
                  {radarState === 'tracking'
                    ? 'Sharing live'
                    : radarState === 'preview'
                      ? 'GPS locked'
                      : 'Not sharing'}
                </span>
              </span>
            </div>

            {/* Status banner */}
            <div
              className="row px-4 py-3.5 flex items-center gap-3 transition-all"
              style={{ borderColor: banner.border }}
            >
              <span className={banner.dot} />
              <div>
                <p className={banner.titleClass}>{banner.title}</p>
                <p className="text-xs text-slate-400">{banner.sub}</p>
              </div>
            </div>

            {/* Form */}
            <div className="space-y-4">
              <label className="block">
                <span className="text-sm font-semibold text-slate-200">
                  Your full name <span className="text-red-400">*</span>
                </span>
                <input
                  ref={nameInputRef}
                  type="text"
                  autoComplete="name"
                  placeholder="e.g. Nusrat Jahan"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (nameError && e.target.value.trim()) setNameError(false);
                  }}
                  className={`field mt-1.5 ${nameError ? 'err' : ''}`}
                />
                {nameError && (
                  <span className="text-xs text-red-400 mt-1 block">
                    Please enter your name so we know who needs help.
                  </span>
                )}
              </label>

              <div className="grid sm:grid-cols-2 gap-4">
                <label className="block">
                  <span className="text-sm font-semibold text-slate-200">
                    Phone <span className="text-slate-500 font-normal">(optional)</span>
                  </span>
                  <input
                    type="tel"
                    autoComplete="tel"
                    placeholder="01XXXXXXXXX"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="field mt-1.5"
                  />
                </label>
                <label className="block">
                  <span className="text-sm font-semibold text-slate-200">Gender</span>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value)}
                    className="field mt-1.5 cursor-pointer"
                  >
                    <option value="Female">Female</option>
                    <option value="Male">Male</option>
                    <option value="Other">Other</option>
                  </select>
                </label>
              </div>

              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={previewCurrentLocation}
                  className="text-sm font-semibold text-cyan-400 hover:text-cyan-300"
                >
                  📍 Check my GPS first
                </button>
                <span className="text-xs text-slate-500 text-right">{quickGpsStatus}</span>
              </div>
            </div>

            {/* SOS button */}
            <div className="flex flex-col items-center gap-3 pt-2">
              <div className="relative w-52 h-52 flex items-center justify-center">
                {isSOS && (
                  <span>
                    <span className="ring" />
                    <span className="ring" />
                  </span>
                )}
                <button
                  type="button"
                  onClick={toggleSOS}
                  aria-label="Start or stop sharing live location"
                  className={`${
                    isSOS ? 'sos-green' : 'sos-red'
                  } relative z-10 w-48 h-48 rounded-full text-white flex flex-col items-center justify-center gap-0.5 border-4 border-white/25 transition hover:scale-105 active:scale-95 select-none`}
                >
                  <svg
                    className="w-10 h-10 mb-1"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth="2.2"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M12 9v4m0 4h.01M10.3 3.9 2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"
                    />
                  </svg>
                  <span
                    className={`${
                      isSOS ? 'text-2xl' : 'text-3xl'
                    } font-extrabold tracking-wide`}
                  >
                    {isSOS ? 'I’M SAFE' : 'SOS'}
                  </span>
                  <span className="text-xs font-medium opacity-90">
                    {isSOS ? 'Tap to stop sharing' : 'Tap to share location'}
                  </span>
                </button>
              </div>

              <p className="text-xs text-cyan-300 font-mono min-h-[1.25rem] text-center font-semibold">
                {coordsDisplay}
              </p>

              {/* Live readout */}
              <div className="grid grid-cols-3 gap-2 w-full text-center">
                <div className="row py-2.5">
                  <p className="text-[11px] text-slate-400">Speed</p>
                  <p className="text-amber-400 font-bold text-sm font-mono">{radarSpeed}</p>
                </div>
                <div className="row py-2.5">
                  <p className="text-[11px] text-slate-400">Distance</p>
                  <p className="text-sky-400 font-bold text-sm font-mono">{radarDistance}</p>
                </div>
                <div className="row py-2.5">
                  <p className="text-[11px] text-slate-400">Position</p>
                  <p className="text-cyan-300 font-bold text-[11px] font-mono truncate px-1 pt-0.5">
                    {radarCoords}
                  </p>
                </div>
              </div>

              {nearestPolice && nearestPolice.name && (
                <div className="w-full row px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm border-blue-400/40">
                  <div className="min-w-0 flex items-center gap-2">
                    <span className="flex items-center gap-2 text-blue-200 font-semibold truncate">
                      🚓 <span className="truncate">{nearestPolice.name}</span>
                    </span>
                    <span className="text-xs font-bold text-cyan-300 font-mono shrink-0">
                      {fmtDist(nearestPolice.distanceMeters)} away
                    </span>
                  </div>
                  <a
                    href={`tel:${nearestPolice.phone || '999'}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-emerald-300 text-xs font-bold font-mono shrink-0 transition"
                  >
                    📞 {nearestPolice.phone || '999'}
                  </a>
                </div>
              )}

              {mapPos && (
                <SosMap
                  lat={mapPos.lat}
                  lng={mapPos.lng}
                  pathHistory={pathHistory}
                  nearestPolice={nearestPolice}
                  isSOS={isSOS}
                />
              )}

              {/* Simulator */}
              <button
                type="button"
                onClick={toggleSimulation}
                className={
                  isSimulating
                    ? 'mt-1 px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 bg-amber-500/20 text-amber-300 border border-amber-500/60 animate-pulse'
                    : 'mt-1 px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 row text-slate-400 hover:text-white'
                }
              >
                <span>{isSimulating ? '⏹️' : '🚶'}</span>
                <span>
                  {isSimulating ? 'Stop simulation' : 'Simulate movement (test mode)'}
                </span>
              </button>
              <p className="text-[11px] text-amber-400 font-medium min-h-[1rem] text-center">
                {simFeedback}
              </p>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed text-center border-t border-blue-400/15 pt-4">
              Keep this tab open with GPS and internet on. In a life-threatening emergency always{' '}
              <a href="tel:999" className="font-bold text-red-400">
                call 999
              </a>{' '}
              first.
            </p>
          </div>
        </div>
      </div>

      {/* How it works */}
      <section id="how" className="max-w-7xl mx-auto px-4 sm:px-6 pb-14 scroll-mt-24">
        <div className="grid md:grid-cols-3 gap-5">
          <div className="panel p-6">
            <p className="text-2xl mb-2">📍</p>
            <h3 className="font-bold text-white text-lg">Initial location saved</h3>
            <p className="text-sm text-slate-400 mt-1.5">
              Your starting point is recorded the moment you tap SOS.
            </p>
          </div>
          <div className="panel p-6">
            <p className="text-2xl mb-2">🛣️</p>
            <h3 className="font-bold text-white text-lg">Live path &amp; police lookup</h3>
            <p className="text-sm text-slate-400 mt-1.5">
              Your movement trail, speed and nearest stations update continuously.
            </p>
          </div>
          <div className="panel p-6">
            <p className="text-2xl mb-2">🛡️</p>
            <h3 className="font-bold text-white text-lg">Admin team responds</h3>
            <p className="text-sm text-slate-400 mt-1.5">
              Our response center follows your route on the emergency map.
            </p>
          </div>
        </div>
      </section>

      <footer className="border-t border-blue-400/15 bg-[#030a1f]/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col md:flex-row justify-between gap-4 text-sm text-slate-400">
          <p>
            Police{' '}
            <a href="tel:999" className="font-bold text-red-400">
              999
            </a>{' '}
            · Women helpline{' '}
            <a href="tel:109" className="font-bold text-cyan-400">
              109
            </a>
          </p>
          <p>© 2026 ShurokkhaAI. All rights reserved.</p>
        </div>
      </footer>
    </section>
  );
}
