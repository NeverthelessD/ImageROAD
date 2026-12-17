// ImageROAD 여러 장 한꺼번에 — 인화지 격자 · '모든 사진에 할 일' 목록 · 차례로 바꾸기
// made by. Nevertheless_D
'use strict';

const BT = (window.BT = {
  ids: [], off: new Set(), st: {}, running: false, stop: false, done: null,
  recipe: {
    order: ['resize', 'color', 'filter'],
    resize: { on: true, long: 1600 },
    color: { on: true, strength: 100 },
    filter: { on: false, name: 'film', strength: 40 },
  },
  save: { fmt: 'original', q: 85, suffix: '_small', dest: 'beside', dir: '' },
});

const LONGS = [[1080, '긴 쪽 1080 px'], [1600, '긴 쪽 1600 px'], [1920, '긴 쪽 1920 px'], [2560, '긴 쪽 2560 px'], [0.5, '절반 크기']];

BT.open = (items) => {
  for (const it of items || []) if (!BT.ids.includes(it.id)) BT.ids.push(it.id);
  if (!BT.running) BT.done = null;
  PR.show('batch');
  BT.layout();
};

BT.add = async () => {
  const items = await PR.pickFiles(true);
  if (items.length) BT.open(items);
};

BT.setTitle = () => {
  const n = BT.ids.length, m = BT.ids.filter((id) => !BT.off.has(id)).length;
  $('#title').innerHTML = `<span class="nm">여러 장 한꺼번에</span><span class="mt">${n}장 중 ${m}장 고름</span>`;
};

BT.layout = () => {
  const sc = $('#batch');
  sc.innerHTML = `
<main>
  <div class="row" style="justify-content:space-between;margin-bottom:20px">
    <label class="row" style="gap:8px"><input type="checkbox" id="bt-all">모두 고르기</label>
    <button type="button" class="pill line" id="bt-add">${icon('plus', 16)}사진 더하기</button>
  </div>
  <ul id="grid"></ul>
</main>
<aside class="panel" aria-label="모든 사진에 할 일">
  <div class="scroll" id="bt-panel"></div>
  <div class="runbox" id="bt-run"></div>
</aside>`;
  $('#bt-add').onclick = BT.add;
  $('#bt-all').onchange = (e) => { if (e.target.checked) BT.off.clear(); else BT.ids.forEach((id) => BT.off.add(id)); BT.renderGrid(); BT.renderRun(); };
  BT.renderGrid();
  BT.renderPanel();
  BT.renderRun();
};

const stText = (id) => {
  const s = BT.st[id];
  const it = S.files[id];
  if (BT.off.has(id)) return ['고르지 않음', ''];
  if (!s) return [it && it.w ? `${it.w} × ${it.h}` : it ? `${it.ext.toUpperCase()} · ${PR.fmtSize(it.size)}` : '', ''];
  if (s.state === 'wait') return ['기다리는 중', ''];
  if (s.state === 'run') return ['바꾸는 중…', ''];
  if (s.state === 'ok') return [`끝 · ${s.w} × ${s.h}`, 'ok'];
  if (s.state === 'err') return [s.error + ' · 건너뜀', 'err'];
  return ['', ''];
};

