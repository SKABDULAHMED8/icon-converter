(function () {
'use strict';
var ROOT = document.currentScript.src.replace(/[^\/]*$/, '');
var libs = {};
function lib(name) {
  return libs[name] || (libs[name] = new Promise(function (res, rej) {
    var t = document.createElement('script'); t.src = ROOT + 'vendor/' + name; t.onload = res;
    t.onerror = function () { delete libs[name]; rej(new Error('Could not load ' + name + '. Check your connection and try again.')); };
    document.head.appendChild(t);
  }));
}
var $ = function (s) { return document.querySelector(s); };
var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };

var S = {
  name: 'image', base: null, work: null, crop: null, ratio: 'square', fit: false,
  sizes: [16, 24, 32, 48, 64, 96, 128, 256, 512], on: { 16: 1, 24: 1, 32: 1, 48: 1, 64: 1, 96: 1, 128: 1, 256: 1 },
  radius: 0, bg: null, format: 'bmp32', dither: 'none', upscale: 'smooth',
  results: [], ico: null, pending: Promise.resolve(), seq: 0, piece: null, pieceKey: '',
  server: null, token: '', dirHandle: null, scWhere: 'same', vi: 0, vz: 1,
  bgSnap: null /* canvas from before background removal, for Restore */
};

/* ---------- helpers ---------- */
function mk(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function camel(base) {
  var parts = String(base).split(/[^A-Za-z0-9]+/).filter(Boolean);
  if (!parts.length) return 'image';
  return parts.map(function (p, i) { return i === 0 ? p.charAt(0).toLowerCase() + p.slice(1) : p.charAt(0).toUpperCase() + p.slice(1); }).join('');
}
function cleanName(n, ext) {
  n = String(n || '').replace(/[<>:"\/\\|?*\u0000-\u001f]/g, '').replace(/\.(ico|lnk)$/i, '').replace(/[. ]+$/, '').trim();
  return n || 'image';
}
function status(msg, kind, extra) {
  var el = $('#status'); el.className = kind || ''; el.textContent = msg;
  if (extra) el.appendChild(extra);
}
function fmtBytes(n) { return n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(2) + ' MB'; }
function debounce(fn, ms) { var t; return function () { clearTimeout(t); t = setTimeout(fn, ms); }; }
function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; }

/* ---------- image loading ---------- */
function loadImg(url) {
  return new Promise(function (res, rej) {
    var im = new Image(); im.onload = function () { res(im); }; im.onerror = function () { rej(new Error('This image could not be decoded.')); }; im.src = url;
  });
}
async function decodeFile(file) {
  var ext = (file.name.split('.').pop() || '').toLowerCase();
  var blob = file, canvas;
  if (ext === 'heic' || ext === 'heif' || /heic|heif/.test(file.type)) {
    await lib('heic2any.min.js');
    var out = await heic2any({ blob: file, toType: 'image/png' });
    blob = Array.isArray(out) ? out[0] : out;
  }
  if (ext === 'tif' || ext === 'tiff' || file.type === 'image/tiff') {
    await lib('UTIF.js');
    var buf = await file.arrayBuffer();
    var ifds = UTIF.decode(buf); UTIF.decodeImage(buf, ifds[0]);
    var rgba = UTIF.toRGBA8(ifds[0]), w = ifds[0].width, h = ifds[0].height;
    canvas = mk(w, h);
    canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0);
    return canvas;
  }
  var url = URL.createObjectURL(blob);
  try {
    var im = await loadImg(url);
    var iw = im.naturalWidth || 512, ih = im.naturalHeight || 512;
    if (ext === 'svg' || file.type === 'image/svg+xml') {
      var k = 512 / Math.max(iw, ih); iw = Math.max(1, Math.round(iw * k)); ih = Math.max(1, Math.round(ih * k));
    }
    canvas = mk(iw, ih);
    canvas.getContext('2d').drawImage(im, 0, 0, iw, ih);
    return canvas;
  } finally { URL.revokeObjectURL(url); }
}
async function openFile(file) {
  if (!file) return;
  status('Reading ' + file.name + '…');
  try {
    var c = await decodeFile(file);
    S.base = S.work = c;
    bgReset();
    S.name = file.name && file.name !== 'image.png' ? file.name.replace(/\.[^.]+$/, '') : 'image';
    $('#fname').value = camel(S.name) + 'Icon';
    $('#scName').value = camel(S.name) + 'Shortcut';
    $('#loaded').hidden = false;
    $('#loaded').textContent = (file.name || 'Pasted image') + ' · ' + c.width + ' × ' + c.height + ' px';
    ['#s-crop', '#s-config'].forEach(function (s) { $(s).hidden = false; });
    $('#create').disabled = false; $('#download').disabled = false;
    setRatio(S.ratio, true);
    status('');
    scheduleRefresh();
  } catch (e) { status(e.message || String(e), 'err'); }
}

/* ---------- crop ---------- */
var stage = $('#stage'), sctx = stage.getContext('2d');
var scale = 1, drag = null;
function lockRatio() {
  if (S.fit) return 0;
  if (S.ratio === 'square') return 1;
  if (S.ratio === 'original') return S.work.width / S.work.height;
  return 0;
}
function resetCrop() {
  var W = S.work.width, H = S.work.height, r = lockRatio();
  if (S.ratio === 'square') { var s = Math.min(W, H); S.crop = { x: Math.round((W - s) / 2), y: Math.round((H - s) / 2), w: s, h: s }; }
  else S.crop = { x: 0, y: 0, w: W, h: H };
  layoutStage(); syncNums(); invalidate();
}
function setRatio(r, force) {
  S.ratio = r;
  $$('#ratio button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.r === r)); });
  if (force || r !== 'free') resetCrop(); else { layoutStage(); syncNums(); }
  scheduleRefresh();
}
function layoutStage() {
  var W = S.work.width, H = S.work.height;
  var avail = Math.min(540, $('#s-crop').clientWidth - 42 || 540);
  scale = Math.min(avail / W, 420 / H, 1.0001);
  if (scale > 1) scale = 1;
  stage.width = Math.max(1, Math.round(W * scale)); stage.height = Math.max(1, Math.round(H * scale));
  drawStage();
}
function drawStage() {
  var c = S.crop, w = stage.width, h = stage.height;
  sctx.clearRect(0, 0, w, h);
  sctx.imageSmoothingQuality = 'high';
  sctx.drawImage(S.work, 0, 0, w, h);
  if (S.fit) return;
  var x = c.x * scale, y = c.y * scale, cw = c.w * scale, ch = c.h * scale;
  sctx.fillStyle = 'rgba(10,16,40,.55)';
  sctx.fillRect(0, 0, w, y); sctx.fillRect(0, y + ch, w, h - y - ch);
  sctx.fillRect(0, y, x, ch); sctx.fillRect(x + cw, y, w - x - cw, ch);
  sctx.strokeStyle = '#fff'; sctx.lineWidth = 2; sctx.strokeRect(x + 1, y + 1, cw - 2, ch - 2);
  sctx.strokeStyle = '#2D5BFF'; sctx.lineWidth = 1; sctx.strokeRect(x + 2.5, y + 2.5, cw - 5, ch - 5);
  sctx.strokeStyle = 'rgba(255,255,255,.4)'; sctx.lineWidth = 1;
  sctx.beginPath();
  for (var i = 1; i < 3; i++) { sctx.moveTo(x + cw * i / 3, y); sctx.lineTo(x + cw * i / 3, y + ch); sctx.moveTo(x, y + ch * i / 3); sctx.lineTo(x + cw, y + ch * i / 3); }
  sctx.stroke();
  sctx.fillStyle = '#fff'; sctx.strokeStyle = '#2D5BFF';
  handles().forEach(function (p) { sctx.fillRect(p.x - 5, p.y - 5, 10, 10); sctx.strokeRect(p.x - 5, p.y - 5, 10, 10); });
}
function handles() {
  var c = S.crop, x = c.x * scale, y = c.y * scale, w = c.w * scale, h = c.h * scale;
  return [
    { k: 'nw', x: x, y: y }, { k: 'n', x: x + w / 2, y: y }, { k: 'ne', x: x + w, y: y },
    { k: 'e', x: x + w, y: y + h / 2 }, { k: 'se', x: x + w, y: y + h }, { k: 's', x: x + w / 2, y: y + h },
    { k: 'sw', x: x, y: y + h }, { k: 'w', x: x, y: y + h / 2 }
  ];
}
function hit(px, py) {
  var hs = handles();
  var tol = window.matchMedia && matchMedia('(pointer:coarse)').matches ? 20 : 9;
  for (var i = 0; i < hs.length; i++) if (Math.abs(px - hs[i].x) <= tol && Math.abs(py - hs[i].y) <= tol) return hs[i].k;
  var c = S.crop;
  if (px >= c.x * scale && px <= (c.x + c.w) * scale && py >= c.y * scale && py <= (c.y + c.h) * scale) return 'move';
  return null;
}
var cursors = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', move: 'move' };
function pt(e) { var r = stage.getBoundingClientRect(); return { x: (e.clientX - r.left) * stage.width / r.width, y: (e.clientY - r.top) * stage.height / r.height }; }
stage.addEventListener('pointerdown', function (e) {
  if (S.fit) return;
  var p = pt(e), k = hit(p.x, p.y);
  if (!k) return;
  drag = { k: k, sx: p.x, sy: p.y, start: { x: S.crop.x, y: S.crop.y, w: S.crop.w, h: S.crop.h } };
  stage.setPointerCapture(e.pointerId);
});
stage.addEventListener('pointermove', function (e) {
  var p = pt(e);
  if (!drag) { var k = S.fit ? null : hit(p.x, p.y); stage.style.cursor = k ? cursors[k] : 'default'; return; }
  var W = S.work.width, H = S.work.height, d = drag, s = d.start;
  var dx = (p.x - d.sx) / scale, dy = (p.y - d.sy) / scale;
  var l = s.x, t = s.y, r = s.x + s.w, b = s.y + s.h, k = d.k;
  if (k === 'move') {
    dx = Math.max(-l, Math.min(W - r, dx)); dy = Math.max(-t, Math.min(H - b, dy));
    l += dx; r += dx; t += dy; b += dy;
  } else {
    if (k.indexOf('w') >= 0) l += dx;
    if (k.indexOf('e') >= 0) r += dx;
    if (k.indexOf('n') >= 0) t += dy;
    if (k.indexOf('s') >= 0) b += dy;
    var R = lockRatio();
    if (R) {
      var nw = r - l, nh = b - t;
      if (k === 'n' || k === 's') { nw = nh * R; var cx = s.x + s.w / 2; l = cx - nw / 2; r = cx + nw / 2; }
      else if (k === 'e' || k === 'w') { nh = nw / R; var cy = s.y + s.h / 2; t = cy - nh / 2; b = cy + nh / 2; }
      else {
        nh = nw / R;
        if (k.indexOf('n') >= 0) t = b - nh; else b = t + nh;
      }
    }
    if (r - l < 8 || b - t < 8) return;
    if (l < -0.5 || t < -0.5 || r > W + 0.5 || b > H + 0.5) return;
  }
  S.crop = { x: Math.round(l), y: Math.round(t), w: Math.round(r - l), h: Math.round(b - t) };
  drawStage(); syncNums(); invalidate(); scheduleRefresh();
});
stage.addEventListener('pointerup', function () { drag = null; });
stage.addEventListener('pointercancel', function () { drag = null; });

function syncNums() {
  if (!S.crop) return;
  $('#cx').value = S.crop.x; $('#cy').value = S.crop.y; $('#cw').value = S.crop.w; $('#ch').value = S.crop.h;
  $$('.nums input').forEach(function (i) { i.disabled = S.fit; });
}
function numChanged(which) {
  var W = S.work.width, H = S.work.height, c = Object.assign({}, S.crop), R = lockRatio();
  var v = Math.round(Number($('#c' + which).value) || 0);
  if (which === 'x') c.x = Math.max(0, Math.min(W - c.w, v));
  if (which === 'y') c.y = Math.max(0, Math.min(H - c.h, v));
  if (which === 'w') { c.w = Math.max(1, Math.min(W - c.x, v)); if (R) { c.h = Math.round(c.w / R); if (c.y + c.h > H) { c.h = H - c.y; c.w = Math.round(c.h * R); } } }
  if (which === 'h') { c.h = Math.max(1, Math.min(H - c.y, v)); if (R) { c.w = Math.round(c.h * R); if (c.x + c.w > W) { c.w = W - c.x; c.h = Math.round(c.w / R); } } }
  S.crop = c; drawStage(); syncNums(); invalidate(); scheduleRefresh();
}
['x', 'y', 'w', 'h'].forEach(function (k) { $('#c' + k).addEventListener('change', function () { numChanged(k); }); });

function transformWork(fn) {
  var src = S.work, out = fn(src);
  if (S.bgSnap) S.bgSnap = fn(S.bgSnap);
  S.work = out; resetCrop(); scheduleRefresh();
}
$('#rotL').onclick = function () { transformWork(function (s) { var o = mk(s.height, s.width), x = o.getContext('2d'); x.translate(0, o.height); x.rotate(-Math.PI / 2); x.drawImage(s, 0, 0); return o; }); };
$('#rotR').onclick = function () { transformWork(function (s) { var o = mk(s.height, s.width), x = o.getContext('2d'); x.translate(o.width, 0); x.rotate(Math.PI / 2); x.drawImage(s, 0, 0); return o; }); };
$('#flipH').onclick = function () { transformWork(function (s) { var o = mk(s.width, s.height), x = o.getContext('2d'); x.translate(o.width, 0); x.scale(-1, 1); x.drawImage(s, 0, 0); return o; }); };
$('#flipV').onclick = function () { transformWork(function (s) { var o = mk(s.width, s.height), x = o.getContext('2d'); x.translate(0, o.height); x.scale(1, -1); x.drawImage(s, 0, 0); return o; }); };
$$('#ratio button').forEach(function (b) { b.onclick = function () { setRatio(b.dataset.r); }; });
$('#fit').onchange = function () { S.fit = this.checked; if (S.fit) { /* whole image */ } else resetCrop(); layoutStage(); syncNums(); invalidate(); scheduleRefresh(); };
window.addEventListener('resize', debounce(function () { if (S.work) layoutStage(); }, 120));

/* ---------- rendering ---------- */
function invalidate() { S.piece = null; }
function region() { return S.fit ? { x: 0, y: 0, w: S.work.width, h: S.work.height } : S.crop; }
function getPiece() {
  if (S.piece) return S.piece;
  var r = region(), p = mk(r.w, r.h);
  p.getContext('2d').drawImage(S.work, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
  S.piece = p; return p;
}
function halve(c, dw, dh) {
  while (c.width >= dw * 2 && c.height >= dh * 2) {
    var n = mk(Math.ceil(c.width / 2), Math.ceil(c.height / 2)), x = n.getContext('2d');
    x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, n.width, n.height); c = n;
  }
  return c;
}
function roundPath(ctx, s, r) {
  ctx.beginPath();
  if (r <= 0) { ctx.rect(0, 0, s, s); return; }
  ctx.moveTo(r, 0); ctx.arcTo(s, 0, s, s, r); ctx.arcTo(s, s, 0, s, r); ctx.arcTo(0, s, 0, 0, r); ctx.arcTo(0, 0, s, 0, r); ctx.closePath();
}
function renderEntry(size) {
  var c = mk(size, size), ctx = c.getContext('2d', { willReadFrequently: true });
  var piece = getPiece(), sc = Math.min(size / piece.width, size / piece.height);
  var dw = Math.max(1, Math.round(piece.width * sc)), dh = Math.max(1, Math.round(piece.height * sc));
  var dx = Math.round((size - dw) / 2), dy = Math.round((size - dh) / 2);
  ctx.save();
  roundPath(ctx, size, (S.radius / 100) * size / 2); ctx.clip();
  if (S.bg) { ctx.fillStyle = S.bg; ctx.fillRect(0, 0, size, size); }
  var up = sc > 1;
  ctx.imageSmoothingEnabled = !(up && S.upscale === 'pixel');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(up ? piece : halve(piece, dw, dh), dx, dy, dw, dh);
  ctx.restore();
  return c;
}
function canvasToPng(c) {
  return new Promise(function (res, rej) {
    c.toBlob(function (b) { if (!b) return rej(new Error('PNG encoding failed')); b.arrayBuffer().then(function (ab) { res(new Uint8Array(ab)); }); }, 'image/png');
  });
}
var scheduleRefresh = debounce(function () { S.pending = refresh(); }, 90);
async function refresh() {
  if (!S.work) return;
  var my = ++S.seq;
  var sizes = S.sizes.filter(function (s) { return S.on[s]; }).sort(function (a, b) { return a - b; });
  var bits = { bmp4: 4, bmp8: 8, bmp24: 24, bmp32: 32, png: 32 }[S.format];
  var results = [];
  for (var i = 0; i < sizes.length; i++) {
    var size = sizes[i], cv = renderEntry(size), img = cv.getContext('2d').getImageData(0, 0, size, size);
    var asPng = S.format === 'png' || size > 255, entry;
    if (asPng) {
      entry = { size: size, bits: 32, png: true, bytes: await canvasToPng(cv), preview: img.data };
    } else {
      var d = IcoEncoder.encodeDIB(img.data, size, bits, S.dither);
      entry = { size: size, bits: bits, png: false, bytes: d.bytes, preview: d.preview };
    }
    results.push(entry);
    if (my !== S.seq) return;
  }
  S.results = results;
  S.ico = results.length ? IcoEncoder.buildIco(results) : null;
  drawLadder();
}
function drawLadder() {
  var box = $('#ladder'); box.textContent = '';
  if (!S.results.length) { var n = document.createElement('span'); n.className = 'note'; n.textContent = 'Select at least one icon size.'; box.appendChild(n); $('#count').textContent = 'No sizes selected'; $('#bytes').textContent = ''; return; }
  S.results.forEach(function (r, i) {
    var b = document.createElement('button'); b.className = 'cell'; b.type = 'button'; b.title = r.size + ' × ' + r.size + ' · ' + (r.png ? 'PNG' : 'BMP ' + r.bits + '-bit');
    var c = mk(r.size, r.size); c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(r.preview), r.size, r.size), 0, 0);
    var shown = Math.min(r.size, 128); c.style.width = shown + 'px'; c.style.height = shown + 'px';
    var l = document.createElement('small'); l.textContent = r.size;
    b.appendChild(c); b.appendChild(l); b.onclick = function () { openViewer(i); }; box.appendChild(b);
  });
  $('#count').textContent = S.results.length + (S.results.length === 1 ? ' size' : ' sizes') + ' · click one to inspect';
  $('#bytes').textContent = fmtBytes(S.ico.length);
}

/* ---------- edit menu and background removal ---------- */
var bg = { src: null, result: null, seq: 0, zoom: 0, timer: 0, busy: false };
var editBtn = $('#editBtn'), editMenu = $('#editMenu');

function menuItems() { return $$('#editMenu [role=menuitem]').filter(function (b) { return !b.hidden && !b.disabled; }); }
function openMenu(focus) {
  editMenu.hidden = false; editBtn.setAttribute('aria-expanded', 'true');
  editMenu.style.left = ''; editMenu.style.right = '';
  if (editMenu.getBoundingClientRect().right > innerWidth - 8) { editMenu.style.left = 'auto'; editMenu.style.right = '0'; }
  var items = menuItems();
  if (focus && items.length) (focus === 'last' ? items[items.length - 1] : items[0]).focus();
}
function closeMenu(refocus) {
  if (editMenu.hidden) return;
  editMenu.hidden = true; editBtn.setAttribute('aria-expanded', 'false');
  if (refocus) editBtn.focus();
}
editBtn.addEventListener('click', function (e) { if (editMenu.hidden) openMenu(e.detail === 0 ? 'first' : false); else closeMenu(); });
editBtn.addEventListener('keydown', function (e) {
  if (e.key === 'ArrowDown') { e.preventDefault(); openMenu('first'); }
  if (e.key === 'ArrowUp') { e.preventDefault(); openMenu('last'); }
});
editMenu.addEventListener('keydown', function (e) {
  var items = menuItems(), i = items.indexOf(document.activeElement);
  if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
  else if (e.key === 'Home') { e.preventDefault(); items[0].focus(); }
  else if (e.key === 'End') { e.preventDefault(); items[items.length - 1].focus(); }
  else if (e.key === 'Tab') closeMenu(false);
});
document.addEventListener('click', function (e) { if (!$('#editWrap').contains(e.target)) closeMenu(false); });
document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !editMenu.hidden) { e.preventDefault(); closeMenu(true); } });

