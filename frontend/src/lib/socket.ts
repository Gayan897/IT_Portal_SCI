import { io, Socket } from 'socket.io-client';

let socket: Socket | null = null;
let authenticatedUserId: string | null = null;

function resolveSocketOrigin(): string {
  const explicit = import.meta.env.VITE_SOCKET_URL;
  if (explicit) return explicit;

  const apiUrl = import.meta.env.VITE_API_URL;
  if (apiUrl && /^https?:\/\//i.test(apiUrl)) {
    try {
      return new URL(apiUrl).origin;
    } catch {
      // fallback to current origin
    }
  }
  return window.location.origin;
}

export const getSocket = (): Socket => {
  if (!socket) {
    socket = io(resolveSocketOrigin(), {
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      autoConnect: false,
    });

    socket.on('connect', () => {
      if (authenticatedUserId) {
        socket?.emit('authenticate', { userId: authenticatedUserId });
      }
    });
  }
  return socket;
};

export const connectSocket = (userId: string) => {
  if (!userId) return;
  authenticatedUserId = userId;
  const s = getSocket();
  if (s.connected) {
    s.emit('authenticate', { userId });
  } else {
    s.connect();
  }
};

export const disconnectSocket = () => {
  authenticatedUserId = null;
  if (socket) {
    socket.disconnect();
    socket = null;
  }
};