BT.renderGrid = () => {
  BT.setTitle();
  const g = $('#grid');
  if (!g) return;
  if (!BT.ids.length) {
    g.innerHTML = `<li style="grid-column:1/-1;color:var(--text2)">아직 사진이 없어요. ‘사진 더하기’를 누르거나 사진을 여기로 끌어다 놓으세요.</li>`;
    return;
  }
  g.innerHTML = BT.ids.map((id) => {
    const it = S.files[id];
    if (!it) return '';
    const s = BT.st[id] || {};
    const [t, cls] = stText(id);
    const pic = s.state === 'err'
      ? `<div class="ph">${icon('triangle-alert', 24)}</div>`
      : `<img src="${PR.fileURL(id)}" alt="" loading="lazy" draggable="false" data-id="${id}">`;
    return `<li class="${BT.off.has(id) ? 'off' : ''}" data-id="${id}">
  <div class="pr" title="눌러서 이 사진만 고치기">${pic}${s.state === 'ok' ? `<span class="done">${icon('check', 14)}</span>` : ''}${s.state === 'run' ? `<span class="prog"><i style="width:${s.p || 30}%"></i></span>` : ''}</div>
  <label><input type="checkbox" ${BT.off.has(id) ? '' : 'checked'} ${BT.running ? 'disabled' : ''}><span class="tx"><b title="${PR.esc(it.name)}">${PR.esc(it.name)}</b><span class="st ${cls}">${PR.esc(t)}</span></span></label>
</li>`;
  }).join('');
  $$('#grid li[data-id]').forEach((li) => {
    const id = li.dataset.id;
    $('input', li).onchange = (e) => { e.target.checked ? BT.off.delete(id) : BT.off.add(id); BT.renderGrid(); BT.renderRun(); };
    $('.pr', li).onclick = () => { if (!BT.running && S.files[id]) ED.open(S.files[id], 'batch'); };
    const img = $('img', li);
    if (img) {
      img.onload = () => { const it = S.files[id]; if (it && !it.w) { it.w = img.naturalWidth; it.h = img.naturalHeight; const st = $('.st', li); if (st && !BT.st[id] && !BT.off.has(id)) st.textContent = `${it.w} × ${it.h}`; } };
      img.onerror = () => { BT.st[id] = { state: 'err', error: '사진을 열 수 없어요' }; BT.renderGrid(); };
    }
  });
  const all = $('#bt-all');
  if (all) { all.checked = BT.off.size === 0; all.disabled = BT.running; }
};

const STEP_LABEL = { resize: '크기', color: '밝기 · 색', filter: '필터' };
const recipeSummary = (k) => {
  const r = BT.recipe[k];
  if (k === 'resize') return LONGS.find((l) => l[0] === r.long)[1];
  if (k === 'color') return r.strength === 100 ? '자동 보정' : `자동 보정 ${r.strength}%`;
  if (k === 'filter') return `${PL.FILTERS.find((f) => f[0] === r.name)[1]} ${r.strength}%`;
  return '';
};

BT.formats = () => {
  const list = [['original', '원래대로'], ['jpg', 'JPG'], ['png', 'PNG']];
  if (S.settings.heicOut) list.push(['heic', 'HEIC']);
  if (PL.canEncode('image/webp')) list.push(['webp', 'WEBP']);
  return list;
};