function bgMsg(text, kind) { var m = $('#bgMsg'); m.textContent = text || ''; m.className = 'msg' + (kind ? ' ' + kind : ''); }
function lockEditing(on) {
  ['#editBtn', '#rotL', '#rotR', '#flipH', '#flipV'].forEach(function (s) { $(s).disabled = on; });
}
function updateEditState() {
  var has = !!S.bgSnap;
  $('#mRestore').hidden = !has;
  $('#bgRestore').hidden = !has;
  $('#alphaNote').hidden = !(has && /^bmp(4|8|24)$/.test(S.format));
}
function bgReset() {
  S.bgSnap = null; bg.src = bg.result = null; bg.seq++; clearTimeout(bg.timer);
  $('#s-bg').hidden = true; lockEditing(false); closeMenu(false); updateEditState();
}

function setZoom(z) {
  bg.zoom = z;
  $$('#bgZoom button').forEach(function (b) { b.setAttribute('aria-pressed', String(Number(b.dataset.z) === z)); });
  ['bgOrig', 'bgRes'].forEach(function (id) {
    var c = $('#' + id), box = c.parentNode;
    box.classList.toggle('fit', z === 0);
    c.style.width = z === 0 ? '' : c.width * z + 'px';
    c.style.height = z === 0 ? '' : c.height * z + 'px';
  });
}
$$('#bgZoom button').forEach(function (b) { b.onclick = function () { setZoom(Number(b.dataset.z)); }; });
(function syncScroll() {
  var a = $('#bgPvA'), b = $('#bgPvB'), lock = false;
  function link(from, to) { from.addEventListener('scroll', function () { if (lock) return; lock = true; to.scrollLeft = from.scrollLeft; to.scrollTop = from.scrollTop; lock = false; }); }
  link(a, b); link(b, a);
})();

