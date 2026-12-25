import {
  CALIBRATION_STEPS,
  computeCalibration,
  MIN_SAMPLES_PER_STEP,
  type CalibrationOutcome,
  type CalibrationSamples,
  type CalibrationStep,
} from './calibration';
import type { ControlScheme } from './config';
import type { EyeFeatures } from './features';

export interface CalibrationSnapshot {
  status: 'running' | 'done' | 'failed';
  stepIndex: number;
  totalSteps: number;
  step: CalibrationStep;
  phase: 'prep' | 'capture';
  progress: number;
  samples: number;
  retries: number;
  message: string | null;
}

const MAX_RETRIES_PER_STEP = 2;

export class CalibrationSession {
  private stepIndex = 0;
  private phase: 'prep' | 'capture' = 'prep';
  private phaseStart: number;
  private retries = 0;
  private message: string | null = null;
  private status: CalibrationSnapshot['status'] = 'running';
  private progress = 0;
  private samples: CalibrationSamples = {};
  private readonly steps: readonly CalibrationStep[];
  result: CalibrationOutcome | null = null;

  constructor(
    startT: number,
    private readonly scheme: ControlScheme,
  ) {
    this.phaseStart = startT;
    this.steps = CALIBRATION_STEPS[scheme];
  }

  feed(t: number, features: EyeFeatures | null): CalibrationSnapshot {
    if (this.status !== 'running') return this.snapshot();
    const step = this.steps[this.stepIndex];
    const elapsed = t - this.phaseStart;

    if (this.phase === 'prep') {
      this.progress = Math.min(1, elapsed / step.prepMs);
      if (elapsed >= step.prepMs) {
        this.phase = 'capture';
        this.phaseStart = t;
        this.progress = 0;
        this.samples[step.id] = [];
      }
      return this.snapshot();
    }

    if (features) this.samples[step.id]!.push(features);
    this.progress = Math.min(1, elapsed / step.captureMs);
    if (elapsed < step.captureMs) return this.snapshot();

    if (this.samples[step.id]!.length < MIN_SAMPLES_PER_STEP) {
      if (this.retries >= MAX_RETRIES_PER_STEP) {
        this.fail('Rosto não detectado de forma estável. Verifique iluminação e enquadramento.');
      } else {
        this.retries++;
        this.message = 'Rosto não detectado de forma estável — repetindo a etapa.';
        this.phase = 'prep';
        this.phaseStart = t;
        this.progress = 0;
      }
      return this.snapshot();
    }

    if (this.stepIndex < this.steps.length - 1) {
      this.stepIndex++;
      this.phase = 'prep';
      this.phaseStart = t;
      this.progress = 0;
      this.retries = 0;
      this.message = null;
      return this.snapshot();
    }

    this.result = computeCalibration(this.samples, this.scheme);
    if (this.result.ok) {
      this.status = 'done';
      this.message = null;
    } else {
      this.fail(this.result.error);
    }
    return this.snapshot();
  }

  snapshot(): CalibrationSnapshot {
    const step = this.steps[this.stepIndex];
    return {
      status: this.status,
      stepIndex: this.stepIndex,
      totalSteps: this.steps.length,
      step,
      phase: this.phase,
      progress: this.progress,
      samples: this.samples[step.id]?.length ?? 0,
      retries: this.retries,
      message: this.message,
    };
  }

  private fail(message: string) {
    this.status = 'failed';
    this.message = message;
    if (!this.result) this.result = { ok: false, error: message };
  }
}
