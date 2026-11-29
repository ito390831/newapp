'use strict';

function fmtTime(sec) {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const p = (n) => String(n).padStart(2, '0');
  return `${p(h)}:${p(m)}:${p(s)}`;
}

/**
 * 各ASR区間に、時間重なり最大の話者を割当。重なりゼロは中心点最近傍。
 * @param {Array<{start,end,text}>} asrSegs 時刻昇順
 * @param {Array<{start,end,speaker}>} diarSegs
 * @returns {Array<{id,start,end,text,speaker}>}
 */
function assignSpeakers(asrSegs, diarSegs) {
  const diar = [...(diarSegs || [])].sort((a, b) => a.start - b.start);
  const out = [];
  let j = 0;
  asrSegs.forEach((seg, idx) => {
    while (j < diar.length && diar[j].end <= seg.start) j++;
    let best = null, bestOv = 0;
    for (let k = j; k < diar.length && diar[k].start < seg.end; k++) {
      const ov = Math.min(seg.end, diar[k].end) - Math.max(seg.start, diar[k].start);
      if (ov > bestOv) { bestOv = ov; best = diar[k].speaker; }
    }
    if (!best && diar.length) {
      const mid = (seg.start + seg.end) / 2;
      let bd = Infinity;
      for (const d of diar) {
        const dist = mid < d.start ? d.start - mid : mid > d.end ? mid - d.end : 0;
        if (dist < bd) { bd = dist; best = d.speaker; }
      }
    }
    out.push({ id: 'seg_' + idx, start: seg.start, end: seg.end, text: seg.text, speaker: best || 'SPEAKER_00' });
  });
  return out;
}

function speakerList(segments) {
  return [...new Set(segments.map((s) => s.speaker))].sort();
}

/** 発言録Markdown（話者名マップ適用） */
function buildTranscriptMd(segments, speakerNames) {
  const name = (label) => (speakerNames && speakerNames[label]) || label;
  return segments.map((s) => `- **${fmtTime(s.start)} ${name(s.speaker)}**：${s.text}`).join('\n');
}

module.exports = { assignSpeakers, speakerList, buildTranscriptMd, fmtTime };
