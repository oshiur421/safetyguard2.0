'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { getSocket } from '../lib/socket';

export default function Navbar() {
  const pathname = usePathname();
  const isAdmin = pathname === '/admin';
  const [socketConnected, setSocketConnected] = useState(false);
  const [adminAuthenticated, setAdminAuthenticated] = useState(false);

  useEffect(() => {
    if (!isAdmin) return;

    const socket = getSocket();
    if (socket) {
      setSocketConnected(socket.connected);
      const onConnect = () => setSocketConnected(true);
      const onDisconnect = () => setSocketConnected(false);
      socket.on('connect', onConnect);
      socket.on('disconnect', onDisconnect);

      const onAuthChange = (e) => {
        setAdminAuthenticated(Boolean(e?.detail?.authenticated));
      };
      window.addEventListener('sg-admin-auth', onAuthChange);

      return () => {
        socket.off('connect', onConnect);
        socket.off('disconnect', onDisconnect);
        window.removeEventListener('sg-admin-auth', onAuthChange);
      };
    }
  }, [isAdmin]);

  return (
    <header className="sticky top-0 z-50 px-3 sm:px-6 pt-3">
      <nav className="max-w-7xl mx-auto flex items-center justify-between gap-3 rounded-2xl border border-blue-400/25 bg-[#050f2b]/85 backdrop-blur-xl px-4 sm:px-5 py-3">
        {/* Brand Logo & Title */}
        <Link href="/" className="flex items-center gap-3">
          <span className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-400/50 flex items-center justify-center">
            <svg className="w-6 h-6 text-emerald-400" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5l-8-3Zm0 3.2 4.9 1.8V11c0 3.4-2 6.4-4.9 7.8V5.2Z" />
            </svg>
          </span>
          <span>
            <span className="block text-xl font-extrabold leading-tight text-white">
              SAFETY<span className="text-cyan-400">GUARD</span>
            </span>
            <span className="hidden sm:block text-[10px] font-semibold tracking-[.2em] text-slate-400">
              INTELLIGENT SAFETY PLATFORM
            </span>
          </span>
        </Link>

        {/* Right Nav Controls */}
        {!isAdmin ? (
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="inline-flex items-center gap-2 px-3 py-2 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-xs sm:text-sm font-semibold">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
              <span className="hidden sm:inline">GPS Network Online</span>
              <span className="sm:hidden">GPS Active</span>
            </div>
            <a
              href="tel:999"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs sm:text-sm font-bold shadow-lg shadow-red-600/30 transition"
            >
              📞 999 Emergency
            </a>
          </div>
        ) : (
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-blue-950/70 border border-cyan-500/40 text-cyan-300 text-xs font-bold">
              <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
              <span className="hidden sm:inline">Admin Command Center</span>
              <span className="sm:hidden">Admin</span>
            </span>
            <span
              className={`hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border ${
                socketConnected
                  ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                  : 'bg-amber-500/15 border-amber-400/40 text-amber-300'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  socketConnected ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
                }`}
              />
              {socketConnected ? 'Connected' : 'Connecting…'}
            </span>
            <Link
              href="/"
              className="px-3 py-2 rounded-xl text-slate-300 hover:text-white text-xs font-semibold transition"
            >
              ← Public site
            </Link>
            {adminAuthenticated && (
              <button
                type="button"
                onClick={() => window.dispatchEvent(new Event('sg-admin-logout'))}
                className="px-3 py-1.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition"
              >
                Logout
              </button>
            )}
          </div>
        )}
      </nav>
    </header>
  );
}
