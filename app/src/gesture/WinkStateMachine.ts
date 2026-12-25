import type { Command } from '../input/types';
import type { WinkTimingConfig } from './config';
import { RecognizerBase, type GestureEvent, type GestureKind, type GestureSnapshot, type Observation } from './recognizer';

export class WinkStateMachine extends RecognizerBase<WinkTimingConfig> {
  private gestureStart = 0;
  private lastMatchT = 0;
  private armed = false;
  private progress = 0;
  private winkDirection: 'next' | 'prev' = 'next';
  private winkEye: 'wink_left' | 'wink_right' = 'wink_left';

  getSnapshot(): GestureSnapshot {
    const gesture: GestureKind | null =
      this.phase === 'winking' ? this.winkDirection : this.phase === 'eyes_closed' ? 'confirm' : null;
    return {
      phase: this.phase,
      gesture,
      progress: gesture ? this.progress : 0,
      armed: gesture ? this.armed : false,
    };
  }

  protected isNeutral(o: Observation) {
    return o.eyes === 'open';
  }

  protected step(o: Observation, neutral: boolean, events: GestureEvent[]) {
    switch (this.phase) {
      case 'ready':
        if (o.eyes === 'closed') return this.startGesture('eyes_closed', o.t);
        if (o.eyes === 'wink_left' || o.eyes === 'wink_right') {
          this.winkEye = o.eyes;
          this.winkDirection = o.eyes === 'wink_right' ? 'next' : 'prev';
          return this.startGesture('winking', o.t);
        }
        return;
      case 'winking':
        return this.updateWinking(o, neutral, events);
      case 'eyes_closed':
        return this.updateClosing(o, neutral, events);
    }
  }

  private updateWinking(o: Observation, neutral: boolean, events: GestureEvent[]) {
    const c = this.config;
    if (o.eyes === this.winkEye) {
      this.lastMatchT = o.t;
      const held = o.t - this.gestureStart;
      this.progress = Math.min(1, held / c.winkMs);
      if (held >= c.winkMs) this.armed = true;
      if (held > c.maxCloseMs) {
        events.push({ type: 'cancelled', gesture: this.winkDirection, reason: 'closed_too_long', t: o.t });
        this.enterWaitingNeutral(null);
      }
      return;
    }

    if (o.eyes === 'closed' && !this.armed) {
      this.phase = 'eyes_closed';
      this.lastMatchT = o.t;
      this.progress = 0;
      return;
    }

    if (o.t - this.lastMatchT <= c.dropoutToleranceMs) return;

    if (!this.armed) {
      events.push({ type: 'cancelled', gesture: this.winkDirection, reason: 'released_early', t: o.t });
      this.afterCancel(neutral);
    } else if (neutral) {
      const command: Command = this.winkDirection === 'next' ? 'NEXT' : 'PREV';
      events.push({ type: 'command', command, t: o.t });
      this.enterWaitingNeutral(o.t);
    } else {
      events.push({ type: 'cancelled', gesture: this.winkDirection, reason: 'ambiguous', t: o.t });
      this.enterWaitingNeutral(null);
    }
  }

  private updateClosing(o: Observation, neutral: boolean, events: GestureEvent[]) {
    const c = this.config;
    if (o.eyes === 'closed') {
      this.lastMatchT = o.t;
      const held = o.t - this.gestureStart;
      this.progress = Math.min(1, held / c.confirmHoldMs);
      this.armed = held >= c.confirmHoldMs;
      if (held > c.maxCloseMs) {
        events.push({ type: 'cancelled', gesture: 'confirm', reason: 'closed_too_long', t: o.t });
        this.enterWaitingNeutral(null);
      }
      return;
    }

    if (o.t - this.lastMatchT <= c.dropoutToleranceMs) return;

    if (this.lastMatchT - this.gestureStart >= c.confirmHoldMs) {
      events.push({ type: 'command', command: 'CONFIRM', t: o.t });
      this.enterWaitingNeutral(neutral ? o.t : null);
    } else {
      events.push({ type: 'cancelled', gesture: 'confirm', reason: 'short_blink', t: o.t });
      this.afterCancel(neutral);
    }
  }

  private startGesture(phase: 'winking' | 'eyes_closed', t: number) {
    this.phase = phase;
    this.gestureStart = t;
    this.lastMatchT = t;
    this.armed = false;
    this.progress = 0;
  }

  protected clearGesture() {
    this.armed = false;
    this.progress = 0;
  }
}
