'use strict';
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

const App = { settings: null, check: null, currentId: null, rec: null, returnView: 'view-home' };

// ---- 汎用 ----
function fmtTime(sec) {
  sec = Math.max(0, Math.round(sec || 0));
  const p = (n) => String(n).padStart(2, '0');
  return `${p(Math.floor(sec / 3600))}:${p(Math.floor((sec % 3600) / 60))}:${p(sec % 60)}`;
}
function fmtDate(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
let toastTimer = null;
function toast(msg, isError = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.toggle('error', !!isError);
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), isError ? 6000 : 3000);
}
function show(viewId) {
  $$('.view').forEach((v) => v.classList.add('hidden'));
  $('#' + viewId).classList.remove('hidden');
}

// ---- ホーム ----
const BADGE = { new: ['未録音', ''], recording: ['録音中', 'recording'], recorded: ['未処理', 'recorded'], processing: ['処理中', 'processing'], done: ['完了', 'done'], error: ['エラー', 'error'] };

async function loadHome() {
  show('view-home');
  const list = await api.meetingsList();
  const wrap = $('#meeting-list');
  wrap.textContent = '';
  $('#home-empty').classList.toggle('hidden', list.length > 0);
  for (const m of list) wrap.appendChild(meetingCard(m));
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function meetingCard(m) {
  const card = el('div', 'mcard');
  card.appendChild(el('div', 'mname', m.name));
  const sub = el('div', 'msub');
  sub.appendChild(el('span', '', fmtDate(m.recordedAt || m.createdAt)));
  if (m.durationSec) sub.appendChild(el('span', '', fmtTime(m.durationSec)));
  card.appendChild(sub);
  const row = el('div', 'mrow');
  const [label, cls] = BADGE[m.status] || [m.status, ''];
  const badge = el('span', 'badge ' + cls, label);
  if (m.status === 'error' && m.error) badge.title = m.error;
  row.appendChild(badge);

  const btn = (text, cls2, fn) => { const b = el('button', 'btn tiny ' + cls2, text); b.onclick = fn; row.appendChild(b); };
  if (m.status === 'done') {
    btn('開く', 'primary', () => Editor.open(m.id));
    btn('再処理', 'outline', () => openProcess(m));
  } else if (m.status === 'recorded' || m.status === 'error') {
    btn(m.status === 'error' ? '再処理' : '処理へ', 'primary', () => openProcess(m));
    if (m.status === 'error' && m.error) btn('原因', 'outline', () => toast(m.error, true));
  } else if (m.status === 'new') {
    btn('録音する', 'primary', () => openRecord(m));
  } else if (m.status === 'processing') {
    btn('状況', 'outline', () => openProcess(m));
  }
  btn('削除', 'ghost', async () => {
    if (!confirm(`「${m.name}」を削除しますか？（音声・議事録も削除されます）`)) return;
    try { await api.meetingsDelete(m.id); loadHome(); } catch (e) { toast(e.message, true); }
  });
  card.appendChild(row);
  return card;
}

// ---- 録音 ----
async function newRecording() {
  const meta = await api.meetingsCreateRecord(`会議 ${fmtDate(Date.now())}`);
  openRecord(meta);
}

async function openRecord(meta) {
  App.currentId = meta.id;
  $('#rec-title').textContent = meta.name;
  $('#rec-timer').textContent = '00:00:00';
  $('#rec-meter').style.width = '0%';
  setRecButton(false);
  show('view-record');
  await initDevices();
}

async function initDevices() {
  try {
    const tmp = await navigator.mediaDevices.getUserMedia({ audio: true });
    tmp.getTracks().forEach((t) => t.stop());
  } catch (e) { toast('マイクにアクセスできません: ' + e.message, true); return; }
  const devs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
  const sel = $('#rec-device');
  const prev = sel.value;
  sel.textContent = '';
  devs.forEach((d, i) => {
    const o = el('option', '', d.label || `マイク ${i + 1}`);
    o.value = d.deviceId;
    sel.appendChild(o);
  });
  if (prev && [...sel.options].some((o) => o.value === prev)) sel.value = prev;
}

function setRecButton(recording) {
  const b = $('#btn-rec-toggle');
  b.classList.toggle('recording', recording);
  b.textContent = recording ? '■' : '●';
  b.title = recording ? '録音停止' : '録音開始';
  $('#rec-device').disabled = recording;
  $('#rec-hint').textContent = recording ? '録音中… 停止すると処理設定へ進みます。' : '録音開始を押すと収音が始まります。';
}

async function startRec() {
  try {
    const deviceId = $('#rec-device').value;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: true,
      },
    });
    const ctx = new AudioContext();
    await ctx.audioWorklet.addModule('recorder-worklet.js');
    await api.recordStart(App.currentId, ctx.sampleRate);
    const src = ctx.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(ctx, 'recorder', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    const mute = ctx.createGain();
    mute.gain.value = 0;
    src.connect(analyser);
    src.connect(node);
    node.connect(mute).connect(ctx.destination);
    node.port.onmessage = (ev) => api.recordChunk(App.currentId, ev.data.buffer);
    App.rec = { ctx, stream, node, analyser, startTs: Date.now(), iv: null, raf: null };
    App.rec.iv = setInterval(() => {
      $('#rec-timer').textContent = fmtTime((Date.now() - App.rec.startTs) / 1000);
    }, 500);
    const buf = new Uint8Array(analyser.fftSize);
    const loop = () => {
      if (!App.rec) return;
      analyser.getByteTimeDomainData(buf);
      let peak = 0;
      for (let i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i] - 128));
      $('#rec-meter').style.width = Math.min(100, (peak / 128) * 130) + '%';
      App.rec.raf = requestAnimationFrame(loop);
    };
    loop();
    setRecButton(true);
  } catch (e) {
    toast('録音開始失敗: ' + e.message, true);
    if (App.rec) await teardownRec();
  }
}

