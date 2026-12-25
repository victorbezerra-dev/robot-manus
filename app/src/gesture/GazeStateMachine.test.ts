import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from './config';
import { GazeStateMachine } from './GazeStateMachine';
import type { GestureEvent, Observation } from './recognizer';

const FRAME_MS = 33;

type Pose = Omit<Observation, 't'>;
const NEUTRAL: Pose = { tracking: true, eyes: 'open', gaze: 'center' };
const RIGHT: Pose = { tracking: true, eyes: 'open', gaze: 'right' };
const BETWEEN: Pose = { tracking: true, eyes: 'open', gaze: 'other' };
const CLOSED: Pose = { tracking: true, eyes: 'closed', gaze: 'other' };
const NO_FACE: Pose = { tracking: false, eyes: 'open', gaze: 'other' };

class Sim {
  t = 0;
  events: GestureEvent[] = [];
  constructor(
    public m = new GazeStateMachine(DEFAULT_SETTINGS),
    private frameMs = FRAME_MS,
  ) {}

  hold(pose: Pose, ms: number) {
    const end = this.t + ms;
    while (this.t < end) {
      this.t += this.frameMs;
      this.events.push(...this.m.update({ ...pose, t: this.t }));
    }
    return this;
  }

  commands() {
    return this.events.flatMap((e) => (e.type === 'command' ? [e.command] : []));
  }

  cancels() {
    return this.events.flatMap((e) => (e.type === 'cancelled' ? [e.reason] : []));
  }

  static ready(frameMs = FRAME_MS) {
    const s = new Sim(new GazeStateMachine(DEFAULT_SETTINGS), frameMs);
    s.hold(NEUTRAL, 400);
    expect(s.m.getSnapshot().phase).toBe('ready');
    return s;
  }
}

describe('estado inicial e neutro', () => {
  it('começa bloqueado e só arma após neutro estável por neutralMs', () => {
    const s = new Sim();
    expect(s.m.getSnapshot().phase).toBe('no_tracking');
    s.hold(NEUTRAL, 100);
    expect(s.m.getSnapshot().phase).toBe('waiting_neutral');
    s.hold(NEUTRAL, 200);
    expect(s.m.getSnapshot().phase).toBe('ready');
  });

  it('não aceita gesto antes de rearmar', () => {
    const s = new Sim().hold(RIGHT, 1000).hold(NEUTRAL, 100);
    expect(s.commands()).toEqual([]);
  });
});

describe('CONFIRM (fechamento prolongado)', () => {
  it('piscada rápida é ignorada e mantém o sistema pronto', () => {
    const s = Sim.ready().hold(CLOSED, 150).hold(NEUTRAL, 300);
    expect(s.commands()).toEqual([]);
    expect(s.cancels()).toEqual(['short_blink']);
    expect(s.m.getSnapshot().phase).toBe('ready');
  });

  it('várias piscadas rápidas seguidas não somam para confirmar', () => {
    const s = Sim.ready();
    for (let i = 0; i < 5; i++) s.hold(CLOSED, 200).hold(NEUTRAL, 250);
    expect(s.commands()).toEqual([]);
  });

  it('fechamento prolongado confirma somente após reabrir', () => {
    const s = Sim.ready().hold(CLOSED, 1200);
    expect(s.commands()).toEqual([]);
    expect(s.m.getSnapshot()).toMatchObject({ phase: 'eyes_closed', armed: true, progress: 1 });

    s.hold(NEUTRAL, 300);
    expect(s.commands()).toEqual(['CONFIRM']);
  });

  it('progresso cresce durante o fechamento', () => {
    const s = Sim.ready().hold(CLOSED, 450);
    const { progress, armed } = s.m.getSnapshot();
    expect(progress).toBeGreaterThan(0.4);
    expect(progress).toBeLessThan(0.6);
    expect(armed).toBe(false);
  });

  it('fechamento além de maxCloseMs é cancelado sem comando', () => {
    const s = Sim.ready().hold(CLOSED, DEFAULT_SETTINGS.maxCloseMs + 200).hold(NEUTRAL, 500);
    expect(s.commands()).toEqual([]);
    expect(s.cancels()).toContain('closed_too_long');
  });

  it('um frame espúrio de olho aberto não interrompe o fechamento', () => {
    const s = Sim.ready().hold(CLOSED, 500).hold(NEUTRAL, FRAME_MS).hold(CLOSED, 500).hold(NEUTRAL, 300);
    expect(s.commands()).toEqual(['CONFIRM']);
  });

  it('exige retorno ao neutro antes de outro CONFIRM', () => {
    const s = Sim.ready().hold(CLOSED, 1000).hold(NEUTRAL, 150);
    expect(s.commands()).toEqual(['CONFIRM']);
    expect(s.m.getSnapshot().phase).toBe('waiting_neutral');
    s.hold(CLOSED, 1000).hold(NEUTRAL, 150);
    expect(s.commands()).toEqual(['CONFIRM']);
    s.hold(NEUTRAL, 300).hold(CLOSED, 1000).hold(NEUTRAL, 200);
    expect(s.commands()).toEqual(['CONFIRM', 'CONFIRM']);
  });
});