BT.renderPanel = () => {
  const p = $('#bt-panel');
  if (!p) return;
  const R = BT.recipe, sv = BT.save;
  const dis = BT.running ? 'disabled' : '';
  p.innerHTML = `
<section class="sec" style="gap:4px">
  <div class="sec-h"><h1>모든 사진에 할 일</h1><span class="hint">위에서부터 차례로</span></div>
  <ol id="history" style="margin-top:4px">
    ${R.order.map((k) => `<li data-k="${k}" class="${R[k].on ? '' : 'off'}" style="flex-wrap:wrap"><input type="checkbox" ${R[k].on ? 'checked' : ''} ${dis} aria-label="${STEP_LABEL[k]} 하기"><span class="nm">${STEP_LABEL[k]}</span><span class="sm">${PR.esc(recipeSummary(k))}</span></li>`).join('')}
  </ol>
  <div id="bt-opts" class="sec" style="gap:10px;margin-top:12px">
    ${R.resize.on ? `<label class="row"><span class="lb">크기</span><select class="sel-inline" id="bt-long" style="flex:1" ${dis}>${LONGS.map(([v, lb]) => `<option value="${v}" ${v === R.resize.long ? 'selected' : ''}>${lb}</option>`).join('')}</select></label>` : ''}
    ${R.color.on ? `<label class="row"><span class="lb">자동 세기</span><input type="range" id="bt-cs" min="0" max="100" value="${R.color.strength}" ${dis}><span class="v">${R.color.strength}%</span></label>` : ''}
    ${R.filter.on ? `<label class="row"><span class="lb">필터</span><select class="sel-inline" id="bt-fn" style="flex:1" ${dis}>${PL.FILTERS.filter((f) => f[0] !== 'none').map(([v, lb]) => `<option value="${v}" ${v === R.filter.name ? 'selected' : ''}>${lb}</option>`).join('')}</select></label>
    <label class="row"><span class="lb">필터 강도</span><input type="range" id="bt-fs" min="0" max="100" value="${R.filter.strength}" ${dis}><span class="v">${R.filter.strength}%</span></label>` : ''}
  </div>
</section>
<section class="sec" style="gap:10px">
  <h2 style="font-size:17px">저장</h2>
  <label class="row"><span class="lb">형식</span><select class="sel-inline" id="bt-fmt" style="flex:1" ${dis}>${BT.formats().map(([v, lb]) => `<option value="${v}" ${v === sv.fmt ? 'selected' : ''}>${lb}</option>`).join('')}</select></label>
  ${sv.fmt !== 'png' ? `<label class="row"><span class="lb">품질</span><input type="range" id="bt-q" min="40" max="100" value="${sv.q}" ${dis}><span class="v">${sv.q}</span></label>` : ''}
  <label class="row"><span class="lb">새 이름</span><span style="flex:1;display:flex;align-items:center;gap:6px;min-width:0"><span class="hint" style="flex-shrink:0">원래 이름 +</span><input class="txt" id="bt-suffix" value="${PR.esc(sv.suffix)}" maxlength="40" style="text-align:left;height:32px" ${dis}></span></label>
  <div style="display:flex;flex-direction:column;gap:4px">
    <span class="hint">저장할 곳</span>
    <label class="opt${sv.dest === 'beside' ? ' on' : ''}"><input type="radio" name="bt-dest" value="beside" ${sv.dest === 'beside' ? 'checked' : ''} ${dis}><span class="tx"><span>원래 폴더 안 ‘ImageROAD 결과’</span><small>사진마다 원래 있던 폴더에 만들어요</small></span></label>
    <label class="opt${sv.dest === 'ask' ? ' on' : ''}"><input type="radio" name="bt-dest" value="ask" ${sv.dest === 'ask' ? 'checked' : ''} ${dis}><span class="tx"><span>${sv.dest === 'ask' && sv.dir ? '고른 폴더 안 ‘ImageROAD 결과’' : '다른 폴더 고르기…'}</span><small>${sv.dest === 'ask' && sv.dir ? PR.esc(sv.dir) : '한 폴더에 모두 모아요'}</small></span></label>
  </div>
  <span class="hint">원본 사진은 건드리지 않아요</span>
</section>`;
  $$('#bt-panel li[data-k] input').forEach((c) => (c.onchange = () => { R[c.closest('li').dataset.k].on = c.checked; BT.renderPanel(); BT.renderRun(); }));
  const on = (id, ev, fn) => { const el = $('#' + id); if (el) el[ev] = fn; };
  on('bt-long', 'onchange', (e) => { R.resize.long = +e.target.value; BT.renderPanel(); });
  on('bt-cs', 'oninput', (e) => { R.color.strength = +e.target.value; e.target.nextElementSibling.textContent = R.color.strength + '%'; });
  on('bt-cs', 'onchange', () => BT.renderPanel());
  on('bt-fn', 'onchange', (e) => { R.filter.name = e.target.value; BT.renderPanel(); });
  on('bt-fs', 'oninput', (e) => { R.filter.strength = +e.target.value; e.target.nextElementSibling.textContent = R.filter.strength + '%'; });
  on('bt-fs', 'onchange', () => BT.renderPanel());
  on('bt-fmt', 'onchange', (e) => { sv.fmt = e.target.value; BT.renderPanel(); });
  on('bt-q', 'oninput', (e) => { sv.q = +e.target.value; e.target.nextElementSibling.textContent = sv.q; });
  on('bt-suffix', 'oninput', (e) => { sv.suffix = e.target.value; });
  $$('input[name=bt-dest]').forEach((r) => (r.onchange = async () => {
    if (r.value === 'ask') {
      const d = await PR.chooseFolder(sv.dir);
      if (d) { sv.dest = 'ask'; sv.dir = d; } else sv.dest = sv.dir ? 'ask' : 'beside';
    } else sv.dest = 'beside';
    BT.renderPanel();
  }));
};

