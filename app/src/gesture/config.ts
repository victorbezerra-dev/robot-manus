export type ControlScheme = 'wink' | 'gaze';

export interface WinkTimingConfig {
  winkMs: number;
  confirmHoldMs: number;
  maxCloseMs: number;
  neutralMs: number;
  dropoutToleranceMs: number;
  maxFrameGapMs: number;
}

export interface GestureTimingConfig {
  lookRightMs: number;
  closeMs: number;
  maxCloseMs: number;
  neutralMs: number;
  dropoutToleranceMs: number;
  returnTimeoutMs: number;
  maxFrameGapMs: number;
}

export type GazeSource = 'combined' | 'iris' | 'blendshapes';

export interface ClassifierConfig {
  gazeSource: GazeSource;
  /** Fraction of the calibrated range: 0 = center, 1 = right. */
  gazeRightThreshold: number;
  gazeCenterThreshold: number;
  gazeHysteresis: number;
  /** Fraction of the calibrated range: 0 = open, 1 = closed. */
  eyesClosedThreshold: number;
  eyesHysteresis: number;
  winkThreshold: number;
}

export type RecognitionSettings = { controlScheme: ControlScheme } & GestureTimingConfig &
  WinkTimingConfig &
  ClassifierConfig;

export const DEFAULT_SETTINGS: RecognitionSettings = {
  controlScheme: 'wink',
  winkMs: 300,
  confirmHoldMs: 1000,
  winkThreshold: 0.6,
  lookRightMs: 400,
  closeMs: 900,
  maxCloseMs: 4000,
  neutralMs: 200,
  dropoutToleranceMs: 120,
  returnTimeoutMs: 1500,
  maxFrameGapMs: 500,
  gazeSource: 'combined',
  gazeRightThreshold: 0.6,
  gazeCenterThreshold: 0.3,
  gazeHysteresis: 0.15,
  eyesClosedThreshold: 0.6,
  eyesHysteresis: 0.15,
};

const clamp = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;

export function sanitizeSettings(input: Partial<RecognitionSettings> | null | undefined): RecognitionSettings {
  const s = { ...DEFAULT_SETTINGS, ...(input ?? {}) };
  const d = DEFAULT_SETTINGS;
  const out: RecognitionSettings = {
    controlScheme: s.controlScheme === 'gaze' ? 'gaze' : 'wink',
    winkMs: clamp(s.winkMs, 100, 2000, d.winkMs),
    confirmHoldMs: clamp(s.confirmHoldMs, 300, 5000, d.confirmHoldMs),
    winkThreshold: clamp(s.winkThreshold, 0.2, 1.2, d.winkThreshold),
    lookRightMs: clamp(s.lookRightMs, 100, 3000, d.lookRightMs),
    closeMs: clamp(s.closeMs, 300, 5000, d.closeMs),
    maxCloseMs: clamp(s.maxCloseMs, 1000, 15000, d.maxCloseMs),
    neutralMs: clamp(s.neutralMs, 0, 2000, d.neutralMs),
    dropoutToleranceMs: clamp(s.dropoutToleranceMs, 0, 500, d.dropoutToleranceMs),
    returnTimeoutMs: clamp(s.returnTimeoutMs, 300, 5000, d.returnTimeoutMs),
    maxFrameGapMs: clamp(s.maxFrameGapMs, 200, 3000, d.maxFrameGapMs),
    gazeSource: (['combined', 'iris', 'blendshapes'] as const).includes(s.gazeSource) ? s.gazeSource : d.gazeSource,
    gazeRightThreshold: clamp(s.gazeRightThreshold, 0.2, 1.5, d.gazeRightThreshold),
    gazeCenterThreshold: clamp(s.gazeCenterThreshold, 0.05, 0.8, d.gazeCenterThreshold),
    gazeHysteresis: clamp(s.gazeHysteresis, 0, 0.5, d.gazeHysteresis),
    eyesClosedThreshold: clamp(s.eyesClosedThreshold, 0.2, 1.2, d.eyesClosedThreshold),
    eyesHysteresis: clamp(s.eyesHysteresis, 0, 0.5, d.eyesHysteresis),
  };
  out.maxCloseMs = Math.max(out.maxCloseMs, out.closeMs + 500, out.confirmHoldMs + 500, out.winkMs + 500);
  out.gazeCenterThreshold = Math.min(out.gazeCenterThreshold, out.gazeRightThreshold - out.gazeHysteresis - 0.05);
  out.gazeCenterThreshold = Math.max(out.gazeCenterThreshold, 0.05);
  return out;
}
