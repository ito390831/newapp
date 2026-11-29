'use strict';
const { app, BrowserWindow, protocol, session } = require('electron');
const path = require('path');
const ipc = require('./ipc');

if (!app.requestSingleInstanceLock()) app.quit();

let win = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 980,
    minHeight: 640,
    backgroundColor: '#FBF7EF',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  ipc.init(win);
}

app.whenReady().then(() => {
  // 音声再生用ローカルプロトコル（Rangeリクエスト対応のためregisterFileProtocolを使用）
  protocol.registerFileProtocol('appmedia', (request, callback) => {
    try {
      const id = new URL(request.url).hostname; // appmedia://<meetingId>
      const p = ipc.findOriginalAudio(id) || ipc.wav16Path(id);
      callback({ path: p });
    } catch {
      callback({ error: -6 }); // FILE_NOT_FOUND
    }
  });
  // マイク権限（Electronはmedia要求をここで許可制御）
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => {
    cb(permission === 'media');
  });
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
