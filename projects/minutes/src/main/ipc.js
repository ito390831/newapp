'use strict';
const { ipcMain, dialog, shell, app } = require('electron');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const settings = require('./settings');
const { WavWriter, float32ToInt16Buffer, normalizeTo16kMono } = require('./pipeline/wav');
const transcribe = require('./pipeline/transcribe');
const diarize = require('./pipeline/diarize');
const { assignSpeakers, speakerList } = require('./pipeline/merge');
const { newMinutes, renderMinutes } = require('./pipeline/minutes');
const exporters = require('./export/exporters');

const ID_RE = /^m_[a-z0-9]+$/;
const recorders = new Map();   // id -> {writer}
const pipelines = new Map();   // id -> {procs:Set, cancelled}

let win = null;

function assertId(id) {
  if (typeof id !== 'string' || !ID_RE.test(id)) throw new Error('不正なID');
  return id;
}
function mdir(id) { return path.join(settings.meetingsRoot(), assertId(id)); }
function readJson(p, fallback = null) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; }
}
function writeJson(p, obj) { fs.writeFileSync(p, JSON.stringify(obj, null, 2), 'utf8'); }
function meta(id) { return readJson(path.join(mdir(id), 'meta.json')); }
function saveMeta(id, m) { writeJson(path.join(mdir(id), 'meta.json'), m); }
function newId() { return 'm_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function progress(payload) { if (win && !win.isDestroyed()) win.webContents.send('pipeline:progress', payload); }

function findOriginalAudio(id) {
  const dir = mdir(id);
  const f = fs.readdirSync(dir).find((x) => x.startsWith('audio-original.'));
  return f ? path.join(dir, f) : null;
}
function wav16Path(id) { return path.join(mdir(id), 'audio-16k.wav'); }

function ffmpegTo16k(ffmpegExe, src, out) {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpegExe, ['-y', '-i', src, '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', out], { windowsHide: true });
    let tail = '';
    p.stderr.on('data', (d) => { tail = (tail + d.toString()).slice(-2000); });
    p.on('error', (e) => reject(new Error('ffmpeg起動失敗: ' + e.message)));
    p.on('close', (c) => (c === 0 ? resolve() : reject(new Error('ffmpeg変換失敗\n' + tail))));
  });
}

async function ensure16k(id) {
  const out = wav16Path(id);
  if (fs.existsSync(out)) return out;
  const src = findOriginalAudio(id);
  if (!src) throw new Error('音声ファイルがありません');
  const s = settings.load();
  const p = settings.paths(s);
  if (/\.wav$/i.test(src)) {
    try {
      const dur = normalizeTo16kMono(src, out);
      const m = meta(id); if (m && !m.durationSec) { m.durationSec = dur; saveMeta(id, m); }
      return out;
    } catch (e) {
      if (!fs.existsSync(p.ffmpegExe)) throw new Error(e.message + '\n（bin/ に ffmpeg.exe を置くと非対応WAVも変換できます）');
    }
  }
  if (!fs.existsSync(p.ffmpegExe)) throw new Error('WAV以外の取込には bin/ffmpeg.exe が必要です（bin/README.txt参照）');
  await ffmpegTo16k(p.ffmpegExe, src, out);
  return out;
}

function listMeetings() {
  const root = settings.meetingsRoot();
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root)
    .filter((d) => ID_RE.test(d))
    .map((d) => {
      const m = readJson(path.join(root, d, 'meta.json'));
      if (m && m.status === 'recording' && !recorders.has(d)) { m.status = 'recorded'; writeJson(path.join(root, d, 'meta.json'), m); }
      if (m && m.status === 'processing' && !pipelines.has(d)) { m.status = 'recorded'; writeJson(path.join(root, d, 'meta.json'), m); }
      return m;
    })
    .filter(Boolean)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

// ---- templates ----
function seedTemplates() {
  const root = settings.templatesRoot();
  fs.mkdirSync(root, { recursive: true });
  const def = path.join(root, 'default.json');
  if (!fs.existsSync(def)) {
    let content = '# {{title}}\n';
    try { content = fs.readFileSync(path.join(app.getAppPath(), 'templates', 'default.md'), 'utf8'); } catch { /* noop */ }
    writeJson(def, { id: 'default', name: '標準テンプレート', content, updatedAt: Date.now() });
  }
}
function listTemplates() {
  seedTemplates();
  return fs.readdirSync(settings.templatesRoot())
    .filter((f) => f.endsWith('.json'))
    .map((f) => readJson(path.join(settings.templatesRoot(), f)))
    .filter(Boolean)
    .sort((a, b) => (a.id === 'default' ? -1 : b.id === 'default' ? 1 : a.name.localeCompare(b.name, 'ja')));
}
function getTemplate(tid) {
  const t = listTemplates().find((x) => x.id === tid);
  return t || listTemplates()[0];
}