function openBgPanel() {
  closeMenu(false);
  var w = S.work.width, h = S.work.height;
  $('#s-bg').hidden = false;
  lockEditing(true);
  $('#bgApply').disabled = true;
  bg.result = null; bg.src = null;
  if (w * h > BgRemove.MAX_PIXELS) { bgMsg('This image is ' + (w * h / 1e6).toFixed(1) + ' megapixels. Background removal supports up to 8. Crop or resize the image first.', 'err'); return; }
  try {
    bg.src = S.work.getContext('2d').getImageData(0, 0, w, h);
    var o = $('#bgOrig'); o.width = w; o.height = h; o.getContext('2d').putImageData(bg.src, 0, 0);
  } catch (e) { bgMsg('Not enough memory to process this image. Try a smaller one.', 'err'); bg.src = null; return; }
  setZoom(bg.zoom);
  $('#s-bg').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  runBg();
}
function closeBgPanel() {
  bg.seq++; clearTimeout(bg.timer); bg.src = bg.result = null;
  $('#s-bg').hidden = true; lockEditing(false); editBtn.focus();
}

/* Always processes the untouched source from panel open, never an earlier result. */
function runBg() {
  if (!bg.src) return;
  clearTimeout(bg.timer);
  var my = ++bg.seq;
  bgMsg('Processing…'); $('#bgApply').disabled = true;
  setTimeout(function () {
    if (my !== bg.seq) return;
    try {
      var r = BgRemove.removeEdgeBackground(bg.src, { tolerance: Number($('#bgTol').value), feather: Number($('#bgFea').value) });
      var src = bg.src.data, out = r.data, gone = 0, n = r.width * r.height;
      for (var i = 3; i < out.length; i += 4) if (out[i] < src[i]) gone++;
      bg.result = new ImageData(out, r.width, r.height);
      var c = $('#bgRes'); c.width = r.width; c.height = r.height; c.getContext('2d').putImageData(bg.result, 0, 0);
      setZoom(bg.zoom);
      var e = r.edgeColor.map(Math.round);
      if (!gone) { bg.result = null; bgMsg('Nothing was removed. The image edge is not one flat colour, or the tolerance is too low.', 'err'); return; }
      $('#bgApply').disabled = false;
      bgMsg('Removed ' + (gone / n * 100).toFixed(1) + '% of the pixels. Edge colour rgb(' + e.join(', ') + ').', 'ok');
    } catch (err) {
      bg.result = null;
      bgMsg(err.message || 'Background removal failed.', 'err');
    }
  }, 20);
}
function schedulePreview() { clearTimeout(bg.timer); $('#bgApply').disabled = true; bg.timer = setTimeout(runBg, 250); }
[['bgTol', 'bgTolV'], ['bgFea', 'bgFeaV']].forEach(function (p) {
  $('#' + p[0]).addEventListener('input', function () { $('#' + p[1]).textContent = this.value; schedulePreview(); });
});
$('#bgPreview').onclick = runBg;
$('#bgCancel').onclick = closeBgPanel;
$('#bgApply').onclick = function () {
  if (!bg.result) return;
  var out = mk(bg.result.width, bg.result.height);
  out.getContext('2d').putImageData(bg.result, 0, 0);
  if (!S.bgSnap) S.bgSnap = S.work;      /* keep the pre-removal image once */
  S.work = out;                           /* same size: crop box stays valid */
  bg.seq++; clearTimeout(bg.timer); bg.src = bg.result = null;
  $('#s-bg').hidden = true; lockEditing(false);
  invalidate(); drawStage(); updateEditState(); scheduleRefresh();
  editBtn.focus();
  status('Background removed. Check the preview, then download.', 'ok');
};
function restoreBg() {
  if (!S.bgSnap) return;
  S.work = S.bgSnap; S.bgSnap = null;
  bg.seq++; clearTimeout(bg.timer); bg.src = bg.result = null;
  $('#s-bg').hidden = true; lockEditing(false);
  invalidate(); drawStage(); updateEditState(); scheduleRefresh();
  status('Original background restored.', 'ok');
}
$('#mRemove').onclick = openBgPanel;
$('#mRestore').onclick = function () { closeMenu(true); restoreBg(); };
$('#bgRestore').onclick = restoreBg;

