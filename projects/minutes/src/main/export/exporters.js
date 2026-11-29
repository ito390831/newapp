'use strict';
const fs = require('fs');
const { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType } = require('docx');
const { fmtTime } = require('../pipeline/merge');
const { NONE } = require('../pipeline/minutes');

const GREEN = '00693E';
const RED = 'C8102E';

async function exportMd(outPath, renderedText) {
  fs.writeFileSync(outPath, renderedText, 'utf8');
}

async function exportTxt(outPath, renderedText) {
  const plain = renderedText
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/^- \[ \] /gm, '・')
    .replace(/^- /gm, '・');
  fs.writeFileSync(outPath, plain, 'utf8');
}

function h(text) {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    spacing: { before: 240, after: 120 },
    children: [new TextRun({ text, color: GREEN, bold: true })],
  });
}
function p(text, opts = {}) {
  return new Paragraph({ children: [new TextRun({ text, ...opts })], spacing: { after: 60 } });
}
function multi(text) {
  const t = (text || '').trim() || NONE;
  return t.split(/\r?\n/).map((line) => p(line));
}

async function exportDocx(outPath, minutes, segments, speakerNames) {
  const m = minutes || {};
  const name = (label) => (speakerNames && speakerNames[label]) || label;
  const children = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 240 },
      children: [new TextRun({ text: m.title || '議事録', bold: true, size: 36, color: GREEN })],
    }),
    p(`日時：${m.date || ''} ${[m.timeStart, m.timeEnd].filter(Boolean).join('〜')}`),
    p(`場所：${m.location || ''}`),
    p(`出席者：${m.attendees || ''}`),
    h('議題'),
    ...multi(m.agenda),
    h('決定事項'),
    ...((m.decisions || []).length
      ? m.decisions.map((d) => p('・' + d.text))
      : [p(NONE)]),
    h('TODO'),
    ...((m.todos || []).length
      ? m.todos.map((t) => {
          const extra = [t.owner ? `担当：${t.owner}` : '', t.due ? `期限：${t.due}` : ''].filter(Boolean).join(' ／ ');
          return p(`□ ${t.text}${extra ? `（${extra}）` : ''}`);
        })
      : [p(NONE)]),
    h('備考'),
    ...multi(m.notes),
    h('発言録'),
    ...(segments || []).map((s) => new Paragraph({
      spacing: { after: 40 },
      children: [
        new TextRun({ text: `[${fmtTime(s.start)}] `, color: '888888' }),
        new TextRun({ text: name(s.speaker), bold: true, color: RED }),
        new TextRun({ text: '：' + s.text }),
      ],
    })),
  ];
  const doc = new Document({
    styles: { default: { document: { run: { font: 'Yu Gothic', size: 21 } } } },
    sections: [{ children }],
  });
  const buf = await Packer.toBuffer(doc);
  fs.writeFileSync(outPath, buf);
}

module.exports = { exportMd, exportTxt, exportDocx };
