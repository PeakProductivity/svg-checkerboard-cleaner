/**
 * Zero-dependency detector and border-seeded flood-fill stripper for baked
 * fake-transparency checkerboard backgrounds in RGBA pixel buffers.
 *
 * Designed as a pre-trace cleanup stage for VTracer WASM, Potrace, and
 * browser HTML5 Canvas / OffscreenCanvas pipelines.
 */

const DEFAULT_OPTIONS = {
  maxSaturation: 18,
  minLuma: 140,
  minToneDelta: 18,
  maxToneDelta: 110,
  minBorderCoverage: 0.72,
  minBorderTransitions: 6,
  tolerance: 18,
  pruneHaloAlpha: 0,
};

function isNeutralPixel(r, g, b, maxSat, minLuma) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max - min > maxSat) return false;
  const luma = (r + g + b) / 3;
  return luma >= minLuma;
}

function rgbL1(r, g, b, tone) {
  return Math.abs(r - tone[0]) + Math.abs(g - tone[1]) + Math.abs(b - tone[2]);
}

/**
 * Collect ordered perimeter pixel indices (top -> right -> bottom -> left).
 *
 * @param {number} width
 * @param {number} height
 * @returns {number[]}
 */
function perimeterIndices(width, height) {
  const indices = [];
  for (let x = 0; x < width; x += 1) indices.push(x);
  for (let y = 1; y < height - 1; y += 1) indices.push(y * width + (width - 1));
  if (height > 1) {
    for (let x = width - 1; x >= 0; x -= 1) indices.push((height - 1) * width + x);
  }
  if (width > 1) {
    for (let y = height - 2; y >= 1; y -= 1) indices.push(y * width);
  }
  return indices;
}

/**
 * Inspect the perimeter of an RGBA image buffer to determine whether it has a
 * baked two-tone neutral checkerboard background (e.g. #FFFFFF / #CCCCCC).
 *
 * @param {Uint8Array | Uint8ClampedArray} rgba
 * @param {number} width
 * @param {number} height
 * @param {Partial<typeof DEFAULT_OPTIONS>} [options]
 */
export function detectBakedCheckerboard(rgba, width, height, options = {}) {
  if (!rgba || width < 8 || height < 8 || rgba.length < width * height * 4) {
    return {
      detected: false,
      toneA: null,
      toneB: null,
      borderCoverage: 0,
      transitions: 0,
    };
  }

  const opts = { ...DEFAULT_OPTIONS, ...options };
  const border = perimeterIndices(width, height);

  // Bucket neutral border pixels into 8-level quantized luminance bins
  const buckets = new Map();
  let opaqueBorder = 0;
  let neutralBorder = 0;

  for (let i = 0; i < border.length; i += 1) {
    const p = border[i] * 4;
    const a = rgba[p + 3];
    if (a < 200) continue;
    opaqueBorder += 1;
    const r = rgba[p];
    const g = rgba[p + 1];
    const b = rgba[p + 2];
    if (!isNeutralPixel(r, g, b, opts.maxSaturation, opts.minLuma)) continue;
    neutralBorder += 1;

    const key = Math.round(((r + g + b) / 3) / 8) * 8;
    const entry = buckets.get(key) || { count: 0, rSum: 0, gSum: 0, bSum: 0 };
    entry.count += 1;
    entry.rSum += r;
    entry.gSum += g;
    entry.bSum += b;
    buckets.set(key, entry);
  }

  if (opaqueBorder < 16 || neutralBorder < 16) {
    return {
      detected: false,
      toneA: null,
      toneB: null,
      borderCoverage: 0,
      transitions: 0,
    };
  }

  // Pick the two strongest separated neutral luminance peaks
  const sorted = [...buckets.entries()]
    .map(([bin, stats]) => ({
      bin,
      count: stats.count,
      tone: [
        Math.round(stats.rSum / stats.count),
        Math.round(stats.gSum / stats.count),
        Math.round(stats.bSum / stats.count),
      ],
    }))
    .sort((a, b) => b.count - a.count);

  const primary = sorted[0];
  let secondary = null;
  for (let i = 1; i < sorted.length; i += 1) {
    const delta = Math.abs(sorted[i].bin - primary.bin);
    if (delta >= opts.minToneDelta && delta <= opts.maxToneDelta) {
      secondary = sorted[i];
      break;
    }
  }

  if (!secondary) {
    return {
      detected: false,
      toneA: primary.tone,
      toneB: null,
      borderCoverage: neutralBorder / opaqueBorder,
      transitions: 0,
    };
  }

  const toneA = primary.tone;
  const toneB = secondary.tone;
  const tolSum = opts.tolerance * 3;

  let matchedCount = 0;
  let transitions = 0;
  let prevTone = -1;
  let toneACount = 0;
  let toneBCount = 0;

  for (let i = 0; i < border.length; i += 1) {
    const p = border[i] * 4;
    if (rgba[p + 3] < 200) {
      prevTone = -1;
      continue;
    }
    const r = rgba[p];
    const g = rgba[p + 1];
    const b = rgba[p + 2];
    const dA = rgbL1(r, g, b, toneA);
    const dB = rgbL1(r, g, b, toneB);
    let label = -1;
    if (dA <= tolSum && dA <= dB) {
      label = 0;
      toneACount += 1;
      matchedCount += 1;
    } else if (dB <= tolSum) {
      label = 1;
      toneBCount += 1;
      matchedCount += 1;
    }

    if (label !== -1 && prevTone !== -1 && label !== prevTone) {
      transitions += 1;
    }
    prevTone = label;
  }

  const borderCoverage = matchedCount / opaqueBorder;
  const balanceRatio = Math.min(toneACount, toneBCount) / Math.max(1, toneACount + toneBCount);
  const detected =
    borderCoverage >= opts.minBorderCoverage &&
    transitions >= opts.minBorderTransitions &&
    balanceRatio >= 0.2;

  return {
    detected,
    toneA,
    toneB,
    borderCoverage: Number(borderCoverage.toFixed(4)),
    transitions,
  };
}

