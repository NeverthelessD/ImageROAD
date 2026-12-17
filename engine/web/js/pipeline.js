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
// 순서 (사진 한 장을 두 번 훑어요)
//   1) 색마다: 화이트 밸런스(따뜻함 · 색조) → 검은 점 · 흰 점 → 밝기(감마) → 대비(부드러운 S 곡선)
//   2) 밝은 부분 · 어두운 부분: 사진 전체가 아니라 '그 둘레가 어두운/밝은 곳'만 (아이폰 '밝기 조절'처럼, 경계가 번지지 않게)
//      → 색감 진하기(덜 진한 색을 더 많이, 피부색은 덜) → 선명하게

const lum = (r, g, b) => r * 0.299 + g * 0.587 + b * 0.114;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// 따뜻함(파랑 ↔ 노랑) · 색조(초록 ↔ 자주) → 빨강 · 초록 · 파랑에 곱할 값 (전체 밝기는 그대로)
PL.wbGains = (warm, tint) => {
  const w = (warm || 0) / 100, t = (tint || 0) / 100;
  let r = 1 + 0.14 * w, g = (1 + 0.03 * w) * Math.exp(-0.15 * t), b = 1 - 0.14 * w;
  const n = lum(r, g, b);
  return [r / n, g / n, b / n];
};

