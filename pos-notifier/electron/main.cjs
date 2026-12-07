// REMONTADA — برنامج إشعارات أوردرات الموقع (برنامج صغير لوحده، بيقعد في التراي)
const { app, BrowserWindow, Tray, Menu, Notification, ipcMain, nativeImage, safeStorage } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const ICON = nativeImage.createFromBuffer(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAa0lEQVR42u2Xuw0AIAhEncB5HdZdtLcwfMNBuMTW9xrhHKOTLXPt8zthYDcRLthURAtXSVjBRRLWcLZEqIAXnCxBveiNiYAELBHJK0BNC9QVqP8KwgcRxCjubQhRSCAqGUQphajlMB+TjlcuePaFWGgr1u4AAAAASUVORK5CYII=', 'base64'));
const cfgFile = () => path.join(app.getPath('userData'), 'notifier.json');
const SB_URL = 'https://fkywyxiazbcbzqhlaqfm.supabase.co';
const SB_ANON = 'sb_publishable_bT_Y-bbtOCWzffKi7rQgKg_qKaq4Dn6';
let cfg = { feedUrl: 'https://remontada-sportswear.vercel.app/api/order-feed', sbUrl: SB_URL, lastSeen: '', pollSeconds: 30, openAtLogin: true };

// جلسة الأدمن: توكن التجديد بيتخزن مشفّر بمفتاح الويندوز (DPAPI)، والباسورد مش بيتحفظ خالص.
const sessFile = () => path.join(app.getPath('userData'), 'admin-session.bin');
let sess = { refresh: '', email: '' };
let access = '', accessExp = 0;

function loadSession() {
  try {
    const buf = fs.readFileSync(sessFile());
    if (!buf || !buf.length) return;
    const raw = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : buf.toString('utf8');
    const d = JSON.parse(raw);
    sess = { refresh: String(d.refresh || ''), email: String(d.email || '') };
  } catch { sess = { refresh: '', email: '' }; }
}
function saveSession() {
  try {
    const raw = JSON.stringify({ refresh: sess.refresh, email: sess.email });
    const buf = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(raw) : Buffer.from(raw, 'utf8');
    fs.writeFileSync(sessFile(), buf);
  } catch { }
}
function clearSession() { sess = { refresh: '', email: '' }; access = ''; accessExp = 0; try { fs.unlinkSync(sessFile()); } catch { } }
let win = null, tray = null, timer = null, busy = false, lastError = '', lastCheck = '', orders = [];
let pendingAlert = null, alertTimer = null;
const ordersFile = () => path.join(app.getPath('userData'), 'orders.json');
const loadOrders = () => { try { const a = JSON.parse(fs.readFileSync(ordersFile(), 'utf8')); if (Array.isArray(a)) orders = a.slice(0, 200); } catch {} };
const saveOrders = () => { try { fs.writeFileSync(ordersFile(), JSON.stringify(orders.slice(0, 200)), 'utf8'); } catch {} };
function clearAlerts() { pendingAlert = null; if (alertTimer) { clearInterval(alertTimer); alertTimer = null; } }

const load = () => { try { cfg = { ...cfg, ...JSON.parse(fs.readFileSync(cfgFile(), 'utf8')) }; } catch {} };
const save = () => { try { fs.writeFileSync(cfgFile(), JSON.stringify(cfg, null, 2), 'utf8'); } catch {} };
const money = (n) => new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 2 }).format(Number(n || 0)) + ' ج.م';

function itemsText(o) {
  const items = Array.isArray(o.items) ? o.items : [];
  return items.map((it) => (it.q || it.qty || 1) + '× ' + (it.t || it.productTitle || '') + (it.s || it.size ? ' (' + [it.s || it.size, it.c || it.colorName].filter(Boolean).join(' / ') + ')' : '')).join(' · ');
}
function addressText(o) { return [o.governorate, o.city, o.address].filter(Boolean).join(' — '); }
function bodyText(o) {
  return [
    'العميل: ' + (o.customer_name || '—') + ' — ' + (o.customer_phone || '—'),
    'العنوان: ' + (addressText(o) || '—'),
    itemsText(o),
    'الإجمالي: ' + money(o.total) + (o.payment_method ? ' · ' + o.payment_method : ''),
  ].join('\n');
}

function state() {
  return { cfg: { feedUrl: cfg.feedUrl, pollSeconds: cfg.pollSeconds, openAtLogin: !!cfg.openAtLogin, signedIn: !!sess.refresh, who: sess.email || '' }, lastError, lastCheck, orders: orders.slice(0, 100) };
}
function push() { if (win && !win.isDestroyed()) win.webContents.send('notifier:state', state()); }