async function teardownRec() {
  const r = App.rec;
  App.rec = null;
  if (!r) return;
  clearInterval(r.iv);
  cancelAnimationFrame(r.raf);
  r.node.port.onmessage = null;
  r.stream.getTracks().forEach((t) => t.stop());
  try { await r.ctx.close(); } catch { /* noop */ }
}

async function stopRec(navigate = true) {
  await teardownRec();
  setRecButton(false);
  try {
    const meta = await api.recordStop(App.currentId);
    if (meta.status === 'error') { toast('音声変換エラー: ' + meta.error, true); loadHome(); return; }
    if (navigate) openProcess(meta); else loadHome();
  } catch (e) { toast(e.message, true); loadHome(); }
}

// ---- 処理 ----
function resetProcessUI() {
  $('#proc-config').classList.remove('hidden');
  $('#proc-progress').classList.add('hidden');
  $$('.stages li').forEach((li) => li.classList.remove('active', 'done'));
  $('#proc-bar').style.width = '0%';
  $('#proc-message').textContent = '';
  $('#btn-proc-cancel').classList.remove('hidden');
  $('#btn-proc-done-back').classList.add('hidden');
}

function openProcess(meta) {
  App.currentId = meta.id;
  $('#proc-title').textContent = meta.name;
  $('#proc-info').textContent = `長さ ${fmtTime(meta.durationSec || 0)} ／ 文字起こしモデル: ${App.settings.whisperModel}（設定で変更可）`;
  $('#proc-speakers').value = App.settings.defaultNumSpeakers || '';
  resetProcessUI();
  if (meta.status === 'processing') {
    $('#proc-config').classList.add('hidden');
    $('#proc-progress').classList.remove('hidden');
    $('#proc-message').textContent = '処理中…';
  }
  show('view-process');
}

async function startPipeline() {
  App.check = await api.settingsCheck();
  const c = App.check;
  const missing = [];
  if (!c.whisperExe) missing.push('whisper-cli.exe');
  if (!c.nodeExe) missing.push('node.exe（話者分離の実行に必要）');
  if (!c.whisperModel) missing.push(`whisperモデル（${App.settings.whisperModel}）`);
  if (!c.segModel) missing.push('話者分離セグメンテーションモデル');
  if (!c.embModel) missing.push('話者埋め込みモデル');
  if (missing.length) {
    toast('未配置: ' + missing.join(' ／ ') + '（設定画面へ移動します）', true);
    gotoSettings();
    return;
  }
  const n = Math.max(0, Math.floor(Number($('#proc-speakers').value) || 0));
  $('#proc-config').classList.add('hidden');
  $('#proc-progress').classList.remove('hidden');
  try { await api.pipelineRun(App.currentId, { numSpeakers: n }); } catch (e) { toast(e.message, true); resetProcessUI(); }
}

function updateProcessProgress(p) {
  const order = ['prepare', 'transcribe', 'diarize', 'finalize'];
  const idx = order.indexOf(p.stage);
  if (idx >= 0) {
    $$('.stages li').forEach((li) => {
      const k = order.indexOf(li.dataset.stage);
      li.classList.toggle('done', k < idx);
      li.classList.toggle('active', k === idx);
    });
    const base = { prepare: 3, transcribe: 5, diarize: 70, finalize: 92 };
    let pct = base[p.stage];
    if (p.stage === 'transcribe') pct = 5 + (p.percent || 0) * 0.6;
    $('#proc-bar').style.width = pct + '%';
  }
  $('#proc-message').textContent = p.message || '';
  if (p.stage === 'done') {
    $$('.stages li').forEach((li) => { li.classList.add('done'); li.classList.remove('active'); });
    $('#proc-bar').style.width = '100%';
    setTimeout(() => Editor.open(p.id), 350);
  }
  if (p.stage === 'error' || p.stage === 'cancelled') {
    $('#btn-proc-cancel').classList.add('hidden');
    $('#btn-proc-done-back').classList.remove('hidden');
    if (p.stage === 'error') toast(p.message, true);
  }
}

