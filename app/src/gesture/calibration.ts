import type { ControlScheme } from './config';
import type { EyeFeatures } from './features';

export interface GazeAxis {
  center: number;
  right: number;
}

export interface EyePair {
  left: number;
  right: number;
}

export interface Calibration {
  version: 2;
  createdAt: string;
  eyesOpen: EyePair;
  eyesClosed: EyePair;
  iris: GazeAxis | null;
  blend: GazeAxis | null;
  winkLeft: EyePair | null;
  winkRight: EyePair | null;
}

export type CalibrationStepId = 'center' | 'right' | 'closed' | 'wink_left' | 'wink_right';

export interface CalibrationStep {
  id: CalibrationStepId;
  title: string;
  hint: string;
  prepMs: number;
  captureMs: number;
}

const STEP: Record<CalibrationStepId, CalibrationStep> = {
  center: {
    id: 'center',
    title: 'Olhe para o centro da tela',
    hint: 'Olhos abertos e relaxados. Mantenha a cabeça parada.',
    prepMs: 2000,
    captureMs: 2000,
  },
  right: {
    id: 'right',
    title: 'Olhe para a SUA direita',
    hint: 'Mova só os olhos, sem girar a cabeça, como fará no comando NEXT.',
    prepMs: 2000,
    captureMs: 2000,
  },
  closed: {
    id: 'closed',
    title: 'Feche os dois olhos',
    hint: 'Feche ao ouvir o primeiro bipe e mantenha até o segundo bipe.',
    prepMs: 2500,
    captureMs: 2000,
  },
  wink_left: {
    id: 'wink_left',
    title: 'Feche só o olho ESQUERDO',
    hint: 'O olho esquerdo do SEU rosto. Mantenha o direito aberto do primeiro ao segundo bipe.',
    prepMs: 2500,
    captureMs: 1500,
  },
  wink_right: {
    id: 'wink_right',
    title: 'Feche só o olho DIREITO',
    hint: 'O olho direito do SEU rosto. Mantenha o esquerdo aberto do primeiro ao segundo bipe.',
    prepMs: 2500,
    captureMs: 1500,
  },
};

export const CALIBRATION_STEPS: Record<ControlScheme, readonly CalibrationStep[]> = {
  wink: [STEP.center, STEP.closed, STEP.wink_left, STEP.wink_right],
  gaze: [STEP.center, STEP.right, STEP.closed],
};

export const MIN_SAMPLES_PER_STEP = 10;
export const MIN_EYE_RANGE = 0.2;
export const MIN_IRIS_RANGE = 0.03;
export const MIN_BLEND_RANGE = 0.1;
export const MIN_WINK_ASYMMETRY = 0.3;

