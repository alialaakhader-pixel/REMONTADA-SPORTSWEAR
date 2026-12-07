// REMONTADA — برنامج إشعارات أوردرات الموقع (برنامج صغير لوحده، بيقعد في التراي)
const { app, BrowserWindow, Tray, Menu, Notification, ipcMain, nativeImage } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const ICON = nativeImage.createFromBuffer(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAa0lEQVR42u2Xuw0AIAhEncB5HdZdtLcwfMNBuMTW9xrhHKOTLXPt8zthYDcRLthURAtXSVjBRRLWcLZEqIAXnCxBveiNiYAELBHJK0BNC9QVqP8KwgcRxCjubQhRSCAqGUQphajlMB+TjlcuePaFWGgr1u4AAAAASUVORK5CYII=', 'base64'));
const cfgFile = () => path.join(app.getPath('userData'), 'notifier.json');
const SB_URL = 'https://fkywyxiazbcbzqhlaqfm.supabase.co';
const SB_ANON = 'sb_publishable_bT_Y-bbtOCWzffKi7rQgKg_qKaq4Dn6';
let cfg = { feedUrl: 'https://remontada-sportswear.vercel.app/api/order-feed', sbUrl: SB_URL, key: '__READ_KEY__', lastSeen: '', pollSeconds: 30, openAtLogin: true, accessToken: '', refreshToken: '', tokenExp: 0, who: '' };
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
  return { cfg: { feedUrl: cfg.feedUrl, hasKey: !!cfg.key, pollSeconds: cfg.pollSeconds, openAtLogin: !!cfg.openAtLogin, signedIn: !!(cfg.accessToken || cfg.refreshToken), who: cfg.who || '' }, lastError, lastCheck, orders: orders.slice(0, 100) };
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


async function sbLogin(email, password) {
  const r = await fetch((cfg.sbUrl || SB_URL) + '/auth/v1/token?grant_type=password', {
    method: 'POST',
    headers: { apikey: SB_ANON, 'content-type': 'application/json' },
    body: JSON.stringify({ email: String(email || '').trim(), password: String(password || '') }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    const raw = String(d.error_description || d.msg || d.error || '');
    const ar = /invalid login|invalid_grant|credentials/i.test(raw) ? 'الإيميل أو الباسورد غلط'
      : /email not confirmed/i.test(raw) ? 'الإيميل مش متأكد على الموقع'
      : /rate limit|too many/i.test(raw) ? 'محاولات كتير — استنى شوية وجرب تاني'
      : (raw || 'تعذر تسجيل الدخول');
    throw new Error(ar);
  }
  cfg.accessToken = d.access_token || '';
  cfg.refreshToken = d.refresh_token || '';
  cfg.tokenExp = Date.now() + (Number(d.expires_in || 3600) - 60) * 1000;
  cfg.who = (d.user && d.user.email) || String(email || '').trim();
  save();
  return cfg.who;
}

async function sbRefresh() {
  if (!cfg.refreshToken) throw new Error('سجّل الدخول الأول');
  const r = await fetch((cfg.sbUrl || SB_URL) + '/auth/v1/token?grant_type=refresh_token', {
    method: 'POST',
    headers: { apikey: SB_ANON, 'content-type': 'application/json' },
    body: JSON.stringify({ refresh_token: cfg.refreshToken }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { cfg.accessToken = ''; cfg.refreshToken = ''; cfg.tokenExp = 0; save(); throw new Error('الجلسة انتهت — سجّل الدخول تاني'); }
  cfg.accessToken = d.access_token || '';
  cfg.refreshToken = d.refresh_token || cfg.refreshToken;
  cfg.tokenExp = Date.now() + (Number(d.expires_in || 3600) - 60) * 1000;
  save();
}

async function authHeader() {
  if (cfg.key) return 'Bearer ' + cfg.key;
  if (!cfg.accessToken && cfg.refreshToken) await sbRefresh();
  if (!cfg.accessToken) throw new Error('المفتاح مش متظبط');
  if (Date.now() >= cfg.tokenExp) await sbRefresh();
  return 'Bearer ' + cfg.accessToken;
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
    let auth = await authHeader();
    let r = await fetch(u, { headers: { authorization: auth, accept: 'application/json' }, signal: ctl.signal });
    if (r.status === 401 && cfg.refreshToken) { await sbRefresh(); auth = 'Bearer ' + cfg.accessToken; r = await fetch(u, { headers: { authorization: auth, accept: 'application/json' }, signal: ctl.signal }); }
    clearTimeout(t);
    if (r.status === 401 || r.status === 403) throw new Error('المفتاح مش مقبول — كلّم المسؤول عن الموقع');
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
    if (typeof next.key === 'string' && next.key.trim()) cfg.key = next.key.trim();
    if (next.pollSeconds) cfg.pollSeconds = Math.max(10, Math.min(300, Number(next.pollSeconds) || 30));
    if (typeof next.openAtLogin === 'boolean') { cfg.openAtLogin = next.openAtLogin; try { app.setLoginItemSettings({ openAtLogin: cfg.openAtLogin }); } catch {} }
    if (next.resetSeen) cfg.lastSeen = '';
    if (next.signOut) { cfg.accessToken = ''; cfg.refreshToken = ''; cfg.tokenExp = 0; cfg.who = ''; }
    save(); schedule();
    if (next.email && next.password) { try { await sbLogin(next.email, next.password); lastError = ''; } catch (e) { lastError = e.message || 'تعذر تسجيل الدخول'; } }
  }
  poll(true);
  return state();
});
ipcMain.handle('notifier:check', () => poll(true));
ipcMain.handle('notifier:clear-alerts', () => { clearAlerts(); return true; });
ipcMain.handle('notifier:set-status', async (_e, orderNumber, status) => {
  try {
    const r = await fetch(String(cfg.feedUrl || '').replace(/\/order-feed.*$/, '/notifier-status'), {
      method: 'POST',
      headers: { authorization: 'Bearer ' + cfg.key, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ orderNumber: String(orderNumber), status: String(status) }),
    });
    const d = await r.json().catch(() => ({}));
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
