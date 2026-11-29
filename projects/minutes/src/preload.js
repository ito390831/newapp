'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const inv = (ch) => (...args) => ipcRenderer.invoke(ch, ...args);

contextBridge.exposeInMainWorld('api', {
  settingsGet: inv('settings:get'),
  settingsSave: inv('settings:save'),
  settingsCheck: inv('settings:check'),
  settingsPickDir: inv('settings:pickDir'),

  meetingsList: inv('meetings:list'),
  meetingsGet: inv('meetings:get'),
  meetingsUpdate: inv('meetings:update'),
  meetingsDelete: inv('meetings:delete'),
  meetingsCreateRecord: inv('meetings:createRecord'),
  meetingsCreateImport: inv('meetings:createImport'),

  recordStart: inv('record:start'),
  recordStop: inv('record:stop'),
  recordChunk: (id, arrayBuffer) => ipcRenderer.send('record:chunk', id, arrayBuffer),

  pipelineRun: inv('pipeline:run'),
  pipelineCancel: inv('pipeline:cancel'),
  pipelineRediarize: inv('pipeline:rediarize'),
  onPipelineProgress: (cb) => {
    const listener = (_e, payload) => cb(payload);
    ipcRenderer.on('pipeline:progress', listener);
    return () => ipcRenderer.removeListener('pipeline:progress', listener);
  },

  transcriptSave: inv('transcript:save'),
  minutesSave: inv('minutes:save'),
  minutesRenderPreview: inv('minutes:renderPreview'),

  templatesList: inv('templates:list'),
  templatesSave: inv('templates:save'),
  templatesDelete: inv('templates:delete'),

  exportFile: inv('export:file'),
});
