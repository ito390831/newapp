'use strict';
/* global $, $$, AppShell, api */

const Ed = {
  id: null, meta: null, transcript: null, minutes: null,
  templates: [], labels: [], dirtyT: false, dirtyM: false, timer: null, tplEditingId: null,
};

function edLabels() {
  const set = new Set(Ed.transcript.segments.map((s) => s.speaker));
  Object.keys(Ed.transcript.speakers || {}).forEach((k) => set.add(k));
  Ed.labels = [...set].sort();
}
function spName(label) { return (Ed.transcript.speakers && Ed.transcript.speakers[label]) || label; }
function spClass(label) { return 'sp-' + (Math.max(0, Ed.labels.indexOf(label)) % 8); }

function setSaveStatus(dirty) {
  const s = $('#ed-save-status');
  s.textContent = dirty ? '未保存…' : '保存済み';
  s.classList.toggle('dirty', dirty);
}
function markDirty(kind) {
  if (kind === 't') Ed.dirtyT = true; else Ed.dirtyM = true;
  setSaveStatus(true);
  clearTimeout(Ed.timer);
  Ed.timer = setTimeout(saveNow, 800);
}
async function saveNow() {
  clearTimeout(Ed.timer);
  if (!Ed.id) return;
  try {
    if (Ed.dirtyT) {
      await api.transcriptSave(Ed.id, Ed.transcript);
      Ed.dirtyT = false;
    }
    if (Ed.dirtyM) {
      Ed.minutes.title = $('#ed-title').value;
      await api.minutesSave(Ed.id, Ed.minutes);
      await api.meetingsUpdate(Ed.id, { name: Ed.minutes.title });
      Ed.dirtyM = false;
    }
    setSaveStatus(false);
  } catch (e) { AppShell.toast('保存失敗: ' + e.message, true); }
}

// ---- 描画 ----
function renderSpeakerBar() {
  const bar = $('#speaker-bar');
  bar.textContent = '';
  bar.appendChild(AppShell.el('span', 'hint', '話者名：'));
  for (const label of Ed.labels) {
    const chip = AppShell.el('span', 'speaker-chip');
    const dot = AppShell.el('i', 'dot ' + spClass(label));
    const input = document.createElement('input');
    input.value = (Ed.transcript.speakers && Ed.transcript.speakers[label]) || '';
    input.placeholder = label;
    input.oninput = () => {
      Ed.transcript.speakers[label] = input.value;
      $$('#transcript .seg-speaker').forEach((b) => {
        if (b.dataset.label === label) b.textContent = spName(label);
      });
      markDirty('t');
    };
    chip.appendChild(dot);
    chip.appendChild(input);
    bar.appendChild(chip);
  }
}

function renderTranscript() {
  const wrap = $('#transcript');
  wrap.textContent = '';
  const audio = $('#ed-audio');
  for (const seg of Ed.transcript.segments) {
    const row = AppShell.el('div', 'seg');
    const tBtn = AppShell.el('button', 'seg-time', AppShell.fmtTime(seg.start));
    tBtn.title = 'この位置から再生';
    tBtn.onclick = () => { audio.currentTime = seg.start; audio.play(); };
    const spBtn = AppShell.el('button', 'seg-speaker ' + spClass(seg.speaker), spName(seg.speaker));
    spBtn.dataset.label = seg.speaker;
    spBtn.title = 'クリックで話者変更';
    spBtn.onclick = (ev) => openSpeakerMenu(ev.currentTarget, seg);
    const txt = AppShell.el('div', 'seg-text');
    txt.setAttribute('contenteditable', 'plaintext-only');
    txt.textContent = seg.text;
    txt.oninput = () => { seg.text = txt.textContent; markDirty('t'); };
    const act = AppShell.el('div', 'seg-actions');
    const bD = AppShell.el('button', '', '決定');
    bD.title = '決定事項へ転記';
    bD.onclick = () => { addDecision(seg.text); };
    const bT = AppShell.el('button', '', 'TODO');
    bT.title = 'TODOへ転記';
    bT.onclick = () => { addTodo(seg.text); };
    act.appendChild(bD); act.appendChild(bT);
    row.appendChild(tBtn); row.appendChild(spBtn); row.appendChild(txt); row.appendChild(act);
    wrap.appendChild(row);
  }
}

