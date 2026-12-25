export interface SocketLike {
  send(data: string): void;
  close(): void;
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code?: number; reason?: string }) => void) | null;
  onerror: (() => void) | null;
}

export const createBrowserSocket = (url: string) => new WebSocket(url) as unknown as SocketLike;

export function closeSilently(socket: SocketLike) {
  socket.onclose = null;
  socket.onmessage = null;
  socket.onopen = null;
  try {
    socket.close();
  } catch {}
}
