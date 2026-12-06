const { app, ipcMain, BrowserWindow } = require('electron');
const { autoUpdater } = require('electron-updater');

function publish(status) {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('app:update-status', status);
  }
}

autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = false;
autoUpdater.allowDowngrade = false;
autoUpdater.on('checking-for-update', () => publish({ state: 'checking', message: 'جارٍ فحص تحديثات البرنامج...' }));
autoUpdater.on('update-available', info => {
  const num = v => String(v).split('.').map(Number);
  const a = num(info.version), b = num(app.getVersion());
  let newer = false;
  for (let i = 0; i < Math.max(a.length, b.length); i++) { const x = a[i] || 0, y = b[i] || 0; if (x !== y) { newer = x > y; break; } }
  if (!newer) { publish({ state: 'current', message: 'البرنامج محدث إلى آخر إصدار.' }); return; }
  publish({ state: 'available', version: info.version, message: 'فيه تحديث جديد.' });
});
autoUpdater.on('download-progress', p => publish({ state: 'downloading', percent: Math.round(p.percent), message: 'جارٍ تنزيل التحديث...' }));
autoUpdater.on('update-downloaded', info => publish({ state: 'downloaded', version: info.version, message: 'التحديث جاهز. أعد تشغيل البرنامج لتثبيته.' }));
autoUpdater.on('update-not-available', () => publish({ state: 'current', message: 'البرنامج محدث إلى آخر إصدار.' }));
autoUpdater.on('error', err => {
  const raw = String(err?.message || err);
  // أخطاء الشبكة لا تُعرض كنص تقني مخيف؛ زر «فحص الشبكة» يعرض السبب الدقيق
  const message = /ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|ERR_CONNECTION|ERR_TIMED_OUT|ENOTFOUND|EAI_AGAIN/i.test(raw)
    ? 'تعذر فحص التحديثات: الجهاز مش قادر يوصل بالإنترنت. اضغط «فحص الشبكة».'
    : 'تعذر فحص التحديثات: ' + raw.slice(0, 180);
  publish({ state: 'error', message });
});

ipcMain.handle('app:check-for-updates', async () => {
  if (!app.isPackaged || process.platform !== 'win32') return { state: 'unsupported', message: 'التحديث التلقائي متاح لنسخة Windows المثبتة.' };
  try { await autoUpdater.checkForUpdates(); return { state: 'checking', message: 'جارٍ فحص التحديثات...' }; }
  catch (err) { return { state: 'error', message: String(err?.message || err) }; }
});
ipcMain.handle('app:version', () => app.getVersion());
ipcMain.handle('app:download-update', async () => { await autoUpdater.downloadUpdate(); return true; });
ipcMain.handle('app:install-update', () => {
  if (app.isPackaged && process.platform === 'win32') autoUpdater.quitAndInstall();
  return true;
});

app.whenReady().then(() => {
  if (app.isPackaged && process.platform === 'win32') {
    setTimeout(() => autoUpdater.checkForUpdates().catch(() => {}), 5000);
    setInterval(() => autoUpdater.checkForUpdates().catch(() => {}), 6 * 60 * 60 * 1000);
  }
});