function hideMenu() { $('#speaker-menu').classList.add('hidden'); }
function showMenuAt(anchor) {
  const menu = $('#speaker-menu');
  const r = anchor.getBoundingClientRect();
  menu.style.left = Math.min(r.left, window.innerWidth - 220) + 'px';
  menu.style.top = Math.min(r.bottom + 4, window.innerHeight - 200) + 'px';
  menu.classList.remove('hidden');
  setTimeout(() => document.addEventListener('click', hideMenu, { once: true }), 0);
  return menu;
}
function openSpeakerMenu(btn, seg) {
  const menu = showMenuAt(btn);
  menu.textContent = '';
  for (const label of Ed.labels) {
    const b = document.createElement('button');
    const dot = AppShell.el('i', 'dot ' + spClass(label));
    b.appendChild(dot);
    b.appendChild(document.createTextNode(spName(label)));
    b.onclick = () => {
      seg.speaker = label;
      btn.textContent = spName(label);
      btn.className = 'seg-speaker ' + spClass(label);
      btn.dataset.label = label;
      markDirty('t');
    };
    menu.appendChild(b);
  }
}

// ---- 議事録フォーム ----
function bindField(id, key) {
  const input = $(id);
  input.value = Ed.minutes[key] || '';
  input.oninput = () => { Ed.minutes[key] = input.value; markDirty('m'); };
}
function renderMinutesForm() {
  bindField('#mn-date', 'date');
  bindField('#mn-tstart', 'timeStart');
  bindField('#mn-tend', 'timeEnd');
  bindField('#mn-location', 'location');
  bindField('#mn-attendees', 'attendees');
  bindField('#mn-agenda', 'agenda');
  bindField('#mn-notes', 'notes');
  renderDecisions();
  renderTodos();
}
function renderDecisions() {
  const wrap = $('#mn-decisions');
  wrap.textContent = '';
  (Ed.minutes.decisions || []).forEach((d, i) => {
    const row = AppShell.el('div', 'item-row');
    const input = document.createElement('input');
    input.value = d.text;
    input.oninput = () => { d.text = input.value; markDirty('m'); };
    const del = AppShell.el('button', 'del', '✕');
    del.onclick = () => { Ed.minutes.decisions.splice(i, 1); renderDecisions(); markDirty('m'); };
    row.appendChild(input); row.appendChild(del);
    wrap.appendChild(row);
  });
}
function renderTodos() {
  const wrap = $('#mn-todos');
  wrap.textContent = '';
  (Ed.minutes.todos || []).forEach((t, i) => {
    const row = AppShell.el('div', 'item-row todo');
    const mk = (val, ph, key) => {
      const input = document.createElement('input');
      input.value = val || '';
      input.placeholder = ph;
      input.oninput = () => { t[key] = input.value; markDirty('m'); };
      return input;
    };
    row.appendChild(mk(t.text, '内容', 'text'));
    row.appendChild(mk(t.owner, '担当', 'owner'));
    row.appendChild(mk(t.due, '期限', 'due'));
    const del = AppShell.el('button', 'del', '✕');
    del.onclick = () => { Ed.minutes.todos.splice(i, 1); renderTodos(); markDirty('m'); };
    row.appendChild(del);
    wrap.appendChild(row);
  });
}
function addDecision(text) {
  text = (text || '').trim();
  if (!text) return;
  (Ed.minutes.decisions = Ed.minutes.decisions || []).push({ id: 'd_' + Date.now().toString(36), text });
  renderDecisions();
  markDirty('m');
  AppShell.toast('決定事項へ転記しました');
}
function addTodo(text) {
  text = (text || '').trim();
  if (!text) return;
  (Ed.minutes.todos = Ed.minutes.todos || []).push({ id: 't_' + Date.now().toString(36), text, owner: '', due: '' });
  renderTodos();
  markDirty('m');
  AppShell.toast('TODOへ転記しました');
}