export function median(values: number[]): number {
  if (values.length === 0) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const medianOf = (samples: EyeFeatures[] | undefined, pick: (f: EyeFeatures) => number | null) => {
  const values = (samples ?? []).map(pick).filter((v): v is number => v !== null && Number.isFinite(v));
  return values.length >= MIN_SAMPLES_PER_STEP ? median(values) : null;
};

const blinkPair = (samples: EyeFeatures[] | undefined): EyePair | null => {
  const left = medianOf(samples, (f) => f.blinkLeft);
  const right = medianOf(samples, (f) => f.blinkRight);
  return left === null || right === null ? null : { left, right };
};

function axis(center: number | null, right: number | null, minRange: number): GazeAxis | null {
  if (center === null || right === null) return null;
  return Math.abs(right - center) >= minRange ? { center, right } : null;
}

/** Per eye: 0 = calibrated open, 1 = calibrated closed. */
export function normalizeEyes(blink: EyePair, c: Pick<Calibration, 'eyesOpen' | 'eyesClosed'>): EyePair {
  return {
    left: (blink.left - c.eyesOpen.left) / (c.eyesClosed.left - c.eyesOpen.left),
    right: (blink.right - c.eyesOpen.right) / (c.eyesClosed.right - c.eyesOpen.right),
  };
}

export const normalizeGaze = (raw: number, a: GazeAxis) => (raw - a.center) / (a.right - a.center);

export type CalibrationSamples = Partial<Record<CalibrationStepId, EyeFeatures[]>>;
export type CalibrationOutcome = { ok: true; calibration: Calibration } | { ok: false; error: string };

export function computeCalibration(
  samples: CalibrationSamples,
  scheme: ControlScheme,
  now = new Date(),
): CalibrationOutcome {
  for (const step of CALIBRATION_STEPS[scheme]) {
    if ((samples[step.id]?.length ?? 0) < MIN_SAMPLES_PER_STEP) {
      return { ok: false, error: `Poucas amostras com rosto detectado na etapa "${step.title}".` };
    }
  }

  const center = blinkPair(samples.center)!;
  const lookingRight = blinkPair(samples.right);
  const eyesOpen: EyePair = {
    left: Math.max(center.left, lookingRight?.left ?? -Infinity),
    right: Math.max(center.right, lookingRight?.right ?? -Infinity),
  };
  const eyesClosed = blinkPair(samples.closed)!;
  if (eyesClosed.left - eyesOpen.left < MIN_EYE_RANGE || eyesClosed.right - eyesOpen.right < MIN_EYE_RANGE) {
    return {
      ok: false,
      error: 'Pouca diferença entre olhos abertos e fechados. Feche bem os dois olhos e verifique a iluminação.',
    };
  }
  const ref = { eyesOpen, eyesClosed };

  let iris: GazeAxis | null = null;
  let blend: GazeAxis | null = null;
  if (scheme === 'gaze') {
    iris = axis(medianOf(samples.center, (f) => f.irisGaze), medianOf(samples.right, (f) => f.irisGaze), MIN_IRIS_RANGE);
    blend = axis(medianOf(samples.center, (f) => f.blendGaze), medianOf(samples.right, (f) => f.blendGaze), MIN_BLEND_RANGE);
    if (!iris && !blend) {
      return {
        ok: false,
        error: 'Não foi possível distinguir olhar central de olhar à direita. Olhe mais para o lado (sem girar a cabeça).',
      };
    }
  }

  let winkLeft: EyePair | null = null;
  let winkRight: EyePair | null = null;
  if (scheme === 'wink') {
    winkLeft = blinkPair(samples.wink_left)!;
    winkRight = blinkPair(samples.wink_right)!;
    const error = winkError(normalizeEyes(winkLeft, ref), 'left') ?? winkError(normalizeEyes(winkRight, ref), 'right');
    if (error) return { ok: false, error };
  }

  return {
    ok: true,
    calibration: { version: 2, createdAt: now.toISOString(), eyesOpen, eyesClosed, iris, blend, winkLeft, winkRight },
  };
}

function winkError(n: EyePair, side: 'left' | 'right'): string | null {
  const asym = side === 'left' ? n.left - n.right : n.right - n.left;
  const name = side === 'left' ? 'ESQUERDO' : 'DIREITO';
  const other = side === 'left' ? 'DIREITO' : 'ESQUERDO';
  if (asym <= -MIN_WINK_ASYMMETRY) {
    return `Na etapa do olho ${name}, parece que o olho ${other} foi fechado. Lembre: são os lados do seu rosto, não da imagem.`;
  }
  if (asym < MIN_WINK_ASYMMETRY) {
    return `Não foi possível distinguir a piscadela do olho ${name} de um fechamento dos dois olhos. Feche só esse olho, mantendo o outro bem aberto. Se não conseguir piscar esse olho sozinho, use o esquema "olhar lateral".`;
  }
  return null;
}

export function supportsScheme(c: Calibration, scheme: ControlScheme): boolean {
  return scheme === 'wink' ? c.winkLeft !== null && c.winkRight !== null : c.iris !== null || c.blend !== null;
}

export function isCalibration(value: unknown): value is Calibration {
  const c = value as Calibration;
  const isPair = (p: unknown) => !!p && Number.isFinite((p as EyePair).left) && Number.isFinite((p as EyePair).right);
  const isAxis = (a: unknown) =>
    a === null || (!!a && Number.isFinite((a as GazeAxis).center) && Number.isFinite((a as GazeAxis).right));
  return (
    !!c &&
    c.version === 2 &&
    isPair(c.eyesOpen) &&
    isPair(c.eyesClosed) &&
    c.eyesClosed.left - c.eyesOpen.left >= MIN_EYE_RANGE &&
    c.eyesClosed.right - c.eyesOpen.right >= MIN_EYE_RANGE &&
    isAxis(c.iris) &&
    isAxis(c.blend) &&
    (c.winkLeft === null || isPair(c.winkLeft)) &&
    (c.winkRight === null || isPair(c.winkRight))
  );
}
