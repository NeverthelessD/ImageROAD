// ImageROAD 사진 고치기 — 그림판(canvas)으로 하는 모든 계산
// 원본은 그대로 두고, '작업 기록'의 단계(자르기·돌리기 → 밝기·색 → 필터 → 모자이크 → 크기)를 차례로 다시 그려요.
// 미리 보기는 작게 줄인 사진으로 빠르게, 저장할 때는 원래 크기로 같은 계산을 해요.
// made by. Nevertheless_D
'use strict';

const PL = (window.PL = {});

PL.MAX_AREA = 50e6;     // 맥 WKWebView 그림판 한도 안에서 (넘으면 비율 그대로 줄여요)
PL.MAX_SIDE = 16000;
PL.PREVIEW_SIDE = 1800;

PL.canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const ctx2d = (c, opts) => c.getContext('2d', opts || { willReadFrequently: false });
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

PL.loadImage = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('사진을 읽지 못했어요. 파일이 망가졌거나 이 컴퓨터가 읽을 수 없는 형식이에요'));
  img.src = src;
});

// 큰 사진을 미리 보기 크기로 (긴 쪽 maxSide)
PL.downscale = (img, maxSide) => {
  const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height;
  const sc = Math.min(1, maxSide / Math.max(w0, h0));
  return PL.resample(img, w0, h0, Math.round(w0 * sc), Math.round(h0 * sc));
};

// 반씩 줄여 가며 부드럽게 (한 번에 크게 줄이면 거칠어요)
PL.resample = (src, w0, h0, w, h) => {
  let cur = src, cw = w0, ch = h0;
  while (cw / 2 >= w && ch / 2 >= h) {
    const nw = Math.round(cw / 2), nh = Math.round(ch / 2);
    const c = PL.canvas(nw, nh), x = ctx2d(c);
    x.imageSmoothingQuality = 'high';
    x.drawImage(cur, 0, 0, cw, ch, 0, 0, nw, nh);
    cur = c; cw = nw; ch = nh;
  }
  const out = PL.canvas(w, h), x = ctx2d(out);
  x.imageSmoothingQuality = 'high';
  x.drawImage(cur, 0, 0, cw, ch, 0, 0, out.width, out.height);
  return out;
};

// ---------------------------------------------------------------- 작업 상태

PL.RATIOS = [['free', '자유'], ['orig', '원본'], ['1:1', '1:1'], ['4:3', '4:3'], ['3:2', '3:2'], ['16:9', '16:9'], ['9:16', '9:16']];
PL.FILTERS = [['none', '원본'], ['warm', '따뜻하게'], ['cool', '차분하게'], ['mono', '흑백'], ['film', '필름'], ['vivid', '선명하게']];
PL.COLOR_KEYS = [['b', '밝기'], ['c', '대비'], ['hi', '밝은 부분'], ['sh', '어두운 부분'], ['warm', '따뜻함'], ['sat', '색감 진하기'], ['sharp', '선명하게']];
PL.STEP_NAMES = { crop: '자르기 · 돌리기', resize: '크기', color: '밝기 · 색', filter: '필터', mosaic: '모자이크' };
PL.APPLY_ORDER = ['crop', 'color', 'filter', 'mosaic', 'resize'];

PL.newEdit = () => ({
  order: [],   // 작업 기록에 보이는 차례 (처음 쓴 차례)
  crop: { on: true, rot: 0, flipH: false, flipV: false, angle: 0, ratio: 'free', rect: { x: 0, y: 0, w: 1, h: 1 } },
  color: { on: true, auto: false, strength: 100, delta: { b: 0, c: 0, hi: 0, sh: 0, warm: 0, sat: 0, sharp: 0 } },
  filter: { on: true, name: 'none', strength: 70 },
  mosaic: { on: true, shape: 'rect', style: 'pixel', cell: 10, brush: 40, regions: [] },
  resize: { on: true, unit: 'px', w: 0, h: 0, pct: 100, lock: true, noUpscale: true, preset: '' },
});

