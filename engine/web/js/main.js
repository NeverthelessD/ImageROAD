// ImageROAD 화면 — 처음 화면 · 화면 오가기 · 설정 · 업데이트 · 단축키
// made by. Nevertheless_D
'use strict';

// ---------------------------------------------------------------- 화면 오가기

PR.show = (name) => {
  if (S.screen === 'edit' && name !== 'edit') ED.leave();
  S.screen = name;
  for (const id of ['home', 'edit', 'batch']) $('#' + id).hidden = id !== name;
  $('#top').classList.toggle('line', name !== 'home');
  document.documentElement.dataset.screen = name;
  if (name === 'home') { $('#title').innerHTML = ''; renderHome(); }
  PR.syncToolbar();
};

// ⌫ · ⌘[ · '처음으로': 편집 → (여러 장에서 왔으면) 여러 장 → 처음 화면
PR.goBack = (force) => {
  if (S.screen === 'edit') {
    if (!force && ED.dirty() && !confirm('고친 내용을 저장하지 않았어요. 그래도 나갈까요?')) return;
    if (ED.from === 'batch' && BT.ids.length) { PR.show('batch'); BT.layout(); } else PR.show('home');
  } else if (S.screen === 'batch') {
    if (BT.running) { PR.toast('바꾸는 중이에요. 멈춘 뒤에 나갈 수 있어요', { icon: 'info' }); return; }
    PR.show('home');
  }
};

PR.onOpened = (items) => {
  if (!items.length) return;
  if (S.screen === 'batch') { BT.open(items); return; }
  if (S.screen === 'edit' && ED.dirty() && !confirm('고친 내용을 저장하지 않았어요. 새 사진을 열까요?')) return;
  if (items.length === 1) ED.open(items[0], 'home');
  else { BT.ids = []; BT.off.clear(); BT.st = {}; BT.open(items); }
};

PR.syncToolbar = () => {
  const ed = S.screen === 'edit';
  const canUndo = ed && (ED.undo.length > 0 || ED.tool === 'crop');
  const canRedo = ed && ED.redo.length > 0;
  const canSave = ed && !!ED.img;
  $('#backBtn').hidden = S.screen === 'home';
  $('#undoBtn').hidden = !ed; $('#redoBtn').hidden = !ed; $('#saveBtn').hidden = !ed;
  $('#undoBtn').disabled = !canUndo; $('#redoBtn').disabled = !canRedo; $('#saveBtn').disabled = !canSave;
  PR.tellShell({ type: 'toolbar', screen: S.screen, canUndo, canRedo, canSave, back: ED.from === 'batch' && ed ? '여러 장' : '처음으로' });
  $('#backBtn').innerHTML = `${icon('chevron-left', 16)}${ED.from === 'batch' && ed ? '여러 장' : '처음으로'}`;
};

// ---------------------------------------------------------------- 처음 화면

function renderHome() {
  const h = $('#home');
  h.innerHTML = `
<div class="left">
  <div class="brand"><h1>ImageROAD</h1><span class="muted">사진 한 장도, 여러 장도 가볍게 손봐요</span></div>
  <button type="button" id="drop" aria-label="사진 고르기">
    <span class="ic">${icon('image-plus', 28)}</span>
    <span class="big">사진을 여기에 놓으세요</span>
    <span class="muted">또는 눌러서 사진 고르기 (${PR.L.cmd}O) · 여러 장을 한 번에 놓아도 돼요</span>
    <span class="small muted" style="margin-top:8px">JPG · PNG · HEIC · WEBP · TIFF</span>
  </button>
</div>
<div class="right">
  <button type="button" class="card-link" id="toBatch">
    <span class="ic">${icon('images', 20)}</span>
    <span class="tx"><span style="font-size:15px">여러 장 한꺼번에 바꾸기</span><span class="small muted">크기 · 형식 · 필터를 모든 사진에 똑같이</span></span>
  </button>
  <section id="recent"><h2>최근에 손본 사진</h2><div id="recentList"></div></section>
  <div class="spacer"></div>
  <span class="made">made by. Nevertheless_D</span>
</div>`;
  $('#drop').onclick = async () => PR.onOpened(await PR.pickFiles(true));
  $('#toBatch').onclick = async () => {
    BT.ids = []; BT.off.clear(); BT.st = {}; BT.done = null;
    const items = await PR.pickFiles(true);
    if (items.length) BT.open(items);
  };
  renderRecent();
}

