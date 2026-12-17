// ImageROAD 사진 고치기 화면 — 인화지 위 사진 · 아래 도구 막대 · 오른쪽 작업 기록과 도구 설정
// made by. Nevertheless_D
'use strict';

const ED = (window.ED = {
  item: null, img: null, prev: null, edit: null, saved: null, committed: null,
  undo: [], redo: [], tool: null, cropDraft: null, sel: -1, split: 50, hold: false,
  auto: null, cache: {}, raf: 0, box: { w: 0, h: 0 }, drag: null, from: 'home',
});

const TOOLS = [['crop', 'crop', '자르기·돌리기'], ['resize', 'scaling', '크기'], ['color', 'sun-medium', '밝기·색'], ['filter', 'aperture', '필터'], ['mosaic', 'grid-3x3', '모자이크']];
const sign = (v) => (v > 0 ? '+' + v : v < 0 ? '−' + Math.abs(v) : '0');
const degText = (a) => (a ? (a > 0 ? '+' : '−') + Math.abs(a).toFixed(1).replace(/\.0$/, '') + '°' : '0°');

// ---------------------------------------------------------------- 열기 · 닫기

ED.open = async (item, from = 'home') => {
  ED.item = item; ED.from = from;
  ED.edit = PL.newEdit(); ED.committed = PL.clone(ED.edit); ED.saved = JSON.stringify(ED.edit);
  ED.undo = []; ED.redo = []; ED.tool = null; ED.cropDraft = null; ED.sel = -1; ED.auto = null; ED.cache = {};
  ED.img = null; ED.prev = null;
  PR.show('edit');
  ED.layout();
  ED.setTitle();
  try {
    const img = await PL.loadImage(PR.fileURL(item.id));
    if (ED.item !== item) return;
    ED.img = img;
    ED.prev = PL.downscale(img, PL.PREVIEW_SIDE);
    item.w = img.naturalWidth; item.h = img.naturalHeight;
    ED.setTitle();
    $('#photoLoading') && $('#photoLoading').remove();
    ED.fit();
    ED.renderPanel();
    ED.redraw();
  } catch (e) {
    PR.toastErr(e);
    PR.goBack(true);
  }
};

ED.dirty = () => ED.edit && JSON.stringify(ED.edit) !== ED.saved && PL.APPLY_ORDER.some((k) => PL.stepActive(ED.edit, k));

ED.leave = () => {
  if (ED.tool === 'crop') ED.cropCancel();
  closeSavePop();
  ED.item = null;
};

ED.setTitle = () => {
  const it = ED.item;
  if (!it) return;
  const meta = [it.w ? `${it.w} × ${it.h}` : '', it.ext.toUpperCase(), PR.fmtSize(it.size)].filter(Boolean).join(' · ');
  $('#title').innerHTML = `<span class="nm">${PR.esc(it.name)}</span><span class="mt">${PR.esc(meta)}</span>`;
};

// ---------------------------------------------------------------- 틀

ED.layout = () => {
  const sc = $('#edit');
  sc.innerHTML = `
<main>
  <div id="stageWrap">
    <div id="print">
      <div id="photo">
        <canvas id="cvBefore"></canvas>
        <canvas id="cvAfter"></canvas>
        <svg id="overlay" aria-hidden="true"></svg>
        <div id="cropLayer"></div>
        <div id="badges"></div>
        <span id="splitLine" hidden></span>
        <button id="splitKnob" type="button" aria-label="비교선 옮기기 (원본 ↔ 결과)" hidden>${icon('columns-2', 16)}</button>
        <div class="loading-photo" id="photoLoading"><div class="spinner"></div></div>
      </div>
    </div>
  </div>
  <div id="ruler" hidden><span class="val"></span><div class="ticks"></div><span class="mark"></span><span class="hint">끌어서 기울기를 바로잡아요</span></div>
  <nav id="tools" class="glass" aria-label="도구">
    ${TOOLS.map(([k, ic, lb]) => `<button type="button" data-tool="${k}" aria-pressed="false" title="${lb}">${icon(ic, 18)}<span class="lbl">${lb}</span></button>`).join('')}
  </nav>
</main>
<aside class="panel" aria-label="작업 기록과 도구">
  <div class="scroll">
    <section class="sec" style="gap:4px">
      <div class="sec-h"><h1>작업 기록</h1><span class="hint">끄면 그 단계만 빠져요</span></div>
      <ol id="history"></ol>
    </section>
    <div id="toolPanel" class="sec" style="gap:20px"></div>
  </div>
  <footer>made by. Nevertheless_D</footer>
</aside>`;
  $$('#tools button', sc).forEach((b) => (b.onclick = () => ED.setTool(ED.tool === b.dataset.tool ? null : b.dataset.tool)));
  ED.bindPhoto();
  ED.bindRuler();
  if (!ED.ro) {
    ED.ro = new ResizeObserver(() => { if (S.screen === 'edit') { ED.fit(); ED.redraw(); } });
  }
  ED.ro.disconnect();
  ED.ro.observe($('#stageWrap'));
  ED.renderPanel();
  ED.syncToolbar();
};

// 사진 칸 크기: 보이는 그림의 비율로, 남은 자리에 꼭 맞게
ED.viewSize = () => {
  if (!ED.prev) return { w: 4, h: 3 };
  if (ED.tool === 'crop') {
    const o = PL.orientedSize(ED.prev.width, ED.prev.height, ED.cropDraft);
    return o;
  }
  const g = ED.geomPrev();
  return { w: g.width, h: g.height };
};

ED.fit = () => {
  const wrap = $('#stageWrap');
  if (!wrap) return;
  const r = wrap.getBoundingClientRect();
  const v = ED.viewSize();
  const pad = 28;
  const maxW = Math.max(80, r.width - pad), maxH = Math.max(80, r.height - pad);
  const s = Math.min(maxW / v.w, maxH / v.h);
  const w = Math.max(40, Math.floor(v.w * s)), h = Math.max(40, Math.floor(v.h * s));
  ED.box = { w, h };
  const ph = $('#photo');
  ph.style.width = w + 'px'; ph.style.height = h + 'px';
};

// ---------------------------------------------------------------- 그리기

ED.mosPrev = () => {
  const m = ED.edit.mosaic, on = PL.stepActive(ED.edit, 'mosaic');
  const key = on ? JSON.stringify([m.regions, m.style, m.cell]) : 'none';
  if (ED.cache.mosKey !== key) { ED.cache.mosKey = key; ED.cache.mos = PL.mosaicked(ED.prev, ED.edit, ED.img.naturalWidth); }
  return ED.cache.mos;
};

ED.geomPrev = () => {
  const c = ED.edit.crop, on = PL.stepActive(ED.edit, 'crop');
  const mos = ED.mosPrev();
  const key = (on ? JSON.stringify([c.rot, c.flipH, c.flipV, c.angle, c.rect]) : 'none') + '|' + ED.cache.mosKey;
  if (ED.cache.geomKey !== key) {
    const geomOnly = (ED.cache.geomKey || '').split('|')[0] !== key.split('|')[0];
    ED.cache.geomKey = key;
    ED.cache.geom = PL.geometry(mos, c, on);
    if (geomOnly) ED.cache.autoKey = null;
    ED.cache.thumbs = null;
  }
  return ED.cache.geom;
};

ED.ensureAuto = () => {
  if (!ED.edit.color.auto) return;
  const g = ED.geomPrev();
  const k = (ED.cache.geomKey || '').split('|')[0];
  if (ED.cache.autoKey !== k) { ED.cache.autoKey = k; ED.auto = PL.autoValues(g); }
};