PL.clone = (e) => JSON.parse(JSON.stringify(e));

// 단계가 실제로 무언가를 바꾸는지
PL.stepActive = (e, k) => {
  const s = e[k];
  if (!s || !s.on || !e.order.includes(k)) return false;
  switch (k) {
    case 'crop': return s.rot || s.flipH || s.flipV || s.angle || s.rect.x > 1e-4 || s.rect.y > 1e-4 || s.rect.w < 0.9999 || s.rect.h < 0.9999;
    case 'color': return s.auto || Object.values(s.delta).some((v) => v);
    case 'filter': return s.name !== 'none' && s.strength > 0;
    case 'mosaic': return s.regions.length > 0;
    case 'resize': return s.w > 0 && s.h > 0 && s.preset !== 'orig';
  }
  return false;
};

// ---------------------------------------------------------------- 자르기 · 돌리기

// 90° 돌리기 · 뒤집기 뒤의 크기
PL.orientedSize = (w, h, crop) => (crop.rot % 2 ? { w: h, h: w } : { w, h });

PL.orient = (src, crop) => {
  const w = src.width, h = src.height;
  if (!crop.rot && !crop.flipH && !crop.flipV) return src;
  const o = PL.orientedSize(w, h, crop);
  const c = PL.canvas(o.w, o.h), x = ctx2d(c);
  x.translate(o.w / 2, o.h / 2);
  x.scale(crop.flipH ? -1 : 1, crop.flipV ? -1 : 1);
  x.rotate((crop.rot * Math.PI) / 2);
  x.drawImage(src, -w / 2, -h / 2);
  return c;
};

// 기울기를 바로잡을 때 빈 모서리가 안 보이게 키우는 배율
PL.coverScale = (W, H, deg) => {
  const t = Math.abs((deg * Math.PI) / 180), c = Math.cos(t), s = Math.sin(t);
  return Math.max((W * c + H * s) / W, (W * s + H * c) / H);
};

PL.straighten = (A, deg) => {
  if (!deg) return A;
  const W = A.width, H = A.height, sc = PL.coverScale(W, H, deg);
  const c = PL.canvas(W, H), x = ctx2d(c);
  x.imageSmoothingQuality = 'high';
  x.translate(W / 2, H / 2);
  x.rotate((deg * Math.PI) / 180);
  x.scale(sc, sc);
  x.drawImage(A, -W / 2, -H / 2);
  return c;
};

PL.cropRect = (B, rect) => {
  const W = B.width, H = B.height;
  const sx = Math.round(rect.x * W), sy = Math.round(rect.y * H);
  const sw = Math.max(1, Math.round(rect.w * W)), sh = Math.max(1, Math.round(rect.h * H));
  if (sx === 0 && sy === 0 && sw === W && sh === H) return B;
  const c = PL.canvas(sw, sh);
  ctx2d(c).drawImage(B, sx, sy, sw, sh, 0, 0, sw, sh);
  return c;
};

// 자르기 화면에서 쓰는 '자르기 전' 그림 (돌리기 · 기울기만)
PL.uncropped = (src, crop) => PL.straighten(PL.orient(src, crop), crop.angle);
PL.geometry = (src, crop, on) => (on ? PL.cropRect(PL.uncropped(src, crop), crop.rect) : src);

// 비율 → 숫자 (가로/세로). 원본 비율은 돌린 뒤의 크기로
PL.ratioValue = (ratio, W, H) => {
  if (ratio === 'free') return 0;
  if (ratio === 'orig') return W / H;
  const [a, b] = ratio.split(':').map(Number);
  return a / b;
};

// 비율에 맞는 가장 큰 가운데 자르기
PL.fitRect = (ratio, W, H) => {
  const r = PL.ratioValue(ratio, W, H);
  if (!r) return { x: 0, y: 0, w: 1, h: 1 };
  let w = W, h = W / r;
  if (h > H) { h = H; w = H * r; }
  return { x: (W - w) / 2 / W, y: (H - h) / 2 / H, w: w / W, h: h / H };
};

