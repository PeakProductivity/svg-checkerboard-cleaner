# svg-checkerboard-cleaner

Zero-dependency JavaScript (browser & Node.js ESM) detector and border-seeded flood-fill stripper for baked fake-transparency checkerboard backgrounds (e.g. `#FFFFFF` / `#CCCCCC` grids) before running PNG-to-SVG vector tracing with **VTracer WebAssembly** or **Potrace**.

- **Try it live in your browser (zero uploads):** [Apps66 PNG to SVG Vectorizer](https://apps66.com/png-to-svg)
- **Full engineering walkthrough & benchmarks:** [Browser-Local PNG to SVG with VTracer WASM: Stripping Baked Checkerboards and Controlling Path Count](https://apps66.com/blog/png-to-svg-vtracer-wasm-checkerboard-cleanup-2026)

## Why This Exists

Users frequently feed preview thumbnails or AI-generated PNGs into vectorizers with fake transparency grids baked directly into opaque RGB pixels. A raw bitmap tracer converts every checkerboard square into dozens of stray SVG rectangles, bloating file size and breaking Figma, Illustrator, and Cricut workflows.

A naive global color replace deletes white text and highlights inside your artwork. Instead, `svg-checkerboard-cleaner`:

1. Inspects the image perimeter for an alternating, balanced two-tone neutral signature (`detectBakedCheckerboard`).
2. Runs a 4-way **border-seeded breadth-first flood fill** (`stripBakedCheckerboard`) so only exterior-connected background squares become `alpha = 0`.
3. Leaves enclosed white/gray highlights inside solid outlines 100% untouched.

## Quick Start

```js
import { detectBakedCheckerboard, stripBakedCheckerboard } from './src/index.js';

// Works directly on CanvasRenderingContext2D / OffscreenCanvas ImageData
const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

const { detected, toneA, toneB, transitions } = detectBakedCheckerboard(
  imageData.data,
  imageData.width,
  imageData.height
);

if (detected) {
  const result = stripBakedCheckerboard(imageData.data, imageData.width, imageData.height, {
    tolerance: 18,
    inPlace: true,
  });
  ctx.putImageData(imageData, 0, 0);
  console.log(`Cleared ${result.clearedPixels} baked checkerboard pixels`, { toneA, toneB, transitions });
}
```

## API

### `detectBakedCheckerboard(rgba, width, height, options?)`

Analyzes the perimeter pixels of an RGBA buffer and returns:

```ts
{
  detected: boolean,
  toneA: [number, number, number] | null,
  toneB: [number, number, number] | null,
  borderCoverage: number,
  transitions: number
}
```

### `stripBakedCheckerboard(rgba, width, height, options?)`

Runs detection (unless `forceTones` is supplied) and clears exterior-connected matching pixels to `alpha = 0`. Returns `{ rgba, cleaned, clearedPixels, detection }`. Returns a new `Uint8ClampedArray` by default, or mutates in place when `{ inPlace: true }` is passed.

## Tests

Requires Node.js 18+ (zero npm dependencies):

```bash
npm test
```

## Related Browser-Local Tools on Apps66

- [PNG to SVG Vectorizer (VTracer WASM)](https://apps66.com/png-to-svg)
- [Compare PDF Visual Diff](https://apps66.com/compare-pdf)
- [Compress Image to Exact KB](https://apps66.com/compress-to-size)

## License

MIT
