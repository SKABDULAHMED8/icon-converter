/* Flat-colour background removal. Local and rule-based, not AI.
   Algorithm ported from SignStudio (src/photo/processing/background.js):
   median edge colour, 4-direction flood fill from the border, alpha-only edit with feathering. */
(function (root) {
  'use strict';

  var MAX_PIXELS = 8000000;
  var DEFAULTS = { tolerance: 34, feather: 18 };

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  function validateImage(img) {
    var w = img && img.width, h = img && img.height, d = img && img.data;
    if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || !d) {
      throw new TypeError('Image pixel buffer dimensions are invalid.');
    }
    // Size is checked before the buffer length so oversized dimensions fail without allocating.
    if (w * h > MAX_PIXELS) {
      throw new RangeError('This image is too large for background removal. Use an image up to 8 megapixels.');
    }
    if (d.length !== w * h * 4) throw new TypeError('Image pixel buffer length does not match its dimensions.');
  }

  function median(values) {
    values.sort(function (a, b) { return a - b; });
    var m = Math.floor(values.length / 2);
    return values.length % 2 ? values[m] : (values[m - 1] + values[m]) / 2;
  }

  /* Median RGB of the outer border. Transparent border pixels are ignored. */
  function estimateEdgeColor(img) {
    validateImage(img);
    var w = img.width, h = img.height, d = img.data, ch = [[], [], []];
    var stride = Math.max(1, Math.floor((2 * w + 2 * h) / 4096));
    function add(i) {
      var o = i * 4;
      if (d[o + 3] < 16) return;
      for (var c = 0; c < 3; c++) ch[c].push(d[o + c]);
    }
    for (var x = 0; x < w; x += stride) { add(x); add((h - 1) * w + x); }
    for (var y = stride; y < h - 1; y += stride) { add(y * w); add(y * w + w - 1); }
    if (!ch[0].length) throw new Error('No visible background was found along the image edges.');
    return ch.map(median);
  }

  function dist(d, o, e) {
    var r = d[o] - e[0], g = d[o + 1] - e[1], b = d[o + 2] - e[2];
    return Math.sqrt(r * r + g * g + b * b);
  }

  /* Returns a new {width, height, data, edgeColor}. Only alpha changes; the input is not modified.
     Pixels connected to the border and within tolerance + feather of the edge colour become
     transparent; the feather band fades out linearly. Enclosed same-colour areas stay. */
  function removeEdgeBackground(img, options) {
    validateImage(img);
    options = options || {};
    var tolerance = options.tolerance == null ? DEFAULTS.tolerance : options.tolerance;
    var feather = options.feather == null ? DEFAULTS.feather : options.feather;
    if (!Number.isFinite(tolerance) || tolerance < 0 || tolerance > 220) throw new RangeError('Background tolerance must be between 0 and 220.');
    if (!Number.isFinite(feather) || feather < 0 || feather > 120) throw new RangeError('Background feather must be between 0 and 120.');

    var w = img.width, h = img.height, d = img.data;
    var edge = estimateEdgeColor(img);
    var n = w * h, visited = new Uint8Array(n), queue = new Uint32Array(n), head = 0, tail = 0;
    var maxDist = tolerance + feather;

    function enqueue(p) {
      if (visited[p]) return;
      visited[p] = 1;
      var o = p * 4;
      if (d[o + 3] === 0 || dist(d, o, edge) > maxDist) return;
      queue[tail++] = p;
    }
    for (var x = 0; x < w; x++) { enqueue(x); enqueue((h - 1) * w + x); }
    for (var y = 1; y < h - 1; y++) { enqueue(y * w); enqueue(y * w + w - 1); }
    while (head < tail) {
      var p = queue[head++], px = p % w, py = (p - px) / w;
      if (px > 0) enqueue(p - 1);
      if (px + 1 < w) enqueue(p + 1);
      if (py > 0) enqueue(p - w);
      if (py + 1 < h) enqueue(p + w);
    }

    var out = new Uint8ClampedArray(d);
    for (var i = 0; i < tail; i++) {
      var o = queue[i] * 4, dd = dist(d, o, edge);
      var keep = feather === 0 ? (dd > tolerance ? 1 : 0) : clamp((dd - tolerance) / feather, 0, 1);
      out[o + 3] = Math.round(d[o + 3] * keep);
    }
    return { width: w, height: h, data: out, edgeColor: edge };
  }

  var api = { removeEdgeBackground: removeEdgeBackground, estimateEdgeColor: estimateEdgeColor, MAX_PIXELS: MAX_PIXELS, DEFAULTS: DEFAULTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BgRemove = api;
})(typeof self !== 'undefined' ? self : this);
