'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { removeEdgeBackground, estimateEdgeColor, MAX_PIXELS, DEFAULTS } = require('../../bg-remove.js');
const { encodeDIB } = require('../../ico.js');

function image(w, h, rgb, a = 255) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let p = 0; p < w * h; p++) data.set([rgb[0], rgb[1], rgb[2], a], p * 4);
  return { width: w, height: h, data };
}
const put = (img, x, y, px) => img.data.set(px, (y * img.width + x) * 4);
const alpha = (img, x, y) => img.data[(y * img.width + x) * 4 + 3];

test('defaults match SignStudio: tolerance 34, feather 18, 8 megapixels', () => {
  assert.equal(DEFAULTS.tolerance, 34);
  assert.equal(DEFAULTS.feather, 18);
  assert.equal(MAX_PIXELS, 8_000_000);
});

test('white background, dark foreground: edge removed, foreground kept', () => {
  const src = image(7, 7, [255, 255, 255]);
  for (let y = 2; y <= 4; y++) for (let x = 1; x <= 5; x++) put(src, x, y, [22, 28, 36, 255]);
  const out = removeEdgeBackground(src);
  assert.equal(alpha(out, 0, 0), 0);
  assert.equal(alpha(out, 6, 6), 0);
  assert.equal(alpha(out, 3, 3), 255);
  assert.deepEqual([out.width, out.height], [7, 7]);
});

test('dark background, bright foreground', () => {
  const src = image(5, 5, [8, 9, 12]);
  for (let y = 1; y <= 3; y++) for (let x = 1; x <= 3; x++) put(src, x, y, [245, 238, 220, 255]);
  const out = removeEdgeBackground(src);
  assert.equal(alpha(out, 0, 0), 0);
  assert.equal(alpha(out, 2, 2), 255);
});

test('enclosed background-coloured hole is preserved', () => {
  const src = image(7, 7, [255, 255, 255]);
  for (let y = 1; y <= 5; y++) for (let x = 1; x <= 5; x++) put(src, x, y, [30, 80, 140, 255]);
  put(src, 3, 3, [255, 255, 255, 255]);
  const out = removeEdgeBackground(src);
  assert.equal(alpha(out, 0, 0), 0);
  assert.equal(alpha(out, 3, 3), 255, 'hole not connected to the edge stays opaque');
});

test('existing transparency and every RGB value are preserved', () => {
  const src = image(6, 6, [255, 255, 255]);
  put(src, 0, 0, [10, 20, 30, 0]);          // already transparent corner
  put(src, 3, 3, [200, 10, 10, 128]);       // semi-transparent foreground
  for (let y = 2; y <= 4; y++) for (let x = 2; x <= 4; x++) if (!(x === 3 && y === 3)) put(src, x, y, [0, 0, 0, 255]);
  const out = removeEdgeBackground(src);
  assert.equal(alpha(out, 0, 0), 0, 'stays transparent');
  assert.equal(alpha(out, 3, 3), 128, 'semi-transparent foreground alpha unchanged');
  for (let i = 0; i < src.data.length; i += 4) {
    assert.deepEqual([...out.data.slice(i, i + 3)], [...src.data.slice(i, i + 3)], 'RGB untouched at ' + i);
  }
});

test('input buffer is never mutated', () => {
  const src = image(4, 4, [255, 255, 255]);
  const copy = new Uint8ClampedArray(src.data);
  removeEdgeBackground(src);
  assert.deepEqual(src.data, copy);
});

test('feather: soft edge gets partial alpha, feather 0 gives a hard edge', () => {
  // background 255; one column ramps in distance. gray 255-d has distance d*sqrt(3) from white.
  const src = image(5, 1, [255, 255, 255]);
  const mid = 255 - Math.round((34 + 9) / Math.sqrt(3)); // distance ~43 = tolerance + half feather
  put(src, 4, 0, [mid, mid, mid, 255]);
  put(src, 3, 0, [0, 0, 0, 255]); // blocks nothing for x=4 reachable from the right edge
  const soft = removeEdgeBackground(src, { tolerance: 34, feather: 18 });
  const a = alpha(soft, 4, 0);
  assert.ok(a > 0 && a < 255, 'partial alpha, got ' + a);
  const hard = removeEdgeBackground(src, { tolerance: 34, feather: 0 });
  assert.ok(alpha(hard, 4, 0) === 0 || alpha(hard, 4, 0) === 255);
});

test('edge colour is the median of the boundary and ignores transparent edge pixels', () => {
  const src = image(4, 4, [100, 150, 200]);
  assert.deepEqual(estimateEdgeColor(src), [100, 150, 200]);
  const clear = image(4, 4, [1, 2, 3], 0);
  assert.throws(() => estimateEdgeColor(clear), /background/i);
});

test('invalid pixel buffers are rejected', () => {
  assert.throws(() => removeEdgeBackground({ width: 2, height: 2, data: new Uint8ClampedArray(4) }), /pixel buffer/i);
  assert.throws(() => removeEdgeBackground({ width: 0, height: 2, data: new Uint8ClampedArray(0) }), /pixel buffer/i);
  assert.throws(() => removeEdgeBackground({ width: 1.5, height: 2, data: new Uint8ClampedArray(12) }), /pixel buffer/i);
  assert.throws(() => removeEdgeBackground(null), /pixel buffer/i);
});

test('invalid tolerance and feather are rejected', () => {
  const src = image(2, 2, [255, 255, 255]);
  for (const t of [-1, 221, NaN, Infinity]) assert.throws(() => removeEdgeBackground(src, { tolerance: t }), /tolerance/i);
  for (const f of [-1, 121, NaN]) assert.throws(() => removeEdgeBackground(src, { feather: f }), /feather/i);
  assert.doesNotThrow(() => removeEdgeBackground(src, { tolerance: 0, feather: 0 }));
  assert.doesNotThrow(() => removeEdgeBackground(src, { tolerance: 220, feather: 120 }));
});

test('images over 8 megapixels are rejected with a readable message, before allocating', () => {
  assert.throws(() => removeEdgeBackground({ width: 4000, height: 4000, data: new Uint8ClampedArray(4) }), /8 megapixels/i);
  const big = image(2829, 2829, [255, 255, 255]); // 8,003,241 px
  assert.throws(() => removeEdgeBackground(big), /8 megapixels/i);
  assert.doesNotThrow(() => removeEdgeBackground(image(2828, 2828, [255, 255, 255]))); // 7,997,584 px
});

test('transparent icon export: removed background survives BMP 32-bit encoding', () => {
  const src = image(16, 16, [255, 255, 255]);
  for (let y = 4; y < 12; y++) for (let x = 4; x < 12; x++) put(src, x, y, [20, 40, 160, 255]);
  const out = removeEdgeBackground(src);
  const { bytes } = encodeDIB(out.data, 16, 32, 'none');
  const px = (x, y) => 40 + ((15 - y) * 16 + x) * 4; // bottom-up BGRA
  assert.equal(bytes[px(0, 0) + 3], 0, 'corner alpha 0');
  assert.equal(bytes[px(8, 8) + 3], 255, 'centre alpha 255');
  assert.deepEqual([bytes[px(8, 8)], bytes[px(8, 8) + 1], bytes[px(8, 8) + 2]], [160, 40, 20], 'colour kept (BGR)');
  const mask = 40 + 16 * 16 * 4; // AND mask, 4 bytes per row, 1 = transparent
  assert.equal(bytes[mask + 15 * 4] & 0x80, 0x80, 'corner masked transparent');
});
