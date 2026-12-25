import type { FaceLandmarkerResult, NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { EyeFeatures } from '../gesture/features';

const RIGHT_EYE = { iris: 468, outer: 33, inner: 133 };
const LEFT_EYE = { iris: 473, outer: 263, inner: 362 };

function irisPosition(lm: NormalizedLandmark[], iris: number, from: number, to: number): number | null {
  const p = lm[iris];
  const a = lm[from];
  const b = lm[to];
  if (!p || !a || !b) return null;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-6) return null;
  return ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
}

export function extractEyeFeatures(result: FaceLandmarkerResult): EyeFeatures | null {
  const lm = result.faceLandmarks[0];
  const categories = result.faceBlendshapes[0]?.categories;
  if (!lm || !categories) return null;

  const bs: Record<string, number> = {};
  for (const c of categories) bs[c.categoryName] = c.score;
  const blinkLeft = bs.eyeBlinkLeft;
  const blinkRight = bs.eyeBlinkRight;
  if (blinkLeft === undefined || blinkRight === undefined) return null;

  // Looking to the user's right: right eye turns out, left eye turns in.
  const hasLook = ['eyeLookInLeft', 'eyeLookOutLeft', 'eyeLookInRight', 'eyeLookOutRight'].every((k) => k in bs);
  const blendGaze = hasLook
    ? (bs.eyeLookOutRight + bs.eyeLookInLeft - bs.eyeLookInRight - bs.eyeLookOutLeft) / 2
    : null;

  // Both projections increase toward the user's right.
  const right = irisPosition(lm, RIGHT_EYE.iris, RIGHT_EYE.inner, RIGHT_EYE.outer);
  const left = irisPosition(lm, LEFT_EYE.iris, LEFT_EYE.outer, LEFT_EYE.inner);
  const irisGaze = right !== null && left !== null ? (right + left) / 2 : (right ?? left);

  return { blinkLeft, blinkRight, irisGaze, blendGaze };
}
