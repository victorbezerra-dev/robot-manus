import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from './config';
import type { GestureEvent, Observation } from './recognizer';
import { WinkStateMachine } from './WinkStateMachine';

const FRAME_MS = 33;

type Pose = Omit<Observation, 't'>;
const OPEN: Pose = { tracking: true, eyes: 'open', gaze: 'other' };
const CLOSED: Pose = { tracking: true, eyes: 'closed', gaze: 'other' };
const WINK_L: Pose = { tracking: true, eyes: 'wink_left', gaze: 'other' };
const WINK_R: Pose = { tracking: true, eyes: 'wink_right', gaze: 'other' };
const NO_FACE: Pose = { tracking: false, eyes: 'open', gaze: 'other' };

class Sim {
  t = 0;
  events: GestureEvent[] = [];
  m = new WinkStateMachine(DEFAULT_SETTINGS);
  constructor(private frameMs = FRAME_MS) {}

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
    const s = new Sim(frameMs).hold(OPEN, 400);
    expect(s.m.getSnapshot().phase).toBe('ready');
    return s;
  }
}

const LONG = DEFAULT_SETTINGS.confirmHoldMs + 200;
const SHORT = DEFAULT_SETTINGS.confirmHoldMs - 150;

describe('neutro', () => {
  it('direção do olhar não importa: olhos abertos já são neutro', () => {
    const s = new Sim().hold({ ...OPEN, gaze: 'right' }, 400);
    expect(s.m.getSnapshot().phase).toBe('ready');
  });
});

describe('NEXT/PREV por piscadela', () => {
  it('olho direito fechado → NEXT, disparado ao reabrir', () => {
    const s = Sim.ready().hold(WINK_R, 500);
    expect(s.commands()).toEqual([]);
    expect(s.m.getSnapshot()).toMatchObject({ phase: 'winking', gesture: 'next', armed: true });
    s.hold(OPEN, 300);
    expect(s.commands()).toEqual(['NEXT']);
  });

  it('olho esquerdo fechado → PREV', () => {
    const s = Sim.ready().hold(WINK_L, 500).hold(OPEN, 300);
    expect(s.commands()).toEqual(['PREV']);
  });

  it('piscadela curta é ignorada', () => {
    const s = Sim.ready().hold(WINK_L, 150).hold(OPEN, 300);
    expect(s.commands()).toEqual([]);
    expect(s.cancels()).toEqual(['released_early']);
    expect(s.m.getSnapshot().phase).toBe('ready');
  });

  it('piscadela mantida não repete o comando', () => {
    const s = Sim.ready().hold(WINK_R, 2500).hold(OPEN, 500);
    expect(s.commands()).toEqual(['NEXT']);
  });

  it('piscadela além de maxCloseMs é cancelada', () => {
    const s = Sim.ready().hold(WINK_R, DEFAULT_SETTINGS.maxCloseMs + 200).hold(OPEN, 500);
    expect(s.commands()).toEqual([]);
    expect(s.cancels()).toContain('closed_too_long');
  });

  it('piscadela armada que termina com os dois olhos fechados é cancelada', () => {
    const s = Sim.ready().hold(WINK_L, 500).hold(CLOSED, 300).hold(OPEN, 500);
    expect(s.commands()).toEqual([]);
    expect(s.cancels()).toContain('ambiguous');
  });

  it('piscadelas consecutivas exigem neutro entre elas', () => {
    const s = Sim.ready().hold(WINK_R, 400).hold(OPEN, 100).hold(WINK_R, 400).hold(OPEN, 300);
    expect(s.commands()).toEqual(['NEXT']);
    s.hold(WINK_R, 400).hold(OPEN, 300);
    expect(s.commands()).toEqual(['NEXT', 'NEXT']);
  });

  it('piscada normal com um olho fechando antes do outro não vira piscadela', () => {
    const s = Sim.ready().hold(WINK_L, FRAME_MS).hold(CLOSED, 150).hold(WINK_R, FRAME_MS).hold(OPEN, 300);
    expect(s.commands()).toEqual([]);
    expect(s.cancels()).toEqual(['short_blink']);
  });
});

