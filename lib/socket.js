'use client';

import { io } from 'socket.io-client';

let socketInstance = null;

export function getSocket() {
  if (typeof window === 'undefined') return null;
  if (!socketInstance) {
    const socketUrl = process.env.NEXT_PUBLIC_SOCKET_URL?.trim();
    const opts = {
      transports: ['polling', 'websocket'],
    };
    socketInstance = socketUrl ? io(socketUrl, opts) : io(opts);
  }
  return socketInstance;
}