// 사진을 살펴보고 알아서 맞추는 값 (아이폰 '자동'처럼)
// 슬라이더에 보이는 값(밝기 · 대비 · 밝은 부분 · 어두운 부분 · 따뜻함 · 색감) + 보이지 않는 값(검은 점 bp · 흰 점 wp · 색조 tint)
PL.autoValues = (cv) => {
  const s = PL.downscale(cv, 400);
  const d = ctx2d(s, { willReadFrequently: true }).getImageData(0, 0, s.width, s.height).data;
  const n = d.length / 4;
  const v = { b: 0, c: 0, hi: 0, sh: 0, warm: 0, sat: 0, sharp: 0, bp: 0, wp: 1, tint: 0 };
  const hist = new Uint32Array(256);
  let gr = 0, gg = 0, gb = 0, gn = 0, satSum = 0, satN = 0, clip = 0;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const l = lum(r, g, b), mx = Math.max(r, g, b);
    hist[l | 0]++;
    if (mx >= 250) { clip++; continue; }
    if (l < 24 || l > 235) continue;
    satSum += (mx - Math.min(r, g, b)) / mx; satN++;
    gr += r; gg += g; gb += b; gn++;
  }
  const pct = (h, p) => { let acc = 0; const t = n * p; for (let i = 0; i < 256; i++) { acc += h[i]; if (acc >= t) return (i + 0.5) / 255; } return 1; };

  // 1) 화이트 밸런스
  //    먼저 '전체 평균'과 '가장 밝은 곳'으로 조명 색을 어림하고, 그 조명 아래에서 회색 · 흰색일 법한 곳만 골라 다시 재요.
  //    파랗게 틀어진 건 많이, 노랗게 틀어진 건(전구 · 노을 분위기) 반쯤만 바로잡아요.
  if (gn > n * 0.05) {
    const p95 = pct(hist, 0.95) * 255, p75 = pct(hist, 0.75) * 255;
    let wr = 0, wg = 0, wb = 0, wn = 0, hot = 0, hotN = 0;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2], l = lum(r, g, b);
      if (l >= p75) { hotN++; if (r > g && g > b && (r - b) / Math.max(1, r) > 0.3) hot++; }   // 밝은 곳이 주황빛 (노을 · 조명)
      if (Math.max(r, g, b) >= 250 || l < p95) continue;
      wr += r; wg += g; wb += b; wn++;
    }
    const sunset = hotN ? smooth(0.25, 0.6, hot / hotN) : 0;
    let er = gr / gn, eg = gg / gn, eb = gb / gn;
    if (wn) { er = Math.sqrt(er * wr / wn); eg = Math.sqrt(eg * wg / wn); eb = Math.sqrt(eb * wb / wn); }
    // 노란 쪽은 반만 믿어요(나무 탁자 · 노을처럼 원래 따뜻한 색에 속지 않게), 파란 쪽은 거의 다
    const ex = er < eb ? 0.85 : 0.5;
    const kr = Math.pow(eg / Math.max(1, er), ex), kb = Math.pow(eg / Math.max(1, eb), ex);
    let nr = 0, ng = 0, nb = 0, nw = 0;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2], l = lum(r, g, b);
      if (Math.max(r, g, b) >= 250 || l < 24) continue;
      const r1 = r * kr, b1 = b * kb, mx = Math.max(r1, g, b1);
      const c = (mx - Math.min(r1, g, b1)) / mx;
      if (c < 0.2) { const w = (1 - c / 0.2) ** 2 * (0.4 + l / 255); nr += r * w; ng += g * w; nb += b * w; nw += w; }
    }
    if (nw > 0) {
      const conf = clamp(nw / (n * 0.1), 0, 1);
      const rb = Math.log(nr / Math.max(1, nb)), gm = Math.log(ng / Math.max(1, Math.sqrt(nr * nb)));
      const off = clamp(rb - 0.035, -0.7, 0.7);   // 아주 살짝 따뜻한 쪽이 사진답게 보여요
      const cRB = -off * conf * (off > 0 ? 0.4 * (1 - 0.85 * sunset) : 0.8);
      const cGM = -clamp(gm, -0.3, 0.3) * conf * 0.5;   // 초록 잎이 많은 사진에 속지 않게 조금만
      const m = Math.exp(cRB);
      v.warm = Math.round(clamp(((m - 1) / (0.14 * (m + 1))) * 100, -25, 60));
      v.tint = Math.round(clamp((-cGM / 0.15) * 100, -35, 35));
    }
  }

  // 2) 검은 점 · 흰 점 — 뿌연 사진을 또렷하게 (끝까지 당기지는 않아요)
  const lo = pct(hist, 0.004), hiP = pct(hist, 0.996);
  if (lo > 0.025) v.bp = clamp((lo - 0.012) * 0.9, 0, 0.3);
  if (hiP < 0.95) v.wp = clamp(hiP + (1 - hiP) * 0.3, 0.72, 1);
  const T1 = (x) => clamp((x - v.bp) / (v.wp - v.bp), 0, 1);

  // 3) 밝기 — 중간 밝기를 알맞게 (어두운 밤 사진은 밤답게 조금만)
  let logSum = 0, acc = 0, med = 0.5;
  for (let i = 0; i < 256; i++) {
    if (!hist[i]) continue;
    const x = T1((i + 0.5) / 255);
    logSum += hist[i] * Math.log(x + 0.03);
    if (acc < n / 2 && acc + hist[i] >= n / 2) med = x;
    acc += hist[i];
  }
  const key = Math.exp(logSum / n) - 0.03;
  const est = clamp(0.5 * med + 0.5 * key, 0.01, 0.97);
  const target = 0.45 + (est - 0.45) * 0.38;
  const gamma = Math.log(target) / Math.log(est);
  const night = 1 - smooth(0.035, 0.13, est);   // 밤 사진: 밤 느낌은 남겨요
  let brightShare = 0;   // 역광(밝은 하늘 + 어두운 땅)이면 전체를 밝히기보다 어두운 곳만 밝혀요
  for (let i = 0; i < 256; i++) if (hist[i] && T1((i + 0.5) / 255) > 0.55) brightShare += hist[i] / n;
  let bv = clamp(-100 * Math.log2(gamma), -30, 60) * (1 - 0.55 * night);
  if (bv > 0) bv *= 1 - 0.5 * smooth(0.15, 0.45, brightShare);
  v.b = Math.round(bv);
  if (night > 0) v.bp = Math.max(v.bp, Math.min(0.05, pct(hist, 0.2) * 0.6 * night));   // 밤하늘의 자글자글한 점은 검게
  const g2 = Math.pow(2, -v.b / 100);

  // 4) 밝은 부분 · 어두운 부분 · 대비 — 밝기를 맞춘 뒤의 모습으로 판단
  let dark = 0, bright = 0, m1 = 0, m2 = 0;
  for (let i = 0; i < 256; i++) {
    if (!hist[i]) continue;
    const x = Math.pow(T1((i + 0.5) / 255), g2), f = hist[i] / n;
    if (x < 0.17) dark += f * (1 - x / 0.17 * 0.5);
    if (x > 0.86) bright += f;
    m1 += f * x; m2 += f * x * x;
  }
  const sd = Math.sqrt(Math.max(0, m2 - m1 * m1));
  if (dark > 0.04) v.sh = Math.round(clamp(dark * 185, 0, 62) * (1 - 0.6 * night));
  const hiNeed = bright * 110 + (clip / n) * 90;
  if (hiNeed > 4) v.hi = -Math.round(clamp(hiNeed, 0, 55));
  if (dark > 0.06 && bright > 0.04) { v.sh = Math.min(60, v.sh + 8); v.hi = Math.max(-55, v.hi - 8); }   // 역광 · 밝기 차이가 큰 사진
  v.c = Math.round(clamp((0.24 - sd) * 200 + (v.sh - v.hi) * 0.12, -10, 32));

  // 5) 색감 — 칙칙하면 진하게, 이미 진하면 그대로
  const ms = satN ? satSum / satN : 0.3;
  v.sat = Math.round(clamp((0.42 - ms) * 95, -4, 30));
  return v;
};