// ---- 設定 ----
function stSpan(id, ok, labelOk, labelNg, optional = false) {
  const s = $(id);
  s.textContent = (ok ? '✔ ' : optional ? '－ ' : '✘ ') + (ok ? labelOk : labelNg);
  s.className = ok ? 'st-ok' : optional ? 'st-opt' : 'st-ng';
}

async function renderSettings() {
  App.settings = await api.settingsGet();
  App.check = await api.settingsCheck();
  const s = App.settings, c = App.check;
  $('#set-bindir').textContent = s.binDir;
  $('#set-modelsdir').textContent = s.modelsDir;
  stSpan('#st-whisper', c.whisperExe, 'whisper-cli.exe', 'whisper-cli.exe 未検出');
  stSpan('#st-ffmpeg', c.ffmpeg, 'ffmpeg.exe（任意）', 'ffmpeg.exe 未配置（WAV以外の取込に必要）', true);
  stSpan('#st-node', c.nodeExe, 'node.exe（話者分離用）', 'node.exe 未検出（話者分離に必要）');
  stSpan('#st-seg', c.segModel, '話者分離セグメンテーションモデル', 'セグメンテーションモデル未検出');
  stSpan('#st-emb', c.embModel, `話者埋め込み（${s.embModel}）`, `話者埋め込み未検出（${s.embModel}）`);
  const sel = $('#set-model');
  sel.textContent = '';
  const models = c.models.length ? c.models : [s.whisperModel];
  for (const m of models) {
    const o = el('option', '', m + (c.models.includes(m) ? '' : '（未検出）'));
    o.value = m;
    sel.appendChild(o);
  }
  sel.value = s.whisperModel;
  $('#set-threads').value = s.threads;
  $('#set-speakers').value = s.defaultNumSpeakers;
}

function gotoSettings() {
  if (App.rec) { toast('録音中は設定を開けません', true); return; }
  const cur = $$('.view').find((v) => !v.classList.contains('hidden'));
  App.returnView = cur && cur.id !== 'view-settings' ? cur.id : 'view-home';
  renderSettings().then(() => show('view-settings'));
}

async function saveSettings() {
  App.settings = await api.settingsSave({
    whisperModel: $('#set-model').value.replace('（未検出）', ''),
    threads: Number($('#set-threads').value) || 4,
    defaultNumSpeakers: Number($('#set-speakers').value) || 0,
  });
  toast('設定を保存しました');
  if (App.returnView === 'view-home') loadHome(); else show(App.returnView);
}

// ---- 初期化 ----
window.addEventListener('DOMContentLoaded', async () => {
  App.settings = await api.settingsGet();
  App.check = await api.settingsCheck();

  $('#btn-new-record').onclick = newRecording;
  $('#btn-import').onclick = async () => {
    const r = await api.meetingsCreateImport();
    if (r.canceled) return;
    if (r.status === 'error') { toast('取込エラー: ' + r.error, true); loadHome(); return; }
    openProcess(r);
  };
  $('#btn-goto-settings').onclick = gotoSettings;
  $('#btn-rec-toggle').onclick = () => (App.rec ? stopRec(true) : startRec());
  $('#btn-rec-back').onclick = async () => {
    if (App.rec) {
      if (!confirm('録音中です。停止して戻りますか？（音声は保存されます）')) return;
      await stopRec(false);
    } else loadHome();
  };
  $('#btn-proc-start').onclick = startPipeline;
  $('#btn-proc-back').onclick = loadHome;
  $('#btn-proc-done-back').onclick = loadHome;
  $('#btn-proc-cancel').onclick = () => api.pipelineCancel(App.currentId);
  $('#btn-set-recheck').onclick = renderSettings;
  $('#btn-set-save').onclick = saveSettings;
  $('#btn-pick-bin').onclick = async () => { const s = await api.settingsPickDir('bin'); if (s) { App.settings = s; renderSettings(); } };
  $('#btn-pick-models').onclick = async () => { const s = await api.settingsPickDir('models'); if (s) { App.settings = s; renderSettings(); } };

  api.onPipelineProgress((p) => {
    if (window.Editor && Editor.isOpen(p.id)) { Editor.onProgress(p); return; }
    if (p.id === App.currentId && !$('#view-process').classList.contains('hidden')) updateProcessProgress(p);
    else if ((p.stage === 'done' || p.stage === 'error') && !$('#view-home').classList.contains('hidden')) loadHome();
  });

  await loadHome();
  if (!App.check.whisperExe || !App.check.whisperModel || !App.check.segModel || !App.check.embModel) {
    toast('初回設定: バイナリとモデルの配置が必要です（⚙設定 → bin/models各README参照）', true);
  }
});

window.AppShell = { show, loadHome, toast, fmtTime, fmtDate, el, getSettings: () => App.settings };
