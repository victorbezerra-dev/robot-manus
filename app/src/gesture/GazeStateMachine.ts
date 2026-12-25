import type { GestureTimingConfig } from './config';
import { RecognizerBase, type GestureEvent, type GestureKind, type GestureSnapshot, type Observation } from './recognizer';

export class GazeStateMachine extends RecognizerBase<GestureTimingConfig> {
  private gestureStart = 0;
  private lastMatchT = 0;
  private armed = false;
  private offCenterSince: number | null = null;
  private progress = 0;

  getSnapshot(): GestureSnapshot {
    const gesture: GestureKind | null =
      this.phase === 'looking_right' ? 'next' : this.phase === 'eyes_closed' ? 'confirm' : null;
    return {
      phase: this.phase,
      gesture,
      progress: gesture ? this.progress : 0,
      armed: gesture ? this.armed : false,
    };
  }

  protected isNeutral(o: Observation) {
    return o.eyes === 'open' && o.gaze === 'center';
  }

  protected step(o: Observation, neutral: boolean, events: GestureEvent[]) {
    switch (this.phase) {
      case 'ready':
        return this.updateReady(o, neutral, events);
      case 'looking_right':
        return this.updateLookingRight(o, neutral, events);
      case 'eyes_closed':
        return this.updateEyesClosed(o, neutral, events);
    }
  }

  private updateReady(o: Observation, neutral: boolean, events: GestureEvent[]) {
    if (o.eyes === 'closed') return this.startGesture('eyes_closed', o.t);
    if (o.eyes === 'open' && o.gaze === 'right') return this.startGesture('looking_right', o.t);
    if (neutral) {
      this.offCenterSince = null;
      return;
    }
    if (this.offCenterSince === null) this.offCenterSince = o.t;
    if (o.t - this.offCenterSince > this.config.returnTimeoutMs) {
      events.push({ type: 'cancelled', gesture: null, reason: 'wandered', t: o.t });
      this.enterWaitingNeutral(null);
    }
  }

  private updateLookingRight(o: Observation, neutral: boolean, events: GestureEvent[]) {
    const c = this.config;
    if (o.eyes === 'open' && o.gaze === 'right') {
      this.lastMatchT = o.t;
      const held = o.t - this.gestureStart;
      this.progress = Math.min(1, held / c.lookRightMs);
      if (held >= c.lookRightMs) this.armed = true;
      return;
    }

    if (this.armed) {
      if (neutral) {
        events.push({ type: 'command', command: 'NEXT', t: o.t });
        this.enterWaitingNeutral(o.t);
      } else if (o.t - this.lastMatchT > c.returnTimeoutMs) {
        events.push({ type: 'cancelled', gesture: 'next', reason: 'return_timeout', t: o.t });
        this.enterWaitingNeutral(null);
      }
      return;
    }

    if (o.t - this.lastMatchT > c.dropoutToleranceMs) {
      events.push({ type: 'cancelled', gesture: 'next', reason: 'released_early', t: o.t });
      this.afterCancel(neutral);
    }
  }

  private updateEyesClosed(o: Observation, neutral: boolean, events: GestureEvent[]) {
    const c = this.config;
    if (o.eyes === 'closed') {
      this.lastMatchT = o.t;
      const held = o.t - this.gestureStart;
      this.progress = Math.min(1, held / c.closeMs);
      this.armed = held >= c.closeMs;
      if (held > c.maxCloseMs) {
        events.push({ type: 'cancelled', gesture: 'confirm', reason: 'closed_too_long', t: o.t });
        this.enterWaitingNeutral(null);
      }
      return;
    }

    if (o.t - this.lastMatchT <= c.dropoutToleranceMs) return;

    const closedFor = this.lastMatchT - this.gestureStart;
    if (closedFor >= c.closeMs) {
      events.push({ type: 'command', command: 'CONFIRM', t: o.t });
      this.enterWaitingNeutral(neutral ? o.t : null);
    } else {
      events.push({ type: 'cancelled', gesture: 'confirm', reason: 'short_blink', t: o.t });
      this.afterCancel(neutral);
    }
  }

  private startGesture(phase: 'looking_right' | 'eyes_closed', t: number) {
    this.phase = phase;
    this.gestureStart = t;
    this.lastMatchT = t;
    this.armed = false;
    this.progress = 0;
  }

  protected clearGesture() {
    this.armed = false;
    this.progress = 0;
    this.offCenterSince = null;
  }
}