// ---- テンプレート ----
function renderTemplateSelect() {
  const sel = $('#ed-template');
  sel.textContent = '';
  for (const t of Ed.templates) {
    const o = AppShell.el('option', '', t.name);
    o.value = t.id;
    sel.appendChild(o);
  }
  if (!Ed.templates.some((t) => t.id === Ed.minutes.templateId)) Ed.minutes.templateId = 'default';
  sel.value = Ed.minutes.templateId;
  sel.onchange = () => { Ed.minutes.templateId = sel.value; markDirty('m'); };
}
function tplLoadToForm(t) {
  Ed.tplEditingId = t ? t.id : null;
  $('#tpl-name').value = t ? t.name : '新規テンプレート';
  $('#tpl-content').value = t ? t.content : (Ed.templates.find((x) => x.id === 'default') || { content: '' }).content;
  $('#btn-tpl-delete').disabled = !t || t.id === 'default';
}
function renderTplSelect() {
  const sel = $('#tpl-select');
  sel.textContent = '';
  for (const t of Ed.templates) {
    const o = AppShell.el('option', '', t.name);
    o.value = t.id;
    sel.appendChild(o);
  }
  if (Ed.tplEditingId) sel.value = Ed.tplEditingId;
}
function openTemplateModal() {
  tplLoadToForm(Ed.templates.find((t) => t.id === Ed.minutes.templateId) || Ed.templates[0]);
  renderTplSelect();
  $('#modal-template').classList.remove('hidden');
}
async function tplSave() {
  const r = await api.templatesSave({
    id: Ed.tplEditingId, name: $('#tpl-name').value, content: $('#tpl-content').value,
  });
  Ed.templates = r.list;
  Ed.tplEditingId = r.id;
  renderTplSelect();
  renderTemplateSelect();
  AppShell.toast('テンプレートを保存しました');
}
async function tplDelete() {
  if (!Ed.tplEditingId || Ed.tplEditingId === 'default') return;
  if (!confirm('このテンプレートを削除しますか？')) return;
  try {
    Ed.templates = await api.templatesDelete(Ed.tplEditingId);
    tplLoadToForm(Ed.templates[0]);
    renderTplSelect();
    renderTemplateSelect();
  } catch (e) { AppShell.toast(e.message, true); }
}

// ---- プレビュー / 出力 / 再分離 ----
async function openPreview() {
  await saveNow();
  const r = await api.minutesRenderPreview({
    templateId: Ed.minutes.templateId,
    minutes: Ed.minutes,
    segments: Ed.transcript.segments,
    speakerNames: Ed.transcript.speakers,
  });
  $('#preview-body').textContent = r.text;
  if (r.unknown && r.unknown.length) AppShell.toast('未定義の変数: ' + [...new Set(r.unknown)].join(', '), true);
  $('#modal-preview').classList.remove('hidden');
}
async function doExport(kind) {
  await saveNow();
  try {
    const r = await api.exportFile(Ed.id, kind);
    if (!r.canceled) AppShell.toast('出力しました: ' + r.path);
  } catch (e) { AppShell.toast('出力失敗: ' + e.message, true); }
}
function openRediarize(btn) {
  const menu = showMenuAt(btn);
  menu.textContent = '';
  const wrap = AppShell.el('div', '', '');
  wrap.style.padding = '8px';
  wrap.appendChild(AppShell.el('div', 'hint', '参加人数（0＝自動）'));
  const input = document.createElement('input');
  input.type = 'number'; input.min = '0'; input.max = '30';
  input.value = Ed.meta.numSpeakers || 0;
  input.style.width = '100%';
  input.onclick = (e) => e.stopPropagation();
  const run = AppShell.el('button', 'btn tiny primary', '実行');
  run.style.marginTop = '6px';
  run.onclick = async () => {
    hideMenu();
    AppShell.toast('話者分離を再実行中…（話者名は同ラベルへ引き継ぎ）');
    try { await api.pipelineRediarize(Ed.id, Number(input.value) || 0); }
    catch (e) { AppShell.toast(e.message, true); }
  };
  wrap.appendChild(input); wrap.appendChild(run);
  menu.appendChild(wrap);
}