/* ---------- configure controls ---------- */
function drawSizeChips() {
  var box = $('#sizes'); box.textContent = '';
  S.sizes.sort(function (a, b) { return a - b; }).forEach(function (s) {
    var l = document.createElement('label'); l.className = 'chip';
    var i = document.createElement('input'); i.type = 'checkbox'; i.checked = !!S.on[s];
    i.onchange = function () { S.on[s] = i.checked ? 1 : 0; scheduleRefresh(); };
    var sp = document.createElement('span'); sp.textContent = s;
    l.appendChild(i); l.appendChild(sp); box.appendChild(l);
  });
}
$('#addSize').onclick = function () {
  var v = Math.round(Number($('#customSize').value));
  if (!(v >= 8 && v <= 512)) { status('Enter a size from 8 to 512.', 'err'); return; }
  if (S.sizes.indexOf(v) < 0) S.sizes.push(v);
  S.on[v] = 1; $('#customSize').value = ''; status(''); drawSizeChips(); scheduleRefresh();
};
$('#radius').oninput = function () { S.radius = Number(this.value); scheduleRefresh(); };
function bgUpdate() {
  var t = $('#bgT').checked; $('#bgC').disabled = $('#bgH').disabled = t;
  S.bg = t ? null : $('#bgH').value; scheduleRefresh();
}
$('#bgT').onchange = bgUpdate;
$('#bgC').oninput = function () { $('#bgH').value = this.value; bgUpdate(); };
$('#bgH').onchange = function () {
  var probe = document.createElement('canvas').getContext('2d'); probe.fillStyle = '#000'; probe.fillStyle = this.value;
  var hex = probe.fillStyle; if (/^#[0-9a-f]{6}$/i.test(hex)) { $('#bgC').value = hex; this.value = hex; }
  bgUpdate();
};
$('#format').onchange = function () { S.format = this.value; updateEditState(); $('#dither').disabled = !/bmp[48]$/.test(S.format); scheduleRefresh(); };
$('#dither').onchange = function () { S.dither = this.value; scheduleRefresh(); };
$('#upscale').onchange = function () { S.upscale = this.value; scheduleRefresh(); };
$('#dither').disabled = true;

/* ---------- input: browse, drop, paste ---------- */
$('#browse').onclick = function () { $('#file').click(); };
$('#file').onchange = function () { openFile(this.files[0]); this.value = ''; };
$('#drop').addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#file').click(); } });
var dragDepth = 0;
window.addEventListener('dragenter', function (e) { e.preventDefault(); dragDepth++; document.body.classList.add('dragging'); });
window.addEventListener('dragleave', function () { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) document.body.classList.remove('dragging'); });
window.addEventListener('dragover', function (e) { e.preventDefault(); });
window.addEventListener('drop', function (e) { e.preventDefault(); dragDepth = 0; document.body.classList.remove('dragging'); var f = e.dataTransfer.files[0]; if (f) openFile(f); });
window.addEventListener('paste', function (e) {
  var items = (e.clipboardData && e.clipboardData.items) || [];
  for (var i = 0; i < items.length; i++) if (items[i].kind === 'file' && /^image\//.test(items[i].type)) { var f = items[i].getAsFile(); if (f) { openFile(new File([f], 'image.png', { type: f.type })); e.preventDefault(); return; } }
});

/* ---------- viewer ---------- */
function openViewer(i) { S.vi = i; $('#viewer').hidden = false; fitViewer(); showEntry(); $('#vClose').focus(); }
function showEntry() {
  var r = S.results[S.vi]; if (!r) return;
  var c = $('#vcanvas'); c.width = c.height = r.size;
  c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(r.preview), r.size, r.size), 0, 0);
  c.style.width = c.style.height = Math.round(r.size * S.vz) + 'px';
  $('#vInfo').textContent = r.size + ' × ' + r.size + ' · ' + (r.png ? 'PNG 32-bit' : 'BMP ' + r.bits + '-bit') + ' · ' + fmtBytes(r.bytes.length) + ' · zoom ' + Math.round(S.vz * 100) + '%';
}
function fitViewer() { var r = S.results[S.vi]; if (!r) return; var box = $('#vBody'); S.vz = Math.max(0.25, Math.min((box.clientWidth - 60) / r.size, (box.clientHeight - 60) / r.size)); if (r.size < 128) S.vz = Math.floor(S.vz); }
function step(d) { S.vi = (S.vi + d + S.results.length) % S.results.length; fitViewer(); showEntry(); }
function zoom(f) { S.vz = Math.max(0.25, Math.min(40, S.vz * f)); showEntry(); }
$('#vClose').onclick = function () { $('#viewer').hidden = true; };
$('#vPrev').onclick = function () { step(-1); }; $('#vNext').onclick = function () { step(1); };
$('#vIn').onclick = function () { zoom(1.4); }; $('#vOut').onclick = function () { zoom(1 / 1.4); };
$('#vFit').onclick = function () { fitViewer(); showEntry(); }; $('#vActual').onclick = function () { S.vz = 1; showEntry(); };
$('#vBody').addEventListener('wheel', function (e) { if (e.shiftKey) { e.preventDefault(); zoom((e.deltaY || e.deltaX) < 0 ? 1.2 : 1 / 1.2); } }, { passive: false });
document.addEventListener('keydown', function (e) {
  if ($('#viewer').hidden) return;
  if (e.key === 'Escape') $('#viewer').hidden = true;
  if (e.key === 'ArrowLeft') step(-1);
  if (e.key === 'ArrowRight') step(1);
});