describe('NEXT (centro → direita → centro)', () => {
  it('olhar curto à direita não emite comando', () => {
    const s = Sim.ready().hold(RIGHT, 200).hold(NEUTRAL, 300);
    expect(s.commands()).toEqual([]);
    expect(s.cancels()).toEqual(['released_early']);
  });

  it('olhar mantido à direita emite NEXT apenas ao voltar ao centro', () => {
    const s = Sim.ready().hold(RIGHT, 500);
    expect(s.commands()).toEqual([]);
    expect(s.m.getSnapshot()).toMatchObject({ phase: 'looking_right', armed: true });
    s.hold(NEUTRAL, 100);
    expect(s.commands()).toEqual(['NEXT']);
  });

  it('olhar mantido por muito tempo não repete o comando', () => {
    const s = Sim.ready().hold(RIGHT, 3000);
    expect(s.commands()).toEqual([]);
    s.hold(NEUTRAL, 1000);
    expect(s.commands()).toEqual(['NEXT']);
  });

  it('passagem por posição intermediária na volta ainda conta', () => {
    const s = Sim.ready().hold(RIGHT, 500).hold(BETWEEN, 200).hold(NEUTRAL, 100);
    expect(s.commands()).toEqual(['NEXT']);
  });

  it('se não voltar ao centro dentro do prazo, cancela', () => {
    const s = Sim.ready().hold(RIGHT, 500).hold(BETWEEN, DEFAULT_SETTINGS.returnTimeoutMs + 200).hold(NEUTRAL, 300);
    expect(s.commands()).toEqual([]);
    expect(s.cancels()).toContain('return_timeout');
  });

  it('sequências completas consecutivas emitem um NEXT cada', () => {
    const s = Sim.ready();
    for (let i = 0; i < 3; i++) s.hold(RIGHT, 500).hold(NEUTRAL, 400);
    expect(s.commands()).toEqual(['NEXT', 'NEXT', 'NEXT']);
  });

  it('o tempo é medido em ms, independente da taxa de frames', () => {
    for (const frameMs of [16, 33, 66, 100]) {
      const short = Sim.ready(frameMs).hold(RIGHT, 300).hold(NEUTRAL, 300);
      expect(short.commands()).toEqual([]);
      const long = Sim.ready(frameMs).hold(RIGHT, 500).hold(NEUTRAL, 300);
      expect(long.commands()).toEqual(['NEXT']);
    }
  });
});

describe('perda de rastreamento', () => {
  it('cancela NEXT em andamento e bloqueia comandos', () => {
    const s = Sim.ready().hold(RIGHT, 500).hold(NO_FACE, 300);
    expect(s.cancels()).toEqual(['tracking_lost']);
    expect(s.m.getSnapshot().phase).toBe('no_tracking');
    s.hold(NEUTRAL, 100);
    expect(s.commands()).toEqual([]);
  });

  it('cancela CONFIRM em andamento: ausência de rosto não conta como olhos fechados', () => {
    const s = Sim.ready().hold(CLOSED, 500).hold(NO_FACE, 1000).hold(NEUTRAL, 300);
    expect(s.commands()).toEqual([]);
    expect(s.cancels()).toEqual(['tracking_lost']);
  });

  it('rosto ausente por muito tempo não gera comando', () => {
    const s = Sim.ready().hold(NO_FACE, 5000).hold(NEUTRAL, 500);
    expect(s.commands()).toEqual([]);
  });

  it('após recuperar rastreamento exige neutro estável antes de aceitar gesto', () => {
    const s = Sim.ready().hold(NO_FACE, 500);
    s.hold(RIGHT, 600).hold(NEUTRAL, 100);
    expect(s.commands()).toEqual([]);
    s.hold(NEUTRAL, 300).hold(RIGHT, 500).hold(NEUTRAL, 100);
    expect(s.commands()).toEqual(['NEXT']);
  });

  it('salto grande entre frames (aba oculta) cancela o gesto', () => {
    const s = Sim.ready().hold(CLOSED, 500);
    s.t += 2000;
    s.hold(CLOSED, 600).hold(NEUTRAL, 200);
    expect(s.commands()).toEqual([]);
    expect(s.cancels()).toContain('frame_gap');
  });
});

describe('interação entre gestos', () => {
  it('olhar parado fora do centro antes do gesto exige voltar ao neutro', () => {
    const s = Sim.ready().hold(BETWEEN, DEFAULT_SETTINGS.returnTimeoutMs + 200);
    expect(s.cancels()).toEqual(['wandered']);
    s.hold(RIGHT, 500).hold(NEUTRAL, 100);
    expect(s.commands()).toEqual([]);
  });

  it('reset() descarta gesto em curso sem emitir comando', () => {
    const s = Sim.ready().hold(CLOSED, 1000);
    s.m.reset();
    s.hold(NEUTRAL, 100);
    expect(s.commands()).toEqual([]);
    expect(s.m.getSnapshot().phase).toBe('waiting_neutral');
  });
});
