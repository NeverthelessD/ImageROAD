// ImageROAD 화면 — 공통 (엔진 요청 · 상태 · 파일 넣기 · 알림 · 단축키)
// made by. Nevertheless_D
'use strict';

const PR = (window.PR = window.PR || {});
const T = new URLSearchParams(location.search).get('t') || '';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));

// 맥 · Windows 글자 — 엔진이 <html data-os="windows"> 로 알려 줘요 (Windows 판: Edge · Chrome 앱 창)
const WIN = document.documentElement.dataset.os === 'windows';
const L = (PR.L = WIN
  ? { win: true, finder: '탐색기에서 보기', cmd: 'Ctrl+', sysTheme: 'Windows 설정 따름', pc: 'PC' }
  : { win: false, finder: 'Finder에서 보기', cmd: '⌘', sysTheme: '맥 설정 따름', pc: '맥' });
if (WIN) {
  document.documentElement.classList.add('win');
  // 앱 창을 닫으면 엔진도 곧 끝나요 (새로고침이면 바로 다시 요청이 와서 그대로 이어져요)
  window.addEventListener('pagehide', () => { try { navigator.sendBeacon('/api/bye?t=' + encodeURIComponent(T), ''); } catch (e) { /* 괜찮아요 */ } });
}

// 맥 앱 껍데기(Swift)가 있으면 파일 고르기 · 도구 막대를 맥 방식으로 해요
const bridge = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.imageroad;
const NATIVE = !!bridge || /ImageROADShell/.test(navigator.userAgent);
if (NATIVE) document.body.classList.add('native');

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---------------------------------------------------------------- 엔진 요청

async function api(path, body, opts = {}) {
  const init = { method: body === undefined ? 'GET' : 'POST', headers: { 'x-token': T } };
  if (body !== undefined) {
    if (body instanceof FormData || body instanceof Blob) init.body = body;
    else { init.body = JSON.stringify(body); init.headers['content-type'] = 'application/json'; }
  }
  let res;
  for (let i = 0; i < 2; i++) {
    try { res = await fetch(path, init); break; } catch (e) {
      if (i === 1 || opts.noRetry) throw new Error('앱 엔진과 연결이 끊겼어요. 잠시 뒤 다시 시도해 주세요');
      await new Promise((r) => setTimeout(r, 700));
    }
  }
  let data = {};
  try { data = await res.json(); } catch (e) { /* 내용 없음 */ }
  if (!res.ok || data.ok === false) {
    const err = new Error(data.error || '문제가 생겼어요. 다시 시도해 주세요');
    err.status = res.status;
    throw err;
  }
  return data;
}
const fileURL = (id) => `/api/file?id=${encodeURIComponent(id)}&t=${encodeURIComponent(T)}`;

// 화면에서 생긴 오류는 엔진 기록(진단 정보)에 남겨요
const clientErrs = [];
function logClient(msg) {
  clientErrs.push(String(msg).slice(0, 500));
  clearTimeout(logClient.t);
  logClient.t = setTimeout(() => { const items = clientErrs.splice(0); api('/api/clientlog', { items }).catch(() => {}); }, 800);
}
window.addEventListener('error', (e) => logClient(`${e.message} @ ${(e.filename || '').split('/').pop()}:${e.lineno}`));
window.addEventListener('unhandledrejection', (e) => logClient('promise: ' + (e.reason && (e.reason.stack || e.reason.message) || e.reason)));

// ---------------------------------------------------------------- 상태

const S = (PR.S = {
  screen: 'home',
  files: {},           // id → 연 사진
  settings: { appearance: 'system', keepOriginal: true, saveFormat: 'original', autoUpdate: true, heicOut: false },
  update: null,
  recent: [],
});

function fmtSize(n) {
  if (!n && n !== 0) return '';
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return Math.round(n / 1024) + ' KB';
  const mb = n / 1024 / 1024;
  return (mb < 10 ? mb.toFixed(1) : Math.round(mb)) + ' MB';
}

function whenText(ms) {
  const d = new Date(ms), now = new Date();
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86400000);
  if (diff === 0) return '오늘 ' + hm;
  if (diff === 1) return '어제';
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}

// ---------------------------------------------------------------- 알림

function toast(msg, opts = {}) {
  const box = $('#toasts');
  const el = document.createElement('div');
  el.className = 'toast glass' + (opts.error ? ' err' : '');
  el.setAttribute('role', opts.error ? 'alert' : 'status');
  el.innerHTML = `<span class="ti">${icon(opts.error ? 'triangle-alert' : (opts.icon || 'check'), 18)}</span>`
    + `<span class="tx"><span>${esc(msg)}</span>${opts.sub ? `<small>${esc(opts.sub)}</small>` : ''}</span>`;
  if (opts.action) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'act'; b.textContent = opts.action.label;
    b.onclick = () => { opts.action.run(); el.remove(); };
    el.appendChild(b);
  }
  const x = document.createElement('button');
  x.type = 'button'; x.className = 'x'; x.setAttribute('aria-label', '알림 닫기'); x.innerHTML = icon('x', 14);
  x.onclick = () => el.remove();
  el.appendChild(x);
  box.appendChild(el);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => el.remove(), opts.ms || (opts.error ? 9000 : 6000));
  return el;
}
function toastErr(e) { toast(e && e.message ? e.message : String(e), { error: true }); }

function busy(title) {
  const ov = document.createElement('div');
  ov.className = 'busy';
  ov.innerHTML = `<div class="box glass" role="status"><div class="spinner"></div><span class="tt">${esc(title)}</span></div>`;
  document.body.appendChild(ov);
  return { set(t) { $('.tt', ov).textContent = t; }, done() { ov.remove(); } };
}