// ---- 公開 ----
window.Editor = {
  isOpen(id) { return !$('#view-editor').classList.contains('hidden') && Ed.id === id; },
  async open(id) {
    const d = await api.meetingsGet(id);
    if (!d.transcript) { AppShell.toast('発言録がまだありません。先に処理を実行してください', true); return; }
    Ed.id = id;
    Ed.meta = d.meta;
    Ed.transcript = d.transcript;
    Ed.transcript.speakers = Ed.transcript.speakers || {};
    Ed.minutes = d.minutes || { templateId: 'default', decisions: [], todos: [] };
    Ed.templates = await api.templatesList();
    edLabels();
    $('#ed-title').value = Ed.minutes.title || Ed.meta.name;
    $('#ed-audio').src = 'appmedia://' + id;
    renderSpeakerBar();
    renderTranscript();
    renderMinutesForm();
    renderTemplateSelect();
    Ed.dirtyT = Ed.dirtyM = false;
    setSaveStatus(false);
    AppShell.show('view-editor');
  },
  onProgress(p) {
    if (p.stage === 'diarize') AppShell.toast(p.message);
    if (p.stage === 'error') AppShell.toast(p.message, true);
    if (p.stage === 'done') {
      (async () => {
        const d = await api.meetingsGet(Ed.id);
        Ed.meta = d.meta;
        Ed.transcript = d.transcript;
        Ed.transcript.speakers = Ed.transcript.speakers || {};
        edLabels();
        renderSpeakerBar();
        renderTranscript();
        AppShell.toast('話者分離を更新しました');
      })();
    }
  },
};

window.addEventListener('DOMContentLoaded', () => {
  $('#btn-ed-back').onclick = async () => { await saveNow(); AppShell.loadHome(); };
  $('#ed-title').addEventListener('input', () => markDirty('m'));
  $('#btn-fill-attendees').onclick = (e) => {
    e.preventDefault();
    Ed.minutes.attendees = Ed.labels.map(spName).join('、');
    $('#mn-attendees').value = Ed.minutes.attendees;
    markDirty('m');
  };
  $('#btn-add-decision').onclick = () => { addDecision($('#add-decision').value); $('#add-decision').value = ''; };
  $('#add-decision').addEventListener('keydown', (e) => { if (e.key === 'Enter') { addDecision(e.target.value); e.target.value = ''; } });
  $('#btn-add-todo').onclick = () => { addTodo($('#add-todo').value); $('#add-todo').value = ''; };
  $('#add-todo').addEventListener('keydown', (e) => { if (e.key === 'Enter') { addTodo(e.target.value); e.target.value = ''; } });
  $('#btn-tpl-edit').onclick = openTemplateModal;
  $('#btn-tpl-close').onclick = () => $('#modal-template').classList.add('hidden');
  $('#btn-tpl-save').onclick = tplSave;
  $('#btn-tpl-new').onclick = () => tplLoadToForm(null);
  $('#btn-tpl-delete').onclick = tplDelete;
  $('#tpl-select').addEventListener('change', (e) => {
    const t = Ed.templates.find((x) => x.id === e.target.value);
    if (t) tplLoadToForm(t);
  });
  $('#btn-preview').onclick = openPreview;
  $('#btn-preview-close').onclick = () => $('#modal-preview').classList.add('hidden');
  $('#btn-exp-md').onclick = () => doExport('md');
  $('#btn-exp-docx').onclick = () => doExport('docx');
  $('#btn-exp-txt').onclick = () => doExport('txt');
  $('#btn-rediarize').onclick = (e) => { e.stopPropagation(); openRediarize(e.currentTarget); };
});
