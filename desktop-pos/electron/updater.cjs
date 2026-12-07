const { app, ipcMain, BrowserWindow } = require('electron');
const { autoUpdater } = require('electron-updater');

let lastStatus = { state: 'idle', message: '' };
function publish(status) {
  lastStatus = status || lastStatus;
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('app:update-status', status);
  }
}
const CHECK_TIMEOUT_MS = 20000;
function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('انتهت مهلة فحص التحديثات (20 ثانية) — الجهاز مش قادر يوصل بموقع التحديثات')), ms))
  ]);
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
  if (!app.isPackaged || process.platform !== 'win32') return { state: 'unsupported', message: 'فحص التحديث متاح في نسخة Windows المثبتة.' };
  lastStatus = { state: 'checking', message: 'جارٍ فحص التحديثات...' };
  try {
    await withTimeout(autoUpdater.checkForUpdates(), CHECK_TIMEOUT_MS);
    return lastStatus;
  } catch (err) {
    const message = /ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|ERR_CONNECTION|ERR_TIMED_OUT|ENOTFOUND|EAI_AGAIN|مهلة/i.test(String(err?.message || err))
      ? 'تعذر فحص التحديثات: الجهاز مش قادر يوصل بموقع التحديثات. جرّب «فحص الشبكة» أو استنى لما النت يرجع.'
      : 'تعذر فحص التحديثات: ' + String(err?.message || err).slice(0, 180);
    publish({ state: 'error', message });
    return { state: 'error', message };
  }
});
ipcMain.handle('app:version', () => app.getVersion());
ipcMain.handle('app:download-update', async () => { await autoUpdater.downloadUpdate(); return true; });
ipcMain.handle('app:install-update', () => {
  if (app.isPackaged && process.platform === 'win32') autoUpdater.quitAndInstall();
  return true;
});

// مفيش فحص تلقائي للتحديث عند التشغيل — الفحص بيبدأ بس لما صاحب المحل يدوس «فحص التحديثات»