BT.renderRun = () => {
  const box = $('#bt-run');
  if (!box) return;
  const sel = BT.ids.filter((id) => !BT.off.has(id));
  const anyStep = BT.recipe.order.some((k) => BT.recipe[k].on) || BT.save.fmt !== 'original';
  if (BT.running) {
    const done = sel.filter((id) => BT.st[id] && (BT.st[id].state === 'ok' || BT.st[id].state === 'err')).length;
    const left = BT.eta ? Math.max(1, Math.round(BT.eta * (sel.length - done))) : 0;
    box.innerHTML = `<div class="row" style="justify-content:space-between;font-size:13px"><span>${Math.min(done + 1, sel.length)} / ${sel.length} 바꾸는 중</span><span class="hint">${left ? `약 ${left}초 남음` : ''}</span></div>
<progress value="${done}" max="${sel.length}">${done} / ${sel.length}</progress>
<button type="button" class="pill big line" id="bt-stop" ${BT.stop ? 'disabled' : ''}>${BT.stop ? '멈추는 중…' : '멈추기'}</button>`;
    $('#bt-stop').onclick = () => { BT.stop = true; BT.renderRun(); };
  } else if (BT.done) {
    const d = BT.done;
    box.innerHTML = `<div class="row" style="justify-content:space-between;font-size:13px"><span>${d.stopped ? '멈췄어요' : '다 했어요'} · ${d.ok}장 저장${d.err ? ` · ${d.err}장 건너뜀` : ''}</span></div>
<div class="two"><button type="button" class="pill big line" id="bt-again">다시 하기</button><button type="button" class="pill big primary" id="bt-reveal" ${d.path ? '' : 'disabled'}>${PR.L.finder}</button></div>`;
    $('#bt-again').onclick = () => { BT.done = null; BT.st = {}; BT.renderGrid(); BT.renderRun(); };
    $('#bt-reveal').onclick = () => d.path && PR.reveal(d.path);
  } else {
    box.innerHTML = `<button type="button" class="pill big primary" id="bt-go" ${sel.length && anyStep ? '' : 'disabled'}>${sel.length ? `${sel.length}장 바꾸기` : '사진을 골라 주세요'}</button>`;
    $('#bt-go').onclick = BT.run;
  }
  box.insertAdjacentHTML('beforeend', '<span class="made" style="margin-top:4px">made by. Nevertheless_D</span>');
};

const normX = (x) => (x === 'jpeg' ? 'jpg' : x === 'heif' ? 'heic' : x);