// ---------------------------------------------------------------- 밝기 · 색

// 사진을 살펴보고 알아서 맞추는 값 (아이폰 '자동'처럼)
PL.autoValues = (cv) => {
  const s = PL.downscale(cv, 256);
  const d = ctx2d(s, { willReadFrequently: true }).getImageData(0, 0, s.width, s.height).data;
  const hist = new Uint32Array(256);
  let n = 0, sr = 0, sg = 0, sb = 0, chroma = 0, lumSum = 0;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const l = (r * 0.299 + g * 0.587 + b * 0.114) | 0;
    hist[l]++; n++; sr += r; sg += g; sb += b; lumSum += l;
    chroma += (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
  }
  const pct = (p) => { let acc = 0; const t = n * p; for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= t) return i / 255; } return 1; };
  const p01 = pct(0.01), p99 = pct(0.995), mean = lumSum / n / 255;
  const v = { b: 0, c: 0, hi: 0, sh: 0, warm: 0, sat: 0, sharp: 0 };
  v.b = Math.round(clamp(((0.47 - mean) / 0.47) * 70, -35, 45));
  v.c = Math.round(clamp((0.86 - (p99 - p01)) * 70, -10, 30));
  if (p99 > 0.95) v.hi = -Math.round(clamp((p99 - 0.88) * 220, 0, 40));
  if (p01 < 0.06) v.sh = Math.round(clamp((0.14 - p01) * 140 * (mean < 0.55 ? 1 : 0.5), 0, 40));
  const ar = sr / n, ab = sb / n, ag = sg / n;
  v.warm = Math.round(clamp(((ab - ar) / Math.max(1, (ar + ag + ab) / 3)) * 35, -12, 12));
  v.sat = Math.round(clamp((0.24 - chroma / n) * 90, -8, 20));
  return v;
};

// 실제로 쓸 값 = 자동 값 × 자동 세기 + 직접 고친 값
PL.colorValues = (color, auto) => {
  const out = {};
  for (const [k] of PL.COLOR_KEYS) {
    const a = color.auto && auto ? Math.round((auto[k] || 0) * color.strength / 100) : 0;
    out[k] = clamp(a + (color.delta[k] || 0), k === 'sharp' ? 0 : -100, 100);
  }
  return out;
};
PL.autoPart = (color, auto, k) => (color.auto && auto ? Math.round((auto[k] || 0) * color.strength / 100) : 0);

PL.toneLUT = (v) => {
  const lut = new Uint8ClampedArray(256);
  const gamma = Math.pow(2, -v.b / 100);
  const cf = 1 + v.c / 100;
  for (let i = 0; i < 256; i++) {
    let x = i / 255;
    x = Math.pow(x, gamma);
    x = (x - 0.5) * cf + 0.5;
    const wh = clamp((x - 0.4) / 0.6, 0, 1), ws = clamp((0.6 - x) / 0.6, 0, 1);
    x += (v.hi / 100) * 0.28 * wh * wh;
    x += (v.sh / 100) * 0.28 * ws * ws;
    lut[i] = clamp(x, 0, 1) * 255 + 0.5;
  }
  return lut;
};

PL.applyColor = (cv, v) => {
  const any = v.b || v.c || v.hi || v.sh || v.warm || v.sat;
  const x = ctx2d(cv, { willReadFrequently: true });
  if (any) {
    const img = x.getImageData(0, 0, cv.width, cv.height), d = img.data;
    const lut = PL.toneLUT(v);
    const wr = 1 + (v.warm / 100) * 0.14, wg = 1 + (v.warm / 100) * 0.03, wb = 1 - (v.warm / 100) * 0.14;
    const sf = 1 + v.sat / 100;
    for (let i = 0; i < d.length; i += 4) {
      let r = lut[d[i]] * wr, g = lut[d[i + 1]] * wg, b = lut[d[i + 2]] * wb;
      if (sf !== 1) { const l = r * 0.299 + g * 0.587 + b * 0.114; r = l + (r - l) * sf; g = l + (g - l) * sf; b = l + (b - l) * sf; }
      d[i] = r; d[i + 1] = g; d[i + 2] = b;
    }
    x.putImageData(img, 0, 0);
  }
  if (v.sharp > 0) PL.sharpen(cv, v.sharp / 100);
  return cv;
};

