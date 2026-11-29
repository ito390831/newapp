'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const wav = require('../src/main/pipeline/wav');
const { assignSpeakers, speakerList, buildTranscriptMd, fmtTime } = require('../src/main/pipeline/merge');
const { renderTemplate, newMinutes, renderMinutes } = require('../src/main/pipeline/minutes');
const { parseWhisperJson } = require('../src/main/pipeline/transcribe');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gjr-'));
let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); console.log('  OK   ' + name); pass++; }
  catch (e) { console.log('  NG   ' + name + '\n       → ' + e.message); fail++; }
}

console.log('[wav]');
t('WavWriter逐次書込→readWavPcm16で往復一致', () => {
  const p = path.join(tmp, 'a.wav');
  const w = new wav.WavWriter(p, 16000, 1);
  const f = new Float32Array(1600);
  for (let i = 0; i < f.length; i++) f[i] = Math.sin(i / 10) * 0.5;
  w.append(wav.float32ToInt16Buffer(f));
  w.append(wav.float32ToInt16Buffer(f));
  assert.ok(Math.abs(w.durationSec - 0.2) < 1e-6, 'durationSec=' + w.durationSec);
  w.close();
  const r = wav.readWavPcm16(p);
  assert.strictEqual(r.sampleRate, 16000);
  assert.strictEqual(r.channels, 1);
  assert.strictEqual(r.samples.length, 3200);
  assert.ok(Math.abs(r.samples[5] / 0x7fff - Math.sin(0.5) * 0.5) < 0.001);
});
t('close前のファイルも有効なWAV（クラッシュ耐性）', () => {
  const p = path.join(tmp, 'b.wav');
  const w = new wav.WavWriter(p, 16000, 1);
  w.append(wav.float32ToInt16Buffer(new Float32Array(800)));
  const r = wav.readWavPcm16(p); // closeせず読む
  assert.strictEqual(r.samples.length, 800);
  w.close();
});
t('44.1kHzステレオ→16kモノラル変換', () => {
  const src = path.join(tmp, 'c.wav');
  const n = 44100;
  const w = new wav.WavWriter(src, 44100, 2);
  const buf = Buffer.alloc(n * 2 * 2);
  for (let i = 0; i < n; i++) {
    const v = Math.round(Math.sin(i / 20) * 10000);
    buf.writeInt16LE(v, i * 4); buf.writeInt16LE(v, i * 4 + 2);
  }
  w.append(buf); w.close();
  const out = path.join(tmp, 'c16.wav');
  const dur = wav.normalizeTo16kMono(src, out);
  assert.ok(Math.abs(dur - 1) < 0.01, 'dur=' + dur);
  const r = wav.readWavPcm16(out);
  assert.strictEqual(r.sampleRate, 16000);
  assert.strictEqual(r.channels, 1);
  assert.strictEqual(r.samples.length, 16000);
});
t('非PCM/8bitは明示エラー', () => {
  const p = path.join(tmp, 'bad.wav');
  const b = Buffer.alloc(44);
  b.write('RIFF', 0); b.writeUInt32LE(36, 4); b.write('WAVE', 8);
  b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22); b.writeUInt32LE(16000, 24); b.writeUInt16LE(8, 34);
  b.write('data', 36); b.writeUInt32LE(0, 40);
  fs.writeFileSync(p, b);
  assert.throws(() => wav.readWavPcm16(p), /未対応WAV/);
});

console.log('[merge]');
const asr = [
  { start: 0, end: 2, text: 'こんにちは' },
  { start: 2.1, end: 4, text: '議題は納期です' },
  { start: 4.5, end: 6, text: '了解しました' },
  { start: 20, end: 21, text: '無音区間の外' },
];
const diar = [
  { start: 0, end: 2.05, speaker: 'SPEAKER_00' },
  { start: 2.1, end: 4.2, speaker: 'SPEAKER_01' },
  { start: 4.4, end: 6.1, speaker: 'SPEAKER_00' },
];
t('重なり最大の話者を割当', () => {
  const s = assignSpeakers(asr, diar);
  assert.deepStrictEqual(s.map((x) => x.speaker), ['SPEAKER_00', 'SPEAKER_01', 'SPEAKER_00', 'SPEAKER_00']);
});
t('部分重なりでも多い方を採用', () => {
  const s = assignSpeakers(
    [{ start: 1, end: 3, text: 'x' }],
    [{ start: 0, end: 1.4, speaker: 'SPEAKER_00' }, { start: 1.4, end: 5, speaker: 'SPEAKER_01' }]);
  assert.strictEqual(s[0].speaker, 'SPEAKER_01');
});
t('話者区間ゼロでも落ちない', () => {
  const s = assignSpeakers(asr, []);
  assert.strictEqual(s.length, 4);
  assert.strictEqual(s[0].speaker, 'SPEAKER_00');
});
t('speakerList / 発言録Markdown', () => {
  const s = assignSpeakers(asr, diar);
  assert.deepStrictEqual(speakerList(s), ['SPEAKER_00', 'SPEAKER_01']);
  const md = buildTranscriptMd(s, { SPEAKER_00: '田中', SPEAKER_01: '佐藤' });
  assert.ok(md.includes('**00:00:00 田中**：こんにちは'));
  assert.ok(md.includes('佐藤**：議題は納期です'));
  assert.ok(!md.includes('SPEAKER_'));
});
t('fmtTime 1時間超', () => assert.strictEqual(fmtTime(3725), '01:02:05'));

