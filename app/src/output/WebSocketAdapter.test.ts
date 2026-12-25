import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SocketLike } from '../shared/socket';
import { WebSocketAdapter } from './WebSocketAdapter';

class FakeSocket implements SocketLike {
  sent: string[] = [];
  closed = false;
  onopen: SocketLike['onopen'] = null;
  onmessage: SocketLike['onmessage'] = null;
  onclose: SocketLike['onclose'] = null;
  onerror: SocketLike['onerror'] = null;

  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.closed = true;
  }
  accept() {
    this.onopen?.();
    this.receive({ v: 1, type: 'hello', driver: 'simulated', poses: [] });
  }
  receive(msg: object) {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }
  lastSent() {
    return JSON.parse(this.sent[this.sent.length - 1]);
  }
}

function setup() {
  const sockets: FakeSocket[] = [];
  const adapter = new WebSocketAdapter('ws://pi:8765', {
    createSocket: () => {
      const s = new FakeSocket();
      sockets.push(s);
      return s;
    },
  });
  return { adapter, sockets };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('WebSocketAdapter', () => {
  it('fica "conectado" só depois do hello do receptor', async () => {
    const { adapter, sockets } = setup();
    await adapter.connect();
    expect(adapter.getConnection().status).toBe('connecting');
    sockets[0].accept();
    expect(adapter.getConnection()).toEqual({ status: 'connected', detail: 'driver: simulated' });
  });

  it('envia a pose e resolve com o ACK de mesmo seq', async () => {
    const { adapter, sockets } = setup();
    await adapter.connect();
    sockets[0].accept();
    const result = adapter.execute('pinch');
    const sent = sockets[0].lastSent();
    expect(sent).toMatchObject({ v: 1, type: 'pose', pose: 'PINCH' });
    sockets[0].receive({ v: 1, type: 'ack', seq: sent.seq, ok: true });
    await expect(result).resolves.toMatchObject({ ok: true });
  });

  it('repassa a recusa do receptor', async () => {
    const { adapter, sockets } = setup();
    await adapter.connect();
    sockets[0].accept();
    const result = adapter.execute('open');
    sockets[0].receive({ v: 1, type: 'ack', seq: sockets[0].lastSent().seq, ok: false, error: 'comandos rápidos demais' });
    await expect(result).resolves.toMatchObject({ ok: false, error: 'comandos rápidos demais' });
  });

  it('falha se o ACK não chegar a tempo', async () => {
    const { adapter, sockets } = setup();
    await adapter.connect();
    sockets[0].accept();
    const result = adapter.execute('close');
    vi.advanceTimersByTime(1600);
    await expect(result).resolves.toMatchObject({ ok: false, error: 'Sem confirmação do Raspberry Pi.' });
  });

  it('não envia nada sem conexão', async () => {
    const { adapter } = setup();
    await expect(adapter.execute('point')).resolves.toMatchObject({ ok: false });
  });

  it('manda heartbeat com seq crescente', async () => {
    const { adapter, sockets } = setup();
    await adapter.connect();
    sockets[0].accept();
    vi.advanceTimersByTime(1000);
    sockets[0].receive({ v: 1, type: 'pong', seq: 1 });
    vi.advanceTimersByTime(1000);
    const pings = sockets[0].sent.map((s) => JSON.parse(s)).filter((m) => m.type === 'ping');
    expect(pings.length).toBe(2);
    expect(pings[1].seq).toBeGreaterThan(pings[0].seq);
  });

  it('conexão perdida falha os pendentes e reconecta', async () => {
    const { adapter, sockets } = setup();
    await adapter.connect();
    sockets[0].accept();
    const result = adapter.execute('pinch');
    sockets[0].onclose?.({ code: 1006 });
    await expect(result).resolves.toMatchObject({ ok: false });
    expect(adapter.getConnection().status).toBe('error');
    vi.advanceTimersByTime(2000);
    expect(sockets.length).toBe(2);
    sockets[1].accept();
    expect(adapter.getConnection().status).toBe('connected');
  });

  it('Pi sem responder (sem evento de fechamento) é detectado pelo heartbeat', async () => {
    const { adapter, sockets } = setup();
    await adapter.connect();
    sockets[0].accept();
    vi.advanceTimersByTime(4000);
    expect(sockets[0].closed).toBe(true);
    expect(adapter.getConnection().status).toBe('error');
  });

  it('disconnect() para de reconectar', async () => {
    const { adapter, sockets } = setup();
    await adapter.connect();
    sockets[0].accept();
    await adapter.disconnect();
    vi.advanceTimersByTime(10000);
    expect(sockets.length).toBe(1);
    expect(adapter.getConnection().status).toBe('disconnected');
  });
});