// 원본 사진 0~1 ↔ 보이는 그림 0~1 (자르기 화면에서는 자르기 전 그림)
const IDENT = { rot: 0, flipH: false, flipV: false, angle: 0, rect: { x: 0, y: 0, w: 1, h: 1 } };
ED.viewCrop = () => (ED.tool === 'crop' ? ED.cropDraft : PL.stepActive(ED.edit, 'crop') ? ED.edit.crop : IDENT);
ED.toView = (sx, sy) => PL.mapFwd(ED.viewCrop(), ED.prev.width, ED.prev.height, sx, sy, ED.tool !== 'crop');
ED.toSrc = (u, v) => PL.mapInv(ED.viewCrop(), ED.prev.width, ED.prev.height, u, v, ED.tool !== 'crop');
// 보이는 그림 1px 당 원본(미리 보기) 몇 px 인지의 반대: 원본 1px → 화면 px
ED.viewScale = () => {
  const c = ED.viewCrop(), o = PL.orientedSize(ED.prev.width, ED.prev.height, c);
  const rw = ED.tool === 'crop' ? 1 : c.rect.w;
  return (ED.box.w / (o.w * rw)) * (c.angle ? PL.coverScale(o.w, o.h, c.angle) : 1);
};

ED.redraw = () => {
  if (ED.raf) return;
  ED.raf = requestAnimationFrame(() => { ED.raf = 0; ED.draw(); });
};

const setCanvas = (cv, src) => {
  if (cv.width !== src.width || cv.height !== src.height) { cv.width = src.width; cv.height = src.height; }
  const x = cv.getContext('2d');
  x.clearRect(0, 0, cv.width, cv.height);
  x.drawImage(src, 0, 0);
};

ED.draw = () => {
  if (!ED.prev || S.screen !== 'edit') return;
  const before = $('#cvBefore'), after = $('#cvAfter');
  if (ED.tool === 'crop') {
    const d = ED.cropDraft;
    const key = JSON.stringify([d.rot, d.flipH, d.flipV, d.angle]);
    const mos = ED.mosPrev();
    if (ED.cache.uncKey !== key + ED.cache.mosKey) { ED.cache.uncKey = key + ED.cache.mosKey; ED.cache.unc = PL.uncropped(mos, d); }
    setCanvas(after, ED.cache.unc);
    before.hidden = true; after.classList.remove('split');
    ED.drawCrop();
    ED.drawOverlay();
    ED.drawBadges();
    ED.showSplit(false);
    return;
  }
  $('#cropLayer').innerHTML = '';
  const g = ED.geomPrev();
  ED.ensureAuto();
  const e2 = PL.clone(ED.edit);
  e2.order = e2.order.filter((k) => k !== 'crop' && k !== 'mosaic');
  const out = PL.render(g, e2, { auto: ED.auto });
  setCanvas(after, out);
  const split = ED.splitOn();
  before.hidden = !(split || ED.hold);
  if (!before.hidden) setCanvas(before, g);
  after.style.visibility = ED.hold ? 'hidden' : '';
  after.classList.toggle('split', split && !ED.hold);
  $('#photo').style.setProperty('--split', ED.split + '%');
  ED.showSplit(split && !ED.hold);
  ED.drawOverlay();
  ED.drawBadges();
};

ED.splitOn = () => (ED.tool === 'color' && PL.stepActive(ED.edit, 'color')) || (ED.tool === 'filter' && PL.stepActive(ED.edit, 'filter'));
ED.showSplit = (on) => { $('#splitLine').hidden = !on; $('#splitKnob').hidden = !on; };

ED.drawBadges = () => {
  const b = $('#badges');
  let h = '';
  if (ED.hold) h = `<span class="badge" style="left:12px;top:12px">원본</span>`;
  else if (ED.splitOn()) {
    const right = ED.tool === 'filter'
      ? `${PL.FILTERS.find((f) => f[0] === ED.edit.filter.name)[1]} ${ED.edit.filter.strength}%`
      : ED.edit.color.auto ? `${icon('wand-sparkles', 12)}자동 보정` : '밝기 · 색';
    h = `<span class="badge" style="left:12px;top:12px">원본</span><span class="badge" style="right:12px;top:12px">${right}</span>`;
  } else if (ED.tool === 'crop') {
    const fw = ED.img ? PL.orientedSize(ED.img.naturalWidth, ED.img.naturalHeight, ED.cropDraft) : { w: 0, h: 0 };
    const r = ED.cropDraft.rect;
    const L = ED.box.w * r.x, T = ED.box.h * r.y;
    h = `<span class="badge" style="left:${L + 8}px;top:${T + 8}px">${Math.round(fw.w * r.w)} × ${Math.round(fw.h * r.h)}${ED.cropDraft.ratio !== 'free' ? ' · ' + PL.RATIOS.find((x) => x[0] === ED.cropDraft.ratio)[1] : ''}</span>`;
  } else if (ED.tool === 'resize' && PL.stepActive(ED.edit, 'resize')) {
    const o = ED.geomFullSize();
    const fs = PL.finalSize(ED.edit, o.w, o.h);
    h = `<span class="badge" style="right:12px;bottom:12px">${o.w} × ${o.h} ${icon('arrow-right', 12)} ${fs.w} × ${fs.h}</span>`;
  } else if (ED.tool === 'mosaic') {
    const W = ED.box.w, H = ED.box.h;
    ED.edit.mosaic.regions.forEach((r, i) => {
      const bb = viewBox(r);
      const sel = i === ED.sel;
      h += `<span class="badge" style="left:${Math.max(4, bb.x * W - 8)}px;top:${Math.max(4, bb.y * H - 28)}px;${sel ? 'background:var(--accent);color:var(--on-accent)' : ''}">${regionName(r, i)}</span>`;
    });
  }
  b.innerHTML = h;
};

// 원래 크기 기준 (돌리고 자른 뒤) 가로 · 세로
ED.geomFullSize = () => {
  if (!ED.img) return { w: 0, h: 0 };
  const o = PL.orientedSize(ED.img.naturalWidth, ED.img.naturalHeight, ED.edit.crop);
  if (!PL.stepActive(ED.edit, 'crop')) return o;
  return { w: Math.round(o.w * ED.edit.crop.rect.w), h: Math.round(o.h * ED.edit.crop.rect.h) };
};

// ---------------------------------------------------------------- 모자이크 그리기 · 고르기

// 가린 곳 모양의 점들 (원본 0~1 좌표)
const regionPts = (r) => {
  if (r.type === 'rect') return [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];
  if (r.type === 'ellipse') { const out = []; for (let k = 0; k < 40; k++) { const t = (k / 40) * Math.PI * 2; out.push([r.x + r.w / 2 + Math.cos(t) * r.w / 2, r.y + r.h / 2 + Math.sin(t) * r.h / 2]); } return out; }
  return r.pts;
};
// 보이는 그림 위 테두리 상자 (0~1)
const viewBox = (r) => {
  const pts = regionPts(r).map(([x, y]) => ED.toView(x, y));
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  if (r.type === 'brush') { const pad = (r.r * ED.prev.width * ED.viewScale()) / ED.box.w; const padY = pad * ED.box.w / ED.box.h; x0 -= pad; x1 += pad; y0 -= padY; y1 += padY; }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};
const SHAPE_NAME = { rect: '네모', ellipse: '원형', brush: '붓' };
const regionName = (r, i) => `${SHAPE_NAME[r.type]} ${i + 1}`;

