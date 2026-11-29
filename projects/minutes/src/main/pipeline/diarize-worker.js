'use strict';
// stdin: JSON設定 → stdout: 1行JSON結果
// sherpa-onnx-node をここでのみ require（main プロセス非依存・クラッシュ隔離）
function out(obj) { process.stdout.write(JSON.stringify(obj) + '\n'); }

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => { input += d; });
process.stdin.on('end', () => {
  let cfg;
  try { cfg = JSON.parse(input); } catch (e) { out({ type: 'error', message: '設定JSON不正: ' + e.message }); process.exit(1); }
  try {
    out({ type: 'stage', message: 'モデル読み込み中' });
    const sherpa = require('sherpa-onnx-node');
    const numClusters = Number(cfg.numSpeakers) > 0 ? Number(cfg.numSpeakers) : -1;
    const sd = new sherpa.OfflineSpeakerDiarization({
      segmentation: { pyannote: { model: cfg.segModel } },
      embedding: { model: cfg.embModel },
      clustering: { numClusters, threshold: cfg.threshold != null ? Number(cfg.threshold) : 0.5 },
      minDurationOn: 0.2,
      minDurationOff: 0.5,
    });
    const wave = sherpa.readWave(cfg.wavPath);
    if (sd.sampleRate !== wave.sampleRate) {
      out({ type: 'error', message: `サンプルレート不一致: 要求${sd.sampleRate} / 入力${wave.sampleRate}` });
      process.exit(1);
    }
    out({ type: 'stage', message: '話者分離 実行中（音声長に応じ数分かかります）' });
    const raw = sd.process(wave.samples);
    // フィールド名の揺れに防御的対応（start/end秒・speaker番号想定）
    const segments = (raw || []).map((s) => ({
      start: Number(s.start != null ? s.start : s.begin),
      end: Number(s.end),
      speaker: 'SPEAKER_' + String(Number(s.speaker != null ? s.speaker : s.label || 0)).padStart(2, '0'),
    })).filter((s) => isFinite(s.start) && isFinite(s.end));
    out({ type: 'result', segments });
    process.exit(0);
  } catch (e) {
    out({ type: 'error', message: e && e.message ? e.message : String(e) });
    process.exit(1);
  }
});