// 선명하게: 원본 + 세기 × (원본 − 흐린 그림)
PL.sharpen = (cv, amount) => {
  const x = ctx2d(cv, { willReadFrequently: true });
  const W = cv.width, H = cv.height;
  const img = x.getImageData(0, 0, W, H), d = img.data, src = new Uint8ClampedArray(d);
  const k = amount * 1.4;
  for (let y = 1; y < H - 1; y++) {
    for (let xx = 1; xx < W - 1; xx++) {
      const i = (y * W + xx) * 4;
      for (let c = 0; c < 3; c++) {
        const j = i + c;
        const blur = (src[j - 4] + src[j + 4] + src[j - W * 4] + src[j + W * 4] + src[j] * 4) / 8;
        d[j] = src[j] + k * (src[j] - blur);
      }
    }
  }
  x.putImageData(img, 0, 0);
};

// ---------------------------------------------------------------- 필터

const FX = {
  warm: (r, g, b) => [r + 16, g + 6, b - 10],
  cool: (r, g, b) => { const l = r * 0.299 + g * 0.587 + b * 0.114; return [l + (r - l) * 0.9 - 8 + 6, l + (g - l) * 0.9 + 6, l + (b - l) * 0.9 + 14 + 6]; },
  mono: (r, g, b) => { let l = r * 0.299 + g * 0.587 + b * 0.114; l = (l - 128) * 1.15 + 128; return [l, l, l]; },
  film: (r, g, b) => {
    r = 18 + r * 0.86; g = 18 + g * 0.86; b = 18 + b * 0.86;
    const l = r * 0.299 + g * 0.587 + b * 0.114;
    return [l + (r - l) * 0.8 + 12, l + (g - l) * 0.8 + 4, l + (b - l) * 0.8];
  },
  vivid: (r, g, b) => {
    const l = r * 0.299 + g * 0.587 + b * 0.114;
    r = l + (r - l) * 1.35; g = l + (g - l) * 1.35; b = l + (b - l) * 1.35;
    return [(r - 128) * 1.06 + 128, (g - 128) * 1.06 + 128, (b - 128) * 1.06 + 128];
  },
};

PL.applyFilter = (cv, name, strength) => {
  const f = FX[name];
  if (!f || strength <= 0) return cv;
  const s = strength / 100;
  const x = ctx2d(cv, { willReadFrequently: true });
  const img = x.getImageData(0, 0, cv.width, cv.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const o = f(r, g, b);
    d[i] = r + (o[0] - r) * s; d[i + 1] = g + (o[1] - g) * s; d[i + 2] = b + (o[2] - b) * s;
  }
  x.putImageData(img, 0, 0);
  return cv;
};

// ---------------------------------------------------------------- 모자이크

let filterOK = null;
function canvasFilterOK() {
  if (filterOK === null) {
    try { const x = ctx2d(PL.canvas(2, 2)); x.filter = 'blur(2px)'; filterOK = x.filter === 'blur(2px)'; } catch (e) { filterOK = false; }
  }
  return filterOK;
}

// 가린 곳 모양 그리기 (좌표는 자른 뒤 그림 기준 0~1)
PL.regionPath = (x, r, W, H) => {
  x.beginPath();
  if (r.type === 'rect') x.rect(r.x * W, r.y * H, r.w * W, r.h * H);
  else if (r.type === 'ellipse') x.ellipse((r.x + r.w / 2) * W, (r.y + r.h / 2) * H, Math.max(0.5, (r.w / 2) * W), Math.max(0.5, (r.h / 2) * H), 0, 0, Math.PI * 2);
};