// 실제로 쓸 값 = 자동 값 × 자동 세기 + 직접 고친 값
PL.colorValues = (color, auto) => {
  const on = !!(color.auto && auto), s = on ? color.strength / 100 : 0;
  const out = {};
  for (const [k] of PL.COLOR_KEYS) {
    const a = on ? Math.round((auto[k] || 0) * s) : 0;
    out[k] = clamp(a + (color.delta[k] || 0), k === 'sharp' ? 0 : -100, 100);
  }
  out.bp = on ? (auto.bp || 0) * s : 0;
  out.wp = on ? 1 - (1 - (auto.wp ?? 1)) * s : 1;
  out.tint = on ? (auto.tint || 0) * s : 0;
  return out;
};
PL.autoPart = (color, auto, k) => (color.auto && auto ? Math.round((auto[k] || 0) * color.strength / 100) : 0);

// 곡선 두 개
//   levelLUT: 한 색(빨강 · 초록 · 파랑)마다 화이트 밸런스 → 검은 점 · 흰 점 (0~255 실수)
//   curveLUT: 밝기(감마) → 대비(부드러운 S 곡선), 0~1 → 0~1 (1024칸)
PL.levelLUT = (v, gain = 1) => {
  const lut = new Float32Array(256), bp = v.bp || 0, wp = v.wp ?? 1;
  for (let i = 0; i < 256; i++) lut[i] = clamp((Math.min(1, (i / 255) * gain) - bp) / (wp - bp), 0, 1) * 255;
  return lut;
};
PL.curveLUT = (v) => {
  const lut = new Float32Array(1025);
  const gamma = Math.pow(2, -(v.b || 0) / 100);
  const a = clamp((v.c || 0) / 100, -1, 1) * 0.85;
  for (let i = 0; i <= 1024; i++) {
    let x = Math.pow(i / 1024, gamma);
    x = x - (a * Math.sin(2 * Math.PI * x)) / (2 * Math.PI);   // 가운데는 더 가파르게, 양 끝은 부드럽게 (잘리지 않아요)
    lut[i] = clamp(x, 0, 1) * 255;
  }
  return lut;
};