/* ---------- saving ---------- */
function b64(bytes) { var s = '', ch = 0x8000; for (var i = 0; i < bytes.length; i += ch) s += String.fromCharCode.apply(null, bytes.subarray(i, i + ch)); return btoa(s); }
async function api(path, body) {
  var r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-IC-Token': S.token }, body: JSON.stringify(body || {}) });
  var j = await r.json().catch(function () { return { ok: false, error: 'Bad response from the converter.' }; });
  if (!r.ok && !j.error) j.error = 'Request failed (' + r.status + ').';
  return j;
}
function idbOpen() { return new Promise(function (res, rej) { var q = indexedDB.open('iconconv', 1); q.onupgradeneeded = function () { q.result.createObjectStore('kv'); }; q.onsuccess = function () { res(q.result); }; q.onerror = function () { rej(q.error); }; }); }
async function idbGet(k) { try { var db = await idbOpen(); return await new Promise(function (res) { var q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = function () { res(q.result); }; q.onerror = function () { res(null); }; }); } catch (e) { return null; } }
async function idbSet(k, v) { try { var db = await idbOpen(); db.transaction('kv', 'readwrite').objectStore('kv').put(v, k); } catch (e) {} }

async function pickFolder() {
  if (S.server) {
    var r = await api('/api/browse', { start: $('#dir').value });
    if (r.path) { $('#dir').value = r.path; store('ic.dir', r.path); }
    return;
  }
  if (!window.showDirectoryPicker) { status('This browser cannot choose a folder. Use Chrome or Edge, or press Download.', 'err'); return; }
  try {
    var h = await showDirectoryPicker({ mode: 'readwrite', id: 'iconconv' });
    S.dirHandle = h; idbSet('dir', h); $('#dir').value = h.name; $('#pathNote').textContent = 'Saving into the folder “' + h.name + '”.';
  } catch (e) { /* cancelled */ }
}
$('#pick').onclick = pickFolder;
$('#scOn').onchange = function () { $('#scBox').hidden = !this.checked; };
$$('#scWhere button').forEach(function (b) { b.onclick = function () { S.scWhere = b.dataset.w; $$('#scWhere button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); }); }; });
$('#scPick').onclick = async function () { if (!S.server) return; var r = await api('/api/browsefile', { start: $('#scTarget').value }); if (r.path) $('#scTarget').value = r.path; };

function download(name) {
  var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([S.ico], { type: 'image/x-icon' })); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
}
async function ready() {
  await S.pending; S.pending = refresh(); await S.pending;
  return !!S.ico;
}
$('#download').onclick = async function () {
  if (!(await ready())) { status('Select at least one icon size first.', 'err'); return; }
  var n = cleanName($('#fname').value) + '.ico'; download(n); status('Downloaded ' + n + ' to your browser’s download folder.', 'ok');
};
$('#create').onclick = async function () {
  if (!(await ready())) { status('Select at least one icon size first.', 'err'); return; }
  var base = cleanName($('#fname').value), file = base + '.ico';
  $('#fname').value = base;
  try {
    if (S.server) {
      var dir = $('#dir').value.trim().replace(/^"|"$/g, '');
      if (!dir) { status('Paste a folder path or press Select folder.', 'err'); $('#dir').focus(); return; }
      var res = await api('/api/save', { dir: dir, name: file, data: b64(S.ico), overwrite: false });
      if (res.exists) {
        if (!confirm(file + ' already exists in that folder. Replace it?')) { status('Nothing was saved.'); return; }
        res = await api('/api/save', { dir: dir, name: file, data: b64(S.ico), overwrite: true });
      }
      if (!res.ok) { status(res.error || 'The file could not be saved.', 'err'); return; }
      store('ic.dir', dir); $('#dir').value = res.dir || dir;
      var msg = 'Saved ' + res.path;
      if ($('#scOn').checked) {
        var target = $('#scTarget').value.trim().replace(/^"|"$/g, '');
        if (!target) { status(msg + '. Add a target to create the shortcut.', 'err'); return; }
        var sc = await api('/api/shortcut', { dir: S.scWhere === 'desktop' ? '' : res.dir, desktop: S.scWhere === 'desktop', name: cleanName($('#scName').value), target: target, icon: res.path });
        if (!sc.ok) { status(msg + '. Shortcut failed: ' + (sc.error || 'unknown error'), 'err'); return; }
        msg += ' and shortcut ' + sc.path;
      }
      var open = document.createElement('button'); open.className = 'btn sm'; open.type = 'button'; open.textContent = 'Show in folder';
      open.onclick = function () { api('/api/reveal', { path: res.path }); };
      status(msg, 'ok', open);
    } else if (S.dirHandle) {
      var perm = await S.dirHandle.requestPermission({ mode: 'readwrite' });
      if (perm !== 'granted') { status('Permission to write to that folder was denied.', 'err'); return; }
      var fh = await S.dirHandle.getFileHandle(file, { create: true }), w = await fh.createWritable();
      await w.write(S.ico); await w.close(); status('Saved ' + file + ' in “' + S.dirHandle.name + '”.', 'ok');
    } else {
      download(file); status('Downloaded ' + file + '. Choose a folder first to save somewhere specific.', 'ok');
    }
  } catch (e) { status(e.message || String(e), 'err'); }
};

/* ---------- boot ---------- */
async function boot() {
  drawSizeChips();
  var tok = $('meta[name=ic-token]').content;
  if (/^https?:$/.test(location.protocol) && tok.indexOf('__') !== 0) {
    S.token = tok;
    try {
      var p = await api('/api/ping');
      if (p && p.ok) {
        S.server = p; $('#mode').textContent = 'Desktop app';
        $('#dir').value = store('ic.dir') || p.defaultDir || '';
        $('#pick').textContent = 'Select folder';
        $('#pathNote').textContent = 'Paste a path from File Explorer, or press Select folder.';
        setInterval(function () { api('/api/ping').catch(function () {}); }, 5000);
      }
    } catch (e) {}
  }
  if (!S.server) {
    $('#dir').readOnly = true; $('#dir').placeholder = 'Downloads folder (default)';
    $('#pick').textContent = 'Choose folder';
    $('#pathNote').textContent = 'Pick a folder once and Chrome remembers it. For pasted paths and shortcuts, use the Windows app.';
    $('#scOn').disabled = true; $('#scOn').parentNode.title = 'Available in the Windows app';
    if (window.showDirectoryPicker) {
      var h = await idbGet('dir');
      if (h) { S.dirHandle = h; $('#dir').value = h.name; }
    }
  }
}
boot();
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register(ROOT + 'sw.js').catch(function () {});
})();