/**
 * Strip exterior-connected pixels matching either detected checkerboard tone
 * using a 4-way border-seeded breadth-first flood fill.
 *
 * Returns a new Uint8ClampedArray by default (immutable) unless `inPlace: true`.
 *
 * @param {Uint8Array | Uint8ClampedArray} rgba
 * @param {number} width
 * @param {number} height
 * @param {Partial<typeof DEFAULT_OPTIONS> & { inPlace?: boolean, forceTones?: [number[], number[]] }} [options]
 */
export function stripBakedCheckerboard(rgba, width, height, options = {}) {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const out = opts.inPlace ? rgba : new Uint8ClampedArray(rgba);

  let detection;
  if (opts.forceTones && opts.forceTones.length === 2) {
    detection = {
      detected: true,
      toneA: opts.forceTones[0],
      toneB: opts.forceTones[1],
      borderCoverage: 1,
      transitions: opts.minBorderTransitions,
    };
  } else {
    detection = detectBakedCheckerboard(out, width, height, opts);
  }

  if (!detection.detected || !detection.toneA || !detection.toneB) {
    return {
      rgba: out,
      cleaned: false,
      clearedPixels: 0,
      detection,
    };
  }

  const { toneA, toneB } = detection;
  const tolSum = opts.tolerance * 3;
  const totalPixels = width * height;
  const visited = new Uint8Array(totalPixels);
  const queue = new Int32Array(totalPixels);
  let head = 0;
  let tail = 0;
  let clearedPixels = 0;

  const isBgPixel = (idx) => {
    const p = idx * 4;
    if (out[p + 3] === 0) return true;
    const r = out[p];
    const g = out[p + 1];
    const b = out[p + 2];
    return rgbL1(r, g, b, toneA) <= tolSum || rgbL1(r, g, b, toneB) <= tolSum;
  };

  const enqueue = (x, y) => {
    const idx = y * width + x;
    if (visited[idx] || !isBgPixel(idx)) return;
    visited[idx] = 1;
    queue[tail] = idx;
    tail += 1;
  };

  for (let x = 0; x < width; x += 1) {
    enqueue(x, 0);
    enqueue(x, height - 1);
  }
  for (let y = 1; y < height - 1; y += 1) {
    enqueue(0, y);
    enqueue(width - 1, y);
  }

  while (head < tail) {
    const idx = queue[head];
    head += 1;
    const p = idx * 4;
    if (out[p + 3] !== 0) {
      out[p + 3] = 0;
      clearedPixels += 1;
    }

    const x = idx % width;
    const y = (idx - x) / width;
    if (x > 0) enqueue(x - 1, y);
    if (x + 1 < width) enqueue(x + 1, y);
    if (y > 0) enqueue(x, y - 1);
    if (y + 1 < height) enqueue(x, y + 1);
  }

  if (opts.pruneHaloAlpha > 0) {
    for (let i = 0; i < totalPixels; i += 1) {
      const p = i * 4;
      if (out[p + 3] > 0 && out[p + 3] <= opts.pruneHaloAlpha) {
        out[p + 3] = 0;
        clearedPixels += 1;
      }
    }
  }

  return {
    rgba: out,
    cleaned: clearedPixels > 0,
    clearedPixels,
    detection,
  };
}