// 둘레 밝기(경계는 지키며 흐린 밝기)를 구하는 '빠른 가이드 필터' — 작은 격자에서 계산하고 큰 사진에 펼쳐요.
// 사진 크기와 상관없이 같은 격자라서 미리 보기와 저장 결과가 같아요.
PL.GRID = 320;
function boxBlur(src, w, h, r) {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const o = y * w; let acc = 0;
    for (let x = -r; x <= r; x++) acc += src[o + clamp(x, 0, w - 1)];
    for (let x = 0; x < w; x++) {
      tmp[o + x] = acc / (2 * r + 1);
      acc += src[o + Math.min(w - 1, x + r + 1)] - src[o + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let y = -r; y <= r; y++) acc += tmp[clamp(y, 0, h - 1) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = acc / (2 * r + 1);
      acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}
PL.baseCoeffs = (Y, gw, gh) => {
  const r = Math.max(2, Math.round(Math.max(gw, gh) * 0.035)), eps = 0.008;
  const YY = new Float32Array(Y.length);
  for (let i = 0; i < Y.length; i++) YY[i] = Y[i] * Y[i];
  const mI = boxBlur(Y, gw, gh, r), mII = boxBlur(YY, gw, gh, r);
  const A = new Float32Array(Y.length), B = new Float32Array(Y.length);
  for (let i = 0; i < Y.length; i++) {
    const va = mII[i] - mI[i] * mI[i];
    A[i] = va / (va + eps); B[i] = mI[i] - A[i] * mI[i];
  }
  return { A: boxBlur(A, gw, gh, r), B: boxBlur(B, gw, gh, r) };
};

// 둘레 밝기 base 에 따라 얼마나 밝히거나 누를지 (sh: 어두운 곳 밝히기, hi: 밝은 곳 누르기/밝히기)
const SH_PEAK = 0.2 * (1 - 0.2 / 0.62) ** 2;
const toneCurve = (B, sh, hi) => {
  let out = B;
  if (sh) { const f = B < 0.62 ? (B * (1 - B / 0.62) ** 2) / SH_PEAK : 0; out += sh * 0.24 * f + (sh > 0 ? sh * 0.03 * smooth(0, 0.08, B) * (1 - smooth(0.3, 0.62, B)) : 0); }
  if (hi) out += hi * 0.26 * smooth(0.45, 1, B) * (hi < 0 ? 1 : 1 - B * 0.5);
  return out;
};

// 둘레 밝기 격자는 원본 그림에서 한 번만 구해 두고(슬라이더를 움직일 때마다 다시 하지 않게) 곡선만 그 위에 얹어요.
PL.baseCache = new WeakMap();
PL.applyColor = (cv, v, key) => {
  const W = cv.width, H = cv.height;
  const sh = (v.sh || 0) / 100, hi = (v.hi || 0) / 100, sat = (v.sat || 0) / 100;
  const tone = v.b || v.c || v.warm || v.tint || v.bp || (v.wp ?? 1) < 1;
  const local = sh || hi;
  const x = ctx2d(cv, { willReadFrequently: true });
  if (tone || local || sat) {
    const img = x.getImageData(0, 0, W, H), d = img.data;
    const [gr, gg, gb] = PL.wbGains(v.warm, v.tint);
    const lr = PL.levelLUT(v, gr), lg = PL.levelLUT(v, gg), lb = PL.levelLUT(v, gb), T = PL.curveLUT(v);
    // 밝기 Y 에 따라 정해지는 값은 미리: 곡선(Y), kc = 색을 얼마나 따라 키울지
    const KC = new Float32Array(1025);
    for (let j = 0; j <= 1024; j++) { const Y = j / 4.0157, k = T[j] / Math.max(Y, 0.5); KC[j] = k > 1 ? Math.pow(k, 0.75) : k; }

    // 둘레 밝기 격자 (사진 크기와 상관없이 긴 쪽 GRID 칸)
    let gw = 0, gh = 0, A = null, Bc = null, X0 = null, X1 = null, TX = null, BT = null, TC = null;
    if (local) {
      const sc = Math.min(1, PL.GRID / Math.max(W, H));
      gw = Math.max(2, Math.round(W * sc)); gh = Math.max(2, Math.round(H * sc));
      let sig = W * 7 + H;
      for (let k = 0; k < 101; k++) { const i = (((k * 2654435761) >>> 0) % (W * H)) * 4; sig = (sig * 31 + d[i] * 3 + d[i + 1] * 5 + d[i + 2]) | 0; }
      let co = key && PL.baseCache.get(key);
      if (!co || co.sig !== sig || co.W !== W || co.H !== H) {
        const sum = new Float32Array(gw * gh), cnt = new Float32Array(gw * gh), colG = new Int32Array(W);
        for (let xx = 0; xx < W; xx++) colG[xx] = Math.min(gw - 1, ((xx * gw) / W) | 0);
        for (let y = 0; y < H; y++) {
          const row = Math.min(gh - 1, ((y * gh) / H) | 0) * gw;
          for (let xx = 0, i = y * W * 4; xx < W; xx++, i += 4) { const k = row + colG[xx]; sum[k] += Math.sqrt((d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) / 255); cnt[k]++; }
        }
        for (let j = 0; j < sum.length; j++) sum[j] = cnt[j] ? sum[j] / cnt[j] : 0;   // 제곱근 밝기로 (어두운 곳의 경계도 잘 지키게)
        co = { sig, W, H, ...PL.baseCoeffs(sum, gw, gh) };
        if (key) PL.baseCache.set(key, co);
      }
      A = co.A; Bc = co.B;
      X0 = new Int32Array(W); X1 = new Int32Array(W); TX = new Float32Array(W);
      for (let xx = 0; xx < W; xx++) { const gx = clamp(((xx + 0.5) * gw) / W - 0.5, 0, gw - 1); X0[xx] = gx | 0; X1[xx] = Math.min(gw - 1, X0[xx] + 1); TX[xx] = gx - X0[xx]; }
      // 원본 둘레 밝기 → 곡선을 거친 둘레 밝기(BT) → 밝히거나 누른 둘레 밝기(TC)
      const lY = PL.levelLUT(v, 1);
      BT = new Float32Array(1025); TC = new Float32Array(1025);
      for (let j = 0; j <= 1024; j++) {
        const i0 = Math.min(255, (j / 4.0157) | 0);
        const bt = tone ? T[(lY[i0] * 4.0157) | 0] / 255 : j / 1024;
        BT[j] = bt; TC[j] = clamp(toneCurve(bt, sh, hi), 0, 1);
      }
    }
    const detail = 0.35 * Math.min(1, Math.abs(sh) + Math.abs(hi));
    const satK = sat * 1.15;
    const RA = local ? new Float32Array(gw) : null, RB = local ? new Float32Array(gw) : null;
    for (let y = 0; y < H; y++) {
      if (local) {   // 이 줄의 격자 값 (위아래 칸을 섞어 둠)
        const gy = clamp(((y + 0.5) * gh) / H - 0.5, 0, gh - 1), y0 = gy | 0, r0 = y0 * gw, r1 = Math.min(gh - 1, y0 + 1) * gw, ty = gy - y0;
        for (let k = 0; k < gw; k++) { RA[k] = A[r0 + k] + (A[r1 + k] - A[r0 + k]) * ty; RB[k] = Bc[r0 + k] + (Bc[r1 + k] - Bc[r0 + k]) * ty; }
      }
      for (let xx = 0, i = y * W * 4; xx < W; xx++, i += 4) {
        let r = d[i], g = d[i + 1], b = d[i + 2];
        let bi = 0;
        if (local) {   // 원본에서 둘레 밝기
          const x0 = X0[xx], x1 = X1[xx], tx = TX[xx];
          const a = RA[x0] + (RA[x1] - RA[x0]) * tx, bb = RB[x0] + (RB[x1] - RB[x0]) * tx;
          const bs = a * Math.sqrt((r * 0.299 + g * 0.587 + b * 0.114) / 255) + bb;
          bi = bs <= 0 ? 0 : bs >= 1 ? 1024 : (bs * bs * 1024) | 0;
        }
        // 1) 곡선 — 색마다 따로 적용한 것과 밝기만 바꾸고 색은 지킨 것을 반씩 섞어요
        //    (색마다 따로만 하면 갈색이 누렇게 바뀌고, 밝기만 하면 어두운 곳 색이 너무 진해져요)
        if (tone) {
          r = lr[r]; g = lg[g]; b = lb[b];
          const Y = r * 0.299 + g * 0.587 + b * 0.114, j = (Y * 4.0157) | 0, Yt = T[j], kc = KC[j];
          r = (T[(r * 4.0157) | 0] + Yt + (r - Y) * kc) * 0.5;
          g = (T[(g * 4.0157) | 0] + Yt + (g - Y) * kc) * 0.5;
          b = (T[(b * 4.0157) | 0] + Yt + (b - Y) * kc) * 0.5;
        }
        // 2) 밝은 부분 · 어두운 부분 (둘레가 어두운 곳은 곱해서 밝히고, 밝은 곳은 더하고 빼서 결을 지켜요)
        if (local) {
          const Y = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
          const bse = BT[bi], nb = TC[bi];
          const add = Y + (nb - bse);
          const mul = Y * Math.min(3, nb / (bse > 0.004 ? bse : 0.004));
          let Y2 = add + (mul - add) * (1 - bse) + (Y - bse) * detail;
          Y2 = Y2 < 0 ? 0 : Y2 > 1 ? 1 : Y2;
          const l0 = Y * 255, l2 = Y2 * 255;
          if (Y > 0.004) {   // 어두운 곳을 밝힐 때 색이 같이 너무 진해지지 않게
            const k = Y2 / Y, kc = k > 1 ? 1 + (k - 1) * 0.72 : k;
            r = l2 + (r - l0) * kc; g = l2 + (g - l0) * kc; b = l2 + (b - l0) * kc;
          } else { const ad = l2 - l0; r += ad; g += ad; b += ad; }
          const mx = r > g ? (r > b ? r : b) : (g > b ? g : b);
          if (mx > 255) { const t = (255 - l2) / Math.max(1e-3, mx - l2); r = l2 + (r - l2) * t; g = l2 + (g - l2) * t; b = l2 + (b - l2) * t; }
        }
        // 3) 색감 진하기 — 덜 진한 색을 더 많이, 피부색은 덜
        if (sat) {
          const l = r * 0.299 + g * 0.587 + b * 0.114;
          let f;
          if (sat > 0) {
            const mx = r > g ? (r > b ? r : b) : (g > b ? g : b), mn = r < g ? (r < b ? r : b) : (g < b ? g : b);
            const s0 = mx > 0 ? (mx - mn) / mx : 0;
            const skin = r > g && g > b && s0 > 0.12 && s0 < 0.65 ? 0.45 : 1;
            f = 1 + satK * (1 - s0) * (1 - s0 * 0.5) * skin;
          } else f = 1 + sat;
          r = l + (r - l) * f; g = l + (g - l) * f; b = l + (b - l) * f;
        }
        d[i] = r; d[i + 1] = g; d[i + 2] = b;
      }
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
  if (PL.stepActive(e, 'color')) PL.applyColor(out, PL.colorValues(e.color, auto), geom);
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