// ---- pipeline ----
async function runPipeline(id, opts) {
  const s = settings.load();
  const p = settings.paths(s);
  const state = { procs: new Set(), cancelled: false };
  pipelines.set(id, state);
  const m = meta(id);
  m.status = 'processing'; m.error = null; saveMeta(id, m);
  const numSpeakers = Number(opts && opts.numSpeakers) || 0;
  try {
    progress({ id, stage: 'prepare', percent: 0, message: '音声を準備中（16kHz変換）' });
    const wav = await ensure16k(id);
    if (state.cancelled) throw new Error('CANCELLED');

    progress({ id, stage: 'transcribe', percent: 0, message: `文字起こし中（${s.whisperModel}）` });
    const t = transcribe.run({
      binDir: s.binDir, modelPath: p.whisperModel, wavPath: wav,
      threads: s.threads, lang: s.lang,
      onProgress: (pc) => progress({ id, stage: 'transcribe', percent: pc, message: `文字起こし中 ${pc}%` }),
    });
    state.procs.add(t.proc);
    const asrSegs = await t.promise;
    state.procs.delete(t.proc);
    if (state.cancelled) throw new Error('CANCELLED');

    progress({ id, stage: 'diarize', percent: 0, message: '話者分離 準備中' });
    const d = diarize.run({
      nodeExe: p.nodeExe, wavPath: wav, segModel: p.segModel, embModel: p.embModel, numSpeakers,
      onStage: (msg) => progress({ id, stage: 'diarize', percent: 50, message: msg }),
    });
    state.procs.add(d.proc);
    const diarSegs = await d.promise;
    state.procs.delete(d.proc);
    if (state.cancelled) throw new Error('CANCELLED');

    progress({ id, stage: 'finalize', percent: 90, message: '議事録を生成中' });
    const segments = assignSpeakers(asrSegs, diarSegs);
    const labels = speakerList(segments);
    const prev = readJson(path.join(mdir(id), 'transcript.json'));
    const speakers = {};
    for (const l of labels) speakers[l] = (prev && prev.speakers && prev.speakers[l]) || '';
    writeJson(path.join(mdir(id), 'transcript.json'), { segments, speakers, diarSegments: diarSegs });

    const minPath = path.join(mdir(id), 'minutes.json');
    if (!fs.existsSync(minPath)) {
      writeJson(minPath, newMinutes({ name: m.name, recordedAt: m.recordedAt, durationSec: m.durationSec, speakerLabels: labels }));
    }
    m.status = 'done'; m.model = s.whisperModel; m.numSpeakers = numSpeakers; saveMeta(id, m);
    progress({ id, stage: 'done', percent: 100, message: '完了' });
  } catch (e) {
    const cancelled = state.cancelled || (e && e.message === 'CANCELLED');
    m.status = cancelled ? 'recorded' : 'error';
    m.error = cancelled ? null : (e && e.message) || String(e);
    saveMeta(id, m);
    progress({ id, stage: cancelled ? 'cancelled' : 'error', percent: 0, message: cancelled ? '中断しました' : m.error });
  } finally {
    pipelines.delete(id);
  }
}

