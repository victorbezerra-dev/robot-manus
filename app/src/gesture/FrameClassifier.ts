import { normalizeEyes, normalizeGaze, type Calibration, type EyePair } from './calibration';
import type { ClassifierConfig, ControlScheme } from './config';
import type { EyeFeatures } from './features';
import type { Eyes, Gaze } from './recognizer';

export interface FrameClassification {
  tracking: boolean;
  eyes: Eyes;
  gaze: Gaze;
  closure: EyePair | null;
  gazeValue: number | null;
}

const UNTRACKED: FrameClassification = { tracking: false, eyes: 'open', gaze: 'other', closure: null, gazeValue: null };

export class FrameClassifier {
  private prevEyes: Eyes = 'open';
  private gazeRight = false;

  constructor(
    private calibration: Calibration,
    private config: ClassifierConfig,
    private scheme: ControlScheme,
  ) {}

  setConfig(config: ClassifierConfig) {
    this.config = config;
  }

  classify(features: EyeFeatures | null): FrameClassification {
    if (!features) {
      this.prevEyes = 'open';
      this.gazeRight = false;
      return UNTRACKED;
    }
    const closure = normalizeEyes({ left: features.blinkLeft, right: features.blinkRight }, this.calibration);
    const eyes = this.classifyEyes(closure);
    this.prevEyes = eyes;

    const gazeValue = this.gazeValue(features);
    if (eyes !== 'open' || gazeValue === null) {
      this.gazeRight = false;
      return { tracking: true, eyes, gaze: 'other', closure, gazeValue };
    }

    const cfg = this.config;
    const rightAt = this.gazeRight ? cfg.gazeRightThreshold - cfg.gazeHysteresis : cfg.gazeRightThreshold;
    this.gazeRight = gazeValue >= rightAt;
    const gaze: Gaze = this.gazeRight ? 'right' : Math.abs(gazeValue) <= cfg.gazeCenterThreshold ? 'center' : 'other';
    return { tracking: true, eyes, gaze, closure, gazeValue };
  }

  private classifyEyes(n: EyePair): Eyes {
    const cfg = this.config;
    if (this.scheme === 'wink') {
      if (this.isWink(n, 'left')) return 'wink_left';
      if (this.isWink(n, 'right')) return 'wink_right';
    }
    const closeAt = this.prevEyes === 'closed' ? cfg.eyesClosedThreshold - cfg.eyesHysteresis : cfg.eyesClosedThreshold;
    return Math.min(n.left, n.right) >= closeAt ? 'closed' : 'open';
  }

  private isWink(n: EyePair, side: 'left' | 'right'): boolean {
    const raw = side === 'left' ? this.calibration.winkLeft : this.calibration.winkRight;
    if (!raw) return false;
    const sig = normalizeEyes(raw, this.calibration);
    const [closedNow, openNow, closedSig, openSig] =
      side === 'left' ? [n.left, n.right, sig.left, sig.right] : [n.right, n.left, sig.right, sig.left];
    const cfg = this.config;
    const k = this.prevEyes === `wink_${side}` ? cfg.winkThreshold - cfg.eyesHysteresis : cfg.winkThreshold;
    return closedNow - openNow >= k * (closedSig - openSig) && closedNow >= k * closedSig;
  }

  private gazeValue(f: EyeFeatures): number | null {
    const { iris, blend } = this.calibration;
    const src = this.config.gazeSource;
    const values: number[] = [];
    if (src !== 'blendshapes' && iris && f.irisGaze !== null) values.push(normalizeGaze(f.irisGaze, iris));
    if (src !== 'iris' && blend && f.blendGaze !== null) values.push(normalizeGaze(f.blendGaze, blend));
    if (values.length === 0) return null;
    return values.reduce((a, b) => a + b, 0) / values.length;
  }
}
