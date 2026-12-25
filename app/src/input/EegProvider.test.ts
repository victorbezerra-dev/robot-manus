import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SocketLike } from '../shared/socket';
import { EEG_HISTORY, EEG_SIGNAL_POINTS, EegProvider, isBlockedInEegMode } from './EegProvider';
import type { CommandEvent } from './types';

class FakeSocket implements SocketLike {
  closed = false;
  onopen: SocketLike['onopen'] = null;
  onmessage: SocketLike['onmessage'] = null;
  onclose: SocketLike['onclose'] = null;
  onerror: SocketLike['onerror'] = null;

  sent: string[] = [];

  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.closed = true;
  }
  receive(msg: unknown) {
    this.onmessage?.({ data: typeof msg === 'string' ? msg : JSON.stringify(msg) });
  }
}

describe('EegProvider', () => {
  let sockets: FakeSocket[];
  let provider: EegProvider;
  let events: CommandEvent[];

  beforeEach(() => {
    vi.useFakeTimers();
    sockets = [];
    events = [];
    provider = new EegProvider({
      createSocket: () => {
        const s = new FakeSocket();
        sockets.push(s);
        return s;
      },
    });
    provider.subscribe((e) => events.push(e));
  });

  afterEach(() => {
    provider.stop();
    vi.useRealTimers();
  });

  it('confirm vira CONFIRM com origem eeg', async () => {
    await provider.start();
    sockets[0].onopen?.();
    sockets[0].receive({ type: 'confirm' });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ command: 'CONFIRM', source: 'eeg' });
  });

  it('acompanha a fase da calibração', async () => {
    await provider.start();
    expect(provider.getStatus().link).toBe('connecting');
    sockets[0].onopen?.();
    sockets[0].receive({ type: 'status', phase: 'waiting' });
    expect(provider.getStatus().phase).toBe('waiting');
    sockets[0].receive({ type: 'status', phase: 'calibrating' });
    expect(provider.getStatus()).toEqual({ link: 'connected', phase: 'calibrating', eyes: null, separation: null });
    sockets[0].receive({ type: 'status', phase: 'calibrating', eyes: 'closed' });
    expect(provider.getStatus().eyes).toBe('closed');
    sockets[0].receive({ type: 'status', phase: 'ready', separation: 2.2 });
    expect(provider.getStatus()).toEqual({ link: 'connected', phase: 'ready', eyes: null, separation: 2.2 });
  });

  it('calibrate pede a calibração só com o script conectado', async () => {
    expect(provider.calibrate()).toBe(false);
    await provider.start();
    expect(provider.calibrate()).toBe(false);
    sockets[0].onopen?.();
    expect(provider.calibrate()).toBe(true);
    expect(JSON.parse(sockets[0].sent[0])).toEqual({ type: 'calibrate' });
  });

  it('guarda as medidas com histórico limitado', async () => {
    await provider.start();
    sockets[0].onopen?.();
    for (let i = 0; i < EEG_HISTORY + 5; i++) {
      sockets[0].receive({ type: 'metrics', ratio: i / 100, threshold: 0.38, spectrum: [1, 2, 3] });
    }
    const metrics = provider.getMetrics();
    expect(metrics.ratios).toHaveLength(EEG_HISTORY);
    expect(metrics.ratios[EEG_HISTORY - 1]).toBeCloseTo((EEG_HISTORY + 4) / 100);
    expect(metrics.threshold).toBe(0.38);
    expect(metrics.spectrum).toEqual([1, 2, 3]);
  });

  it('acumula o sinal filtrado até o limite do gráfico', async () => {
    await provider.start();
    sockets[0].onopen?.();
    const chunk = Array.from({ length: 1000 }, (_, i) => i);
    sockets[0].receive({ type: 'metrics', ratio: 0.5, signal: chunk });
    sockets[0].receive({ type: 'metrics', ratio: 0.5, signal: [...chunk, 'x'] });
    const { signal } = provider.getMetrics();
    expect(signal).toHaveLength(EEG_SIGNAL_POINTS);
    expect(signal[signal.length - 1]).toBe(999);
  });

  it('apaga as medidas ao perder a conexão', async () => {
    await provider.start();
    sockets[0].onopen?.();
    sockets[0].receive({ type: 'metrics', ratio: 0.5, threshold: null, spectrum: [] });
    sockets[0].onclose?.({});
    expect(provider.getMetrics().ratios).toHaveLength(0);
  });

  it('ignora mensagens inválidas', async () => {
    await provider.start();
    sockets[0].receive('não é json');
    sockets[0].receive('null');
    sockets[0].receive({ type: 'status', phase: 'desconhecida' });
    sockets[0].receive({ type: 'outro' });
    expect(events).toHaveLength(0);
    expect(provider.getStatus().phase).toBeNull();
  });

  it('reconecta quando o script fecha e apaga a fase antiga', async () => {
    await provider.start();
    sockets[0].onopen?.();
    sockets[0].receive({ type: 'status', phase: 'ready' });
    sockets[0].onclose?.({});
    expect(provider.getStatus()).toEqual({ link: 'error', phase: null, eyes: null, separation: null });
    vi.advanceTimersByTime(2000);
    expect(sockets).toHaveLength(2);
  });

  it('stop fecha o socket e não reconecta', async () => {
    await provider.start();
    provider.stop();
    expect(sockets[0].closed).toBe(true);
    expect(provider.getStatus().link).toBe('off');
    vi.advanceTimersByTime(10000);
    expect(sockets).toHaveLength(1);
  });

  it('start repetido não abre outro socket', async () => {
    await provider.start();
    await provider.start();
    expect(sockets).toHaveLength(1);
  });
});

describe('isBlockedInEegMode', () => {
  const event = (command: CommandEvent['command'], source: string): CommandEvent => ({ command, source, timestamp: 0 });

  it('bloqueia só o CONFIRM da câmera', () => {
    expect(isBlockedInEegMode(event('CONFIRM', 'camera-eyes'), 'camera-eyes')).toBe(true);
    expect(isBlockedInEegMode(event('NEXT', 'camera-eyes'), 'camera-eyes')).toBe(false);
    expect(isBlockedInEegMode(event('PREV', 'camera-eyes'), 'camera-eyes')).toBe(false);
    expect(isBlockedInEegMode(event('CONFIRM', 'eeg'), 'camera-eyes')).toBe(false);
    expect(isBlockedInEegMode(event('CONFIRM', 'keyboard'), 'camera-eyes')).toBe(false);
  });
});
