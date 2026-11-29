'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

export default function AdminLoginModal({ isOpen, onSuccess }) {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      setPassword('');
      setError('');
      const t = setTimeout(() => inputRef.current?.focus(), 100);
      return () => clearTimeout(t);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  async function handleSubmit(e) {
    e?.preventDefault();
    if (submitting) return;
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Incorrect password. Try again.');
      }
      setPassword('');
      onSuccess();
    } catch (err) {
      setError(err.message || 'Incorrect password. Try again.');
      setPassword('');
      inputRef.current?.focus();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 backdrop-blur-md">
      <form onSubmit={handleSubmit} className="panel p-6 w-full max-w-sm mx-4 space-y-5 pop">
        <div className="text-center">
          <p className="text-4xl mb-2">🔐</p>
          <h3 className="text-lg font-bold text-white">Admin login</h3>
          <p className="text-xs text-slate-400 mt-1">
            Enter the password to open the live response dashboard.
          </p>
        </div>
        <input
          ref={inputRef}
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Admin password"
          className="field"
          autoComplete="current-password"
        />
        {error && <p className="text-xs text-red-400 font-semibold">{error}</p>}
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => router.push('/')}
            className="flex-1 px-4 py-2.5 rounded-xl bg-slate-800 text-slate-300 text-sm font-semibold hover:bg-slate-700"
          >
            Back to site
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="flex-1 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-bold"
          >
            {submitting ? 'Unlocking…' : 'Unlock'}
          </button>
        </div>
      </form>
    </div>
  );
}
