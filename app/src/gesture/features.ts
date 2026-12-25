export interface EyeFeatures {
  blinkLeft: number;
  blinkRight: number;
  /** Iris position between the eye corners: ~0.5 at center, increases toward the user's right. */
  irisGaze: number | null;
  /** From eyeLookIn/eyeLookOut: ~0 at center, increases toward the user's right. */
  blendGaze: number | null;
}
