import { Emitter } from '../shared/emitter';
import { closeSilently, createBrowserSocket, type SocketLike } from '../shared/socket';
import type { MovementId } from '../movements/movements';
import type { ConnectionState, ExecutionResult, ProsthesisAdapter } from './ProsthesisAdapter';
import { encodePing, encodePose, parseDeviceMessage } from './protocol';

export interface WebSocketAdapterOptions {
  ackTimeoutMs: number;
  heartbeatMs: number;
  staleMs: number;
  reconnectMs: number;
  createSocket: (url: string) => SocketLike;
}

const DEFAULTS: WebSocketAdapterOptions = {
  ackTimeoutMs: 1500,
  heartbeatMs: 1000,
  staleMs: 3500,
  reconnectMs: 2000,
  createSocket: createBrowserSocket,
};

interface Pending {
  frame: string;
  start: number;
  resolve: (r: ExecutionResult) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class WebSocketAdapter implements ProsthesisAdapter {
  readonly name = 'Raspberry Pi';
  readonly simulated = false;

  private readonly opts: WebSocketAdapterOptions;
  private socket: SocketLike | null = null;
  private seq = 0;
  private pending = new Map<number, Pending>();
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private lastMessageAt = 0;
  private wanted = false;
  private state: ConnectionState = { status: 'disconnected', detail: null };
  private emitter = new Emitter<ConnectionState>();

  constructor(
    readonly url: string,
    options: Partial<WebSocketAdapterOptions> = {},
  ) {
    this.opts = { ...DEFAULTS, ...options };
  }

  async connect(): Promise<void> {
    this.wanted = true;
    if (!this.socket) this.open();
  }

  async disconnect(): Promise<void> {
    this.wanted = false;
    this.clearReconnect();
    this.teardown('Desconectado.');
    this.setState({ status: 'disconnected', detail: null });
  }

  getConnection(): ConnectionState {
    return this.state;
  }

  subscribeConnection(listener: (state: ConnectionState) => void): () => void {
    return this.emitter.subscribe(listener);
  }

  execute(movement: MovementId): Promise<ExecutionResult> {
    const seq = ++this.seq;
    const frame = encodePose(seq, movement);
    if (this.state.status !== 'connected' || !this.socket) {
      return Promise.resolve({ ok: false, frame, latencyMs: 0, error: 'Raspberry Pi não conectado.' });
    }
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(seq);
        resolve({ ok: false, frame, latencyMs: this.opts.ackTimeoutMs, error: 'Sem confirmação do Raspberry Pi.' });
      }, this.opts.ackTimeoutMs);
      this.pending.set(seq, { frame, start: performance.now(), resolve, timer });
      try {
        this.socket!.send(frame);
      } catch (err) {
        this.settle(seq, false, `Falha ao enviar: ${(err as Error).message}`);
      }
    });
  }

  private open() {
    this.setState({ status: 'connecting', detail: this.url });
    let socket: SocketLike;
    try {
      socket = this.opts.createSocket(this.url);
    } catch (err) {
      this.setState({ status: 'error', detail: `Endereço inválido: ${(err as Error).message}` });
      return;
    }
    this.socket = socket;
    socket.onopen = () => {
      this.lastMessageAt = Date.now();
      this.startHeartbeat();
    };
    socket.onmessage = (event) => this.onMessage(event.data);
    socket.onerror = () => {};
    socket.onclose = (event) => {
      if (this.socket !== socket) return;
      const reason = event.reason ? ` (${event.reason})` : '';
      this.teardown('Conexão perdida.');
      if (!this.wanted) return;
      this.setState({ status: 'error', detail: `Sem conexão com ${this.url}${reason}. Tentando de novo…` });
      this.reconnectTimer = setTimeout(() => {
        this.reconnectTimer = null;
        if (this.wanted && !this.socket) this.open();
      }, this.opts.reconnectMs);
    };
  }

  private onMessage(data: unknown) {
    this.lastMessageAt = Date.now();
    const msg = parseDeviceMessage(data);
    if (!msg) return;
    if (msg.type === 'hello') {
      this.setState({ status: 'connected', detail: `driver: ${msg.driver}` });
    } else if (msg.type === 'ack' && msg.seq !== null) {
      this.settle(msg.seq, msg.ok, msg.error);
    }
  }

  private settle(seq: number, ok: boolean, error?: string) {
    const p = this.pending.get(seq);
    if (!p) return;
    clearTimeout(p.timer);
    this.pending.delete(seq);
    p.resolve({ ok, frame: p.frame, latencyMs: Math.round(performance.now() - p.start), error: ok ? undefined : error });
  }

  private startHeartbeat() {
    this.stopHeartbeat();
    this.heartbeat = setInterval(() => {
      if (!this.socket) return;
      if (Date.now() - this.lastMessageAt > this.opts.staleMs) {
        this.socket.close();
        this.socket.onclose?.({ reason: 'sem resposta' });
        return;
      }
      try {
        this.socket.send(encodePing(++this.seq));
      } catch {}
    }, this.opts.heartbeatMs);
  }

  private stopHeartbeat() {
    if (this.heartbeat !== null) clearInterval(this.heartbeat);
    this.heartbeat = null;
  }

  private clearReconnect() {
    if (this.reconnectTimer !== null) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  private teardown(reason: string) {
    this.stopHeartbeat();
    const socket = this.socket;
    this.socket = null;
    if (socket) closeSilently(socket);
    for (const seq of [...this.pending.keys()]) this.settle(seq, false, reason);
  }

  private setState(state: ConnectionState) {
    this.state = state;
    this.emitter.emit(state);
  }
}