async function reveal(path) {
  try { await api('/api/reveal', { path }); } catch (e) { toastErr(e); }
}

// ---------------------------------------------------------------- 사진 넣기

function addItems(res, opts = {}) {
  for (const it of res.items || []) S.files[it.id] = it;
  const errs = res.errors || [];
  if (errs.length && !opts.quiet) {
    const e = errs[0];
    const ok = (res.items || []).length;
    toast(`‘${e.name}’ ${e.error.replace(/^사진이 아니라서/, '은(는) 사진이 아니라서')}`, {
      error: true,
      sub: 'JPG · PNG · HEIC · WEBP · TIFF 파일을 놓아 주세요.' + (errs.length > 1 ? ` 다른 ${errs.length - 1}개도 열지 않았어요.` : '') + (ok ? ` 함께 놓은 사진 ${ok}장은 열었어요.` : ''),
    });
  }
  return res.items || [];
}

async function openPaths(paths) {
  if (!paths || !paths.length) return [];
  try { return addItems(await api('/api/open', { paths })); } catch (e) { toastErr(e); return []; }
}

async function uploadFiles(files) {
  let list = Array.from(files || []);
  if (!list.length) return [];
  // Windows 판: 탐색기에서 끌어 넣은 파일은 경로를 몰라요 → 같은 파일을 자주 쓰는 폴더에서 찾으면 원본으로 열어요
  let found = [];
  if (WIN) {
    try {
      const r = await api('/api/locate', { files: list.map((f) => ({ name: f.name, size: f.size, mtime: f.lastModified })) });
      const ps = r.paths || [];
      if (ps.some(Boolean)) found = await openPaths(ps.filter(Boolean));
      list = list.filter((f, i) => !ps[i]);
    } catch (e) { /* 못 찾으면 내용을 받아요 */ }
    if (!list.length) return found;
  }
  const fd = new FormData();
  for (const f of list) fd.append('files', f, f.name);
  const b = list.length > 1 || list[0].size > 8e6 ? busy('사진을 여는 중…') : null;
  try { return found.concat(addItems(await api('/api/upload', fd))); } catch (e) { toastErr(e); return found; } finally { b && b.done(); }
}

async function pickFiles(multiple = true) {
  if (bridge) {
    try {
      const r = await bridge.postMessage({ type: 'pickFiles', kind: 'image', multiple });
      return openPaths(r && r.paths);
    } catch (e) { toastErr(e); return []; }
  }
  try {
    return addItems(await api('/api/pick', { kind: 'image', multiple }, { noRetry: true }));
  } catch (e) {
    if (e.status !== 501) { toastErr(e); return []; }
  }
  return new Promise((resolve) => {   // 브라우저에서 시험할 때
    const inp = $('#fileInput');
    inp.value = '';
    inp.multiple = multiple;
    inp.onchange = async () => resolve(await uploadFiles(inp.files));
    inp.click();
  });
}

async function chooseFolder(start) {
  try {
    if (bridge) { const r = await bridge.postMessage({ type: 'chooseFolder', start: start || '' }); return (r && r.path) || ''; }
    return (await api('/api/choose-folder', { start: start || '' })).path || '';
  } catch (e) { toastErr(e); return ''; }
}

// 맥 껍데기에 알리기 (도구 막대 · 창 제목)
function tellShell(msg) {
  if (!bridge) return;
  try { const p = bridge.postMessage(msg); p && p.catch && p.catch(() => {}); } catch (e) { /* 껍데기가 없어요 */ }
}

// ---------------------------------------------------------------- 끌어 놓기

PR.native = (name, data) => {
  if (name === 'dragOver') {
    $('#dropveil').classList.toggle('on', !!data.on);
    const dz = $('#drop'); dz && dz.classList.toggle('drop-hover', !!data.on);
  } else if (name === 'drop') {
    $('#dropveil').classList.remove('on');
    const dz = $('#drop'); dz && dz.classList.remove('drop-hover');
    openPaths(data.paths).then((items) => items.length && PR.onOpened(items));
  } else if (name === 'menu') {
    PR.onMenu && PR.onMenu(data.action);
  }
};

let dragDepth = 0;
const hasFiles = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
document.addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; dragDepth++; $('#dropveil').classList.add('on'); const dz = $('#drop'); dz && dz.classList.add('drop-hover'); });
document.addEventListener('dragleave', (e) => {
  if (!hasFiles(e)) return;
  if (--dragDepth <= 0) { dragDepth = 0; $('#dropveil').classList.remove('on'); const dz = $('#drop'); dz && dz.classList.remove('drop-hover'); }
});
document.addEventListener('dragover', (e) => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
document.addEventListener('drop', async (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth = 0;
  $('#dropveil').classList.remove('on');
  const dz = $('#drop'); dz && dz.classList.remove('drop-hover');
  const items = await uploadFiles(e.dataTransfer.files);
  if (items.length) PR.onOpened(items);
});

// ---------------------------------------------------------------- 단축키 도우미

// 글 칸 · 한글 조합 중 · 떠 있는 창이 있으면 화면 단축키(⌫ 등)는 건드리지 않아요
function typingTarget(e) {
  const t = e.target;
  if (e.isComposing) return true;
  if (!t || !t.closest) return false;
  if (t.closest('input:not([type=range]):not([type=checkbox]):not([type=radio]), textarea, select, [contenteditable=""], [contenteditable="true"]')) return true;
  return false;
}
const cmdKey = (e) => (WIN ? e.ctrlKey : e.metaKey);

Object.assign(PR, { api, esc, $, $$, toast, toastErr, busy, reveal, pickFiles, openPaths, uploadFiles, chooseFolder, fileURL,
  tellShell, typingTarget, cmdKey, fmtSize, whenText, logClient, bridge, NATIVE, L, WIN });