describe('CONFIRM por fechamento longo dos dois olhos', () => {
  it('fechamento acima do mínimo confirma somente após reabrir', () => {
    const s = Sim.ready().hold(CLOSED, LONG);
    expect(s.commands()).toEqual([]);
    expect(s.m.getSnapshot()).toMatchObject({ phase: 'eyes_closed', gesture: 'confirm', armed: true, progress: 1 });
    s.hold(OPEN, 300);
    expect(s.commands()).toEqual(['CONFIRM']);
  });

  it('progresso cresce durante o fechamento', () => {
    const s = Sim.ready().hold(CLOSED, DEFAULT_SETTINGS.confirmHoldMs / 2);
    const { progress, armed } = s.m.getSnapshot();
    expect(progress).toBeGreaterThan(0.4);
    expect(progress).toBeLessThan(0.6);
    expect(armed).toBe(false);
  });

  it('fechamento curto demais não confirma', () => {
    const s = Sim.ready().hold(CLOSED, SHORT).hold(OPEN, 300);
    expect(s.commands()).toEqual([]);
    expect(s.cancels()).toEqual(['short_blink']);
    expect(s.m.getSnapshot().phase).toBe('ready');
  });

  it('piscadas rápidas, mesmo seguidas, são ignoradas e não somam', () => {
    const s = Sim.ready();
    for (let i = 0; i < 5; i++) s.hold(CLOSED, 200).hold(OPEN, 150);
    expect(s.commands()).toEqual([]);
  });

  it('um frame espúrio de olho aberto não interrompe o fechamento', () => {
    const half = DEFAULT_SETTINGS.confirmHoldMs / 2 + 50;
    const s = Sim.ready().hold(CLOSED, half).hold(OPEN, FRAME_MS).hold(CLOSED, half).hold(OPEN, 300);
    expect(s.commands()).toEqual(['CONFIRM']);
  });

  it('fechamento além de maxCloseMs é cancelado sem comando', () => {
    const s = Sim.ready().hold(CLOSED, DEFAULT_SETTINGS.maxCloseMs + 200).hold(OPEN, 400);
    expect(s.commands()).toEqual([]);
    expect(s.cancels()).toContain('closed_too_long');
  });

  it('exige neutro antes de outro CONFIRM', () => {
    const s = Sim.ready().hold(CLOSED, LONG).hold(OPEN, 150);
    expect(s.commands()).toEqual(['CONFIRM']);
    expect(s.m.getSnapshot().phase).toBe('waiting_neutral');
    s.hold(OPEN, 300).hold(CLOSED, LONG).hold(OPEN, 300);
    expect(s.commands()).toEqual(['CONFIRM', 'CONFIRM']);
  });

  it('tempo medido em ms, independente da taxa de frames', () => {
    for (const frameMs of [16, 33, 66, 100]) {
      expect(Sim.ready(frameMs).hold(CLOSED, LONG).hold(OPEN, 300).commands()).toEqual(['CONFIRM']);
      expect(Sim.ready(frameMs).hold(CLOSED, SHORT).hold(OPEN, 300).commands()).toEqual([]);
    }
  });
});

describe('perda de rastreamento', () => {
  it('cancela piscadela em andamento', () => {
    const s = Sim.ready().hold(WINK_L, 500).hold(NO_FACE, 300).hold(OPEN, 100);
    expect(s.commands()).toEqual([]);
    expect(s.cancels()).toEqual(['tracking_lost']);
  });

  it('cancela CONFIRM em andamento', () => {
    const s = Sim.ready().hold(CLOSED, LONG).hold(NO_FACE, 300).hold(OPEN, 300);
    expect(s.commands()).toEqual([]);
    expect(s.cancels()).toEqual(['tracking_lost']);
  });

  it('ausência de rosto não conta como olhos fechados', () => {
    const s = Sim.ready().hold(NO_FACE, 1200).hold(OPEN, 400).hold(NO_FACE, 1200).hold(OPEN, 300);
    expect(s.commands()).toEqual([]);
  });

  it('após recuperar exige neutro estável', () => {
    const s = Sim.ready().hold(NO_FACE, 500).hold(WINK_L, 500).hold(OPEN, 100);
    expect(s.commands()).toEqual([]);
  });
});