function renderRecent() {
  const box = $('#recentList');
  if (!box) return;
  if (!S.recent.length) {
    box.innerHTML = `<p class="small muted" style="padding:8px 0">아직 손본 사진이 없어요. 저장한 사진이 여기에 보여요.</p>`;
    return;
  }
  box.innerHTML = S.recent.slice(0, 6).map((r, i) => `
<button type="button" class="rec${r.exists ? '' : ' gone'}" data-i="${i}" title="${PR.esc(r.exists ? (r.folder ? '폴더의 사진을 다시 열어요' : '다시 열어서 고쳐요') : '파일이 없어졌어요')}">
  ${r.thumb ? `<img src="${r.thumb}" alt="">` : `<span class="ph">${icon(r.folder ? 'folder-open' : 'image', 18)}</span>`}
  <span class="tx"><b>${PR.esc(r.name)}</b><span class="small muted">${PR.whenText(r.time)}${r.summary ? ' · ' + PR.esc(r.summary) : r.folder ? ` · ${r.count}장` : ''}</span></span>
</button>`).join('');
  $$('.rec', box).forEach((b) => (b.onclick = async () => {
    const r = S.recent[+b.dataset.i];
    if (!r.exists) { PR.toast('파일이 없어졌어요', { error: true, sub: '옮기거나 지웠을 수 있어요' }); return; }
    try {
      const res = await PR.api('/api/recent/open', { path: r.path });
      for (const it of res.items || []) S.files[it.id] = it;
      if (r.folder) { BT.ids = []; BT.off.clear(); BT.st = {}; BT.open(res.items || []); } else if (res.items && res.items[0]) ED.open(res.items[0], 'home');
    } catch (e) { PR.toastErr(e); }
  }));
}

PR.loadRecent = async () => {
  try { S.recent = (await PR.api('/api/recent')).items || []; } catch (e) { S.recent = []; }
  renderRecent();
};

// ---------------------------------------------------------------- 화면 모양

const mq = matchMedia('(prefers-color-scheme: dark)');
function applyAppearance() {
  const a = S.settings.appearance || 'system';
  try { localStorage.setItem('appearance', a); } catch (e) { /* 괜찮아요 */ }
  document.documentElement.classList.toggle('dark', a === 'dark' || (a === 'system' && mq.matches));
  PR.tellShell({ type: 'appearance', value: a });
}
mq.addEventListener('change', applyAppearance);

async function setSetting(patch) {
  try { Object.assign(S.settings, await PR.api('/api/settings', patch)); } catch (e) { PR.toastErr(e); }
  applyAppearance();
}

// ---------------------------------------------------------------- 설정 · 업데이트

function updCard() {
  const u = S.update;
  if (!u) return '';
  const l = u.latest || {};
  if (u.status === 'available' || u.status === 'downloading' || u.status === 'installing' || u.status === 'ready') {
    const busy = u.status === 'downloading' || u.status === 'installing';
    const notes = (l.notes || []).slice(0, 3).join(' ');
    return `<section class="updcard">
  <div class="top"><span class="ic">${icon('download', 20)}</span><div style="flex:1;display:flex;flex-direction:column;gap:4px">
    <h1 style="font-size:17px;line-height:1.35">${u.status === 'ready' ? `새 버전 ${PR.esc(u.installed || l.version)} 이 준비됐어요` : `새 버전 ${PR.esc(l.version)} 이 나왔어요`}</h1>
    <span class="small muted" style="font-size:13px">${u.status === 'ready' ? '다시 시작하면 새 버전으로 열려요.' : busy ? (u.status === 'downloading' ? `받는 중… ${Math.round((u.progress || 0) * 100)}%` : '설치하는 중…') : PR.esc(notes || '더 좋아진 점이 들어 있어요.')}</span>
  </div></div>
  <div class="btns">${u.status === 'ready' ? `<button type="button" class="pill primary" id="upRestart">다시 시작</button>`
      : `<button type="button" class="pill" id="upLater" style="color:var(--text2)">나중에</button><button type="button" class="pill primary" id="upInstall" ${busy ? 'disabled' : ''}>지금 업데이트</button>`}</div>
</section>`;
  }
  return '';
}

