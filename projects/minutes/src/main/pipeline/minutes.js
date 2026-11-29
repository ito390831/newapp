'use strict';
const { buildTranscriptMd, fmtTime } = require('./merge');

function newMinutes({ name, recordedAt, durationSec, speakerLabels }) {
  const d = recordedAt ? new Date(recordedAt) : new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const timeStart = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  let timeEnd = '';
  if (durationSec) {
    const e = new Date(d.getTime() + durationSec * 1000);
    timeEnd = `${pad(e.getHours())}:${pad(e.getMinutes())}`;
  }
  return {
    title: name || `会議 ${date}`,
    date, timeStart, timeEnd,
    location: '',
    attendees: (speakerLabels || []).join('、'),
    agenda: '',
    decisions: [],
    todos: [],
    notes: '',
    templateId: 'default',
  };
}

/** {{var}}置換。未知変数は空置換し一覧を返す */
function renderTemplate(tpl, vars) {
  const unknown = [];
  const text = String(tpl).replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key) => {
    if (Object.prototype.hasOwnProperty.call(vars, key)) return vars[key];
    unknown.push(key);
    return '';
  });
  return { text, unknown };
}

const NONE = '（なし）';

function buildVars(minutes, transcriptSegments, speakerNames) {
  const m = minutes || {};
  const dec = (m.decisions || []).map((d) => `- ${d.text}`).join('\n') || NONE;
  const todos = (m.todos || []).map((t) => {
    const extra = [t.owner ? `担当：${t.owner}` : '', t.due ? `期限：${t.due}` : ''].filter(Boolean).join(' ／ ');
    return `- [ ] ${t.text}${extra ? `（${extra}）` : ''}`;
  }).join('\n') || NONE;
  return {
    title: m.title || '',
    date: m.date || '',
    time_range: [m.timeStart, m.timeEnd].filter(Boolean).join('〜'),
    location: m.location || '',
    attendees: m.attendees || '',
    agenda: m.agenda || NONE,
    decisions: dec,
    todos,
    notes: m.notes || NONE,
    transcript: buildTranscriptMd(transcriptSegments || [], speakerNames || {}),
    duration: transcriptSegments && transcriptSegments.length
      ? fmtTime(transcriptSegments[transcriptSegments.length - 1].end)
      : '',
  };
}

function renderMinutes(templateContent, minutes, transcriptSegments, speakerNames) {
  return renderTemplate(templateContent, buildVars(minutes, transcriptSegments, speakerNames));
}

module.exports = { newMinutes, renderTemplate, buildVars, renderMinutes, NONE };