PL.applyMosaic = (cv, m, scale) => {
  if (!m.regions.length) return cv;
  const W = cv.width, H = cv.height;
  const cell = Math.max(2, m.cell * scale);
  // 가릴 그림 (네모 칸 또는 흐리게)
  const cover = PL.canvas(W, H), cx = ctx2d(cover);
  if (m.style === 'blur') {
    const rad = Math.max(1, cell * 0.9);
    if (canvasFilterOK()) {
      cx.filter = `blur(${rad}px)`;
      cx.drawImage(cv, 0, 0);
      cx.filter = 'none';
    } else {
      const f = Math.max(2, rad / 2);
      const sm = PL.resample(cv, W, H, Math.max(1, W / f), Math.max(1, H / f));
      cx.imageSmoothingQuality = 'high';
      cx.drawImage(sm, 0, 0, W, H);
    }
  } else {
    const sw = Math.max(1, Math.ceil(W / cell)), sh = Math.max(1, Math.ceil(H / cell));
    const sm = PL.resample(cv, W, H, sw, sh);
    cx.imageSmoothingEnabled = false;
    cx.drawImage(sm, 0, 0, sw, sh, 0, 0, sw * cell, sh * cell);
  }
  // 가릴 곳 모양
  const mask = PL.canvas(W, H), mx = ctx2d(mask);
  mx.fillStyle = '#000'; mx.strokeStyle = '#000'; mx.lineCap = 'round'; mx.lineJoin = 'round';
  for (const r of m.regions) {
    if (r.type === 'brush') {
      mx.lineWidth = Math.max(1, r.r * 2 * W);
      mx.beginPath();
      r.pts.forEach(([px, py], i) => (i ? mx.lineTo(px * W, py * H) : mx.moveTo(px * W, py * H)));
      if (r.pts.length === 1) mx.lineTo(r.pts[0][0] * W + 0.1, r.pts[0][1] * H);
      mx.stroke();
    } else {
      PL.regionPath(mx, r, W, H);
      mx.fill();
    }
  }
  cx.globalCompositeOperation = 'destination-in';
  cx.drawImage(mask, 0, 0);
  ctx2d(cv).drawImage(cover, 0, 0);
  return cv;
};

// ---------------------------------------------------------------- 크기

PL.finalSize = (e, gw, gh) => {
  const r = e.resize;
  if (!PL.stepActive(e, 'resize')) return { w: gw, h: gh };
  let w = r.w, h = r.h;
  if (r.noUpscale && (w > gw || h > gh)) { const s = Math.min(gw / w, gh / h); w = Math.round(w * s); h = Math.round(h * s); }
  return { w: Math.max(1, w), h: Math.max(1, h) };
};

// ---------------------------------------------------------------- 한 번에 그리기

const copyOf = (c) => { const o = PL.canvas(c.width, c.height); ctx2d(o).drawImage(c, 0, 0); return o; };
PL.copyOf = copyOf;

// 모자이크는 원본 사진 위에 먼저 그려요 — 그래야 나중에 자르거나 돌려도 가린 곳이 그 자리에 붙어 있어요.
// 좌표는 원본 사진 기준 0~1. src 가 줄인 사진이면 fullW(원래 가로)로 칸 크기를 맞춰요.
PL.mosaicked = (src, e, fullW) => (PL.stepActive(e, 'mosaic') ? PL.applyMosaic(copyOf(src), e.mosaic, fullW ? src.width / fullW : 1) : src);

// auto: 자동 보정 값 (미리 보기에서 한 번 계산해 둔 것을 저장할 때도 그대로 써요)
PL.render = (src, e, { auto, fullW } = {}) => {
  const m = PL.mosaicked(src, e, fullW);
  const geom = PL.geometry(m, e.crop, PL.stepActive(e, 'crop'));
  const out = geom === src ? copyOf(src) : geom;
  if (PL.stepActive(e, 'color')) PL.applyColor(out, PL.colorValues(e.color, auto));
  if (PL.stepActive(e, 'filter')) PL.applyFilter(out, e.filter.name, e.filter.strength);
  return out;
};

