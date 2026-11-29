'use strict';
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

/** asar内→unpacked実パスへ（asarUnpack: src/main/pipeline/** 前提） */
function workerPath() {
  return path.join(__dirname, 'diarize-worker.js').replace('app.asar', 'app.asar.unpacked');
}

/**
 * @param {string} nodeExe 本物のNode.js実行ファイルパス（Electron本体は使わない）
 *   理由: sherpa-onnx-nodeのネイティブ(.node)モジュールをElectron同梱V8でdlopenすると
 *   "External buffers are not allowed" で失敗する（Electronの独自V8ビルドの制約）。
 *   ELECTRON_RUN_AS_NODE=1 でも electron.exe 自体のV8である限り解消しないため、
 *   別途配置した本物の node.exe で子プロセスを起動する。
 * @returns {{proc, promise}} promise→[{start,end,speaker}]
 */
function run({ nodeExe, wavPath, segModel, embModel, numSpeakers, threshold, onStage }) {
  if (!fs.existsSync(nodeExe)) throw new Error(`node.exe が見つかりません: ${nodeExe}\nbin/README.txt の手順で配置してください`);
  if (!fs.existsSync(segModel)) throw new Error(`話者分離セグメンテーションモデルが見つかりません: ${segModel}\nmodels/README.txt の手順で配置してください`);
  if (!fs.existsSync(embModel)) throw new Error(`話者埋め込みモデルが見つかりません: ${embModel}\nmodels/README.txt の手順で配置してください`);
  const proc = spawn(nodeExe, [workerPath()], { windowsHide: true });
  proc.stdin.write(JSON.stringify({ wavPath, segModel, embModel, numSpeakers, threshold }));
  proc.stdin.end();
  let buf = '';
  let result = null;
  let errMsg = '';
  let errTail = '';
  proc.stderr.on('data', (d) => { errTail = (errTail + d.toString()).slice(-2000); });
  proc.stdout.on('data', (d) => {
    buf += d.toString();
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (!line) continue;
      let msg;
      try { msg = JSON.parse(line); } catch { continue; }
      if (msg.type === 'stage' && onStage) onStage(msg.message);
      else if (msg.type === 'result') result = msg.segments;
      else if (msg.type === 'error') errMsg = msg.message;
    }
  });
  const promise = new Promise((resolve, reject) => {
    proc.on('error', (e) => reject(new Error('話者分離ワーカー起動失敗: ' + e.message)));
    proc.on('close', (code, signal) => {
      if (signal) return reject(new Error('話者分離中断: ' + signal));
      if (result) return resolve(result);
      reject(new Error('話者分離失敗: ' + (errMsg || `code=${code} ${errTail}`)));
    });
  });
  return { proc, promise };
}

module.exports = { run, workerPath };
