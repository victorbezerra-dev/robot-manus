import { describe, expect, it } from 'vitest';
import {
  computeCalibration,
  isCalibration,
  supportsScheme,
  type Calibration,
  type CalibrationStepId,
} from './calibration';
import { CalibrationSession } from './CalibrationSession';
import { DEFAULT_SETTINGS } from './config';
import type { EyeFeatures } from './features';
import { FrameClassifier } from './FrameClassifier';

const f = (blinkLeft: number, blinkRight: number, irisGaze: number | null = 0.5, blendGaze: number | null = null): EyeFeatures => ({
  blinkLeft,
  blinkRight,
  irisGaze,
  blendGaze,
});
const many = (n: number, x: EyeFeatures) => Array.from({ length: n }, () => x);

const OPEN = f(0.05, 0.05);
const CLOSED = f(0.85, 0.85);
const WINK_L = f(0.8, 0.3);
const WINK_R = f(0.3, 0.8);

describe('computeCalibration — esquema olhar', () => {
  it('calcula referências a partir das medianas', () => {
    const out = computeCalibration(
      { center: many(20, f(0.05, 0.06, 0.5, 0)), right: many(20, f(0.1, 0.08, 0.6, 0.4)), closed: many(20, CLOSED) },
      'gaze',
    );
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.calibration.eyesOpen).toEqual({ left: 0.1, right: 0.08 });
    expect(out.calibration.iris).toEqual({ center: 0.5, right: 0.6 });
    expect(supportsScheme(out.calibration, 'gaze')).toBe(true);
    expect(supportsScheme(out.calibration, 'wink')).toBe(false);
    expect(isCalibration(out.calibration)).toBe(true);
  });

  it('falha se olhos abertos e fechados não se distinguem', () => {
    const out = computeCalibration(
      { center: many(20, f(0.1, 0.1)), right: many(20, f(0.1, 0.1, 0.6)), closed: many(20, f(0.2, 0.2)) },
      'gaze',
    );
    expect(out.ok).toBe(false);
  });

  it('falha se centro e direita não se distinguem', () => {
    const out = computeCalibration(
      { center: many(20, f(0.05, 0.05, 0.5, 0)), right: many(20, f(0.05, 0.05, 0.51, 0.02)), closed: many(20, CLOSED) },
      'gaze',
    );
    expect(out.ok).toBe(false);
  });

  it('aceita sinal invertido (a calibração define o sentido "direita")', () => {
    const out = computeCalibration(
      { center: many(20, OPEN), right: many(20, f(0.05, 0.05, 0.4)), closed: many(20, CLOSED) },
      'gaze',
    );
    expect(out.ok).toBe(true);
  });
});

describe('computeCalibration — esquema piscadela', () => {
  const samples = (wl: EyeFeatures, wr: EyeFeatures) => ({
    center: many(20, OPEN),
    closed: many(20, CLOSED),
    wink_left: many(20, wl),
    wink_right: many(20, wr),
  });

  it('registra a assinatura de cada piscadela', () => {
    const out = computeCalibration(samples(WINK_L, WINK_R), 'wink');
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.calibration.winkLeft).toEqual({ left: 0.8, right: 0.3 });
    expect(supportsScheme(out.calibration, 'wink')).toBe(true);
    expect(isCalibration(out.calibration)).toBe(true);
  });

  it('acusa olho trocado', () => {
    const out = computeCalibration(samples(WINK_R, WINK_R), 'wink');
    expect(out).toMatchObject({ ok: false });
    expect(!out.ok && out.error).toMatch(/olho DIREITO foi fechado/);
  });

  it('falha se a piscadela parece um fechamento dos dois olhos', () => {
    const out = computeCalibration(samples(f(0.8, 0.7), WINK_R), 'wink');
    expect(out.ok).toBe(false);
  });
});