function init(mainWindow) {
  win = mainWindow;
  seedTemplates();

  // settings
  ipcMain.handle('settings:get', () => settings.load());
  ipcMain.handle('settings:save', (_e, s) => settings.save(sanitizeSettings(s)));
  ipcMain.handle('settings:check', () => settings.check(settings.load()));
  ipcMain.handle('settings:pickDir', async (_e, kind) => {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    const key = kind === 'bin' ? 'binDir' : 'modelsDir';
    return settings.save({ [key]: r.filePaths[0] });
  });

  // meetings
  ipcMain.handle('meetings:list', () => listMeetings());
  ipcMain.handle('meetings:get', (_e, id) => {
    const dir = mdir(id);
    return {
      meta: meta(id),
      transcript: readJson(path.join(dir, 'transcript.json')),
      minutes: readJson(path.join(dir, 'minutes.json')),
    };
  });
  ipcMain.handle('meetings:update', (_e, id, patch) => {
    const m = meta(id); if (!m) throw new Error('会議が見つかりません');
    if (typeof patch.name === 'string') m.name = patch.name.slice(0, 200);
    saveMeta(id, m); return m;
  });
  ipcMain.handle('meetings:delete', (_e, id) => {
    if (recorders.has(id) || pipelines.has(id)) throw new Error('録音/処理中は削除できません');
    fs.rmSync(mdir(id), { recursive: true, force: true });
    return true;
  });
  ipcMain.handle('meetings:createRecord', (_e, name) => {
    const id = newId();
    fs.mkdirSync(mdir(id), { recursive: true });
    const m = { id, name: String(name || '').slice(0, 200) || '会議', createdAt: Date.now(), recordedAt: null, durationSec: 0, status: 'new' };
    saveMeta(id, m); return m;
  });
  ipcMain.handle('meetings:createImport', async () => {
    const r = await dialog.showOpenDialog(win, {
      properties: ['openFile'],
      filters: [{ name: '音声ファイル', extensions: ['wav', 'mp3', 'm4a', 'aac', 'flac', 'ogg'] }],
    });
    if (r.canceled || !r.filePaths[0]) return { canceled: true };
    const src = r.filePaths[0];
    const id = newId();
    fs.mkdirSync(mdir(id), { recursive: true });
    const ext = path.extname(src).toLowerCase();
    fs.copyFileSync(src, path.join(mdir(id), 'audio-original' + ext));
    let recordedAt = Date.now();
    try { recordedAt = fs.statSync(src).mtimeMs; } catch { /* noop */ }
    const m = { id, name: path.basename(src, ext).slice(0, 200), createdAt: Date.now(), recordedAt, durationSec: 0, status: 'recorded' };
    saveMeta(id, m);
    try { await ensure16k(id); } catch (e) { m.status = 'error'; m.error = e.message; saveMeta(id, m); }
    return meta(id);
  });

  // recording
  ipcMain.handle('record:start', (_e, id, sampleRate) => {
    const sr = Math.floor(Number(sampleRate));
    if (!isFinite(sr) || sr < 8000 || sr > 192000) throw new Error('不正なサンプルレート');
    const m = meta(id); if (!m) throw new Error('会議が見つかりません');
    if (recorders.has(id)) throw new Error('既に録音中です');
    const writer = new WavWriter(path.join(mdir(id), 'audio-original.wav'), sr, 1);
    recorders.set(id, { writer });
    m.status = 'recording'; m.recordedAt = Date.now(); m.sampleRate = sr; saveMeta(id, m);
    return true;
  });
  ipcMain.on('record:chunk', (_e, id, buf) => {
    const r = recorders.get(id);
    if (!r || !(buf instanceof ArrayBuffer)) return;
    try { r.writer.append(float32ToInt16Buffer(new Float32Array(buf))); } catch { /* ディスクフル等はstopで検知 */ }
  });
  ipcMain.handle('record:stop', async (_e, id) => {
    const r = recorders.get(id);
    if (!r) throw new Error('録音していません');
    recorders.delete(id);
    r.writer.close();
    const m = meta(id);
    m.durationSec = Math.round(r.writer.durationSec);
    m.status = 'recorded'; saveMeta(id, m);
    try { await ensure16k(id); } catch (e) { m.status = 'error'; m.error = e.message; saveMeta(id, m); }
    return meta(id);
  });

  // pipeline
  ipcMain.handle('pipeline:run', (_e, id, opts) => {
    assertId(id);
    if (pipelines.has(id)) throw new Error('既に処理中です');
    runPipeline(id, opts || {});
    return true;
  });
  ipcMain.handle('pipeline:cancel', (_e, id) => {
    const st = pipelines.get(assertId(id));
    if (!st) return false;
    st.cancelled = true;
    for (const p of st.procs) { try { p.kill(); } catch { /* noop */ } }
    return true;
  });
  ipcMain.handle('pipeline:rediarize', async (_e, id, numSpeakers) => {
    assertId(id);
    const dir = mdir(id);
    const tr = readJson(path.join(dir, 'transcript.json'));
    if (!tr) throw new Error('先に文字起こしを実行してください');
    const s = settings.load(); const p = settings.paths(s);
    const wav = await ensure16k(id);
    progress({ id, stage: 'diarize', percent: 0, message: '話者分離をやり直し中' });
    const d = diarize.run({ nodeExe: p.nodeExe, wavPath: wav, segModel: p.segModel, embModel: p.embModel, numSpeakers: Number(numSpeakers) || 0, onStage: (msg) => progress({ id, stage: 'diarize', percent: 50, message: msg }) });
    const diarSegs = await d.promise;
    const asr = tr.segments.map(({ start, end, text }) => ({ start, end, text }));
    const segments = assignSpeakers(asr, diarSegs);
    const speakers = {};
    for (const l of speakerList(segments)) speakers[l] = (tr.speakers && tr.speakers[l]) || '';
    writeJson(path.join(dir, 'transcript.json'), { segments, speakers, diarSegments: diarSegs });
    progress({ id, stage: 'done', percent: 100, message: '話者分離を更新しました' });
    return true;
  });

  // data save
  ipcMain.handle('transcript:save', (_e, id, tr) => {
    if (!tr || !Array.isArray(tr.segments)) throw new Error('不正な発言録データ');
    const clean = {
      segments: tr.segments.map((s, i) => ({
        id: String(s.id || 'seg_' + i), start: Number(s.start) || 0, end: Number(s.end) || 0,
        text: String(s.text || '').slice(0, 10000), speaker: String(s.speaker || 'SPEAKER_00').slice(0, 40),
      })),
      speakers: Object.fromEntries(Object.entries(tr.speakers || {}).map(([k, v]) => [String(k).slice(0, 40), String(v).slice(0, 100)])),
      diarSegments: Array.isArray(tr.diarSegments) ? tr.diarSegments : [],
    };
    writeJson(path.join(mdir(id), 'transcript.json'), clean);
    return true;
  });
  ipcMain.handle('minutes:save', (_e, id, mn) => {
    if (!mn || typeof mn !== 'object') throw new Error('不正な議事録データ');
    writeJson(path.join(mdir(id), 'minutes.json'), mn);
    return true;
  });
  ipcMain.handle('minutes:renderPreview', (_e, payload) => {
    const t = getTemplate(payload.templateId);
    return renderMinutes(payload.templateContent != null ? payload.templateContent : t.content,
      payload.minutes, payload.segments, payload.speakerNames);
  });

  // templates
  ipcMain.handle('templates:list', () => listTemplates());
  ipcMain.handle('templates:save', (_e, tpl) => {
    const id = tpl.id && /^[a-z0-9_]{1,40}$/.test(tpl.id) ? tpl.id : 't_' + Date.now().toString(36);
    writeJson(path.join(settings.templatesRoot(), id + '.json'), {
      id, name: String(tpl.name || '無題').slice(0, 100), content: String(tpl.content || '').slice(0, 100000), updatedAt: Date.now(),
    });
    return { id, list: listTemplates() };
  });
  ipcMain.handle('templates:delete', (_e, tid) => {
    if (tid === 'default') throw new Error('標準テンプレートは削除できません');
    if (!/^[a-z0-9_]{1,40}$/.test(String(tid))) throw new Error('不正なテンプレートID');
    fs.rmSync(path.join(settings.templatesRoot(), tid + '.json'), { force: true });
    return listTemplates();
  });

  // export
  ipcMain.handle('export:file', async (_e, id, kind) => {
    assertId(id);
    if (!['md', 'txt', 'docx'].includes(kind)) throw new Error('不正な出力形式');
    const dir = mdir(id);
    const tr = readJson(path.join(dir, 'transcript.json')) || { segments: [], speakers: {} };
    const mn = readJson(path.join(dir, 'minutes.json'));
    if (!mn) throw new Error('議事録データがありません');
    const safe = (mn.title || '議事録').replace(/[\\/:*?"<>|]/g, '_');
    const r = await dialog.showSaveDialog(win, { defaultPath: `${safe}.${kind}` });
    if (r.canceled || !r.filePath) return { canceled: true };
    const names = tr.speakers || {};
    if (kind === 'docx') {
      await exporters.exportDocx(r.filePath, mn, tr.segments, names);
    } else {
      const t = getTemplate(mn.templateId);
      const { text } = renderMinutes(t.content, mn, tr.segments, names);
      if (kind === 'md') await exporters.exportMd(r.filePath, text);
      else await exporters.exportTxt(r.filePath, text);
    }
    shell.showItemInFolder(r.filePath);
    return { path: r.filePath };
  });
}

function sanitizeSettings(s) {
  const out = {};
  if (typeof s.binDir === 'string') out.binDir = s.binDir;
  if (typeof s.modelsDir === 'string') out.modelsDir = s.modelsDir;
  if (typeof s.whisperModel === 'string' && /^ggml-[\w.\-]+\.bin$/i.test(s.whisperModel)) out.whisperModel = s.whisperModel;
  if (typeof s.embModel === 'string' && /^[\w.\-]+\.onnx$/i.test(s.embModel)) out.embModel = s.embModel;
  const th = Number(s.threads); if (th >= 1 && th <= 64) out.threads = Math.floor(th);
  const ns = Number(s.defaultNumSpeakers); if (ns >= 0 && ns <= 30) out.defaultNumSpeakers = Math.floor(ns);
  return out;
}

module.exports = { init, findOriginalAudio, wav16Path };
