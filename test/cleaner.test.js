import test from 'node:test';
import assert from 'node:assert/strict';
import { detectBakedCheckerboard, stripBakedCheckerboard } from '../src/index.js';

function makeCheckerboardRgba(width, height, cellSize = 8, toneA = [255, 255, 255], toneB = [204, 204, 204]) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const p = (y * width + x) * 4;
      const odd = (Math.floor(x / cellSize) + Math.floor(y / cellSize)) % 2 === 1;
      const tone = odd ? toneB : toneA;
      rgba[p] = tone[0];
      rgba[p + 1] = tone[1];
      rgba[p + 2] = tone[2];
      rgba[p + 3] = 255;
    }
  }
  return rgba;
}

function fillRect(rgba, width, rx, ry, rw, rh, color) {
  for (let y = ry; y < ry + rh; y += 1) {
    for (let x = rx; x < rx + rw; x += 1) {
      const p = (y * width + x) * 4;
      rgba[p] = color[0];
      rgba[p + 1] = color[1];
      rgba[p + 2] = color[2];
      rgba[p + 3] = color[3] ?? 255;
    }
  }
}

test('detects baked 8x8 white/gray checkerboard and strips exterior while preserving enclosed white artwork', () => {
  const w = 64;
  const h = 64;
  const rgba = makeCheckerboardRgba(w, h, 8, [255, 255, 255], [204, 204, 204]);

  // Draw a solid dark badge with a pure white interior hole
  fillRect(rgba, w, 16, 16, 32, 32, [24, 34, 58, 255]);
  fillRect(rgba, w, 24, 24, 16, 16, [255, 255, 255, 255]);

  const detection = detectBakedCheckerboard(rgba, w, h);
  assert.equal(detection.detected, true);
  assert.ok(detection.transitions >= 16);

  const res = stripBakedCheckerboard(rgba, w, h);
  assert.equal(res.cleaned, true);
  assert.equal(res.clearedPixels, w * h - 32 * 32);

  // Corner exterior pixel is transparent
  assert.equal(res.rgba[3], 0);
  // Dark badge outline stays opaque
  assert.equal(res.rgba[(18 * w + 18) * 4 + 3], 255);
  // Enclosed white interior stays 100% opaque (not deleted!)
  assert.equal(res.rgba[(30 * w + 30) * 4 + 3], 255);
  // Original buffer untouched by default
  assert.equal(rgba[3], 255);
});

test('does NOT misclassify a solid white product photo as a checkerboard', () => {
  const w = 64;
  const h = 64;
  const rgba = makeCheckerboardRgba(w, h, 8, [255, 255, 255], [255, 255, 255]);
  fillRect(rgba, w, 20, 20, 24, 24, [220, 40, 60, 255]);

  const res = stripBakedCheckerboard(rgba, w, h);
  assert.equal(res.detection.detected, false);
  assert.equal(res.cleaned, false);
  assert.equal(res.clearedPixels, 0);
  assert.equal(res.rgba[3], 255);
});

test('does NOT misclassify a saturated two-tone stripe border as a neutral checkerboard', () => {
  const w = 64;
  const h = 64;
  const rgba = makeCheckerboardRgba(w, h, 8, [255, 40, 40], [40, 120, 255]);

  const res = stripBakedCheckerboard(rgba, w, h);
  assert.equal(res.detection.detected, false);
  assert.equal(res.cleaned, false);
});

test('supports 16x16 dark-mode-style neutral checkerboards with slight JPEG noise tolerance', () => {
  const w = 96;
  const h = 96;
  const rgba = makeCheckerboardRgba(w, h, 16, [238, 238, 238], [186, 186, 186]);
  // Inject +/-4 compression jitter on border pixels
  for (let x = 0; x < w; x += 3) {
    const p = x * 4;
    rgba[p] = Math.min(255, rgba[p] + 4);
    rgba[p + 2] = Math.max(0, rgba[p + 2] - 3);
  }
  fillRect(rgba, w, 32, 32, 32, 32, [16, 185, 129, 255]);

  const res = stripBakedCheckerboard(rgba, w, h);
  assert.equal(res.detection.detected, true);
  assert.equal(res.cleaned, true);
  assert.equal(res.rgba[(40 * w + 40) * 4 + 3], 255);
  assert.equal(res.rgba[(2 * w + 2) * 4 + 3], 0);
});
