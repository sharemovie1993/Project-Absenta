import { useEffect, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { useParentAuthStore } from '../../../store/parentAuthStore';
import { ParentSocketContext } from '../hooks/useParentSocket';
import { getActiveServerOrigin, isCapacitorApp } from '../../../services/serverConfig';

export const ParentSocketProvider = ({ children }: { children: React.ReactNode }) => {
  const { token } = useParentAuthStore();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    if (!token) {
      if (socket) {
        socket.disconnect();
        setSocket(null);
        setIsConnected(false);
      }
      return;
    }

    // Gunakan SSOT getActiveServerOrigin() agar Android APK tidak salah sambung ke localhost
    const baseRaw = (import.meta as any).env?.VITE_SOCKET_URL || (import.meta as any).env?.VITE_API_BASE_URL;
    let base = baseRaw ? String(baseRaw).replace(/\/$/, '') : '';
    if (isCapacitorApp()) {
      base = getActiveServerOrigin();
    } else if (!base || (!base.startsWith('http://') && !base.startsWith('https://'))) {
      base = getActiveServerOrigin() || window.location.origin;
    }
    const useApiPath = /\/api$/.test(base) || base.includes('/api/');
    const socketUrl = useApiPath ? base.split('/api')[0] : base;
    const path = '/socket.io';

    const newSocket = io(socketUrl, {
      path,
      auth: {
        token: token 
      },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
    });

    newSocket.on('connect', () => {
      console.log('[ParentSocket] Connected', newSocket.id);
      setIsConnected(true);
    });

    newSocket.on('disconnect', (reason) => {
      console.log('[ParentSocket] Disconnected:', reason);
      setIsConnected(false);
    });

    newSocket.on('connect_error', (err) => {
      console.error('[ParentSocket] Connection error:', err.message);
      if (err.message.includes('Unauthorized') || err.message.includes('token')) {
        console.warn('[ParentSocket] Auth failed, stopping reconnection');
        newSocket.disconnect();
      }
      setIsConnected(false);
    });

    setSocket(newSocket);

    return () => {
      newSocket.disconnect();
    };
  }, [token]);

  return (
    <ParentSocketContext.Provider value={{ socket, isConnected }}>
      {children}
    </ParentSocketContext.Provider>
  );
};