// ---------------------------------------------------------------- 좌표 옮기기 (원본 사진 ↔ 보이는 그림)
// 원본 0~1 → 90° 돌리기 · 뒤집기 → 기울기 → 자르기 → 보이는 그림 0~1 (withCrop=false 면 자르기 전)

PL.mapFwd = (crop, W, H, sx, sy, withCrop = true) => {
  const o = PL.orientedSize(W, H, crop);
  let x = sx * W - W / 2, y = sy * H - H / 2;
  const a = (crop.rot * Math.PI) / 2, ca = Math.round(Math.cos(a)), sa = Math.round(Math.sin(a));
  let qx = x * ca - y * sa, qy = x * sa + y * ca;
  qx *= crop.flipH ? -1 : 1; qy *= crop.flipV ? -1 : 1;
  if (crop.angle) {
    const t = (crop.angle * Math.PI) / 180, s = PL.coverScale(o.w, o.h, crop.angle);
    const ax = qx * s, ay = qy * s;
    qx = ax * Math.cos(t) - ay * Math.sin(t); qy = ax * Math.sin(t) + ay * Math.cos(t);
  }
  let u = (qx + o.w / 2) / o.w, v = (qy + o.h / 2) / o.h;
  if (withCrop) { u = (u - crop.rect.x) / crop.rect.w; v = (v - crop.rect.y) / crop.rect.h; }
  return [u, v];
};

PL.mapInv = (crop, W, H, u, v, withCrop = true) => {
  const o = PL.orientedSize(W, H, crop);
  if (withCrop) { u = crop.rect.x + u * crop.rect.w; v = crop.rect.y + v * crop.rect.h; }
  let qx = u * o.w - o.w / 2, qy = v * o.h - o.h / 2;
  if (crop.angle) {
    const t = (-crop.angle * Math.PI) / 180, s = PL.coverScale(o.w, o.h, crop.angle);
    const ax = qx * Math.cos(t) - qy * Math.sin(t), ay = qx * Math.sin(t) + qy * Math.cos(t);
    qx = ax / s; qy = ay / s;
  }
  qx *= crop.flipH ? -1 : 1; qy *= crop.flipV ? -1 : 1;
  const a = (-crop.rot * Math.PI) / 2, ca = Math.round(Math.cos(a)), sa = Math.round(Math.sin(a));
  const x = qx * ca - qy * sa, y = qx * sa + qy * ca;
  return [(x + W / 2) / W, (y + H / 2) / H];
};

// 저장할 그림 (원래 크기 → 크기 단계까지)
PL.exportCanvas = (img, e, auto) => {
  let w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height;
  let src = img;
  const area = w0 * h0;
  if (area > PL.MAX_AREA || Math.max(w0, h0) > PL.MAX_SIDE) {
    const s = Math.min(Math.sqrt(PL.MAX_AREA / area), PL.MAX_SIDE / Math.max(w0, h0));
    src = PL.resample(img, w0, h0, Math.round(w0 * s), Math.round(h0 * s));
  } else {
    src = PL.canvas(w0, h0); ctx2d(src).drawImage(img, 0, 0);
  }
  let out = PL.render(src, e, { auto, fullW: w0 });
  const fs = PL.finalSize(e, out.width, out.height);
  if (fs.w !== out.width || fs.h !== out.height) out = PL.resample(out, out.width, out.height, fs.w, fs.h);
  return out;
};

PL.toBlob = (cv, type, q) => new Promise((resolve, reject) => {
  cv.toBlob((b) => (b ? resolve(b) : reject(new Error('그림을 만들지 못했어요. 사진이 너무 클 수 있어요'))), type, q);
});

// 이 화면이 만들 수 있는 형식인지 (WEBP 는 브라우저마다 달라요)
PL.canEncode = (type) => {
  try { return PL.canvas(2, 2).toDataURL(type).startsWith('data:' + type); } catch (e) { return false; }
};

PL.thumbURL = (cv, side = 160) => {
  const t = PL.downscale(cv, side);
  return t.toDataURL('image/jpeg', 0.72);
};