ED.drawOverlay = () => {
  const svg = $('#overlay');
  if (!svg) return;
  const W = ED.box.w, H = ED.box.h;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  if (ED.tool !== 'mosaic') { svg.innerHTML = ''; return; }
  let h = '';
  const shapes = ED.edit.mosaic.regions.map((r, i) => [r, i]);
  if (ED.drag && ED.drag.kind === 'new') shapes.push([ED.drag.region, -2]);
  for (const [r, i] of shapes) {
    const sel = i === ED.sel || i === -2;
    const st = sel ? 'stroke="var(--accent)" stroke-width="2"' : 'stroke="#FFF" stroke-width="2" stroke-dasharray="5 4"';
    const halo = 'stroke="rgb(0 0 0 / .35)" stroke-width="3.5" fill="none"';
    const pts = regionPts(r).map(([x, y]) => { const [u, v] = ED.toView(x, y); return [u * W, v * H]; });
    if (r.type === 'brush') {
      const d = pts.map(([x, y], k) => `${k ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
      const sw = Math.max(2, r.r * 2 * ED.prev.width * ED.viewScale());
      h += `<path d="${d}" fill="none" stroke="${sel ? 'var(--accent)' : '#FFF'}" stroke-opacity="${i === -2 ? 0.35 : 0.18}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"></path>`;
      if (sel && i !== -2) { const bb = viewBox(r); h += `<rect x="${bb.x * W}" y="${bb.y * H}" width="${bb.w * W}" height="${bb.h * H}" fill="none" ${st}></rect>`; }
    } else {
      const d = 'M' + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L') + ' Z';
      h += `<path d="${d}" ${halo}></path><path d="${d}" fill="none" ${st}></path>`;
    }
  }
  svg.innerHTML = h;
};

const hitRegion = (px, py) => {
  const regs = ED.edit.mosaic.regions;
  for (let i = regs.length - 1; i >= 0; i--) {
    const r = regs[i];
    if (r.type === 'rect' && px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) return i;
    if (r.type === 'ellipse') {
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2, ax = r.w / 2 || 1e-6, ay = r.h / 2 || 1e-6;
      if (((px - cx) / ax) ** 2 + ((py - cy) / ay) ** 2 <= 1) return i;
    }
    if (r.type === 'brush') {
      const W = ED.prev.width, H = ED.prev.height;
      for (const [x, y] of r.pts) if (Math.hypot((px - x) * W, (py - y) * H) <= r.r * W * 1.1) return i;
    }
  }
  return -1;
};

ED.bindPhoto = () => {
  const ph = $('#photo');
  const pos = (e) => { const r = ph.getBoundingClientRect(); return [clampN((e.clientX - r.left) / r.width), clampN((e.clientY - r.top) / r.height)]; };
  ph.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !ED.prev) return;
    if (e.target.closest('#splitKnob')) {
      ED.drag = { kind: 'split' };
    } else if (ED.tool === 'mosaic') {
      const [x, y] = ED.toSrc(...pos(e));
      const hit = hitRegion(x, y);
      const m = ED.edit.mosaic;
      if (hit >= 0 && m.shape !== 'brush') { ED.sel = hit; ED.drag = null; ED.renderPanel(); ED.redraw(); return; }
      const region = m.shape === 'brush'
        ? { type: 'brush', pts: [[x, y]], r: (m.brush / 2) / ED.img.naturalWidth }
        : { type: m.shape, x, y, w: 0, h: 0 };
      ED.drag = { kind: 'new', region, x0: x, y0: y };
      ED.sel = -1;
    } else if (ED.tool === 'crop') {
      const h = e.target.closest('[data-h]');
      if (!h) return;
      ED.drag = { kind: 'crop', h: h.dataset.h, start: pos(e), rect: Object.assign({}, ED.cropDraft.rect) };
    } else return;
    ph.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  ph.addEventListener('pointermove', (e) => {
    const d = ED.drag;
    if (!d) return;
    let [x, y] = pos(e);
    if (d.kind === 'split') { ED.split = Math.round(clampN(x) * 1000) / 10; $('#photo').style.setProperty('--split', ED.split + '%'); return; }
    if (d.kind === 'new') {
      const r = d.region;
      [x, y] = ED.toSrc(x, y);
      if (r.type === 'brush') {
        const last = r.pts[r.pts.length - 1];
        if (Math.hypot(x - last[0], y - last[1]) > 0.004) r.pts.push([x, y]);
      } else {
        let w = x - d.x0, h = y - d.y0;
        if (e.shiftKey && r.type === 'ellipse') { const PW = ED.prev.width, PH = ED.prev.height, s = Math.max(Math.abs(w) * PW, Math.abs(h) * PH); w = Math.sign(w || 1) * s / PW; h = Math.sign(h || 1) * s / PH; }
        x = clampN(x); y = clampN(y);
        r.x = Math.min(d.x0, d.x0 + w); r.y = Math.min(d.y0, d.y0 + h); r.w = Math.abs(w); r.h = Math.abs(h);
      }
      ED.drawOverlay();
      return;
    }
    if (d.kind === 'crop') { ED.cropDrag(d, x, y); }
  });
  const end = () => {
    const d = ED.drag;
    ED.drag = null;
    if (!d) return;
    if (d.kind === 'new') {
      const r = d.region;
      const vb = viewBox(r);
      const big = r.type === 'brush' ? true : vb.w * ED.box.w > 6 && vb.h * ED.box.h > 6;
      if (big) {
        ED.edit.mosaic.regions.push(r);
        ED.sel = ED.edit.mosaic.regions.length - 1;
        ED.commit();
      }
      ED.renderPanel();
      ED.redraw();
    } else if (d.kind === 'crop') {
      ED.renderPanel();
    }
  };
  ph.addEventListener('pointerup', end);
  ph.addEventListener('pointercancel', end);
};
const clampN = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

// ---------------------------------------------------------------- 자르기 · 돌리기

ED.drawCrop = () => {
  const L = $('#cropLayer');
  const r = ED.cropDraft.rect;
  const s = (v) => (v * 100).toFixed(3) + '%';
  const hd = (k, st) => `<span data-h="${k}" style="position:absolute;${st}"></span>`;
  const corner = 'width:22px;height:22px;border-color:#FFF;border-style:solid;';
  const edge = 'background:transparent;';
  L.innerHTML = `<div data-h="move" style="position:absolute;left:${s(r.x)};top:${s(r.y)};width:${s(r.w)};height:${s(r.h)};box-shadow:0 0 0 9999px rgb(30 24 20 / .6);outline:1px solid rgb(255 255 255 / .9);cursor:move">
    <span style="position:absolute;left:33.33%;top:0;bottom:0;width:1px;background:rgb(255 255 255 / .45)"></span>
    <span style="position:absolute;left:66.66%;top:0;bottom:0;width:1px;background:rgb(255 255 255 / .45)"></span>
    <span style="position:absolute;top:33.33%;left:0;right:0;height:1px;background:rgb(255 255 255 / .45)"></span>
    <span style="position:absolute;top:66.66%;left:0;right:0;height:1px;background:rgb(255 255 255 / .45)"></span>
    ${hd('n', edge + 'left:16px;right:16px;top:-6px;height:12px;cursor:ns-resize')}${hd('s', edge + 'left:16px;right:16px;bottom:-6px;height:12px;cursor:ns-resize')}
    ${hd('w', edge + 'top:16px;bottom:16px;left:-6px;width:12px;cursor:ew-resize')}${hd('e', edge + 'top:16px;bottom:16px;right:-6px;width:12px;cursor:ew-resize')}
    ${hd('nw', corner + 'left:-3px;top:-3px;border-width:4px 0 0 4px;border-top-left-radius:4px;cursor:nwse-resize')}
    ${hd('ne', corner + 'right:-3px;top:-3px;border-width:4px 4px 0 0;border-top-right-radius:4px;cursor:nesw-resize')}
    ${hd('sw', corner + 'left:-3px;bottom:-3px;border-width:0 0 4px 4px;border-bottom-left-radius:4px;cursor:nesw-resize')}
    ${hd('se', corner + 'right:-3px;bottom:-3px;border-width:0 4px 4px 0;border-bottom-right-radius:4px;cursor:nwse-resize')}
  </div>`;
  const ru = $('#ruler');
  ru.hidden = false;
  $('.val', ru).textContent = degText(ED.cropDraft.angle);
};

ED.cropDrag = (d, x, y) => {
  const W = ED.box.w, H = ED.box.h;
  const o = PL.orientedSize(ED.prev.width, ED.prev.height, ED.cropDraft);
  const ratio = PL.ratioValue(ED.cropDraft.ratio, o.w, o.h);
  const min = 24 / Math.min(W, H);
  let { x: rx, y: ry, w: rw, h: rh } = d.rect;
  const dx = x - d.start[0], dy = y - d.start[1];
  if (d.h === 'move') {
    rx = Math.min(Math.max(0, rx + dx), 1 - rw); ry = Math.min(Math.max(0, ry + dy), 1 - rh);
  } else {
    let x0 = rx, y0 = ry, x1 = rx + rw, y1 = ry + rh;
    if (d.h.includes('w')) x0 = Math.min(Math.max(0, x0 + dx), x1 - min);
    if (d.h.includes('e')) x1 = Math.max(Math.min(1, x1 + dx), x0 + min);
    if (d.h.includes('n')) y0 = Math.min(Math.max(0, y0 + dy), y1 - min);
    if (d.h.includes('s')) y1 = Math.max(Math.min(1, y1 + dy), y0 + min);
    if (ratio) {
      // 비율 지키기: 가로 기준으로 세로를 맞추고, 넘치면 세로 기준으로
      const rN = ratio * o.h / o.w; // 0~1 좌표에서의 가로/세로
      let w = x1 - x0, h = y1 - y0;
      if (d.h === 'n' || d.h === 's') w = h * rN; else h = w / rN;
      const ax = d.h.includes('w') ? x1 : d.h.includes('e') ? x0 : (x0 + x1) / 2;
      const ay = d.h.includes('n') ? y1 : d.h.includes('s') ? y0 : (y0 + y1) / 2;
      const fitW = d.h.includes('w') ? ax : d.h.includes('e') ? 1 - ax : 2 * Math.min(ax, 1 - ax);
      const fitH = d.h.includes('n') ? ay : d.h.includes('s') ? 1 - ay : 2 * Math.min(ay, 1 - ay);
      if (w > fitW) { w = fitW; h = w / rN; }
      if (h > fitH) { h = fitH; w = h * rN; }
      x0 = d.h.includes('w') ? ax - w : d.h.includes('e') ? ax : ax - w / 2;
      y0 = d.h.includes('n') ? ay - h : d.h.includes('s') ? ay : ay - h / 2;
      x1 = x0 + w; y1 = y0 + h;
    }
    rx = x0; ry = y0; rw = x1 - x0; rh = y1 - y0;
  }
  ED.cropDraft.rect = { x: rx, y: ry, w: rw, h: rh };
  ED.drawCrop();
  ED.drawBadges();
};

ED.bindRuler = () => {
  const ru = $('#ruler');
  let start = null;
  ru.addEventListener('pointerdown', (e) => { start = { x: e.clientX, a: ED.cropDraft ? ED.cropDraft.angle : 0 }; ru.setPointerCapture(e.pointerId); });
  ru.addEventListener('pointermove', (e) => {
    if (!start || !ED.cropDraft) return;
    const a = Math.max(-45, Math.min(45, Math.round((start.a - (e.clientX - start.x) / 8) * 2) / 2));
    if (a !== ED.cropDraft.angle) { ED.cropDraft.angle = a; ED.redraw(); const s = $('#tp-angle'); if (s) { s.value = a; s.closest('.row').querySelector('.v').textContent = degText(a); } }
  });
  const end = () => { start = null; ED.renderPanel(); };
  ru.addEventListener('pointerup', end);
  ru.addEventListener('pointercancel', end);
};

ED.cropApply = () => {
  if (ED.tool !== 'crop') return;
  ED.edit.crop = Object.assign(PL.clone(ED.cropDraft), { on: true });
  ED.cropDraft = null;
  ED.commit();
  ED.tool = null;
  ED.afterToolChange();
};

ED.cropCancel = () => {
  if (ED.tool !== 'crop') return;
  ED.cropDraft = null;
  ED.tool = null;
  ED.afterToolChange();
};

// ---------------------------------------------------------------- 도구 고르기

ED.setTool = (k) => {
  if (ED.tool === 'crop' && k !== 'crop') ED.cropApply();
  const prev = ED.tool;
  ED.tool = k;
  if (k && !ED.edit.order.includes(k)) ED.edit.order.push(k);
  if (k === 'crop') ED.cropDraft = PL.clone(ED.edit.crop);
  if (k === 'resize' && !ED.edit.resize.w) { const o = ED.geomFullSize(); ED.edit.resize.w = o.w; ED.edit.resize.h = o.h; ED.edit.resize.preset = 'orig'; }
  if (k !== 'mosaic') ED.sel = -1;
  void prev;
  ED.afterToolChange();
};

// 도구를 떠날 때 아무것도 안 바꾼 단계는 작업 기록에서 빼요
ED.afterToolChange = () => {
  ED.edit.order = ED.edit.order.filter((k) => k === ED.tool || PL.stepActive(Object.assign({}, ED.edit, { order: [k] }), k) || ED.edit[k].on === false);
  if (ED.edit.resize.preset === 'orig' && ED.tool !== 'resize') { ED.edit.resize.w = 0; ED.edit.resize.h = 0; ED.edit.resize.preset = ''; ED.edit.order = ED.edit.order.filter((k) => k !== 'resize'); }
  $$('#tools button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === ED.tool)));
  $('#ruler').hidden = ED.tool !== 'crop';
  $('#edit main').classList.toggle('cropping', ED.tool === 'crop');
  $('#photo').style.cursor = ED.tool === 'mosaic' ? 'crosshair' : '';
  ED.fit();
  ED.renderPanel();
  ED.redraw();
  ED.syncToolbar();
};

// ---------------------------------------------------------------- 되돌리기

ED.commit = () => {
  const now = JSON.stringify(ED.edit);
  if (now === JSON.stringify(ED.committed)) return;
  ED.undo.push(ED.committed);
  if (ED.undo.length > 80) ED.undo.shift();
  ED.redo = [];
  ED.committed = PL.clone(ED.edit);
  ED.syncToolbar();
};

ED.doUndo = () => {
  if (ED.tool === 'crop') { ED.cropCancel(); return; }
  if (!ED.undo.length) return;
  ED.redo.push(PL.clone(ED.edit));
  ED.edit = ED.undo.pop();
  ED.committed = PL.clone(ED.edit);
  ED.sel = -1;
  ED.afterToolChange();
};

ED.doRedo = () => {
  if (!ED.redo.length) return;
  ED.undo.push(PL.clone(ED.edit));
  ED.edit = ED.redo.pop();
  ED.committed = PL.clone(ED.edit);
  ED.sel = -1;
  ED.afterToolChange();
};

ED.syncToolbar = () => PR.syncToolbar && PR.syncToolbar();

// ---------------------------------------------------------------- 작업 기록 한 줄

ED.summary = (k, e = ED.edit) => {
  const s = e[k];
  switch (k) {
    case 'crop': {
      const p = [];
      if (s.ratio !== 'free') p.push(PL.RATIOS.find((x) => x[0] === s.ratio)[1]);
      else if (s.rect.w < 0.9999 || s.rect.h < 0.9999) p.push('자유');
      if (s.rot) p.push(s.rot * 90 + '°');
      if (s.flipH || s.flipV) p.push('뒤집기');
      if (s.angle) p.push(degText(s.angle));
      return p.join(' · ') || '그대로';
    }
    case 'color': {
      if (s.auto) return '자동 보정' + (Object.values(s.delta).some((v) => v) ? ' + 직접' : '');
      const p = PL.COLOR_KEYS.filter(([kk]) => s.delta[kk]).map(([kk, lb]) => `${lb} ${sign(s.delta[kk])}`);
      return p.slice(0, 2).join(' · ') + (p.length > 2 ? ' …' : '') || '그대로';
    }
    case 'filter': return s.name === 'none' ? '원본' : `${PL.FILTERS.find((f) => f[0] === s.name)[1]} ${s.strength}%`;
    case 'mosaic': return s.regions.length ? `${s.regions.length}곳` : '아직 없음';
    case 'resize': return s.w ? `${s.w} × ${s.h}` : '그대로';
  }
  return '';
};

ED.recentSummary = () => ED.edit.order.filter((k) => PL.stepActive(ED.edit, k)).map((k) => {
  const sm = ED.summary(k);
  return k === 'crop' ? '자르기 ' + sm : k === 'color' ? sm : k === 'filter' ? sm : k === 'mosaic' ? '모자이크 ' + sm : '크기 ' + sm;
}).join(' · ');

// ---------------------------------------------------------------- 오른쪽 칸

ED.renderPanel = () => {
  const hl = $('#history');
  if (!hl) return;
  const e = ED.edit;
  if (!e.order.length) {
    hl.innerHTML = `<li class="empty">아직 고친 것이 없어요. 아래 도구를 골라 시작해요.</li>`;
  } else {
    hl.innerHTML = e.order.map((k) => {
      const cur = k === ED.tool;
      const off = !e[k].on;
      const sm = cur ? '지금 고치는 중' : ED.summary(k);
      return `<li class="${cur ? 'cur' : ''}${off ? ' off' : ''}" data-k="${k}"><input type="checkbox" ${off ? '' : 'checked'} aria-label="${PL.STEP_NAMES[k]} 켜기"><span class="nm">${PL.STEP_NAMES[k]}</span><span class="sm">${PR.esc(sm)}</span></li>`;
    }).join('');
    $$('li[data-k]', hl).forEach((li) => {
      const k = li.dataset.k;
      $('input', li).onclick = (ev) => { ev.stopPropagation(); e[k].on = ev.target.checked; ED.cache.geomKey = null; ED.commit(); ED.fit(); ED.renderPanel(); ED.redraw(); };
      li.onclick = () => ED.setTool(k);
    });
  }
  const tp = $('#toolPanel');
  tp.innerHTML = ED.tool ? PANELS[ED.tool]() : `<p class="hint">아래 막대에서 도구를 고르세요. 사진 위에서 <b style="font-weight:400;color:var(--text)">Space</b>를 누르고 있으면 원본이 보여요.</p>`;
  if (ED.tool) BIND[ED.tool](tp);
};

const segBtns = (list, cur, attr, cls = '') => list.map(([v, lb, extra]) => `<button type="button" role="radio" class="${cls}" data-${attr}="${v}" aria-checked="${v === cur}" ${extra || ''}>${lb}</button>`).join('');
const rowSlider = (id, label, min, max, step, val, vtext, on, lbCls = '') => `<label class="row"><span class="lb ${lbCls}">${label}</span><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${val}"><span class="v${on ? ' on' : ''}" title="두 번 누르면 처음 값으로">${vtext}</span></label>`;

const PANELS = {
  crop() {
    const d = ED.cropDraft;
    const fw = PL.orientedSize(ED.img ? ED.img.naturalWidth : 0, ED.img ? ED.img.naturalHeight : 0, d);
    const cw = Math.round(fw.w * d.rect.w), ch = Math.round(fw.h * d.rect.h);
    const pct = fw.w ? Math.round((cw * ch) / (fw.w * fw.h) * 100) : 100;
    return `
<section class="sec"><h2 style="font-size:17px">비율</h2>
  <div class="seg rows" role="radiogroup" aria-label="자르는 비율">${segBtns(PL.RATIOS, d.ratio, 'ratio')}<button type="button" role="radio" aria-checked="false" id="tp-swap" aria-label="가로 세로 바꾸기" title="가로 세로 바꾸기 (X)" style="display:grid;place-items:center">${icon('rotate-cw', 16)}</button></div>
</section>
<section class="sec"><h2 style="font-size:17px">돌리기 · 뒤집기</h2>
  <div class="iconrow">
    <button type="button" data-op="ccw" aria-label="왼쪽으로 90도" title="왼쪽으로 90°">${icon('rotate-ccw')}</button>
    <button type="button" data-op="cw" aria-label="오른쪽으로 90도" title="오른쪽으로 90°">${icon('rotate-cw')}</button>
    <button type="button" data-op="fh" aria-label="좌우 뒤집기" title="좌우 뒤집기">${icon('flip-vertical-2')}</button>
    <button type="button" data-op="fv" aria-label="상하 뒤집기" title="상하 뒤집기">${icon('flip-horizontal-2')}</button>
  </div>
  ${rowSlider('tp-angle', '기울기', -45, 45, 0.5, d.angle, degText(d.angle), !!d.angle, 's')}
</section>
<section class="infobox"><span class="hint">자른 뒤 크기</span><span class="big">${cw} × ${ch} px</span><span class="hint">원본 ${fw.w} × ${fw.h} px 중 ${pct}%</span></section>
<div class="two" style="margin-top:auto"><button type="button" class="pill big line" id="tp-cancel">취소 (esc)</button><button type="button" class="pill big dark" id="tp-apply">${icon('check', 16)}적용 (↩)</button></div>`;
  },
  resize() {
    const r = ED.edit.resize, o = ED.geomFullSize();
    const presets = [['orig', '원래대로'], ['half', '절반'], ['1080', '긴 쪽 1080'], ['1600', '긴 쪽 1600'], ['1920', '긴 쪽 1920']];
    const fs = PL.finalSize(Object.assign(PL.clone(ED.edit), { order: ['resize'] }), o.w, o.h);
    const est = Math.round(fs.w * fs.h * 0.22);
    return `
<section class="sec"><h2 style="font-size:17px">크기 바꾸기</h2>
  <div class="seg" role="radiogroup" aria-label="단위">${segBtns([['px', '픽셀'], ['pct', '퍼센트']], r.unit, 'unit')}</div>
  ${r.unit === 'px' ? `<div class="row" style="align-items:flex-end;gap:8px">
    <label class="field"><span>가로</span><input type="number" id="tp-w" min="1" max="20000" value="${r.w}"></label>
    <button type="button" class="lockbtn" id="tp-lock" aria-pressed="${r.lock}" aria-label="가로 세로 비율 지키기" title="가로 세로 비율 지키기">${icon(r.lock ? 'lock' : 'lock-open', 16)}</button>
    <label class="field"><span>세로</span><input type="number" id="tp-h" min="1" max="20000" value="${r.h}"></label>
  </div>` : rowSlider('tp-pct', '비율', 5, 200, 1, r.pct, r.pct + '%', r.pct !== 100, 's')}
  <div class="chips">${presets.map(([v, lb]) => `<button type="button" class="chip" data-preset="${v}" aria-pressed="${r.preset === v}">${lb}</button>`).join('')}</div>
  <label class="row" style="gap:8px;font-size:13px"><input type="checkbox" id="tp-noup" ${r.noUpscale ? 'checked' : ''}>원본보다 크게 늘리지 않기</label>
</section>
<section class="infobox"><span class="hint">저장하면</span><span class="big">${fs.w} × ${fs.h} px</span><span class="hint">JPG 품질 85 기준 약 ${PR.fmtSize(est)}${PR.S.files[ED.item.id] ? ' · 원본 ' + PR.fmtSize(ED.item.size) : ''}</span></section>`;
  },
  color() {
    const c = ED.edit.color;
    ED.ensureAuto();
    const vals = PL.colorValues(c, ED.auto);
    return `
<section class="sec">
  <div class="sec-h"><h2>밝기 · 색</h2><button type="button" class="linkbtn" id="tp-reset">처음으로</button></div>
  <button type="button" class="bigbtn" id="tp-auto" aria-pressed="${c.auto}">${icon('wand-sparkles', 18)}${c.auto ? '자동 보정 켜짐' : '자동 보정'}</button>
  <span class="hint" style="margin-top:-4px">${c.auto ? '사진을 살펴보고 밝기와 색을 알아서 맞췄어요. 다시 누르면 꺼져요.' : '누르면 사진을 살펴보고 밝기와 색을 알아서 맞춰요.'}</span>
  ${c.auto ? rowSlider('tp-strength', '자동 세기', 0, 100, 1, c.strength, c.strength + '%', false) : ''}
</section>
<section class="sec" style="gap:8px">
  <h3>${c.auto ? '자동이 맞춘 값 · 직접 더 고쳐도 돼요' : '직접 고치기 · 값을 두 번 누르면 0'}</h3>
  ${PL.COLOR_KEYS.map(([k, lb]) => rowSlider('tp-c-' + k, lb, k === 'sharp' ? 0 : -100, 100, 1, vals[k], sign(vals[k]).replace('+0', '0'), !!vals[k])).join('')}
</section>`;
  },
  filter() {
    const f = ED.edit.filter;
    return `
<section class="sec">
  <div class="sec-h"><h2>필터</h2><span class="hint">가운데 선을 끌어 비교해요</span></div>
  <div class="filters">${PL.FILTERS.map(([v, lb]) => `<button type="button" data-filter="${v}" aria-pressed="${f.name === v}"><canvas width="150" height="100" data-fth="${v}"></canvas>${lb}</button>`).join('')}</div>
  ${f.name !== 'none' ? rowSlider('tp-fs', '강도', 0, 100, 1, f.strength, f.strength + '%', false, 's') : ''}
</section>`;
  },
  mosaic() {
    const m = ED.edit.mosaic;
    return `
<section class="sec">
  <h2 style="font-size:17px">모자이크</h2>
  <div class="seg" role="radiogroup" aria-label="가릴 곳 고르는 방법">${segBtns([['rect', `${icon('square-dashed')}네모로 고르기`], ['ellipse', `${icon('circle-dashed')}원형으로 고르기`], ['brush', `${icon('brush')}붓으로 칠하기`]], m.shape, 'shape', 'tall')}</div>
  <div class="seg" role="radiogroup" aria-label="가리는 모양">${segBtns([['pixel', '네모 칸'], ['blur', '흐리게']], m.style, 'style')}</div>
  ${rowSlider('tp-cell', m.style === 'blur' ? '흐림 세기' : '칸 크기', 4, 60, 1, m.cell, m.cell + ' px', false, '')}
  ${m.shape === 'brush' ? rowSlider('tp-brush', '붓 크기', 8, 200, 1, m.brush, m.brush + ' px', false, '') : ''}
</section>
<section class="sec" style="gap:4px">
  <h3 style="margin-bottom:4px">가린 곳 ${m.regions.length}</h3>
  <div class="regions">${m.regions.map((r, i) => `<div class="region${i === ED.sel ? ' sel' : ''}" data-i="${i}"><span class="ic">${icon(r.type === 'rect' ? 'square-dashed' : r.type === 'ellipse' ? 'circle-dashed' : 'brush', 16)}</span><span class="nm">${regionName(r, i)}</span><button type="button" data-del="${i}" aria-label="${regionName(r, i)} 지우기">${icon('trash-2', 15)}</button></div>`).join('')}</div>
  <p class="hint" style="margin-top:8px">${m.shape === 'brush' ? '사진 위를 칠해서 가릴 곳을 더해요.' : '사진 위를 끌어서 가릴 곳을 더 골라요.'} 고른 곳을 누르고 ⌫ 를 누르면 지워져요.</p>
</section>`;
  },
};

// 슬라이더: 움직이는 동안은 미리 보기만, 손을 떼면 되돌리기 기록에 남겨요. 값 칸을 두 번 누르면 처음 값으로.
function bindSlider(root, id, fmt, set, reset) {
  const s = $('#' + id, root);
  if (!s) return;
  const v = s.closest('.row').querySelector('.v');
  s.oninput = () => { set(+s.value); v.textContent = fmt(+s.value); v.classList.toggle('on', +s.value !== 0 && v.dataset.chip !== '0'); ED.redraw(); };
  s.onchange = () => { ED.commit(); ED.renderPanel(); };
  if (reset) v.ondblclick = () => { reset(); ED.commit(); ED.renderPanel(); ED.redraw(); };
}

const BIND = {
  crop(tp) {
    const d = ED.cropDraft;
    $$('[data-ratio]', tp).forEach((b) => (b.onclick = () => {
      d.ratio = b.dataset.ratio;
      const o = PL.orientedSize(ED.prev.width, ED.prev.height, d);
      d.rect = PL.fitRect(d.ratio, o.w, o.h);
      ED.renderPanel(); ED.redraw();
    }));
    $('#tp-swap', tp).onclick = () => {
      const r = d.ratio;
      if (r.includes(':') && r !== '1:1') { const [a, b] = r.split(':'); const sw = `${b}:${a}`; d.ratio = PL.RATIOS.some((x) => x[0] === sw) ? sw : r; }
      const o = PL.orientedSize(ED.prev.width, ED.prev.height, d);
      d.rect = PL.fitRect(d.ratio, o.w, o.h);
      ED.renderPanel(); ED.redraw();
    };
    $$('[data-op]', tp).forEach((b) => (b.onclick = () => {
      const op = b.dataset.op;
      if (op === 'cw') d.rot = (d.rot + 1) % 4;
      if (op === 'ccw') d.rot = (d.rot + 3) % 4;
      if (op === 'fh') d.flipH = !d.flipH;
      if (op === 'fv') d.flipV = !d.flipV;
      if (op === 'cw' || op === 'ccw') { const o = PL.orientedSize(ED.prev.width, ED.prev.height, d); d.rect = PL.fitRect(d.ratio, o.w, o.h); }
      ED.fit(); ED.renderPanel(); ED.redraw();
    }));
    const s = $('#tp-angle', tp);
    s.oninput = () => { d.angle = +s.value; s.closest('.row').querySelector('.v').textContent = degText(d.angle); ED.redraw(); };
    s.onchange = () => ED.renderPanel();
    s.closest('.row').querySelector('.v').ondblclick = () => { d.angle = 0; ED.renderPanel(); ED.redraw(); };
    $('#tp-cancel', tp).onclick = ED.cropCancel;
    $('#tp-apply', tp).onclick = ED.cropApply;
  },
  resize(tp) {
    const r = ED.edit.resize, o = ED.geomFullSize();
    const setWH = (w, h, preset = '') => { r.w = Math.max(1, Math.round(w)); r.h = Math.max(1, Math.round(h)); r.preset = preset; ED.commit(); ED.renderPanel(); ED.redraw(); };
    $$('[data-unit]', tp).forEach((b) => (b.onclick = () => { r.unit = b.dataset.unit; ED.commit(); ED.renderPanel(); }));
    const w = $('#tp-w', tp), h = $('#tp-h', tp);
    if (w) {
      w.onchange = () => { const v = +w.value || 1; setWH(v, r.lock ? v * o.h / o.w : r.h); };
      h.onchange = () => { const v = +h.value || 1; setWH(r.lock ? v * o.w / o.h : r.w, v); };
      $('#tp-lock', tp).onclick = () => { r.lock = !r.lock; ED.commit(); ED.renderPanel(); };
    }
    const p = $('#tp-pct', tp);
    if (p) bindSlider(tp, 'tp-pct', (v) => v + '%', (v) => { r.pct = v; r.w = Math.round(o.w * v / 100); r.h = Math.round(o.h * v / 100); r.preset = ''; }, () => { r.pct = 100; r.w = o.w; r.h = o.h; });
    $$('[data-preset]', tp).forEach((b) => (b.onclick = () => {
      const v = b.dataset.preset, long = Math.max(o.w, o.h);
      if (v === 'orig') setWH(o.w, o.h, v);
      else if (v === 'half') setWH(o.w / 2, o.h / 2, v);
      else { const s = +v / long; setWH(o.w * s, o.h * s, v); }
    }));
    $('#tp-noup', tp).onchange = (e) => { r.noUpscale = e.target.checked; ED.commit(); ED.renderPanel(); };
  },
  color(tp) {
    const c = ED.edit.color;
    $('#tp-auto', tp).onclick = () => { c.auto = !c.auto; if (c.auto) { ED.cache.autoKey = null; ED.ensureAuto(); } ED.commit(); ED.renderPanel(); ED.redraw(); };
    $('#tp-reset', tp).onclick = () => { c.auto = false; c.strength = 100; for (const k in c.delta) c.delta[k] = 0; ED.commit(); ED.renderPanel(); ED.redraw(); };
    if (c.auto) bindSlider(tp, 'tp-strength', (v) => v + '%', (v) => { c.strength = v; }, () => { c.strength = 100; });
    for (const [k] of PL.COLOR_KEYS) {
      bindSlider(tp, 'tp-c-' + k, (v) => sign(v).replace('+0', '0'),
        (v) => { c.delta[k] = v - PL.autoPart(c, ED.auto, k); },
        () => { c.delta[k] = -PL.autoPart(c, ED.auto, k); });
    }
  },
  filter(tp) {
    const f = ED.edit.filter;
    $$('[data-filter]', tp).forEach((b) => (b.onclick = () => { f.name = b.dataset.filter; ED.commit(); ED.renderPanel(); ED.redraw(); }));
    bindSlider(tp, 'tp-fs', (v) => v + '%', (v) => { f.strength = v; }, () => { f.strength = 70; });
    // 필터 미리 보기 썸네일 (지금 사진으로)
    const g = ED.geomPrev();
    if (!ED.cache.thumbs) {
      const base = PL.downscale(g, 220);
      const t = PL.canvas(150, 100), tx = t.getContext('2d');
      const sc = Math.max(150 / base.width, 100 / base.height);
      tx.drawImage(base, (150 - base.width * sc) / 2, (100 - base.height * sc) / 2, base.width * sc, base.height * sc);
      ED.cache.thumbs = {};
      for (const [v] of PL.FILTERS) { const c = PL.canvas(150, 100); c.getContext('2d').drawImage(t, 0, 0); PL.applyFilter(c, v, 100); ED.cache.thumbs[v] = c; }
    }
    $$('canvas[data-fth]', tp).forEach((c) => c.getContext('2d').drawImage(ED.cache.thumbs[c.dataset.fth], 0, 0));
  },
  mosaic(tp) {
    const m = ED.edit.mosaic;
    $$('[data-shape]', tp).forEach((b) => (b.onclick = () => { m.shape = b.dataset.shape; ED.commit(); ED.renderPanel(); }));
    $$('[data-style]', tp).forEach((b) => (b.onclick = () => { m.style = b.dataset.style; ED.commit(); ED.renderPanel(); ED.redraw(); }));
    bindSlider(tp, 'tp-cell', (v) => v + ' px', (v) => { m.cell = v; }, () => { m.cell = 10; });
    const vb = $('#tp-brush', tp);
    if (vb) bindSlider(tp, 'tp-brush', (v) => v + ' px', (v) => { m.brush = v; }, () => { m.brush = 40; });
    $$('[data-i]', tp).forEach((el) => (el.onclick = (e) => {
      if (e.target.closest('[data-del]')) return;
      ED.sel = +el.dataset.i; ED.renderPanel(); ED.redraw();
    }));
    $$('[data-del]', tp).forEach((b) => (b.onclick = () => ED.deleteRegion(+b.dataset.del)));
  },
};

ED.deleteRegion = (i) => {
  const regs = ED.edit.mosaic.regions;
  if (i < 0 || i >= regs.length) return;
  regs.splice(i, 1);
  ED.sel = -1;
  ED.commit();
  ED.renderPanel();
  ED.redraw();
};

// ---------------------------------------------------------------- 단축키 (편집 화면)

ED.onKey = (e) => {
  if (S.screen !== 'edit' || !ED.item) return false;
  const cmd = PR.cmdKey(e);
  if (cmd && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? ED.doRedo() : ED.doUndo(); return true; }
  if (cmd && e.key.toLowerCase() === 's') { e.preventDefault(); $('#savePop') ? doSave() : openSavePop(); return true; }
  if (PR.typingTarget(e)) return false;
  if (e.key === ' ' && !e.repeat && !cmd) { e.preventDefault(); ED.hold = true; ED.redraw(); return true; }
  if (e.key === 'Escape') {
    if ($('#savePop')) { closeSavePop(); return true; }
    if (ED.tool === 'crop') { ED.cropCancel(); return true; }
    if (ED.sel >= 0) { ED.sel = -1; ED.renderPanel(); ED.redraw(); return true; }
    if (ED.tool) { ED.setTool(null); return true; }
    return false;
  }
  if (e.key === 'Enter' && ED.tool === 'crop') { e.preventDefault(); ED.cropApply(); return true; }
  if ((e.key === 'Backspace' || e.key === 'Delete') && ED.tool === 'mosaic' && ED.sel >= 0) { e.preventDefault(); ED.deleteRegion(ED.sel); return true; }
  if (e.key === 'x' && ED.tool === 'crop') { const b = $('#tp-swap'); b && b.click(); return true; }
  return false;
};
document.addEventListener('keyup', (e) => { if (e.key === ' ' && ED.hold) { ED.hold = false; ED.redraw(); } });
window.addEventListener('blur', () => { if (ED.hold) { ED.hold = false; ED.redraw(); } });

// ---------------------------------------------------------------- 저장하기

const FORMATS = () => {
  const list = [['jpg', 'JPG'], ['png', 'PNG']];
  if (S.settings.heicOut) list.push(['heic', 'HEIC']);
  if (PL.canEncode('image/webp')) list.push(['webp', 'WEBP']);
  return list;
};
const normExt = (x) => (x === 'jpeg' ? 'jpg' : x === 'heif' ? 'heic' : x);
let SP = null;

function defaultFormat() {
  const list = FORMATS().map((f) => f[0]);
  const want = S.settings.saveFormat === 'original' ? normExt(ED.item.ext) : S.settings.saveFormat;
  return list.includes(want) ? want : 'jpg';
}

function openSavePop() {
  if (!ED.img || $('#savePop')) return;
  if (ED.tool === 'crop') ED.cropApply();
  const fmt = defaultFormat();
  const canOver = !ED.item.uploaded && FORMATS().some((f) => f[0] === normExt(ED.item.ext));
  SP = { fmt, q: fmt === 'png' ? 100 : 85, mode: !S.settings.keepOriginal && canOver && normExt(ED.item.ext) === fmt ? 'overwrite' : 'new' };
  const scrim = document.createElement('div');
  scrim.className = 'scrim'; scrim.id = 'saveScrim';
  scrim.onmousedown = closeSavePop;
  document.body.appendChild(scrim);
  const pop = document.createElement('section');
  pop.id = 'savePop'; pop.className = 'glass'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', '저장하기');
  document.body.appendChild(pop);
  renderSavePop();
}

function closeSavePop() {
  const p = $('#savePop'); p && p.remove();
  const s = $('#saveScrim'); s && s.remove();
  SP = null;
}

function renderSavePop() {
  const pop = $('#savePop');
  if (!pop || !SP) return;
  const it = ED.item;
  const sameFmt = normExt(it.ext) === SP.fmt;
  const canOver = !it.uploaded && sameFmt;
  if (!canOver && SP.mode === 'overwrite') SP.mode = 'new';
  const o = ED.geomFullSize();
  const fs = PL.finalSize(ED.edit, o.w, o.h);
  const bpp = SP.fmt === 'png' ? 1.6 : SP.fmt === 'heic' ? 0.12 : SP.fmt === 'webp' ? 0.16 : 0.07 + 0.003 * SP.q;
  const newName = `${it.base}_수정.${SP.fmt}`;
  pop.innerHTML = `
<h2 style="font-size:20px">저장하기</h2>
<div style="display:flex;flex-direction:column;gap:8px"><span class="hint">형식</span>
  <div class="seg" role="radiogroup" aria-label="저장 형식">${segBtns(FORMATS(), SP.fmt, 'fmt')}</div></div>
${SP.fmt === 'png' ? '<span class="hint">PNG 는 화질이 떨어지지 않는 대신 파일이 커요</span>' : `<label class="row"><span class="lb s">품질</span><input type="range" id="sp-q" min="40" max="100" value="${SP.q}"><span class="v r">${SP.q}</span></label>`}
<div style="display:flex;flex-direction:column;gap:8px">
  <label class="opt${SP.mode === 'new' ? ' on' : ''}"><input type="radio" name="sp-mode" value="new" ${SP.mode === 'new' ? 'checked' : ''}><span class="tx"><span>새 파일로 저장</span><small>${PR.esc(newName)} · 원본은 그대로 남아요</small></span></label>
  <label class="opt${SP.mode === 'overwrite' ? ' on' : ''}${canOver ? '' : ' dis'}"><input type="radio" name="sp-mode" value="overwrite" ${SP.mode === 'overwrite' ? 'checked' : ''} ${canOver ? '' : 'disabled'}><span class="tx"><span>원본에 덮어쓰기</span><small>${canOver ? '되돌릴 수 없어요' : it.uploaded ? '끌어다 놓은 사진은 원본 자리를 몰라요' : `원본(${it.ext.toUpperCase()})과 형식이 같을 때만`}</small></span></label>
</div>
<div class="row" style="justify-content:space-between;font-size:12px;color:var(--text2)"><span>${fs.w} × ${fs.h} px</span><span>약 ${PR.fmtSize(Math.round(fs.w * fs.h * bpp))}</span></div>
<p class="hint" style="margin-top:-8px">사진 정보(찍은 날짜 · 위치)는 함께 저장되지 않아요</p>
<div class="two"><button type="button" class="pill big line" id="sp-cancel">취소</button><button type="button" class="pill big primary" id="sp-go">저장 (${PR.L.cmd}S)</button></div>`;
  $$('[data-fmt]', pop).forEach((b) => (b.onclick = () => { SP.fmt = b.dataset.fmt; if (SP.fmt === 'png') SP.q = 100; else if (SP.q === 100) SP.q = 85; renderSavePop(); }));
  const q = $('#sp-q', pop);
  if (q) q.oninput = () => { SP.q = +q.value; q.nextElementSibling.textContent = SP.q; };
  if (q) q.onchange = renderSavePop;
  $$('input[name=sp-mode]', pop).forEach((r) => (r.onchange = () => { SP.mode = r.value; renderSavePop(); }));
  $('#sp-cancel', pop).onclick = closeSavePop;
  $('#sp-go', pop).onclick = doSave;
}

async function doSave() {
  if (!SP || !ED.img) return;
  const opts = Object.assign({}, SP);
  closeSavePop();
  const b = PR.busy('저장하는 중…');
  try {
    await new Promise((r) => setTimeout(r, 30));
    ED.ensureAuto();
    const cv = PL.exportCanvas(ED.img, ED.edit, ED.auto);
    const type = opts.fmt === 'jpg' ? 'image/jpeg' : opts.fmt === 'webp' ? 'image/webp' : 'image/png';
    if (opts.fmt === 'jpg') { // JPG 는 투명한 곳을 흰색으로
      const x = cv.getContext('2d'); x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, cv.width, cv.height);
    }
    const blob = await PL.toBlob(cv, type, opts.q / 100);
    const thumb = PL.thumbURL(cv, 160);
    cv.width = cv.height = 0;
    const fd = new FormData();
    fd.append('meta', JSON.stringify({ id: ED.item.id, format: opts.fmt, quality: opts.q, mode: opts.mode, summary: ED.recentSummary(), thumb }));
    fd.append('file', blob, 'image.' + (opts.fmt === 'heic' ? 'png' : opts.fmt));
    const r = await PR.api('/api/save', fd);
    ED.saved = JSON.stringify(ED.edit);
    PR.toast(opts.mode === 'overwrite' ? `원본에 덮어썼어요 · ${r.name}` : `저장했어요 · ${r.name}`, {
      sub: (r.moved ? '원본 폴더에 저장할 수 없어서 다운로드 폴더에 저장했어요 · ' : `${r.dir} 폴더 · `) + PR.fmtSize(r.size),
      action: { label: PR.L.finder, run: () => PR.reveal(r.path) }, ms: 9000,
    });
    PR.loadRecent && PR.loadRecent();
  } catch (e) {
    PR.toastErr(e);
  } finally {
    b.done();
  }
}

Object.assign(ED, { openSavePop, closeSavePop, doSave });
