'use strict';
class RecorderProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(8192);
    this.len = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) {
      let off = 0;
      while (off < ch.length) {
        const n = Math.min(ch.length - off, this.buf.length - this.len);
        this.buf.set(ch.subarray(off, off + n), this.len);
        this.len += n; off += n;
        if (this.len === this.buf.length) {
          const out = this.buf.slice(0);
          this.port.postMessage(out, [out.buffer]);
          this.len = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('recorder', RecorderProcessor);
