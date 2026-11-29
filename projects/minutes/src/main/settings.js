'use strict';
const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const { binName } = require('./pipeline/transcribe');

const DEFAULT_EMB = '3dspeaker_speech_eres2net_base_sv_zh-cn_3dspeaker_16k.onnx';
const SEG_DIR = 'sherpa-onnx-pyannote-segmentation-3-0';

function userData() { return app.getPath('userData'); }
function settingsPath() { return path.join(userData(), 'settings.json'); }
function meetingsRoot() { return path.join(userData(), 'meetings'); }
function templatesRoot() { return path.join(userData(), 'templates'); }

function defaults() {
  return {
    binDir: path.join(userData(), 'bin'),
    modelsDir: path.join(userData(), 'models'),
    whisperModel: 'ggml-medium.bin',
    embModel: DEFAULT_EMB,
    threads: 4,
    defaultNumSpeakers: 0, // 0=自動
    lang: 'ja',
  };
}

function ensureDirs(s) {
  for (const d of [s.binDir, s.modelsDir, meetingsRoot(), templatesRoot()]) {
    fs.mkdirSync(d, { recursive: true });
  }
}

function load() {
  let s = defaults();
  try {
    if (fs.existsSync(settingsPath())) {
      s = { ...s, ...JSON.parse(fs.readFileSync(settingsPath(), 'utf8')) };
    }
  } catch { /* 破損時はデフォルト */ }
  ensureDirs(s);
  return s;
}

function save(s) {
  const merged = { ...load(), ...s };
  fs.writeFileSync(settingsPath(), JSON.stringify(merged, null, 2), 'utf8');
  ensureDirs(merged);
  return merged;
}

function listWhisperModels(s) {
  try {
    return fs.readdirSync(s.modelsDir).filter((f) => /^ggml-.*\.bin$/i.test(f)).sort();
  } catch { return []; }
}

function paths(s) {
  return {
    whisperExe: path.join(s.binDir, binName()),
    ffmpegExe: path.join(s.binDir, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'),
    nodeExe: path.join(s.binDir, process.platform === 'win32' ? 'node.exe' : 'node'),
    whisperModel: path.join(s.modelsDir, s.whisperModel),
    segModel: path.join(s.modelsDir, SEG_DIR, 'model.onnx'),
    embModel: path.join(s.modelsDir, s.embModel),
  };
}

function check(s) {
  const p = paths(s);
  return {
    binDir: s.binDir,
    modelsDir: s.modelsDir,
    whisperExe: fs.existsSync(p.whisperExe),
    ffmpeg: fs.existsSync(p.ffmpegExe),
    nodeExe: fs.existsSync(p.nodeExe),
    whisperModel: fs.existsSync(p.whisperModel),
    segModel: fs.existsSync(p.segModel),
    embModel: fs.existsSync(p.embModel),
    models: listWhisperModels(s),
  };
}

module.exports = { load, save, check, paths, meetingsRoot, templatesRoot, DEFAULT_EMB, SEG_DIR };