function showWindow() {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function notify(o) {
  const title = 'أوردر جديد ' + (o.order_number || '');
  const body = bodyText(o);
  if (Notification.isSupported()) {
    const n = new Notification({ title, body, icon: ICON, silent: false, timeoutType: 'never' });
    n.on('click', () => { showWindow(); if (win) win.webContents.send('notifier:focus', o.order_number); });
    n.show();
  }
  if (win && !win.isDestroyed()) { win.flashFrame(true); win.webContents.send('notifier:new', o); }
  // الإشعار بيفضل يرن كل ٢٠ ثانية لحد ما البرنامج يتفتح
  pendingAlert = o;
  if (alertTimer) clearInterval(alertTimer);
  let repeats = 0;
  alertTimer = setInterval(() => {
    if (!pendingAlert || repeats++ >= 30) { clearAlerts(); return; }
    if (Notification.isSupported()) {
      const n2 = new Notification({ title: 'أوردر جديد ' + (pendingAlert.order_number || ''), body: bodyText(pendingAlert), icon: ICON, silent: false, timeoutType: 'never' });
      n2.on('click', () => { showWindow(); clearAlerts(); });
      n2.show();
    }
    if (win && !win.isDestroyed()) win.flashFrame(true);
  }, 20000);
}


function loginError(d, status) {
  const raw = String((d && (d.error_description || d.msg || d.error)) || '');
  if (/invalid login|invalid_grant|credentials/i.test(raw)) return 'الإيميل أو الباسورد غلط';
  if (/email not confirmed/i.test(raw)) return 'الإيميل مش متأكد على الموقع';
  if (/rate limit|too many/i.test(raw)) return 'محاولات كتير — استنى شوية وجرب تاني';
  if (!raw) return 'تعذر تسجيل الدخول' + (status ? ' (' + status + ')' : '');
  return raw;
}

async function sbLogin(email, password) {
  const r = await fetch((cfg.sbUrl || SB_URL) + '/auth/v1/token?grant_type=password', {
    method: 'POST',
    headers: { apikey: SB_ANON, 'content-type': 'application/json' },
    body: JSON.stringify({ email: String(email || '').trim(), password: String(password || '') }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(loginError(d, r.status));
  const role = d.user && d.user.app_metadata && d.user.app_metadata.role;
  if (role !== 'admin') throw new Error('الحساب ده مش حساب إدارة');
  access = d.access_token || '';
  accessExp = Date.now() + Math.max(60, Number(d.expires_in || 3600) - 60) * 1000;
  sess = { refresh: d.refresh_token || '', email: (d.user && d.user.email) || String(email || '').trim() };
  saveSession();
  return sess.email;
}

async function sbRefresh() {
  if (!sess.refresh) return false;
  try {
    const r = await fetch((cfg.sbUrl || SB_URL) + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      headers: { apikey: SB_ANON, 'content-type': 'application/json' },
      body: JSON.stringify({ refresh_token: sess.refresh }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) {
      // 400/401 معناها الجلسة اتلغت فعلًا. مشكلة نت منمسحش حاجة.
      if (r.status === 400 || r.status === 401 || r.status === 403) clearSession();
      return false;
    }
    access = d.access_token || '';
    accessExp = Date.now() + Math.max(60, Number(d.expires_in || 3600) - 60) * 1000;
    sess.refresh = d.refresh_token || sess.refresh;
    saveSession();
    return !!access;
  } catch { return false; }
}

async function ensureToken() {
  if (access && Date.now() < accessExp) return access;
  if (await sbRefresh()) return access;
  return '';
}

async function poll(manual) {
  if (busy) return state();
  if (!cfg.feedUrl) { lastError = 'محتاج رابط الأوردرات في الإعدادات'; push(); return state(); }
  busy = true;
  try {
    const u = new URL(cfg.feedUrl);
    if (cfg.lastSeen) u.searchParams.set('since', cfg.lastSeen);
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 15000);
    let tok = await ensureToken();
    if (!tok) throw new Error('محتاج دخول الأدمن — سجّل الدخول من الشاشة');
    let r = await fetch(u, { headers: { authorization: 'Bearer ' + tok, accept: 'application/json' }, signal: ctl.signal });
    if (r.status === 401 || r.status === 403) {
      if (await sbRefresh()) r = await fetch(u, { headers: { authorization: 'Bearer ' + access, accept: 'application/json' }, signal: ctl.signal });
    }
    clearTimeout(t);
    if (r.status === 401 || r.status === 403) throw new Error('الجلسة انتهت — سجّل الدخول من الشاشة');
    if (!r.ok) throw new Error('الموقع رد بـ ' + r.status);
    const data = await r.json();
    const list = Array.isArray(data.orders) ? data.orders : [];
    lastError = '';
    lastCheck = new Date().toISOString();
    if (list.length) {
      const firstRun = !cfg.lastSeen;
      if (!firstRun) for (const o of list) notify(o);
      const newest = list.reduce((acc, o) => (String(o.created_at || '') > acc ? String(o.created_at) : acc), cfg.lastSeen || '');
      cfg.lastSeen = newest;
      save();
      orders = [...list.slice().reverse(), ...orders].slice(0, 200);
      saveOrders();
    }
  } catch (e) {
    lastError = e.name === 'AbortError' ? 'الموقع مش بيرد (اتأخر)' : (e.message || 'فشل الاتصال');
  } finally {
    busy = false;
    push();
  }
  return state();
}

function schedule() {
  if (timer) clearInterval(timer);
  const ms = Math.max(10, Number(cfg.pollSeconds) || 30) * 1000;
  timer = setInterval(() => poll(false), ms);
}

function createWindow() {
  win = new BrowserWindow({
    width: 560, height: 720, show: false, autoHideMenuBar: true, icon: ICON,
    title: 'REMONTADA — إشعارات الأوردرات',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false },
  });
  win.loadFile(path.join(__dirname, 'ui.html'));
  win.on('close', (e) => { if (!app.isQuitting) { e.preventDefault(); win.hide(); } });
  win.on('focus', () => { win.flashFrame(false); clearAlerts(); });
}

function createTray() {
  tray = new Tray(ICON);
  tray.setToolTip('REMONTADA — إشعارات الأوردرات');
  const menu = Menu.buildFromTemplate([
    { label: 'فتح البرنامج', click: showWindow },
    { label: 'فحص الأوردرات الآن', click: () => poll(true) },
    { type: 'separator' },
    { label: 'تشغيل مع الويندوز', type: 'checkbox', checked: !!cfg.openAtLogin, click: (i) => { cfg.openAtLogin = i.checked; save(); try { app.setLoginItemSettings({ openAtLogin: !!cfg.openAtLogin }); } catch {} } },
    { type: 'separator' },
    { label: 'خروج', click: () => { app.isQuitting = true; app.quit(); } },
  ]);
  tray.setContextMenu(menu);
  tray.on('double-click', showWindow);
  tray.on('click', showWindow);
}

app.whenReady().then(() => {
  load();
  // نسخة قديمة كانت بتحفظ التوكنات في ملف عادي — بننقلها للخزنة المشفّرة ونمسحها
  if (cfg.refreshToken) {
    sess = { refresh: String(cfg.refreshToken), email: String(cfg.who || '') };
    saveSession();
    delete cfg.refreshToken; delete cfg.accessToken; delete cfg.tokenExp; delete cfg.who; delete cfg.key;
    save();
  }
  loadSession();
  loadOrders();
  try { app.setLoginItemSettings({ openAtLogin: !!cfg.openAtLogin }); } catch {}
  createWindow();
  createTray();
  if (orders.length) setTimeout(push, 400);
  poll(false);
  schedule();
  app.on('activate', showWindow);
});

app.on('window-all-closed', () => { /* البرنامج بيفضل في التراي */ });

ipcMain.handle('notifier:state', () => state());
ipcMain.handle('notifier:save', async (_e, next) => {
  if (next && typeof next === 'object') {
    if (typeof next.feedUrl === 'string') cfg.feedUrl = next.feedUrl.trim();
    if (next.pollSeconds) cfg.pollSeconds = Math.max(10, Math.min(300, Number(next.pollSeconds) || 30));
    if (typeof next.openAtLogin === 'boolean') { cfg.openAtLogin = next.openAtLogin; try { app.setLoginItemSettings({ openAtLogin: cfg.openAtLogin }); } catch {} }
    if (next.resetSeen) cfg.lastSeen = '';
    if (next.signOut) clearSession();
    save(); schedule();
  }
  poll(true);
  return state();
});
ipcMain.handle('notifier:check', () => poll(true));
ipcMain.handle('notifier:clear-alerts', () => { clearAlerts(); return true; });
ipcMain.handle('notifier:admin-login', async (_e, email, password) => {
  try {
    const who = await sbLogin(email, password);
    lastError = '';
    push();
    poll(true);
    return { ok: true, email: who };
  } catch (e) { return { ok: false, error: e.message || 'تعذر تسجيل الدخول' }; }
});
ipcMain.handle('notifier:admin-logout', () => { clearSession(); push(); return { ok: true }; });
ipcMain.handle('notifier:set-status', async (_e, orderNumber, status) => {
  try {
    const url = String(cfg.feedUrl || '').replace(/\/order-feed.*$/, '/notifier-status');
    const send = (t) => fetch(url, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + t, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ orderNumber: String(orderNumber), status: String(status) }),
    });
    let tok = await ensureToken();
    if (!tok) return { ok: false, needsLogin: true, error: 'محتاج دخول الأدمن' };
    let r = await send(tok);
    if (r.status === 401 || r.status === 403) {
      if (await sbRefresh()) r = await send(access);
    }
    const d = await r.json().catch(() => ({}));
    if (r.status === 401 || r.status === 403) return { ok: false, needsLogin: true, error: 'الجلسة انتهت — سجّل الدخول تاني' };
    if (!r.ok) return { ok: false, error: d.error || ('رد ' + r.status) };
    const o = orders.find((x) => String(x.order_number) === String(orderNumber));
    if (o) { o.status = String(status); saveOrders(); }
    push();
    return { ok: true, status: d.status || status };
  } catch (e) { return { ok: false, error: e.message || 'فشل' }; }
});
ipcMain.handle('notifier:open-external', async (_e, url) => { try { await require('electron').shell.openExternal(String(url || '')); return true; } catch { return false; } });
ipcMain.handle('notifier:open-order', async (_e, num) => {
  const o = orders.find((x) => x.order_number === num);
  if (o) { showWindow(); if (win) win.webContents.send('notifier:focus', num); }
  return true;
});