console.log('[minutes]');
t('{{var}}置換と未定義変数の検出', () => {
  const r = renderTemplate('A{{x}}B{{ y }}C{{zzz}}', { x: '1', y: '2' });
  assert.strictEqual(r.text, 'A1B2C');
  assert.deepStrictEqual(r.unknown, ['zzz']);
});
t('newMinutesの日時・出席者初期値', () => {
  const m = newMinutes({ name: '定例', recordedAt: new Date('2026-07-12T10:30:00').getTime(), durationSec: 3600, speakerLabels: ['SPEAKER_00', 'SPEAKER_01'] });
  assert.strictEqual(m.date, '2026-07-12');
  assert.strictEqual(m.timeStart, '10:30');
  assert.strictEqual(m.timeEnd, '11:30');
  assert.strictEqual(m.attendees, 'SPEAKER_00、SPEAKER_01');
});
t('テンプレ全体レンダリング（TODO・決定・空欄）', () => {
  const tpl = fs.readFileSync(path.join(__dirname, '..', 'templates', 'default.md'), 'utf8');
  const segs = assignSpeakers(asr, diar);
  const m = {
    title: '納期会議', date: '2026-07-12', timeStart: '10:00', timeEnd: '11:00',
    location: '第1会議室', attendees: '田中、佐藤', agenda: '',
    decisions: [{ text: '7/20出荷で確定' }],
    todos: [{ text: '客先へ連絡', owner: '田中', due: '7/15' }, { text: '在庫確認' }],
    notes: '',
  };
  const r = renderMinutes(tpl, m, segs, { SPEAKER_00: '田中', SPEAKER_01: '佐藤' });
  assert.ok(r.text.includes('# 納期会議'));
  assert.ok(r.text.includes('| 日時 | 2026-07-12 10:00〜11:00 |'));
  assert.ok(r.text.includes('- 7/20出荷で確定'));
  assert.ok(r.text.includes('- [ ] 客先へ連絡（担当：田中 ／ 期限：7/15）'));
  assert.ok(r.text.includes('- [ ] 在庫確認\n'));
  assert.ok(r.text.includes('（なし）')); // agenda/notes
  assert.ok(r.text.includes('田中**：こんにちは'));
  assert.deepStrictEqual(r.unknown, []);
  assert.ok(!/\{\{/.test(r.text), '未置換の変数が残存');
});

console.log('[transcribe]');
t('whisper.cpp JSON(-oj)パース: offsets ms → 秒', () => {
  const j = JSON.stringify({
    systeminfo: 'x', model: { type: 'medium' }, params: { language: 'ja' }, result: { language: 'ja' },
    transcription: [
      { timestamps: { from: '00:00:00,000', to: '00:00:02,500' }, offsets: { from: 0, to: 2500 }, text: ' こんにちは' },
      { timestamps: { from: '00:00:02,500', to: '00:00:04,000' }, offsets: { from: 2500, to: 4000 }, text: '  ' },
      { timestamps: { from: '00:00:04,000', to: '00:00:06,000' }, offsets: { from: 4000, to: 6000 }, text: '議題は納期' },
    ],
  });
  const segs = parseWhisperJson(j);
  assert.strictEqual(segs.length, 2, '空テキスト行が除去されていない');
  assert.deepStrictEqual(segs[0], { start: 0, end: 2.5, text: 'こんにちは' });
  assert.strictEqual(segs[1].start, 4);
});

console.log('[export]');
(async () => {
  const exporters = require('../src/main/export/exporters');
  const segs = assignSpeakers(asr, diar);
  const m = {
    title: '納期会議', date: '2026-07-12', timeStart: '10:00', timeEnd: '11:00',
    location: '第1会議室', attendees: '田中、佐藤', agenda: '納期調整',
    decisions: [{ text: '7/20出荷で確定' }], todos: [{ text: '客先へ連絡', owner: '田中', due: '7/15' }], notes: '',
  };
  const names = { SPEAKER_00: '田中', SPEAKER_01: '佐藤' };
  const dp = path.join(tmp, 'out.docx');
  await exporters.exportDocx(dp, m, segs, names);
  const size = fs.statSync(dp).size;
  const head = fs.readFileSync(dp).subarray(0, 2).toString('ascii');
  t('docx生成（ZIPシグネチャ・サイズ）', () => {
    assert.strictEqual(head, 'PK');
    assert.ok(size > 3000, 'size=' + size);
  });
  const tpl = fs.readFileSync(path.join(__dirname, '..', 'templates', 'default.md'), 'utf8');
  const { text } = renderMinutes(tpl, m, segs, names);
  const tp = path.join(tmp, 'out.txt');
  await exporters.exportTxt(tp, text);
  const txt = fs.readFileSync(tp, 'utf8');
  t('txt出力: Markdown記法除去', () => {
    assert.ok(!txt.includes('**'));
    assert.ok(!txt.includes('# '));
    assert.ok(txt.includes('・7/20出荷で確定'));
    assert.ok(txt.includes('納期会議'));
  });

  console.log(`\n合計: OK ${pass} / NG ${fail}`);
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})();
