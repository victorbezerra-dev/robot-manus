import { Emitter } from '../shared/emitter';
import { closeSilently, createBrowserSocket, type SocketLike } from '../shared/socket';
import type { CommandEvent, CommandListener, InputProvider } from './types';

export const EEG_URL = 'ws://127.0.0.1:8766';
export const EEG_HISTORY = 60;
export const EEG_SIGNAL_POINTS = 1240;

export type EegLink = 'off' | 'connecting' | 'connected' | 'error';
export type EegPhase = 'waiting' | 'idle' | 'calibrating' | 'ready' | 'weak';

export interface EegStatus {
  link: EegLink;
  phase: EegPhase | null;
  eyes: 'open' | 'closed' | null;
  separation: number | null;
}

export interface EegMetrics {
  ratios: readonly number[];
  threshold: number | null;
  spectrum: readonly number[];
  signal: readonly number[];
}

export interface EegProviderOptions {
  url: string;
  reconnectMs: number;
  createSocket: (url: string) => SocketLike;
}

const DEFAULTS: EegProviderOptions = {
  url: EEG_URL,
  reconnectMs: 2000,
  createSocket: createBrowserSocket,
};

const PHASES: readonly string[] = ['waiting', 'idle', 'calibrating', 'ready', 'weak'];
const NO_STATUS: Omit<EegStatus, 'link'> = { phase: null, eyes: null, separation: null };
const NO_METRICS: EegMetrics = { ratios: [], threshold: null, spectrum: [], signal: [] };

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function isBlockedInEegMode(event: CommandEvent, cameraId: string): boolean {
  return event.command === 'CONFIRM' && event.source === cameraId;
}

export class EegProvider implements InputProvider {
  readonly id = 'eeg';
  readonly label = 'EEG (alfa)';

  private readonly opts: EegProviderOptions;
  private commands = new Emitter<CommandEvent>();
  private statusEmitter = new Emitter<EegStatus>();
  private metricsEmitter = new Emitter<EegMetrics>();
  private status: EegStatus = { link: 'off', ...NO_STATUS };
  private metrics = NO_METRICS;
  private socket: SocketLike | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private wanted = false;

  constructor(options: Partial<EegProviderOptions> = {}) {
    this.opts = { ...DEFAULTS, ...options };
  }

  async start(): Promise<void> {
    if (this.wanted) return;
    this.wanted = true;
    this.open();
  }

  stop(): void {
    this.wanted = false;
    if (this.reconnectTimer !== null) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    const socket = this.socket;
    this.socket = null;
    if (socket) closeSilently(socket);
    this.setStatus({ link: 'off', ...NO_STATUS });
    this.setMetrics(NO_METRICS);
  }

  calibrate(): boolean {
    if (this.status.link !== 'connected' || !this.socket) return false;
    try {
      this.socket.send(JSON.stringify({ type: 'calibrate' }));
      return true;
    } catch {
      return false;
    }
  }

  subscribe(listener: CommandListener): () => void {
    return this.commands.subscribe(listener);
  }

  getStatus(): EegStatus {
    return this.status;
  }

  subscribeStatus(listener: (status: EegStatus) => void): () => void {
    return this.statusEmitter.subscribe(listener);
  }

  getMetrics(): EegMetrics {
    return this.metrics;
  }

  subscribeMetrics(listener: (metrics: EegMetrics) => void): () => void {
    return this.metricsEmitter.subscribe(listener);
  }

  private open() {
    this.setStatus({ link: 'connecting', ...NO_STATUS });
    let socket: SocketLike;
    try {
      socket = this.opts.createSocket(this.opts.url);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.socket = socket;
    socket.onopen = () => this.setStatus({ ...this.status, link: 'connected' });
    socket.onmessage = (event) => this.onMessage(event.data);
    socket.onerror = () => {};
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.scheduleReconnect();
    };
  }

  private scheduleReconnect() {
    this.setStatus({ link: 'error', ...NO_STATUS });
    this.setMetrics(NO_METRICS);
    if (!this.wanted) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.wanted && !this.socket) this.open();
    }, this.opts.reconnectMs);
  }

  private onMessage(data: unknown) {
    if (typeof data !== 'string') return;
    let msg: Record<string, unknown> | null;
    try {
      msg = JSON.parse(data);
    } catch {
      return;
    }
    if (msg?.type === 'confirm') {
      this.commands.emit({ command: 'CONFIRM', source: this.id, timestamp: Date.now() });
    } else if (msg?.type === 'status' && typeof msg.phase === 'string' && PHASES.includes(msg.phase)) {
      this.setStatus({
        link: this.status.link,
        phase: msg.phase as EegPhase,
        eyes: msg.eyes === 'open' || msg.eyes === 'closed' ? msg.eyes : null,
        separation: isNumber(msg.separation) ? msg.separation : null,
      });
    } else if (msg?.type === 'metrics' && isNumber(msg.ratio)) {
      this.setMetrics({
        ratios: [...this.metrics.ratios, msg.ratio].slice(-EEG_HISTORY),
        threshold: isNumber(msg.threshold) ? msg.threshold : null,
        spectrum: Array.isArray(msg.spectrum) ? msg.spectrum.filter(isNumber) : [],
        signal: Array.isArray(msg.signal)
          ? [...this.metrics.signal, ...msg.signal.filter(isNumber)].slice(-EEG_SIGNAL_POINTS)
          : this.metrics.signal,
      });
    }
  }

  private setStatus(status: EegStatus) {
    this.status = status;
    this.statusEmitter.emit(status);
  }

  private setMetrics(metrics: EegMetrics) {
    this.metrics = metrics;
    this.metricsEmitter.emit(metrics);
  }
}