describe('CalibrationSession', () => {
  it('descarta frames sem rosto e repete a etapa', () => {
    const s = new CalibrationSession(0, 'gaze');
    let snap = s.feed(0, null);
    for (let t = 0; t <= 4050; t += 33) snap = s.feed(t, null);
    expect(snap).toMatchObject({ status: 'running', stepIndex: 0, retries: 1 });
  });

  it('completa o esquema piscadela com amostras válidas', () => {
    const s = new CalibrationSession(0, 'wink');
    const byStep: Partial<Record<CalibrationStepId, EyeFeatures>> = {
      center: OPEN,
      closed: CLOSED,
      wink_left: WINK_L,
      wink_right: WINK_R,
    };
    let t = 0;
    let snap = s.feed(t, OPEN);
    expect(snap.totalSteps).toBe(4);
    while (snap.status === 'running' && t < 60000) {
      t += 33;
      snap = s.feed(t, byStep[snap.step.id]!);
    }
    expect(snap.status).toBe('done');
    expect(s.result?.ok).toBe(true);
  });
});

describe('FrameClassifier', () => {
  const base: Calibration = {
    version: 2,
    createdAt: '',
    eyesOpen: { left: 0.05, right: 0.05 },
    eyesClosed: { left: 0.85, right: 0.85 },
    iris: { center: 0.5, right: 0.6 },
    blend: null,
    winkLeft: { left: 0.8, right: 0.3 },
    winkRight: { left: 0.3, right: 0.8 },
  };

  it('ausência de rosto nunca vira olho fechado', () => {
    const c = new FrameClassifier(base, DEFAULT_SETTINGS, 'wink');
    expect(c.classify(null)).toMatchObject({ tracking: false, eyes: 'open' });
  });

  it('exige os dois olhos fechados para "closed"', () => {
    const c = new FrameClassifier(base, DEFAULT_SETTINGS, 'gaze');
    expect(c.classify(f(0.9, 0.05)).eyes).toBe('open');
    expect(c.classify(CLOSED).eyes).toBe('closed');
  });

  it('classifica piscadelas pelos lados anatômicos', () => {
    const c = new FrameClassifier(base, DEFAULT_SETTINGS, 'wink');
    expect(c.classify(WINK_L).eyes).toBe('wink_left');
    expect(c.classify(OPEN).eyes).toBe('open');
    expect(c.classify(WINK_R).eyes).toBe('wink_right');
    expect(c.classify(CLOSED).eyes).toBe('closed');
  });

  it('piscadela com o outro olho bem contraído ainda é piscadela, não fechamento', () => {
    const c = new FrameClassifier(base, DEFAULT_SETTINGS, 'wink');
    expect(c.classify(f(0.95, 0.55)).eyes).toBe('wink_left');
  });

  it('olho semicerrado não é piscadela', () => {
    const c = new FrameClassifier(base, DEFAULT_SETTINGS, 'wink');
    expect(c.classify(f(0.35, 0.05)).eyes).toBe('open');
  });

  it('no esquema olhar, piscadelas não são classificadas', () => {
    const c = new FrameClassifier(base, DEFAULT_SETTINGS, 'gaze');
    expect(c.classify(WINK_L).eyes).toBe('open');
  });

  it('classifica centro/direita com histerese', () => {
    const c = new FrameClassifier(base, DEFAULT_SETTINGS, 'gaze');
    expect(c.classify(f(0.05, 0.05, 0.5)).gaze).toBe('center');
    expect(c.classify(f(0.05, 0.05, 0.555)).gaze).toBe('other');
    expect(c.classify(f(0.05, 0.05, 0.565)).gaze).toBe('right');
    expect(c.classify(f(0.05, 0.05, 0.55)).gaze).toBe('right');
    expect(c.classify(f(0.05, 0.05, 0.54)).gaze).toBe('other');
  });

  it('respeita sentido invertido calibrado', () => {
    const c = new FrameClassifier({ ...base, iris: { center: 0.5, right: 0.4 } }, DEFAULT_SETTINGS, 'gaze');
    expect(c.classify(f(0.05, 0.05, 0.4)).gaze).toBe('right');
    expect(c.classify(f(0.05, 0.05, 0.6)).gaze).toBe('other');
  });
});