BT.run = async () => {
  const sel = BT.ids.filter((id) => !BT.off.has(id) && S.files[id]);
  if (!sel.length || BT.running) return;
  const R = BT.recipe, sv = BT.save;
  BT.running = true; BT.stop = false; BT.done = null; BT.eta = 0;
  for (const id of sel) BT.st[id] = { state: 'wait' };
  BT.renderGrid(); BT.renderPanel(); BT.renderRun();
  const fmts = BT.formats().map((f) => f[0]);
  let ok = 0, err = 0, firstPath = '', resultDir = '', thumb = '';
  const t0 = Date.now();
  for (const id of sel) {
    if (BT.stop) break;
    const it = S.files[id];
    BT.st[id] = { state: 'run', p: 30 };
    BT.renderGrid(); BT.renderRun();
    try {
      const img = await PL.loadImage(PR.fileURL(id));
      BT.st[id].p = 60; BT.renderGrid();
      const e = PL.newEdit();
      const w0 = img.naturalWidth, h0 = img.naturalHeight;
      if (R.resize.on) {
        const s = R.resize.long < 1 ? R.resize.long : Math.min(1, R.resize.long / Math.max(w0, h0));
        Object.assign(e.resize, { w: Math.round(w0 * s), h: Math.round(h0 * s), preset: 'batch', noUpscale: true });
        e.order.push('resize');
      }
      let auto = null;
      if (R.color.on) { e.color.auto = true; e.color.strength = R.color.strength; e.order.push('color'); auto = PL.autoValues(PL.downscale(img, 600)); }
      if (R.filter.on) { e.filter.name = R.filter.name; e.filter.strength = R.filter.strength; e.order.push('filter'); }
      await new Promise((r) => setTimeout(r, 10));
      const cv = PL.exportCanvas(img, e, auto);
      let fmt = sv.fmt === 'original' ? normX(it.ext) : sv.fmt;
      if (!fmts.includes(fmt) || fmt === 'original') fmt = 'jpg';
      const type = fmt === 'jpg' ? 'image/jpeg' : fmt === 'webp' ? 'image/webp' : 'image/png';
      if (fmt === 'jpg') { const x = cv.getContext('2d'); x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, cv.width, cv.height); }
      const blob = await PL.toBlob(cv, type, (fmt === 'png' ? 100 : sv.q) / 100);
      if (!thumb) thumb = PL.thumbURL(cv, 160);
      const W = cv.width, H = cv.height;
      cv.width = cv.height = 0;
      const fd = new FormData();
      fd.append('meta', JSON.stringify({ id, format: fmt, quality: sv.q, mode: 'new', suffix: sv.suffix, folder: sv.dest, dir: sv.dir, result: true, noRecent: true }));
      fd.append('file', blob, 'image.' + (fmt === 'heic' ? 'png' : fmt));
      const r = await PR.api('/api/save', fd);
      if (!firstPath) { firstPath = r.path; resultDir = r.dirPath; }
      BT.st[id] = { state: 'ok', w: W, h: H, path: r.path };
      ok++;
    } catch (ex) {
      BT.st[id] = { state: 'err', error: (ex && ex.message || '바꾸지 못했어요').replace(/\.$/, '') };
      err++;
    }
    BT.eta = (Date.now() - t0) / 1000 / (ok + err);
    BT.renderGrid(); BT.renderRun();
  }
  const stopped = BT.stop;
  for (const id of sel) if (BT.st[id] && BT.st[id].state === 'wait') delete BT.st[id];
  BT.running = false; BT.stop = false;
  BT.done = { ok, err, stopped, path: firstPath };
  BT.renderGrid(); BT.renderPanel(); BT.renderRun();
  if (resultDir) {
    const summary = R.order.filter((k) => R[k].on).map(recipeSummary).join(' · ');
    PR.api('/api/batch/done', { dir: resultDir, count: ok, summary, thumb }).then(() => PR.loadRecent && PR.loadRecent()).catch(() => {});
  }
  if (ok) PR.toast(`${ok}장을 바꿨어요`, { sub: `‘ImageROAD 결과’ 폴더${err ? ` · ${err}장은 건너뛰었어요` : ''}`, action: firstPath ? { label: PR.L.finder, run: () => PR.reveal(firstPath) } : null, ms: 9000 });
  else if (err) PR.toast('바꾼 사진이 없어요', { error: true, sub: '사진을 열 수 없었어요. 파일을 확인해 주세요' });
};

BT.onKey = (e) => {
  if (S.screen !== 'batch') return false;
  if (PR.cmdKey(e) && e.key.toLowerCase() === 'a' && !PR.typingTarget(e)) { e.preventDefault(); BT.off.clear(); BT.renderGrid(); BT.renderRun(); return true; }
  return false;
};
