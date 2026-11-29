'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

function binName() { return process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli'; }

/** whisper.cpp出力JSON→segments。フィールドは cli.cpp output_json 準拠（一次ソース確認済） */
function parseWhisperJson(jsonText) {
  const j = JSON.parse(jsonText);
  const tr = j.transcription || [];
  const segs = [];
  for (const s of tr) {
    const text = (s.text || '').trim();
    if (!text) continue;
    segs.push({
      start: (s.offsets && s.offsets.from != null ? s.offsets.from : 0) / 1000,
      end: (s.offsets && s.offsets.to != null ? s.offsets.to : 0) / 1000,
      text,
    });
  }
  return segs;
}

/**
 * @returns {{proc, promise}} promise→segments[]
 */
function run({ binDir, modelPath, wavPath, threads, lang, onProgress, onStderr }) {
  const exe = path.join(binDir, binName());
  if (!fs.existsSync(exe)) throw new Error(`whisper-cli が見つかりません: ${exe}\nbin/README.txt の手順で配置してください`);
  if (!fs.existsSync(modelPath)) throw new Error(`モデルが見つかりません: ${modelPath}`);
  const outPrefix = wavPath.replace(/\.wav$/i, '') + '.whisper';
  const args = ['-m', modelPath, '-f', wavPath, '-l', lang || 'ja', '-t', String(threads || 4), '-oj', '-of', outPrefix, '-pp'];
  const proc = spawn(exe, args, { windowsHide: true });
  let errTail = '';
  proc.stderr.on('data', (d) => {
    const s = d.toString();
    errTail = (errTail + s).slice(-4000);
    if (onStderr) onStderr(s);
    let m;
    const re = /progress\s*=\s*(\d+)%/g;
    while ((m = re.exec(s)) !== null) { if (onProgress) onProgress(Number(m[1])); }
  });
  proc.stdout.on('data', () => {});
  const promise = new Promise((resolve, reject) => {
    proc.on('error', (e) => reject(new Error('whisper-cli起動失敗: ' + e.message)));
    proc.on('close', (code, signal) => {
      if (signal) return reject(new Error('whisper-cli中断: ' + signal));
      if (code !== 0) return reject(new Error(`whisper-cli異常終了(code=${code})\n${errTail}`));
      const jsonPath = outPrefix + '.json';
      if (!fs.existsSync(jsonPath)) return reject(new Error('whisper出力JSONが生成されませんでした: ' + jsonPath));
      try {
        resolve(parseWhisperJson(fs.readFileSync(jsonPath, 'utf8')));
      } catch (e) { reject(new Error('whisper JSONパース失敗: ' + e.message)); }
    });
  });
  return { proc, promise };
}

module.exports = { run, parseWhisperJson, binName };