function updLine() {
  const u = S.update;
  if (!u) return `지금 버전 ${PR.esc(S.settings.build || '')}`;
  const t = u.lastCheck ? `마지막 확인 ${PR.whenText(u.lastCheck)}` : '';
  const st = u.status === 'checking' ? '확인하는 중…' : u.status === 'uptodate' ? '최신 버전이에요' : u.status === 'error' ? '확인하지 못했어요 (인터넷 연결을 확인해 주세요)' : '';
  return `지금 버전 ${PR.esc(u.current)}${st ? ' · ' + st : t ? ' · ' + t : ''}`;
}

PR.openSettings = () => {
  if ($('#settings')) return;
  const ov = document.createElement('div');
  ov.id = 'settings';
  ov.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="설정"><div class="sh">설정<button type="button" class="tbtn icon" id="setClose" aria-label="닫기 (esc)">${icon('x', 16)}</button></div><div class="sb" id="setBody"></div></div>`;
  ov.addEventListener('mousedown', (e) => { if (e.target === ov) PR.closeSettings(); });
  document.body.appendChild(ov);
  $('#setClose').onclick = PR.closeSettings;
  renderSettings();
  PR.api('/api/update/check', {}).then((u) => { S.update = u; renderSettings(); }).catch(() => {});
};
PR.closeSettings = () => { const s = $('#settings'); s && s.remove(); };

function renderSettings() {
  const b = $('#setBody');
  if (!b) return;
  const s = S.settings;
  const fmts = [['original', '원래대로'], ['jpg', 'JPG'], ['png', 'PNG']].concat(s.heicOut ? [['heic', 'HEIC']] : []);
  const seg = (list, cur, key) => `<div class="seg" role="radiogroup">${list.map(([v, lb]) => `<button type="button" role="radio" data-set="${key}" data-v="${v}" aria-checked="${v === cur}">${lb}</button>`).join('')}</div>`;
  b.innerHTML = `
${updCard()}
<section class="sec"><h2 style="font-size:17px">화면</h2>
  <div class="lr"><span>모양</span>${seg([['system', PR.L.sysTheme], ['light', '밝게'], ['dark', '어둡게']], s.appearance, 'appearance')}</div>
</section>
<section class="sec"><h2 style="font-size:17px">저장</h2>
  <div class="lr"><span>기본 형식</span>${seg(fmts, s.saveFormat, 'saveFormat')}</div>
  <label class="lr"><span style="display:flex;flex-direction:column;line-height:1.4"><span>원본은 그대로 두고 새 파일로 저장</span><span class="small muted">끄면 저장할 때 ‘원본에 덮어쓰기’가 먼저 골라져요</span></span><input type="checkbox" class="switch" id="setKeep" ${s.keepOriginal ? 'checked' : ''}></label>
</section>
<section class="sec"><h2 style="font-size:17px">업데이트</h2>
  <label class="lr"><span style="display:flex;flex-direction:column;line-height:1.4"><span>새 버전 자동으로 받기</span><span class="small muted">${updLine()}</span></span><input type="checkbox" class="switch" id="setAuto" ${s.autoUpdate ? 'checked' : ''}></label>
  <div class="row" style="gap:8px"><button type="button" class="pill line" id="upCheck">업데이트 확인</button>${S.update && S.update.canRollback ? `<button type="button" class="pill" id="upRollback" style="color:var(--text2)">이전 버전(${PR.esc(S.update.backupVersion)})으로 되돌리기</button>` : ''}</div>
</section>
<section class="about"><span style="font-size:20px">ImageROAD</span><span class="small muted" style="flex:1">${PR.esc(s.build || '')} · made by. Nevertheless_D</span><button type="button" class="pill" id="setDiag" style="color:var(--text2)">진단 정보 보기</button></section>`;
  $$('[data-set]', b).forEach((x) => (x.onclick = async () => { await setSetting({ [x.dataset.set]: x.dataset.v }); renderSettings(); }));
  $('#setKeep').onchange = (e) => setSetting({ keepOriginal: e.target.checked });
  $('#setAuto').onchange = (e) => setSetting({ autoUpdate: e.target.checked });
  $('#upCheck').onclick = async () => { S.update = Object.assign({}, S.update, { status: 'checking' }); renderSettings(); try { S.update = await PR.api('/api/update/check', {}); } catch (e) { PR.toastErr(e); } renderSettings(); };
  const rb = $('#upRollback');
  if (rb) rb.onclick = async () => { if (!confirm('이전 버전으로 되돌릴까요? 앱이 다시 시작돼요.')) return; try { await PR.api('/api/update/rollback', {}); await PR.api('/api/update/restart', {}); } catch (e) { PR.toastErr(e); } };
  const ins = $('#upInstall');
  if (ins) ins.onclick = async () => { try { await PR.api('/api/update/install', {}); pollSoon(); } catch (e) { PR.toastErr(e); } };
  const later = $('#upLater');
  if (later) later.onclick = PR.closeSettings;
  const rs = $('#upRestart');
  if (rs) rs.onclick = restartNow;
  $('#setDiag').onclick = () => window.open('/diag', '_blank');
}

async function restartNow() {
  if (S.screen === 'edit' && ED.dirty() && !confirm('고친 내용을 저장하지 않았어요. 그래도 다시 시작할까요?')) return;
  try { await PR.api('/api/update/restart', {}); } catch (e) { PR.toastErr(e); }
}

let lastUpdStatus = '';
async function poll() {
  try {
    const r = await PR.api('/api/poll', undefined, { noRetry: true });
    S.update = r.update;
    if (r.update && r.update.status === 'ready' && lastUpdStatus !== 'ready') {
      PR.toast('새 버전이 준비됐어요', { icon: 'download', sub: '다시 시작하면 새 버전으로 열려요', action: { label: '다시 시작', run: restartNow }, ms: 20000 });
    }
    lastUpdStatus = r.update && r.update.status;
    if ($('#settings')) renderSettings();
  } catch (e) { /* 다음에 다시 */ }
}
let pollT = 0;
function pollSoon() { clearTimeout(pollT); pollT = setTimeout(async () => { await poll(); const st = S.update && S.update.status; if (st === 'downloading' || st === 'installing') pollSoon(); }, 1500); }
setInterval(poll, 60000);

// ---------------------------------------------------------------- 메뉴 · 도구 막대 · 단축키

PR.onMenu = async (action) => {
  switch (action) {
    case 'open': PR.onOpened(await PR.pickFiles(true)); break;
    case 'settings': PR.openSettings(); break;
    case 'home':
      if (S.screen === 'edit' && ED.dirty() && !confirm('고친 내용을 저장하지 않았어요. 그래도 나갈까요?')) break;
      if (S.screen === 'batch' && BT.running) { PR.toast('바꾸는 중이에요. 멈춘 뒤에 나갈 수 있어요', { icon: 'info' }); break; }
      PR.show('home');
      break;
    case 'back': PR.goBack(); break;
    case 'undo': case 'redo': {
      const a = document.activeElement;
      if (a && a.matches && a.matches('input:not([type=range]):not([type=checkbox]):not([type=radio]), textarea')) { document.execCommand(action); break; }
      if (S.screen === 'edit') action === 'undo' ? ED.doUndo() : ED.doRedo();
      break;
    }
    case 'save': if (S.screen === 'edit') ED.openSavePop(); break;
  }
};

$('#backBtn').onclick = () => PR.goBack();
$('#undoBtn').onclick = () => ED.doUndo();
$('#redoBtn').onclick = () => ED.doRedo();
$('#saveBtn').onclick = () => ED.openSavePop();
$('#settingsBtn').onclick = () => PR.openSettings();
$('#undoBtn').innerHTML = icon('undo-2'); $('#undoBtn').setAttribute('aria-label', `실행 취소 (${PR.L.cmd}Z)`); $('#undoBtn').title = `실행 취소 (${PR.L.cmd}Z)`;
$('#redoBtn').innerHTML = icon('redo-2'); $('#redoBtn').setAttribute('aria-label', '다시 실행'); $('#redoBtn').title = WIN ? '다시 실행 (Ctrl+Shift+Z)' : '다시 실행 (⇧⌘Z)';
$('#saveBtn').innerHTML = `${icon('download', 16)}저장하기`; $('#saveBtn').title = `저장하기 (${PR.L.cmd}S)`;
$('#settingsBtn').innerHTML = icon('settings'); $('#settingsBtn').title = `설정 (${PR.L.cmd},)`;
if (NATIVE) $('#settingsBtn').classList.add('webonly');

document.addEventListener('keydown', (e) => {
  if ($('#settings')) { if (e.key === 'Escape') { e.preventDefault(); PR.closeSettings(); } return; }
  if (ED.onKey(e) || BT.onKey(e)) return;
  const cmd = PR.cmdKey(e);
  if (cmd && e.key.toLowerCase() === 'o') { e.preventDefault(); PR.onMenu('open'); return; }
  if (cmd && e.key === ',') { e.preventDefault(); PR.openSettings(); return; }
  if (cmd && e.key === '[') { e.preventDefault(); PR.goBack(); return; }
  // ⌫ = 뒤로 가기 (글 칸 · 한글 조합 중 · 떠 있는 창이 있으면 하지 않아요)
  if (e.key === 'Backspace' && !cmd && !e.altKey && !PR.typingTarget(e) && !$('#savePop') && S.screen !== 'home') {
    e.preventDefault();
    PR.goBack();
  }
});

// ---------------------------------------------------------------- 시작

(async function boot() {
  try { Object.assign(S.settings, await PR.api('/api/settings')); } catch (e) { /* 기본값으로 */ }
  applyAppearance();
  PR.show('home');
  PR.loadRecent();
  poll();
  const sm = S.settings.ui && S.settings.ui.smoke;   // 맥 빌드 서버 시험: 화면을 파일과 함께 열어요
  if (sm && sm.paths) runSmoke(sm).catch((e) => PR.logClient('smoke: ' + e.message));
})();

async function runSmoke(sm) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  if (sm.settings && !sm.paths.length) { PR.openSettings(); return; }
  const items = await PR.openPaths(sm.paths);
  if (!items.length) return;
  if (sm.screen === 'batch') { BT.ids = []; BT.open(items); if (sm.run) { await wait(800); await BT.run(); PR.logClient('smoke ok: 여러 장 끝 ' + JSON.stringify(BT.done)); } return; }
  await ED.open(items[0], 'home');
  for (let i = 0; i < 40 && !ED.prev; i++) await wait(100);
  if (ED.prev) PR.logClient(`smoke ok: 편집 화면 준비 ${ED.item.w}x${ED.item.h}`);
  if (sm.tool) ED.setTool(sm.tool);
  if (sm.auto) { ED.edit.color.auto = true; ED.commit(); ED.renderPanel(); ED.redraw(); }
  if (sm.filter) { ED.edit.filter.name = sm.filter; ED.commit(); ED.renderPanel(); ED.redraw(); }
  if (sm.mosaic) { ED.edit.mosaic.regions.push(...sm.mosaic); if (!ED.edit.order.includes('mosaic')) ED.edit.order.push('mosaic'); ED.sel = ED.edit.mosaic.regions.length - 1; ED.commit(); ED.renderPanel(); ED.redraw(); }
  if (sm.ratio && ED.tool === 'crop') { const b = $(`[data-ratio="${sm.ratio}"]`); b && b.click(); }
  if (sm.save) { await wait(400); ED.openSavePop(); }
  if (sm.settings) { await wait(300); PR.openSettings(); }
}
