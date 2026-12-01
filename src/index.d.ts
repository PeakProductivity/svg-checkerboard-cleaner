export type RgbTone = [number, number, number];

export interface CheckerboardOptions {
  maxSaturation?: number;
  minLuma?: number;
  minToneDelta?: number;
  maxToneDelta?: number;
  minBorderCoverage?: number;
  minBorderTransitions?: number;
  tolerance?: number;
  pruneHaloAlpha?: number;
  inPlace?: boolean;
  forceTones?: [RgbTone, RgbTone];
}

export interface CheckerboardDetection {
  detected: boolean;
  toneA: RgbTone | null;
  toneB: RgbTone | null;
  borderCoverage: number;
  transitions: number;
}

export interface StripResult {
  rgba: Uint8Array | Uint8ClampedArray;
  cleaned: boolean;
  clearedPixels: number;
  detection: CheckerboardDetection;
}

export function detectBakedCheckerboard(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  options?: CheckerboardOptions
): CheckerboardDetection;

export function stripBakedCheckerboard(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  options?: CheckerboardOptions
): StripResult;
