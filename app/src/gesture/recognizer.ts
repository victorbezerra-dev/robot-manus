import type { Command } from '../input/types';

export type Eyes = 'open' | 'closed' | 'wink_left' | 'wink_right';
export type Gaze = 'center' | 'right' | 'other';

export interface Observation {
  t: number;
  tracking: boolean;
  eyes: Eyes;
  gaze: Gaze;
}

export type Phase =
  | 'no_tracking'
  | 'waiting_neutral'
  | 'ready'
  | 'looking_right'
  | 'winking'
  | 'eyes_closed';

export type GestureKind = 'next' | 'prev' | 'confirm';

export type CancelReason =
  | 'tracking_lost'
  | 'frame_gap'
  | 'released_early'
  | 'short_blink'
  | 'return_timeout'
  | 'closed_too_long'
  | 'wandered'
  | 'ambiguous';

export type GestureEvent =
  | { type: 'command'; command: Command; t: number }
  | { type: 'cancelled'; gesture: GestureKind | null; reason: CancelReason; t: number };

export interface GestureSnapshot {
  phase: Phase;
  gesture: GestureKind | null;
  progress: number;
  armed: boolean;
}

export interface GestureRecognizer {
  update(o: Observation): GestureEvent[];
  getSnapshot(): GestureSnapshot;
  reset(): void;
}

export interface BaseTimingConfig {
  neutralMs: number;
  maxFrameGapMs: number;
}

export abstract class RecognizerBase<C extends BaseTimingConfig> implements GestureRecognizer {
  protected phase: Phase = 'no_tracking';
  private neutralSince: number | null = null;
  private lastT: number | null = null;

  constructor(protected config: C) {}

  setConfig(config: C): void {
    this.config = config;
  }

  reset(): void {
    this.phase = 'no_tracking';
    this.lastT = null;
    this.neutralSince = null;
    this.clearGesture();
  }

  update(o: Observation): GestureEvent[] {
    const events: GestureEvent[] = [];
    const gap = this.lastT !== null && (o.t - this.lastT > this.config.maxFrameGapMs || o.t < this.lastT);
    this.lastT = o.t;

    if (!o.tracking) {
      this.cancelActive(events, 'tracking_lost', o.t);
      this.phase = 'no_tracking';
      return events;
    }
    if (gap) {
      this.cancelActive(events, 'frame_gap', o.t);
      this.enterWaitingNeutral(null);
    }

    const neutral = this.isNeutral(o);
    if (this.phase === 'no_tracking') this.enterWaitingNeutral(null);
    if (this.phase === 'waiting_neutral') this.updateWaitingNeutral(o.t, neutral);
    else this.step(o, neutral, events);
    return events;
  }

  abstract getSnapshot(): GestureSnapshot;
  protected abstract isNeutral(o: Observation): boolean;
  protected abstract step(o: Observation, neutral: boolean, events: GestureEvent[]): void;
  protected abstract clearGesture(): void;

  protected enterWaitingNeutral(neutralSince: number | null) {
    this.clearGesture();
    this.phase = 'waiting_neutral';
    this.neutralSince = neutralSince;
  }

  protected afterCancel(neutral: boolean) {
    if (neutral) {
      this.clearGesture();
      this.phase = 'ready';
    } else {
      this.enterWaitingNeutral(null);
    }
  }

  private updateWaitingNeutral(t: number, neutral: boolean) {
    if (!neutral) {
      this.neutralSince = null;
      return;
    }
    if (this.neutralSince === null) this.neutralSince = t;
    if (t - this.neutralSince >= this.config.neutralMs) {
      this.clearGesture();
      this.phase = 'ready';
    }
  }

  private cancelActive(events: GestureEvent[], reason: CancelReason, t: number) {
    const gesture = this.getSnapshot().gesture;
    if (gesture) events.push({ type: 'cancelled', gesture, reason, t });
    this.clearGesture();
  }
}
