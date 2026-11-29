'use strict';
const fs = require('fs');

/** 逐次書き込みWAVライター（PCM16）。append毎にヘッダ更新→クラッシュ時も直前まで再生可能 */
class WavWriter {
  constructor(filePath, sampleRate, channels = 1) {
    this.filePath = filePath;
    this.sampleRate = sampleRate;
    this.channels = channels;
    this.dataLen = 0;
    this.fd = fs.openSync(filePath, 'w');
    fs.writeSync(this.fd, this._header());
  }
  _header() {
    const h = Buffer.alloc(44);
    const byteRate = this.sampleRate * this.channels * 2;
    h.write('RIFF', 0);
    h.writeUInt32LE(36 + this.dataLen, 4);
    h.write('WAVE', 8);
    h.write('fmt ', 12);
    h.writeUInt32LE(16, 16);
    h.writeUInt16LE(1, 20);              // PCM
    h.writeUInt16LE(this.channels, 22);
    h.writeUInt32LE(this.sampleRate, 24);
    h.writeUInt32LE(byteRate, 28);
    h.writeUInt16LE(this.channels * 2, 32);
    h.writeUInt16LE(16, 34);
    h.write('data', 36);
    h.writeUInt32LE(this.dataLen, 40);
    return h;
  }
  /** @param {Buffer} int16Buf PCM16LEバッファ */
  append(int16Buf) {
    fs.writeSync(this.fd, int16Buf, 0, int16Buf.length, 44 + this.dataLen);
    this.dataLen += int16Buf.length;
    this._updateHeader();
  }
  _updateHeader() {
    const b4 = Buffer.alloc(4);
    b4.writeUInt32LE(36 + this.dataLen, 0);
    fs.writeSync(this.fd, b4, 0, 4, 4);
    b4.writeUInt32LE(this.dataLen, 0);
    fs.writeSync(this.fd, b4, 0, 4, 40);
  }
  close() {
    this._updateHeader();
    fs.closeSync(this.fd);
    this.fd = null;
  }
  get durationSec() { return this.dataLen / 2 / this.channels / this.sampleRate; }
}

/** Float32Array(-1..1) → PCM16LE Buffer */
function float32ToInt16Buffer(f32) {
  const buf = Buffer.alloc(f32.length * 2);
  for (let i = 0; i < f32.length; i++) {
    let s = Math.max(-1, Math.min(1, f32[i]));
    buf.writeInt16LE((s < 0 ? s * 0x8000 : s * 0x7fff) | 0, i * 2);
  }
  return buf;
}

/** WAV(PCM16 / EXTENSIBLE-16bit)読み込み。chunk走査でLIST等はスキップ */
function readWavPcm16(filePath) {
  const b = fs.readFileSync(filePath);
  if (b.length < 44 || b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('WAV形式ではありません: ' + filePath);
  }
  let pos = 12, fmt = null, data = null;
  while (pos + 8 <= b.length) {
    const id = b.toString('ascii', pos, pos + 4);
    const size = b.readUInt32LE(pos + 4);
    const body = pos + 8;
    if (id === 'fmt ') {
      fmt = {
        audioFormat: b.readUInt16LE(body),
        channels: b.readUInt16LE(body + 2),
        sampleRate: b.readUInt32LE(body + 4),
        bits: b.readUInt16LE(body + 14),
      };
    } else if (id === 'data') {
      data = b.subarray(body, Math.min(body + size, b.length));
    }
    pos = body + size + (size % 2);
  }
  if (!fmt || !data) throw new Error('fmt/dataチャンクが見つかりません');
  const okFormat = fmt.audioFormat === 1 || fmt.audioFormat === 0xfffe;
  if (!okFormat || fmt.bits !== 16) {
    throw new Error(`未対応WAV(format=${fmt.audioFormat}, bits=${fmt.bits})。ffmpegで変換してください`);
  }
  const samples = new Int16Array(data.buffer, data.byteOffset, Math.floor(data.length / 2));
  return { sampleRate: fmt.sampleRate, channels: fmt.channels, samples: Int16Array.from(samples) };
}

/** 多chインターリーブ→モノラル平均 */
function mixToMono(samples, channels) {
  if (channels === 1) return samples;
  const n = Math.floor(samples.length / channels);
  const out = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    let acc = 0;
    for (let c = 0; c < channels; c++) acc += samples[i * channels + c];
    out[i] = acc / channels;
  }
  return out;
}

/** 線形補間リサンプル（ASR用途では十分） */
function resampleInt16(samples, fromRate, toRate) {
  if (fromRate === toRate) return samples;
  const n = Math.floor(samples.length * toRate / fromRate);
  const out = new Int16Array(n);
  const ratio = fromRate / toRate;
  for (let i = 0; i < n; i++) {
    const src = i * ratio;
    const i0 = Math.floor(src);
    const i1 = Math.min(i0 + 1, samples.length - 1);
    const t = src - i0;
    out[i] = samples[i0] * (1 - t) + samples[i1] * t;
  }
  return out;
}

function writeWavInt16(filePath, samples, sampleRate) {
  const w = new WavWriter(filePath, sampleRate, 1);
  w.append(Buffer.from(samples.buffer, samples.byteOffset, samples.length * 2));
  w.close();
}

/** 任意PCM16 WAV → 16kHzモノラルWAV。durationSecを返す */
function normalizeTo16kMono(inPath, outPath) {
  const { sampleRate, channels, samples } = readWavPcm16(inPath);
  const mono = mixToMono(samples, channels);
  const res = resampleInt16(mono, sampleRate, 16000);
  writeWavInt16(outPath, res, 16000);
  return res.length / 16000;
}

module.exports = { WavWriter, float32ToInt16Buffer, readWavPcm16, mixToMono, resampleInt16, writeWavInt16, normalizeTo16kMono };
