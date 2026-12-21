const { app, BrowserWindow, ipcMain, dialog, net, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { randomBytes, randomUUID, scryptSync, timingSafeEqual } = require('node:crypto');
const Database = require('better-sqlite3');

const SUPABASE_URL = 'https://fkywyxiazbcbzqhlaqfm.supabase.co';
const UPDATE_FEED_FILE = 'https://github.com/alialaakhader-pixel/REMONTADA-SPORTSWEAR/releases/download/pos-windows-latest/latest.yml';

// بعض أجهزة Windows لا تترجم أسماء المواقع عبر DNS الراوتر (ERR_NAME_NOT_RESOLVED) بينما
// المتصفح يعمل لأنه يستخدم DNS مشفّر. نشغّل DNS-over-HTTPS داخل البرنامج قبل أي طلب شبكة
// حتى يعمل تسجيل الدخول وفحص التحديثات بدون تغيير إعدادات الجهاز.
try {
  app.commandLine.appendSwitch('dns-over-https-mode', 'secure');
  app.commandLine.appendSwitch('dns-over-https-templates', 'https://1.1.1.1/dns-query https://8.8.8.8/dns-query');
  // نفس المشكلة تخص فحص التحديثات لأنه يستخدم مترجم الأسماء في Node لا في Chromium
  require('node:dns').setServers(['1.1.1.1', '8.8.8.8']);
} catch {}

let db;
function initDb() {
  if (db) return;
  const file = path.join(app.getPath('userData'), 'remontada-pos.sqlite');
  db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS products (product_id TEXT PRIMARY KEY, title TEXT NOT NULL, model_code TEXT NOT NULL, base_price REAL NOT NULL DEFAULT 0, raw_json TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS variants (
      product_id TEXT NOT NULL, variant_id TEXT NOT NULL, label TEXT NOT NULL DEFAULT '',
      size TEXT NOT NULL DEFAULT '', color TEXT NOT NULL DEFAULT '', sku TEXT NOT NULL DEFAULT '',
      quantity INTEGER NOT NULL DEFAULT 0 CHECK(quantity >= 0), price REAL NOT NULL DEFAULT 0,
      raw_json TEXT NOT NULL, PRIMARY KEY(product_id, variant_id),
      FOREIGN KEY(product_id) REFERENCES products(product_id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS sales (
      sale_id TEXT PRIMARY KEY, receipt_number TEXT NOT NULL UNIQUE, subtotal REAL NOT NULL,
      discount REAL NOT NULL DEFAULT 0, total REAL NOT NULL, payment_method TEXT NOT NULL,
      created_at TEXT NOT NULL, synced INTEGER NOT NULL DEFAULT 0, total_at_sale REAL
    );
    CREATE TABLE IF NOT EXISTS sale_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT, sale_id TEXT NOT NULL, product_id TEXT NOT NULL,
      variant_id TEXT NOT NULL, product_title TEXT NOT NULL, variant_label TEXT NOT NULL,
      quantity INTEGER NOT NULL, unit_price REAL NOT NULL, line_total REAL NOT NULL,
      FOREIGN KEY(sale_id) REFERENCES sales(sale_id)
    );
    CREATE TABLE IF NOT EXISTS returns (
      return_id TEXT PRIMARY KEY, sale_id TEXT, product_id TEXT NOT NULL, variant_id TEXT NOT NULL,
      product_title TEXT NOT NULL, variant_label TEXT NOT NULL, quantity INTEGER NOT NULL,
      refund_amount REAL NOT NULL DEFAULT 0, restock INTEGER NOT NULL DEFAULT 1,
      reason TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS expenses (
      expense_id TEXT PRIMARY KEY, title TEXT NOT NULL, amount REAL NOT NULL,
      category TEXT NOT NULL DEFAULT 'عام', note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS stock_movements (
      movement_id TEXT PRIMARY KEY, product_id TEXT NOT NULL, variant_id TEXT NOT NULL,
      quantity_delta INTEGER NOT NULL, movement_type TEXT NOT NULL, note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sync_queue (
      event_id TEXT PRIMARY KEY, event_type TEXT NOT NULL, payload TEXT NOT NULL,
      created_at TEXT NOT NULL, synced INTEGER NOT NULL DEFAULT 0, last_error TEXT
    );
    CREATE TABLE IF NOT EXISTS exchanges (
      exchange_id TEXT PRIMARY KEY, sale_id TEXT NOT NULL, receipt_number TEXT NOT NULL DEFAULT '',
      at TEXT NOT NULL, actor TEXT NOT NULL DEFAULT '', out_json TEXT NOT NULL DEFAULT '{}',
      in_json TEXT NOT NULL DEFAULT '{}', difference REAL NOT NULL DEFAULT 0,
      cash_action TEXT NOT NULL DEFAULT 'none', amount REAL NOT NULL DEFAULT 0,
      sale_date TEXT NOT NULL DEFAULT '', method TEXT NOT NULL DEFAULT 'cash'
    );
  `);
  // ترقيات إضافية آمنة على القاعدة المحلية فقط
  try { db.exec('CREATE INDEX IF NOT EXISTS idx_sale_items_sale ON sale_items(sale_id); CREATE INDEX IF NOT EXISTS idx_sales_created ON sales(created_at); CREATE INDEX IF NOT EXISTS idx_returns_created ON returns(created_at); CREATE INDEX IF NOT EXISTS idx_expenses_created ON expenses(created_at);'); } catch {}
  try { db.exec("ALTER TABLE sales ADD COLUMN customer_name TEXT NOT NULL DEFAULT ''"); } catch {}
  try { db.exec("ALTER TABLE sales ADD COLUMN customer_phone TEXT NOT NULL DEFAULT ''"); } catch {}
  // إصلاح مرة واحدة: فواتير اتسجلت قبل كده من غير اسم/موبايل العميل — بنجيبهم من حركة المزامنة المحفوظة
  try {
    const fixRow = db.prepare("UPDATE sales SET customer_name=?, customer_phone=? WHERE sale_id=? AND trim(coalesce(customer_name,''))='' AND trim(coalesce(customer_phone,''))=''");
    for (const row of db.prepare("SELECT payload FROM sync_queue WHERE event_type='sale'").all()) {
      try {
        const p = JSON.parse(row.payload || '{}');
        const name = String(p.customer_name || '').trim(), phone = String(p.customer_phone || '').trim();
        if ((name || phone) && p.sale_id) fixRow.run(name, phone, String(p.sale_id));
      } catch {}
    }
  } catch {}
  try { db.exec("ALTER TABLE sales ADD COLUMN coupon_code TEXT NOT NULL DEFAULT ''"); } catch {}
  try { db.exec("ALTER TABLE sale_items ADD COLUMN item_discount REAL NOT NULL DEFAULT 0"); } catch {}
  // تقفيل الدرج: من فين اتدفع المصروف، وهل المرتجع اترد كاش، ورصيد أول اليوم
  try { db.exec("ALTER TABLE expenses ADD COLUMN paid_from TEXT NOT NULL DEFAULT 'unknown'"); } catch {}
  try { db.exec("ALTER TABLE returns ADD COLUMN refund_method TEXT NOT NULL DEFAULT 'unknown'"); } catch {}
  try { db.exec("ALTER TABLE returns ADD COLUMN batch_id TEXT NOT NULL DEFAULT ''"); } catch {}
  try { db.exec("ALTER TABLE exchanges ADD COLUMN sale_date TEXT NOT NULL DEFAULT ''"); } catch {}
  try { db.exec("ALTER TABLE exchanges ADD COLUMN method TEXT NOT NULL DEFAULT 'cash'"); } catch {}
  try { db.exec("ALTER TABLE closings ADD COLUMN opening_cash REAL NOT NULL DEFAULT 0"); } catch {}
  try { db.exec("ALTER TABLE closings ADD COLUMN cash_refunds REAL NOT NULL DEFAULT 0"); } catch {}
  try { db.exec("ALTER TABLE closings ADD COLUMN drawer_expenses REAL NOT NULL DEFAULT 0"); } catch {}
  try { db.exec("ALTER TABLE closings ADD COLUMN basis TEXT NOT NULL DEFAULT 'estimated'"); } catch {}
  db.exec(`
    CREATE TABLE IF NOT EXISTS customer_payments (
      payment_id TEXT PRIMARY KEY, sale_id TEXT NOT NULL, amount REAL NOT NULL,
      note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS closings (
      closing_id TEXT PRIMARY KEY, day TEXT NOT NULL, expected_cash REAL NOT NULL DEFAULT 0,
      counted_cash REAL NOT NULL DEFAULT 0, difference REAL NOT NULL DEFAULT 0,
      sales_total REAL NOT NULL DEFAULT 0, returns_total REAL NOT NULL DEFAULT 0,
      expenses_total REAL NOT NULL DEFAULT 0, net REAL NOT NULL DEFAULT 0,
      note TEXT NOT NULL DEFAULT '', actor TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL,
      opening_cash REAL NOT NULL DEFAULT 0, cash_refunds REAL NOT NULL DEFAULT 0,
      drawer_expenses REAL NOT NULL DEFAULT 0, basis TEXT NOT NULL DEFAULT 'estimated'
    );
    CREATE TABLE IF NOT EXISTS sale_edits (
      edit_id TEXT PRIMARY KEY, sale_id TEXT NOT NULL, at TEXT NOT NULL,
      actor TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL, detail TEXT NOT NULL DEFAULT ''
    );
  `);
  db.exec(`
    CREATE TABLE IF NOT EXISTS purchases (
      purchase_id TEXT PRIMARY KEY, supplier TEXT NOT NULL, invoice_no TEXT NOT NULL DEFAULT '',
      total REAL NOT NULL DEFAULT 0, paid REAL NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS purchase_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT, purchase_id TEXT NOT NULL, product_id TEXT NOT NULL,
      variant_id TEXT NOT NULL, product_title TEXT NOT NULL DEFAULT '', variant_label TEXT NOT NULL DEFAULT '',
      quantity INTEGER NOT NULL DEFAULT 0, cost REAL NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS variant_costs (
      product_id TEXT NOT NULL, variant_id TEXT NOT NULL, cost REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL, PRIMARY KEY(product_id,variant_id)
    );
  `);
  // أعمدة إضافية بعد إنشاء كل الجداول (النسخ القديمة من البرنامج ما عندهاش الأعمدة دي)
  try { db.exec('ALTER TABLE sale_edits ADD COLUMN before_total REAL'); } catch {}
  try { db.exec('ALTER TABLE sale_edits ADD COLUMN after_total REAL'); } catch {}
  try { db.exec('ALTER TABLE sales ADD COLUMN total_at_sale REAL'); } catch {}
}
function withItems(rows) {
  if (!rows.length) return rows;
  const byId = new Map(rows.map(r => [r.sale_id, { ...r, items: [] }]));
  for (const it of db.prepare('SELECT * FROM sale_items WHERE sale_id IN (SELECT value FROM json_each(?)) ORDER BY id').all(JSON.stringify(rows.map(r => r.sale_id)))) { const t = byId.get(it.sale_id); if (t) t.items.push(it); }
  return rows.map(r => byId.get(r.sale_id));
}
function snapshot() {
  initDb();
  const products = db.prepare('SELECT * FROM products ORDER BY title').all().map(p => ({
    ...JSON.parse(p.raw_json), id: p.product_id, title: p.title, modelCode: p.model_code,
    basePrice: p.base_price,
    variants: db.prepare('SELECT * FROM variants WHERE product_id=? ORDER BY label').all(p.product_id).map(v => ({
      ...JSON.parse(v.raw_json), id: v.variant_id, size: v.size, colorName: v.color,
      sku: v.sku, variantCode: v.sku, stockQty: v.quantity
    }))
  }));
  const stock = {};
  for (const row of db.prepare('SELECT product_id,variant_id,quantity,sku FROM variants').all()) {
    stock[row.product_id + ':' + row.variant_id] = { quantity: row.quantity, sku: row.sku };
  }
  const costs = {};
  for (const row of db.prepare('SELECT product_id,variant_id,cost FROM variant_costs').all()) costs[row.product_id + ':' + row.variant_id] = row.cost;
  const pending = db.prepare('SELECT count(*) AS n FROM sync_queue WHERE synced=0').get().n;
  // آخر 400 يوم فقط في الذاكرة للسرعة؛ الأقدم متاح عبر pos:month-history ومحفوظ كاملاً في SQLite
  const since = new Date(Date.now() - 400 * 86400000).toISOString();
  const sales = withItems(db.prepare('SELECT * FROM sales WHERE created_at >= ? ORDER BY created_at DESC').all(since));
  const returns = db.prepare('SELECT * FROM returns WHERE created_at >= ? ORDER BY created_at DESC').all(since);
  const expenses = db.prepare('SELECT * FROM expenses WHERE created_at >= ? ORDER BY created_at DESC').all(since);
  const movements = db.prepare('SELECT * FROM stock_movements ORDER BY created_at DESC LIMIT 200').all();
  const payments = db.prepare('SELECT * FROM customer_payments WHERE created_at >= ? ORDER BY created_at DESC').all(since);
  const editsLog = db.prepare('SELECT * FROM sale_edits ORDER BY at DESC LIMIT 600').all();
  const exchanges = db.prepare('SELECT * FROM exchanges ORDER BY at DESC LIMIT 800').all().map(r => ({
    exchange_id: r.exchange_id, sale_id: r.sale_id, receipt_number: r.receipt_number, at: r.at, actor: r.actor,
    out: (() => { try { return JSON.parse(r.out_json || '{}'); } catch { return {}; } })(),
    in: (() => { try { return JSON.parse(r.in_json || '{}'); } catch { return {}; } })(),
    difference: r.difference, cash_action: r.cash_action, amount: r.amount,
    sale_date: r.sale_date || '', method: r.method || 'cash'
  }));
  return { products, stock, pending, sales, returns, exchanges, edits: editsLog, expenses, movements, payments, costs, offlineAuthorized: db.prepare("SELECT value FROM settings WHERE key='offline_authorized'").get()?.value === '1' };
}
ipcMain.handle('pos:init', () => snapshot());
ipcMain.handle('pos:month-history', (_e, { start, end }) => {
  initDb();
  const sales = withItems(db.prepare('SELECT * FROM sales WHERE created_at >= ? AND created_at < ? ORDER BY created_at DESC').all(String(start), String(end)));
  const returns = db.prepare('SELECT * FROM returns WHERE created_at >= ? AND created_at < ? ORDER BY created_at DESC').all(String(start), String(end));
  const expenses = db.prepare('SELECT * FROM expenses WHERE created_at >= ? AND created_at < ? ORDER BY created_at DESC').all(String(start), String(end));
  return { sales, returns, expenses };
});
// فواتير أي تاريخ: تُقرأ من قاعدة الجهاز مباشرة (من غير حد الـ400 يوم اللي في الذاكرة)
ipcMain.handle('pos:invoices', (_e, opts = {}) => {
  initDb();
  const { from, to, query, limit } = opts || {};
  const where = []; const args = [];
  if (from) { where.push('created_at >= ?'); args.push(String(from)); }
  if (to) { where.push('created_at < ?'); args.push(String(to)); }
  const q = String(query || '').trim();
  if (q) { where.push('(receipt_number LIKE ? OR customer_name LIKE ? OR customer_phone LIKE ?)'); const like = '%' + q + '%'; args.push(like, like, like); }
  const lim = Math.min(1000, Math.max(1, Number(limit) || 300));
  const sql = 'SELECT * FROM sales' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY created_at DESC LIMIT ' + lim;
  return withItems(db.prepare(sql).all(...args));
});
// فاتورة شراء من المورد: بتزود المخزون وبتسجّل سعر الشراء لكل صنف (كل ده محلي + حركة توريد للمخزون المركزي)
ipcMain.handle('pos:save-purchase', (_e, p = {}) => {
  initDb();
  const items = Array.isArray(p.items) ? p.items : [];
  if (!items.length) throw new Error('ضيف صنف واحد على الأقل للفاتورة');
  const supplier = String(p.supplier || '').trim();
  if (!supplier) throw new Error('اكتب اسم المورد');
  const purchase_id = String(p.purchase_id || randomUUID());
  const created_at = new Date().toISOString();
  const invoiceNo = String(p.invoice_no || '').trim().slice(0, 60);
  const tx = db.transaction(() => {
    let total = 0;
    for (const it of items) {
      const qty = Math.max(1, Math.trunc(Number(it.quantity) || 0));
      const cost = Math.max(0, Number(it.cost) || 0);
      const pid = String(it.product_id), vid = String(it.variant_id);
      const row = db.prepare('SELECT quantity FROM variants WHERE product_id=? AND variant_id=?').get(pid, vid);
      if (!row) throw new Error('الصنف غير موجود في قاعدة البيانات المحلية: ' + String(it.product_title || ''));
      total += qty * cost;
      db.prepare('UPDATE variants SET quantity=quantity+? WHERE product_id=? AND variant_id=?').run(qty, pid, vid);
      db.prepare('INSERT INTO purchase_items(purchase_id,product_id,variant_id,product_title,variant_label,quantity,cost) VALUES(?,?,?,?,?,?,?)')
        .run(purchase_id, pid, vid, String(it.product_title || ''), String(it.variant_label || ''), qty, cost);
      db.prepare('INSERT INTO stock_movements(movement_id,product_id,variant_id,quantity_delta,movement_type,note,created_at) VALUES(?,?,?,?,?,?,?)')
        .run(randomUUID(), pid, vid, qty, 'purchase', 'فاتورة شراء' + (invoiceNo ? ' ' + invoiceNo : '') + ' من ' + supplier, created_at);
      db.prepare('INSERT INTO variant_costs(product_id,variant_id,cost,updated_at) VALUES(?,?,?,?) ON CONFLICT(product_id,variant_id) DO UPDATE SET cost=excluded.cost,updated_at=excluded.updated_at')
        .run(pid, vid, cost, created_at);
      const evId = randomUUID();
      db.prepare('INSERT INTO sync_queue(event_id,event_type,payload,created_at,synced) VALUES(?,?,?,?,0)')
        .run(evId, 'restock', JSON.stringify({ event_id: evId, product_id: pid, variant_id: vid, quantity_delta: qty, note: 'فاتورة شراء' + (invoiceNo ? ' ' + invoiceNo : '') }), created_at);
    }
    db.prepare('INSERT INTO purchases(purchase_id,supplier,invoice_no,total,paid,note,created_at) VALUES(?,?,?,?,?,?,?)')
      .run(purchase_id, supplier, invoiceNo, Math.round(total * 100) / 100, Math.max(0, Number(p.paid) || 0), String(p.note || '').slice(0, 300), created_at);
  });
  tx();
  return snapshot();
});
ipcMain.handle('pos:purchases', (_e, p = {}) => {
  initDb();
  const lim = Math.min(300, Math.max(1, Number((p || {}).limit) || 60));
  return db.prepare('SELECT * FROM purchases ORDER BY created_at DESC LIMIT ' + lim).all()
    .map(r => ({ ...r, items: db.prepare('SELECT * FROM purchase_items WHERE purchase_id=? ORDER BY id').all(r.purchase_id) }));
});
// باسورد لوحة الإدارة (PIN) — مخزّن مشفّر على الجهاز فقط، واختياري
const PIN_SALT = 'admin_pin_salt', PIN_HASH = 'admin_pin_hash';
const getSetting = (k) => db.prepare('SELECT value FROM settings WHERE key=?').get(k)?.value;
const putSetting = (k, v) => db.prepare("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(k, String(v));
ipcMain.handle('pos:pin-info', () => { initDb(); return { hasPin: !!getSetting(PIN_HASH) }; });
ipcMain.handle('pos:set-pin', (_e, p = {}) => {
  initDb();
  const pin = String((p || {}).pin || '').trim();
  if (!/^\d{4,6}$/.test(pin)) throw new Error('الباسورد لازم يكون من 4 لـ 6 أرقام');
  const salt = randomBytes(16);
  const hash = scryptSync(pin, salt, 64);
  putSetting(PIN_SALT, salt.toString('hex'));
  putSetting(PIN_HASH, hash.toString('hex'));
  return { ok: true, hasPin: true };
});
ipcMain.handle('pos:verify-pin', (_e, pin) => {
  initDb();
  const saltHex = getSetting(PIN_SALT), hashHex = getSetting(PIN_HASH);
  if (!hashHex || !saltHex) return true;
  try {
    const a = scryptSync(String(pin || ''), Buffer.from(saltHex, 'hex'), 64);
    const b = Buffer.from(hashHex, 'hex');
    return a.length === b.length && timingSafeEqual(a, b);
  } catch { return false; }
});
ipcMain.handle('pos:clear-pin', () => { initDb(); db.prepare("DELETE FROM settings WHERE key IN (?,?)").run(PIN_SALT, PIN_HASH); return { ok: true, hasPin: false }; });
ipcMain.handle('pos:save-closing', (_e, p = {}) => {
  initDb();
  const day = String(p.day || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('تاريخ غير صحيح');
  const row = {
    closing_id: randomUUID(), day,
    expected_cash: Number(p.expected_cash || 0), counted_cash: Number(p.counted_cash || 0),
    sales_total: Number(p.sales_total || 0), returns_total: Number(p.returns_total || 0),
    expenses_total: Number(p.expenses_total || 0), net: Number(p.net || 0),
    note: String(p.note || '').slice(0, 300), actor: String(p.actor || '').slice(0, 120),
    opening_cash: Number(p.opening_cash || 0), cash_refunds: Number(p.cash_refunds || 0),
    drawer_expenses: Number(p.drawer_expenses || 0), basis: String(p.basis || 'drawer'),
    created_at: new Date().toISOString()
  };
  row.difference = Math.round((row.counted_cash - row.expected_cash) * 100) / 100;
  db.prepare('INSERT INTO closings(closing_id,day,expected_cash,counted_cash,difference,sales_total,returns_total,expenses_total,net,note,actor,created_at,opening_cash,cash_refunds,drawer_expenses,basis) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(row.closing_id, row.day, row.expected_cash, row.counted_cash, row.difference, row.sales_total, row.returns_total, row.expenses_total, row.net, row.note, row.actor, row.created_at, row.opening_cash, row.cash_refunds, row.drawer_expenses, row.basis);
  return { ...snapshot(), closing: row };
});
ipcMain.handle('pos:closings', (_e, p = {}) => {
  initDb();
  const lim = Math.min(200, Math.max(1, Number((p || {}).limit) || 60));
  return db.prepare('SELECT * FROM closings ORDER BY created_at DESC LIMIT ' + lim).all();
});
ipcMain.handle('pos:authorize', () => { initDb(); db.prepare("INSERT INTO settings(key,value) VALUES('offline_authorized','1') ON CONFLICT(key) DO UPDATE SET value='1'").run(); return true; });
ipcMain.handle('pos:save-offline-credentials', (_e,{email,password}) => {
  initDb();
  const salt=randomBytes(16);
  const hash=scryptSync(String(password),salt,64);
  const put=db.prepare("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value");
  const tx=db.transaction(()=>{put.run('offline_authorized','1');put.run('offline_email',String(email||''));put.run('offline_salt',salt.toString('hex'));put.run('offline_hash',hash.toString('hex'));});
  tx(); return true;
});
ipcMain.handle('pos:offline-info', () => {
  initDb(); const get=db.prepare('SELECT value FROM settings WHERE key=?');
  return {authorized:get.get('offline_authorized')?.value==='1',email:get.get('offline_email')?.value||'',hasPassword:Boolean(get.get('offline_hash')?.value&&get.get('offline_salt')?.value)};
});
ipcMain.handle('pos:verify-offline-password', (_e,password) => {
  initDb(); const get=db.prepare('SELECT value FROM settings WHERE key=?');
  const salt=get.get('offline_salt')?.value, stored=get.get('offline_hash')?.value;
  if(!salt||!stored) return false;
  const actual=scryptSync(String(password),Buffer.from(salt,'hex'),64);
  const expected=Buffer.from(stored,'hex');
  return actual.length===expected.length && timingSafeEqual(actual,expected);
});
ipcMain.handle('pos:logout', () => { initDb(); db.prepare("DELETE FROM settings WHERE key LIKE 'offline_%'").run(); return true; });
ipcMain.handle('pos:replace-catalog', (_e, { products, stockRows }) => {
  initDb();
  const serverStock = new Map((stockRows || []).map(r => [r.product_id + ':' + r.variant_id, Number(r.quantity || 0)]));
  const pending = db.prepare('SELECT event_type,payload FROM sync_queue WHERE synced=0').all();
  const deltas = new Map();
  for (const ev of pending) {
    const p = JSON.parse(ev.payload);
    if (ev.event_type === 'sale') for (const item of (p.items || [])) {
      const k = item.product_id + ':' + item.variant_id; deltas.set(k, (deltas.get(k) || 0) - Number(item.quantity || 0));
    }
    if (['restock', 'adjustment'].includes(ev.event_type)) {
      const k = p.product_id + ':' + p.variant_id;
      deltas.set(k, (deltas.get(k) || 0) + Number(p.quantity_delta || 0));
    }
    if (ev.event_type === 'return' && p.restock) {
      const k = p.product_id + ':' + p.variant_id;
      deltas.set(k, (deltas.get(k) || 0) + Number(p.quantity || 0));
    }
  }
  const tx = db.transaction(() => {
    for (const p of products || []) {
      const pid = String(p.id); const code = String(p.modelCode || p.model_code || '');
      db.prepare(`INSERT INTO products(product_id,title,model_code,base_price,raw_json) VALUES(?,?,?,?,?)
        ON CONFLICT(product_id) DO UPDATE SET title=excluded.title,model_code=excluded.model_code,base_price=excluded.base_price,raw_json=excluded.raw_json`)
        .run(pid, p.title || 'منتج', code, Number(p.basePrice || 0), JSON.stringify(p));
      for (const v of p.variants || []) {
        const vid = String(v.id); const key = pid + ':' + vid;
        const label = [v.size, v.colorName].filter(Boolean).join(' / ') || 'بدون مقاس';
        const sku = String(v.variantCode || v.sku || (code ? code + (v.size ? '-' + v.size : '') : vid));
        const exists = db.prepare('SELECT quantity FROM variants WHERE product_id=? AND variant_id=?').get(pid,vid);
        const base = serverStock.has(key) ? serverStock.get(key) : (exists?.quantity ?? Number(v.stockQty || 0));
        const qty = Math.max(0, base + (deltas.get(key) || 0));
        db.prepare(`INSERT INTO variants(product_id,variant_id,label,size,color,sku,quantity,price,raw_json)
          VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(product_id,variant_id) DO UPDATE SET
          label=excluded.label,size=excluded.size,color=excluded.color,sku=excluded.sku,quantity=excluded.quantity,price=excluded.price,raw_json=excluded.raw_json`)
          .run(pid,vid,label,String(v.size || ''),String(v.colorName || ''),sku,qty,Number(p.basePrice || 0),JSON.stringify(v));
      }
    }
  });
  tx(); return snapshot();
});
ipcMain.handle('pos:create-sale', (_e, payload) => {
  initDb();
  const tx = db.transaction(() => {
    for (const item of payload.items) {
      const row = db.prepare('SELECT quantity FROM variants WHERE product_id=? AND variant_id=?').get(String(item.product_id),String(item.variant_id));
      if (!row || row.quantity < Number(item.quantity)) throw new Error('الكمية المتاحة لا تكفي: ' + item.product_title + ' ' + item.variant_label);
    }
    for (const item of payload.items) {
      db.prepare('UPDATE variants SET quantity=quantity-? WHERE product_id=? AND variant_id=?')
        .run(Number(item.quantity),String(item.product_id),String(item.variant_id));
    }
    db.prepare('INSERT INTO sales(sale_id,receipt_number,subtotal,discount,total,payment_method,customer_name,customer_phone,created_at,synced,total_at_sale) VALUES(?,?,?,?,?,?,?,?,?,0,?)')
      .run(payload.sale_id,payload.receipt_number,payload.subtotal,payload.discount,payload.total,payload.payment_method,String(payload.customer_name||'').trim(),String(payload.customer_phone||'').trim(),new Date().toISOString(),Number(payload.total||0));
    const insertItem = db.prepare('INSERT INTO sale_items(sale_id,product_id,variant_id,product_title,variant_label,quantity,unit_price,line_total,item_discount) VALUES(?,?,?,?,?,?,?,?,?)');
    for (const item of payload.items) insertItem.run(payload.sale_id,String(item.product_id),String(item.variant_id),item.product_title,item.variant_label,Number(item.quantity),Number(item.unit_price),Number(item.quantity)*Number(item.unit_price),Math.max(0,Number(item.item_discount||0)));
    db.prepare('INSERT INTO sync_queue(event_id,event_type,payload,created_at,synced) VALUES(?,?,?,?,0)')
      .run(payload.event_id,'sale',JSON.stringify(payload),new Date().toISOString());
  });
  tx(); return snapshot();
});
ipcMain.handle('pos:add-stock', (_e, payload) => {
  initDb();
  const tx = db.transaction(() => {
    const row = db.prepare('SELECT quantity FROM variants WHERE product_id=? AND variant_id=?').get(String(payload.product_id),String(payload.variant_id));
    if (!row) throw new Error('الصنف غير موجود في قاعدة البيانات المحلية');
    db.prepare('UPDATE variants SET quantity=quantity+? WHERE product_id=? AND variant_id=?').run(Number(payload.quantity_delta),String(payload.product_id),String(payload.variant_id));
    db.prepare('INSERT INTO sync_queue(event_id,event_type,payload,created_at,synced) VALUES(?,?,?,?,0)')
      .run(payload.event_id,'restock',JSON.stringify(payload),new Date().toISOString());
  });
  tx(); return snapshot();
});
ipcMain.handle('pos:save-product', (_e, p) => {
  initDb();
  const pid=String(p.id || randomBytes(12).toString('hex'));
  const variants=Array.isArray(p.variants)?p.variants:[];
  if(!String(p.title||'').trim() || !variants.length) throw new Error('أدخل اسم المنتج ومقاسًا أو لونًا واحدًا على الأقل');
  const tx=db.transaction(()=>{
    db.prepare(`INSERT INTO products(product_id,title,model_code,base_price,raw_json) VALUES(?,?,?,?,?)
      ON CONFLICT(product_id) DO UPDATE SET title=excluded.title,model_code=excluded.model_code,base_price=excluded.base_price,raw_json=excluded.raw_json`)
      .run(pid,String(p.title).trim(),String(p.modelCode||''),Number(p.basePrice||0),JSON.stringify({...p,id:pid}));
    const normalizedVariants=[];
    for(const v of variants){
      const vid=String(v.id||randomBytes(8).toString('hex'));
      const old=db.prepare('SELECT quantity FROM variants WHERE product_id=? AND variant_id=?').get(pid,vid);
      const qty=old?old.quantity:Math.max(0,Math.floor(Number(v.stockQty||0)));
      const sku=String(v.variantCode||v.sku||vid);
      const normalized={...v,id:vid,sku,variantCode:sku,stockQty:qty};
      normalizedVariants.push(normalized);
      db.prepare(`INSERT INTO variants(product_id,variant_id,label,size,color,sku,quantity,price,raw_json)
        VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(product_id,variant_id) DO UPDATE SET
        label=excluded.label,size=excluded.size,color=excluded.color,sku=excluded.sku,price=excluded.price,raw_json=excluded.raw_json`)
        .run(pid,vid,[v.size,v.colorName].filter(Boolean).join(' / ')||'بدون مقاس',String(v.size||''),String(v.colorName||''),sku,qty,Number(p.basePrice||0),JSON.stringify(normalized));
    }
    const product={...p,id:pid,title:String(p.title).trim(),modelCode:String(p.modelCode||''),basePrice:Number(p.basePrice||0),variants:normalizedVariants};
    db.prepare('INSERT INTO sync_queue(event_id,event_type,payload,created_at,synced) VALUES(?,?,?,?,0)')
      .run(randomUUID(),'product_upsert',JSON.stringify({product}),new Date().toISOString());
  });
  tx(); return snapshot();
});
ipcMain.handle('pos:adjust-stock', (_e,p) => {
  initDb();
  const pid=String(p.product_id), vid=String(p.variant_id);
  const hasTarget=p.target_quantity!==undefined&&p.target_quantity!==null&&String(p.target_quantity).trim()!==''&&Number.isFinite(Number(p.target_quantity));
  const tx=db.transaction(()=>{
    // الصنف ممكن يكون موجود على الموقع بس مش على الجهاز (منتج اتعمل من لوحة الإدارة) — بنسجله بدل ما نرفض التعديل
    let row=db.prepare('SELECT quantity FROM variants WHERE product_id=? AND variant_id=?').get(pid,vid);
    if(!row){
      db.prepare('INSERT INTO products(product_id,title,model_code,base_price,raw_json) VALUES(?,?,?,?,?) ON CONFLICT(product_id) DO NOTHING')
        .run(pid,String(p.product_title||''),'',0,'{}');
      db.prepare('INSERT INTO variants(product_id,variant_id,label,size,color,sku,quantity,price,raw_json) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(product_id,variant_id) DO NOTHING')
        .run(pid,vid,String(p.variant_label||''),'','',String(p.sku||''),0,0,'{}');
      row=db.prepare('SELECT quantity FROM variants WHERE product_id=? AND variant_id=?').get(pid,vid);
    }
    const current=Number(row?.quantity||0);
    const delta=hasTarget?Math.trunc(Number(p.target_quantity))-current:Math.trunc(Number(p.quantity_delta));
    if(!Number.isFinite(delta)) throw new Error('أدخل كمية صحيحة');
    if(delta===0) throw new Error('الكمية الجديدة هي نفس الكمية الحالية — مفيش تغيير يتسجل.');
    if(current+delta<0) throw new Error('الكمية الجديدة غير صحيحة');
    db.prepare('UPDATE variants SET quantity=quantity+? WHERE product_id=? AND variant_id=?').run(delta,pid,vid);
    db.prepare('INSERT INTO stock_movements VALUES(?,?,?,?,?,?,?)').run(p.movement_id,pid,vid,delta,'adjustment',String(p.note||'تسوية جرد'),new Date().toISOString());
    const product=db.prepare('SELECT title FROM products WHERE product_id=?').get(pid);
    const variant=db.prepare('SELECT label,sku FROM variants WHERE product_id=? AND variant_id=?').get(pid,vid);
    const payload={event_id:p.event_id,product_id:pid,variant_id:vid,product_title:product?.title||String(p.product_title||''),variant_label:variant?.label||String(p.variant_label||''),sku:variant?.sku||String(p.sku||''),quantity_delta:delta,note:String(p.note||'تسوية جرد')};
    db.prepare('INSERT INTO sync_queue(event_id,event_type,payload,created_at,synced) VALUES(?,?,?,?,0)')
      .run(p.event_id,'adjustment',JSON.stringify(payload),new Date().toISOString());
  });
  tx(); return snapshot();
});
ipcMain.handle('pos:return-sale-item', (_e,p) => {
  initDb();
  const qty=Math.floor(Number(p.quantity));
  if(qty<=0) throw new Error('كمية المرتجع غير صحيحة');
  const tx=db.transaction(()=>{
    const sold=db.prepare('SELECT COALESCE(SUM(quantity),0) AS n FROM sale_items WHERE sale_id=? AND product_id=? AND variant_id=?').get(String(p.sale_id),String(p.product_id),String(p.variant_id)).n;
    const returned=db.prepare('SELECT COALESCE(SUM(quantity),0) AS n FROM returns WHERE sale_id=? AND product_id=? AND variant_id=?').get(String(p.sale_id),String(p.product_id),String(p.variant_id)).n;
    if(qty>sold-returned) throw new Error('كمية المرتجع أكبر من الكمية المباعة المتبقية');
    if(p.restock) db.prepare('UPDATE variants SET quantity=quantity+? WHERE product_id=? AND variant_id=?').run(qty,String(p.product_id),String(p.variant_id));
    db.prepare('INSERT INTO returns(return_id,sale_id,product_id,variant_id,product_title,variant_label,quantity,refund_amount,restock,reason,created_at,refund_method) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(String(p.return_id),String(p.sale_id),String(p.product_id),String(p.variant_id),String(p.product_title),String(p.variant_label),qty,Number(p.refund_amount||0),p.restock?1:0,String(p.reason||''),new Date().toISOString(),String(p.refund_method||'cash'));
    db.prepare('INSERT INTO stock_movements VALUES(?,?,?,?,?,?,?)').run(String(p.return_id),String(p.product_id),String(p.variant_id),p.restock?qty:0,'return',String(p.reason||'مرتجع'),new Date().toISOString());
    const variant=db.prepare('SELECT sku FROM variants WHERE product_id=? AND variant_id=?').get(String(p.product_id),String(p.variant_id));
    const payload={...p,event_id:p.event_id,sku:variant?.sku||''};
    db.prepare('INSERT INTO sync_queue(event_id,event_type,payload,created_at,synced) VALUES(?,?,?,?,0)')
      .run(String(p.event_id),'return',JSON.stringify(payload),new Date().toISOString());
  });
  tx(); return snapshot();
});
// استبدال منتج بمنتج داخل الفاتورة: حركة واحدة محليًا (مخزون + بنود الفاتورة + الطابور)
ipcMain.handle('pos:exchange-sale-item', (_e,p) => {
  initDb();
  const saleId = String(p.sale_id);
  const index = Math.max(0, Math.trunc(Number(p.index) || 0));
  const qty = Math.floor(Number(p.quantity) || 0);
  const newPrice = Number(p.new_unit_price);
  if (qty < 1) throw new Error('اكتب كمية استبدال صحيحة');
  if (!Number.isFinite(newPrice) || newPrice < 0) throw new Error('سعر البديل غير صحيح');
  const tx = db.transaction(() => {
    const sale = db.prepare('SELECT * FROM sales WHERE sale_id=?').get(saleId);
    if (!sale) throw new Error('الفاتورة غير موجودة');
    const exId = String(p.exchange_id || randomUUID());
    if (db.prepare('SELECT 1 FROM exchanges WHERE exchange_id=?').get(exId)) return; // نفس الحركة اتطبت قبل كده
    const items = db.prepare('SELECT * FROM sale_items WHERE sale_id=? ORDER BY id').all(saleId);
    const oldItem = items[index];
    if (!oldItem) throw new Error('الصنف غير موجود في الفاتورة');
    const returnedAlready = db.prepare('SELECT COALESCE(SUM(quantity),0) AS n FROM returns WHERE sale_id=? AND product_id=? AND variant_id=?')
      .get(saleId, oldItem.product_id, oldItem.variant_id).n;
    const left = Number(oldItem.quantity) - Number(returnedAlready);
    if (qty > left) throw new Error('المتبقي من الصنف ده ' + Math.max(0, left) + ' قطعة بس');
    const newVariant = db.prepare('SELECT * FROM variants WHERE product_id=? AND variant_id=?').get(String(p.new_product_id), String(p.new_variant_id));
    if (!newVariant) throw new Error('البديل غير موجود في قاعدة البيانات المحلية');
    if (Number(newVariant.quantity) < qty) throw new Error('الكمية المتاحة من البديل لا تكفي (متاح ' + newVariant.quantity + ')');
    const newProduct = db.prepare('SELECT title FROM products WHERE product_id=?').get(String(p.new_product_id));
    const outUnit = Math.max(0, Number(oldItem.unit_price || 0) - Number(oldItem.item_discount || 0) / Math.max(1, Number(oldItem.quantity || 1)));
    const outValue = Math.round(outUnit * qty * 100) / 100;
    const inValue = Math.round(newPrice * qty * 100) / 100;
    const difference = Math.round((inValue - outValue) * 100) / 100;
    // المخزون: القديم يرجع والبديل يخرج
    db.prepare('UPDATE variants SET quantity=quantity+? WHERE product_id=? AND variant_id=?').run(qty, oldItem.product_id, oldItem.variant_id);
    db.prepare('UPDATE variants SET quantity=quantity-? WHERE product_id=? AND variant_id=?').run(qty, String(p.new_product_id), String(p.new_variant_id));
    const note = 'استبدال في فاتورة ' + sale.receipt_number;
    db.prepare('INSERT INTO stock_movements VALUES(?,?,?,?,?,?,?)').run(randomUUID(), oldItem.product_id, oldItem.variant_id, qty, 'adjustment', note + ' — رجوع ' + (oldItem.product_title || ''), new Date().toISOString());
    db.prepare('INSERT INTO stock_movements VALUES(?,?,?,?,?,?,?)').run(randomUUID(), String(p.new_product_id), String(p.new_variant_id), -qty, 'adjustment', note + ' — صرف ' + (newProduct?.title || ''), new Date().toISOString());

    // بنود الفاتورة: نقلل القديم (ونوزع خصمه لو جزئي) ونضيف البديل
    const qtyBefore = Number(oldItem.quantity);
    const newDiscount = Math.round(Number(oldItem.item_discount || 0) * (qtyBefore - qty) / Math.max(1, qtyBefore) * 100) / 100;
    if (qtyBefore - qty > 0) {
      db.prepare('UPDATE sale_items SET quantity=?, line_total=?, item_discount=? WHERE id=?').run(qtyBefore - qty, Number(oldItem.unit_price) * (qtyBefore - qty), newDiscount, oldItem.id);
    } else {
      db.prepare('DELETE FROM sale_items WHERE id=?').run(oldItem.id);
    }
    const merge = db.prepare('SELECT * FROM sale_items WHERE sale_id=? AND product_id=? AND variant_id=? AND unit_price=?').get(saleId, String(p.new_product_id), String(p.new_variant_id), newPrice);
    if (merge) {
      db.prepare('UPDATE sale_items SET quantity=quantity+?, line_total=unit_price*(quantity+?) WHERE id=?').run(qty, qty, merge.id);
    } else {
      db.prepare('INSERT INTO sale_items(sale_id,product_id,variant_id,product_title,variant_label,quantity,unit_price,line_total,item_discount) VALUES(?,?,?,?,?,?,?,?,0)')
        .run(saleId, String(p.new_product_id), String(p.new_variant_id), newProduct?.title || '', newVariant.label || '', qty, newPrice, inValue);
    }
    const outRec = { product_id: oldItem.product_id, variant_id: oldItem.variant_id, product_title: oldItem.product_title || '', variant_label: oldItem.variant_label || '', quantity: qty, unit_price: Number(oldItem.unit_price || 0), value: outValue };
    const inRec = { product_id: String(p.new_product_id), variant_id: String(p.new_variant_id), product_title: newProduct?.title || '', variant_label: newVariant.label || '', quantity: qty, unit_price: newPrice, value: inValue };
    const cashAction = difference > 0 ? 'collect' : (difference < 0 ? 'refund' : 'none');
    db.prepare('INSERT INTO exchanges(exchange_id,sale_id,receipt_number,at,actor,out_json,in_json,difference,cash_action,amount,sale_date,method) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(exId, saleId, sale.receipt_number || '', new Date().toISOString(), String(p.actor || ''), JSON.stringify(outRec), JSON.stringify(inRec), difference, cashAction, Math.abs(difference), String(sale.created_at || ''), String(p.method || 'cash'));
    const exchangeEventId = randomUUID();
    const outSku = db.prepare('SELECT sku FROM variants WHERE product_id=? AND variant_id=?').get(oldItem.product_id, oldItem.variant_id)?.sku || '';
    const inSku = newVariant?.sku || '';
    db.prepare('INSERT INTO sync_queue(event_id,event_type,payload,created_at,synced) VALUES(?,?,?,?,0)')
      .run(exchangeEventId, 'exchange', JSON.stringify({ event_id: exchangeEventId, exchange_id: exId, sale_id: saleId, receipt_number: sale.receipt_number || '', business_date: new Date().toISOString(), difference, cash_action: cashAction, method: String(p.method || 'cash'), before_total: Number(sale.total || 0), actor: String(p.actor || ''), out: { ...outRec, sku: outSku }, in: { ...inRec, sku: inSku } }), new Date().toISOString());
    logSaleEdit(saleId, p.actor, 'exchange', 'استبدال: رجع ' + (outRec.product_title || '') + ' (' + qty + ') ← خد ' + (inRec.product_title || '') + (difference > 0 ? ' — تحصيل ' + difference + ' ج.م' : (difference < 0 ? ' — رد ' + Math.abs(difference) + ' ج.م' : ' — مفيش فرق')), Number(sale.total || 0), saleTotalNow(saleId));
    const r = recalcSaleTotals(saleId);
    patchQueuedSale(saleId, r.subtotal, r.total, r.items);
  });
  tx();
  return snapshot();
});
// مرتجع لأكتر من صنف في حركة واحدة — كل بند بيتسجل مرتجع عادي بنفس رقم الدفعة
ipcMain.handle('pos:batch-return-items', (_e,p) => {
  initDb();
  const saleId = String(p.sale_id);
  const batchId = String(p.batch_id || randomUUID());
  const restock = p.restock !== false;
  const reason = String(p.reason || 'استرجاع');
  const method = String(p.refund_method || 'cash');
  const lines = (Array.isArray(p.lines) ? p.lines : []).map(l => ({ ...l, quantity: Math.floor(Number(l.quantity) || 0) })).filter(l => l.quantity > 0);
  if (!lines.length) throw new Error('اختار قطعة واحدة على الأقل');
  const batchLines = [];
  const tx = db.transaction(() => {
    const sale = db.prepare('SELECT * FROM sales WHERE sale_id=?').get(saleId);
    if (!sale) throw new Error('الفاتورة غير موجودة');
    if (db.prepare('SELECT 1 FROM returns WHERE batch_id=? LIMIT 1').get(batchId)) return; // نفس الدفعة اتطبت قبل كده
    for (const l of lines) {
      const sold = db.prepare('SELECT COALESCE(SUM(quantity),0) AS n FROM sale_items WHERE sale_id=? AND product_id=? AND variant_id=?').get(saleId, String(l.product_id), String(l.variant_id)).n;
      const returned = db.prepare('SELECT COALESCE(SUM(quantity),0) AS n FROM returns WHERE sale_id=? AND product_id=? AND variant_id=?').get(saleId, String(l.product_id), String(l.variant_id)).n;
      if (l.quantity > sold - returned) throw new Error('كمية المرتجع أكبر من المتبقي في «' + (l.product_title || '') + '» — متبقي ' + Math.max(0, sold - returned));
      if (!(Number(l.refund_amount || 0) >= 0)) throw new Error('قيمة الاسترداد غير صحيحة');
    }
    for (const l of lines) {
      const refund = Math.round(Number(l.refund_amount || 0) * 100) / 100;
      const variant = db.prepare('SELECT label,sku FROM variants WHERE product_id=? AND variant_id=?').get(String(l.product_id), String(l.variant_id));
      if (restock) db.prepare('UPDATE variants SET quantity=quantity+? WHERE product_id=? AND variant_id=?').run(l.quantity, String(l.product_id), String(l.variant_id));
      const returnId = String(l.return_id || randomUUID());
      const eventId = String(l.event_id || randomUUID());
      db.prepare('INSERT INTO returns(return_id,sale_id,product_id,variant_id,product_title,variant_label,quantity,refund_amount,restock,reason,created_at,refund_method,batch_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(returnId, saleId, String(l.product_id), String(l.variant_id), String(l.product_title || ''), String(l.variant_label || ''), l.quantity, refund, restock ? 1 : 0, reason, new Date().toISOString(), method, batchId);
      db.prepare('INSERT INTO stock_movements VALUES(?,?,?,?,?,?,?)').run(returnId, String(l.product_id), String(l.variant_id), restock ? l.quantity : 0, 'return', reason, new Date().toISOString());
      batchLines.push({ return_id: returnId, product_id: String(l.product_id), variant_id: String(l.variant_id), product_title: String(l.product_title || ''), variant_label: String(l.variant_label || ''), quantity: l.quantity, refund_amount: refund, sku: variant?.sku || '' });
    }
    // مرتجع جماعي = حركة واحدة على السيرفر: كل البنود أو ولا بند
    const batchEventId = randomUUID();
    db.prepare('INSERT INTO sync_queue(event_id,event_type,payload,created_at,synced) VALUES(?,?,?,?,0)')
      .run(batchEventId, 'return_batch', JSON.stringify({ event_id: batchEventId, batch_id: batchId, sale_id: saleId, business_date: new Date().toISOString(), restock, refund_method: method, reason, actor: String(p.actor || ''), lines: batchLines }), new Date().toISOString());
  });
  tx();
  return snapshot();
});
// تعديلات محلية على بيانات وصفية فقط (لا تغيّر مبالغ ولا مخزونًا ولا طابور المزامنة)
ipcMain.handle('pos:update-sale-customer', (_e,p) => {
  initDb();
  db.prepare('UPDATE sales SET customer_name=?, customer_phone=? WHERE sale_id=?').run(String(p.customer_name||'').trim(),String(p.customer_phone||'').trim(),String(p.sale_id));
  return snapshot();
});
function recalcSaleTotals(saleId) {
  const items = db.prepare('SELECT * FROM sale_items WHERE sale_id=? ORDER BY id').all(saleId);
  const subtotal = items.reduce((n,it)=>n+Number(it.unit_price)*Number(it.quantity),0);
  const itemDisc = items.reduce((n,it)=>n+Number(it.item_discount||0),0);
  const sale = db.prepare('SELECT * FROM sales WHERE sale_id=?').get(saleId);
  const total = Math.max(0, subtotal - Number(sale?.discount||0) - itemDisc);
  db.prepare('UPDATE sales SET subtotal=?, total=? WHERE sale_id=?').run(subtotal, total, saleId);
  return { subtotal, total, items };
}
// لو الفاتورة لسه في طابور المزامنة، بنصلّح نسختها المرفوعة كمان
function patchQueuedSale(saleId, subtotal, total, items) {
  for (const row of db.prepare("SELECT event_id,payload FROM sync_queue WHERE event_type='sale' AND synced=0").all()) {
    let payload; try { payload = JSON.parse(row.payload); } catch { continue; }
    if (String(payload.sale_id) !== saleId) continue;
    payload.items = items.map(it=>({ product_id: it.product_id, variant_id: it.variant_id, product_title: it.product_title, variant_label: it.variant_label, quantity: Number(it.quantity), unit_price: Number(it.unit_price), line_total: Number(it.unit_price)*Number(it.quantity), item_discount: Number(it.item_discount||0) }));
    payload.subtotal = subtotal; payload.total = total;
    db.prepare('UPDATE sync_queue SET payload=? WHERE event_id=?').run(JSON.stringify(payload), row.event_id);
    return true;
  }
  return false;
}
function saleTotalNow(saleId) {
  const items = db.prepare('SELECT * FROM sale_items WHERE sale_id=?').all(saleId);
  const subtotal = items.reduce((n, it) => n + Number(it.unit_price) * Number(it.quantity), 0);
  const itemDisc = items.reduce((n, it) => n + Number(it.item_discount || 0), 0);
  const sale = db.prepare('SELECT discount FROM sales WHERE sale_id=?').get(saleId);
  return Math.max(0, Math.round((subtotal - Number(sale?.discount || 0) - itemDisc) * 100) / 100);
}
function logSaleEdit(saleId, actor, kind, detail, beforeTotal, afterTotal) {
  if (!Number.isFinite(Number(afterTotal))) { try { afterTotal = saleTotalNow(saleId); } catch { afterTotal = null; } }
  db.prepare('INSERT INTO sale_edits(edit_id,sale_id,at,actor,kind,detail,before_total,after_total) VALUES(?,?,?,?,?,?,?,?)')
    .run(randomUUID(), String(saleId), new Date().toISOString(), String(actor || ''), String(kind), String(detail || ''),
      Number.isFinite(Number(beforeTotal)) ? Number(beforeTotal) : null,
      Number.isFinite(Number(afterTotal)) ? Number(afterTotal) : null);
}
function queueStockAdjustment(productId, variantId, delta, note) {
  const product = db.prepare('SELECT title FROM products WHERE product_id=?').get(String(productId));
  const variant = db.prepare('SELECT label,sku FROM variants WHERE product_id=? AND variant_id=?').get(String(productId),String(variantId));
  const eventId = randomUUID();
  db.prepare('INSERT INTO sync_queue(event_id,event_type,payload,created_at,synced) VALUES(?,?,?,?,0)')
    .run(eventId,'adjustment',JSON.stringify({ event_id: eventId, product_id: String(productId), variant_id: String(variantId), product_title: product?.title||'', variant_label: variant?.label||'', sku: variant?.sku||'', quantity_delta: Number(delta), note }), new Date().toISOString());
}
// تعديل الفاتورة يتسجل كحركة واحدة في الطابور (invoice_edit)، ولو فيه حركة تعديل
// لنفس الفاتورة لسه ما اترفعتش بنحدّثها بدل ما نكررها — عشان ما نزحمش المزامنة
function queueInvoiceEdit(saleId) {
  const sale = db.prepare('SELECT * FROM sales WHERE sale_id=?').get(String(saleId));
  if (!sale) return;
  const items = db.prepare('SELECT product_id,variant_id,product_title,variant_label,quantity,unit_price,line_total,item_discount FROM sale_items WHERE sale_id=? ORDER BY id').all(String(saleId))
    .map(it => ({
      product_id: it.product_id, variant_id: it.variant_id,
      product_title: it.product_title || '', variant_label: it.variant_label || '',
      quantity: Number(it.quantity), unit_price: Number(it.unit_price),
      line_total: Number(it.line_total), item_discount: Number(it.item_discount || 0)
    }));
  const payload = {
    sale_id: String(saleId), items,
    subtotal: Number(sale.subtotal || 0), discount: Number(sale.discount || 0), total: Number(sale.total || 0),
    customer_name: String(sale.customer_name || ''), customer_phone: String(sale.customer_phone || '')
  };
  const existing = db.prepare("SELECT event_id FROM sync_queue WHERE event_type='invoice_edit' AND synced=0 AND json_extract(payload,'$.sale_id')=?").get(String(saleId));
  if (existing) {
    db.prepare('UPDATE sync_queue SET payload=?, created_at=? WHERE event_id=?')
      .run(JSON.stringify({ event_id: existing.event_id, ...payload }), new Date().toISOString(), existing.event_id);
    return;
  }
  const eventId = randomUUID();
  db.prepare('INSERT INTO sync_queue(event_id,event_type,payload,created_at,synced) VALUES(?,?,?,?,0)')
    .run(eventId, 'invoice_edit', JSON.stringify({ event_id: eventId, ...payload }), new Date().toISOString());
}
ipcMain.handle('pos:queue-invoice-edit', (_e, p = {}) => {
  initDb();
  queueInvoiceEdit((p || {}).sale_id);
  return { queued: true };
});
ipcMain.handle('pos:add-sale-item', (_e,p) => {
  initDb();
  const saleId = String(p.sale_id);
  const qty = Math.floor(Number(p.quantity));
  const price = Number(p.unit_price);
  if (!Number.isFinite(qty) || qty <= 0) throw new Error('الكمية غير صحيحة');
  if (!Number.isFinite(price) || price < 0) throw new Error('السعر غير صحيح');
  let pendingSynced = false;
  const tx = db.transaction(() => {
    const sale = db.prepare('SELECT * FROM sales WHERE sale_id=?').get(saleId);
    if (!sale) throw new Error('الفاتورة غير موجودة');
    const variant = db.prepare('SELECT * FROM variants WHERE product_id=? AND variant_id=?').get(String(p.product_id),String(p.variant_id));
    if (!variant) throw new Error('الصنف غير موجود في قاعدة البيانات المحلية');
    if (Number(variant.quantity) < qty) throw new Error('الكمية المتاحة لا تكفي: ' + variant.label + ' (متاح ' + variant.quantity + ')');
    const product = db.prepare('SELECT title FROM products WHERE product_id=?').get(String(p.product_id));
    db.prepare('UPDATE variants SET quantity=quantity-? WHERE product_id=? AND variant_id=?').run(qty,String(p.product_id),String(p.variant_id));
    db.prepare('INSERT INTO sale_items(sale_id,product_id,variant_id,product_title,variant_label,quantity,unit_price,line_total,item_discount) VALUES(?,?,?,?,?,?,?,?,0)')
      .run(saleId,String(p.product_id),String(p.variant_id),product?.title||'',variant.label||'',qty,price,price*qty);
    logSaleEdit(saleId, p.actor, 'add', 'إضافة ' + qty + ' × ' + (product?.title||'') + ' (' + (variant.label||'') + ') بسعر ' + price);
    db.prepare('INSERT INTO stock_movements VALUES(?,?,?,?,?,?,?)').run(randomUUID(),String(p.product_id),String(p.variant_id),-qty,'adjustment','تعديل فاتورة '+sale.receipt_number+': إضافة صنف',new Date().toISOString());
    queueStockAdjustment(p.product_id, p.variant_id, -qty, 'تعديل فاتورة '+sale.receipt_number+': إضافة صنف');
    const r = recalcSaleTotals(saleId);
    pendingSynced = patchQueuedSale(saleId, r.subtotal, r.total, r.items);
  });
  tx();
  return { ...snapshot(), editSynced: pendingSynced };
});
ipcMain.handle('pos:delete-sale-item', (_e,p) => {
  initDb();
  const saleId = String(p.sale_id);
  const index = Math.max(0, Math.trunc(Number(p.index) || 0));
  const restock = p.restock !== false;
  let pendingSynced = false;
  const tx = db.transaction(() => {
    const sale = db.prepare('SELECT * FROM sales WHERE sale_id=?').get(saleId);
    if (!sale) throw new Error('الفاتورة غير موجودة');
    const items = db.prepare('SELECT * FROM sale_items WHERE sale_id=? ORDER BY id').all(saleId);
    const target = items[index];
    if (!target) throw new Error('الصنف غير موجود في الفاتورة');
    if (items.length <= 1) throw new Error('لا يمكن حذف آخر صنف — استخدم «إلغاء الفاتورة» بدلًا من ذلك');
    db.prepare('DELETE FROM sale_items WHERE id=?').run(target.id);
    logSaleEdit(saleId, p.actor, 'delete', 'حذف ' + target.quantity + ' × ' + (target.product_title||'') + ' (' + (target.variant_label||'') + ')');
    if (restock) {
      db.prepare('UPDATE variants SET quantity=quantity+? WHERE product_id=? AND variant_id=?').run(Number(target.quantity),target.product_id,target.variant_id);
      db.prepare('INSERT INTO stock_movements VALUES(?,?,?,?,?,?,?)').run(randomUUID(),target.product_id,target.variant_id,Number(target.quantity),'adjustment','تعديل فاتورة '+sale.receipt_number+': حذف صنف',new Date().toISOString());
      queueStockAdjustment(target.product_id, target.variant_id, Number(target.quantity), 'تعديل فاتورة '+sale.receipt_number+': حذف صنف');
    }
    const r = recalcSaleTotals(saleId);
    pendingSynced = patchQueuedSale(saleId, r.subtotal, r.total, r.items);
  });
  tx();
  return { ...snapshot(), editSynced: pendingSynced };
});
ipcMain.handle('pos:set-sale-discount', (_e,p) => {
  initDb();
  const saleId = String(p.sale_id);
  const type = p.type === 'percent' ? 'percent' : 'amount';
  const value = Number(p.value);
  if (!Number.isFinite(value) || value < 0) throw new Error('قيمة الخصم غير صحيحة');
  let pendingSynced = false;
  const tx = db.transaction(() => {
    const sale = db.prepare('SELECT * FROM sales WHERE sale_id=?').get(saleId);
    if (!sale) throw new Error('الفاتورة غير موجودة');
    const items = db.prepare('SELECT * FROM sale_items WHERE sale_id=? ORDER BY id').all(saleId);
    const subtotal = items.reduce((n,it)=>n+Number(it.unit_price)*Number(it.quantity),0);
    const itemDisc = items.reduce((n,it)=>n+Number(it.item_discount||0),0);
    const maxDiscount = Math.max(0, subtotal - itemDisc);
    let amount = type === 'percent' ? subtotal * value / 100 : value;
    amount = Math.min(maxDiscount, Math.round(amount * 100) / 100);
    db.prepare('UPDATE sales SET discount=? WHERE sale_id=?').run(amount, saleId);
    const r = recalcSaleTotals(saleId);
    logSaleEdit(saleId, p.actor, 'discount', (type === 'percent' ? value + '%' : amount + ' ج.م') + ' — إجمالي الفاتورة بقى ' + r.total);
    pendingSynced = patchQueuedSale(saleId, r.subtotal, r.total, r.items);
  });
  tx();
  return { ...snapshot(), editSynced: pendingSynced };
});
// دمج بيانات السيرفر في قاعدة الجهاز (قراءة فقط من السيرفر): بيضيف الناقص بس، ما بيمسحش ولا بيعدّل حاجة محلية
ipcMain.handle('pos:merge-remote', (_e, p = {}) => {
  initDb();
  let added = { sales: 0, items: 0, returns: 0, exchanges: 0 };
  const tx = db.transaction(() => {
    const hasCol = (t, c) => db.prepare("SELECT 1 FROM pragma_table_info(?) WHERE name=?").get(t, c);
    for (const s of p.sales || []) {
      if (!s || !s.sale_id) continue;
      const r = db.prepare('INSERT OR IGNORE INTO sales(sale_id,receipt_number,subtotal,discount,total,payment_method,customer_name,customer_phone,created_at,synced,total_at_sale) VALUES(?,?,?,?,?,?,?,?,?,1,?)')
        .run(String(s.sale_id), String(s.receipt_number || ''), Number(s.subtotal || 0), Number(s.discount || 0), Number(s.total || 0),
             String(s.payment_method || 'cash'), String(s.customer_name || ''), String(s.customer_phone || ''), String(s.created_at || new Date().toISOString()), Number(s.total || 0));
      if (r.changes) added.sales++;
      else db.prepare('UPDATE sales SET subtotal=?, discount=?, total=?, total_at_sale=COALESCE(total_at_sale,?) WHERE sale_id=? AND synced=1')
        .run(Number(s.subtotal || 0), Number(s.discount || 0), Number(s.total || 0), Number(s.total || 0), String(s.sale_id));
    }
    for (const it of p.items || []) {
      if (!it || !it.sale_id) continue;
      const dup = db.prepare('SELECT 1 FROM sale_items WHERE sale_id=? AND product_id=? AND variant_id=? LIMIT 1').get(String(it.sale_id), String(it.product_id), String(it.variant_id));
      if (dup) continue;
      db.prepare('INSERT INTO sale_items(sale_id,product_id,variant_id,product_title,variant_label,quantity,unit_price,line_total) VALUES(?,?,?,?,?,?,?,?)')
        .run(String(it.sale_id), String(it.product_id), String(it.variant_id), String(it.product_title || ''), String(it.variant_label || ''), Number(it.quantity || 0), Number(it.unit_price || 0), Number(it.line_total || 0));
      added.items++;
    }
    for (const r of p.returns || []) {
      if (!r || !r.return_id) continue;
      const cols = ['return_id','sale_id','product_id','variant_id','product_title','variant_label','quantity','refund_amount','restock','reason','created_at'];
      const vals = [String(r.return_id), r.sale_id ? String(r.sale_id) : null, String(r.product_id || ''), String(r.variant_id || ''), String(r.product_title || ''), String(r.variant_label || ''), Number(r.quantity || 0), Number(r.refund_amount || 0), r.restock === false ? 0 : 1, String(r.reason || ''), String(r.created_at || new Date().toISOString())];
      if (hasCol('returns','refund_method')) { cols.push('refund_method'); vals.push(String(r.refund_method || 'cash')); }
      if (hasCol('returns','batch_id')) { cols.push('batch_id'); vals.push(r.batch_id ? String(r.batch_id) : ''); }
      const res = db.prepare('INSERT OR IGNORE INTO returns(' + cols.join(',') + ') VALUES(' + cols.map(() => '?').join(',') + ')').run(...vals);
      if (res.changes) added.returns++;
    }
    for (const ex of p.exchanges || []) {
      if (!ex || !ex.exchange_id) continue;
      const res = db.prepare('INSERT OR IGNORE INTO exchanges(exchange_id,sale_id,receipt_number,at,actor,out_json,in_json,difference,cash_action,amount,sale_date,method) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(String(ex.exchange_id), String(ex.sale_id || ''), String(ex.receipt_number || ''), String(ex.at || ex.created_at || new Date().toISOString()), String(ex.actor || ''),
             JSON.stringify(ex.out || {}), JSON.stringify(ex.in || {}), Number(ex.difference || 0), String(ex.cash_action || 'none'), Math.abs(Number(ex.difference || 0)),
             String(ex.sale_date || ex.business_date || ''), String(ex.method || 'cash'));
      if (res.changes) added.exchanges++;
    }
  });
  tx();
  return { ...snapshot(), merged: added };
});

ipcMain.handle('pos:sale-edits', (_e, saleId) => {
  initDb();
  return db.prepare('SELECT at, actor, kind, detail, before_total, after_total FROM sale_edits WHERE sale_id=? ORDER BY at DESC LIMIT 20').all(String(saleId));
});
ipcMain.handle('pos:update-sale-item', (_e,p) => {
  initDb();
  const saleId = String(p.sale_id);
  const index = Math.max(0, Math.trunc(Number(p.index) || 0));
  const price = Number(p.unit_price);
  const itemDiscount = Math.max(0, Number(p.item_discount || 0));
  if (!Number.isFinite(price) || price < 0) throw new Error('السعر غير صحيح');
  let stillPending = false;
  const tx = db.transaction(() => {
    const items = db.prepare('SELECT * FROM sale_items WHERE sale_id=? ORDER BY id').all(saleId);
    const target = items[index];
    if (!target) throw new Error('الصنف غير موجود في الفاتورة');
    const lineTotal = price * Number(target.quantity);
    if (itemDiscount > lineTotal) throw new Error('خصم الصنف أكبر من قيمته');
    db.prepare('UPDATE sale_items SET unit_price=?, line_total=?, item_discount=? WHERE id=?').run(price, lineTotal, itemDiscount, target.id);
    logSaleEdit(saleId, p.actor, 'item', (target.product_title || '') + ': السعر ' + target.unit_price + ' ← ' + price + (itemDiscount ? ' — خصم ' + itemDiscount : ''));
    const after = db.prepare('SELECT * FROM sale_items WHERE sale_id=? ORDER BY id').all(saleId);
    const subtotal = after.reduce((n,it)=>n+Number(it.unit_price)*Number(it.quantity),0);
    const itemDisc = after.reduce((n,it)=>n+Number(it.item_discount||0),0);
    const sale = db.prepare('SELECT * FROM sales WHERE sale_id=?').get(saleId);
    const total = Math.max(0, subtotal - Number(sale?.discount||0) - itemDisc);
    db.prepare('UPDATE sales SET subtotal=?, total=? WHERE sale_id=?').run(subtotal, total, saleId);
    // لو الفاتورة لسه ما اترفعتش للسيرفر، نصلّح نسختها في طابور المزامنة كمان
    for (const row of db.prepare("SELECT event_id,payload FROM sync_queue WHERE event_type='sale' AND synced=0").all()) {
      let payload; try { payload = JSON.parse(row.payload); } catch { continue; }
      if (String(payload.sale_id) !== saleId) continue;
      stillPending = true;
      payload.items = (payload.items||[]).map((it,i)=> i===index ? { ...it, unit_price: price, line_total: lineTotal, item_discount: itemDiscount } : it);
      payload.subtotal = subtotal; payload.total = total;
      db.prepare('UPDATE sync_queue SET payload=? WHERE event_id=?').run(JSON.stringify(payload), row.event_id);
    }
  });
  tx();
  return { ...snapshot(), editSynced: !stillPending };
});

ipcMain.handle('pos:update-expense', (_e,p) => {
  initDb();
  db.prepare('UPDATE expenses SET title=?, category=?, note=? WHERE expense_id=?').run(String(p.title||'مصروف'),String(p.category||'عام'),String(p.note||''),String(p.expense_id));
  return snapshot();
});
ipcMain.handle('pos:add-expense', (_e,p) => {
  initDb();
  const createdAt=new Date().toISOString();
  db.prepare('INSERT INTO expenses(expense_id,title,amount,category,note,created_at,paid_from) VALUES(?,?,?,?,?,?,?)').run(String(p.expense_id),String(p.title||'مصروف'),Number(p.amount||0),String(p.category||'عام'),String(p.note||''),createdAt,String(p.paid_from||'drawer'));
  const payload={...p,event_id:p.event_id};
  db.prepare('INSERT INTO sync_queue(event_id,event_type,payload,created_at,synced) VALUES(?,?,?,?,0)')
    .run(String(p.event_id),'expense',JSON.stringify(payload),createdAt);
  return snapshot();
});
ipcMain.handle('pos:pending', () => { initDb(); return db.prepare('SELECT event_id,event_type,payload,created_at,last_error FROM sync_queue WHERE synced=0 ORDER BY created_at').all().map(x=>({...x,payload:JSON.parse(x.payload)})); });
ipcMain.handle('pos:mark-synced', (_e,eventId) => {
  initDb(); const tx=db.transaction(()=>{db.prepare('UPDATE sync_queue SET synced=1,last_error=NULL WHERE event_id=?').run(eventId); const q=db.prepare('SELECT payload,event_type FROM sync_queue WHERE event_id=?').get(eventId); if(q?.event_type==='sale'){const p=JSON.parse(q.payload);db.prepare('UPDATE sales SET synced=1 WHERE sale_id=?').run(p.sale_id);}}); tx(); return snapshot();
});
ipcMain.handle('pos:sync-error', (_e,{eventId,error}) => { initDb(); db.prepare('UPDATE sync_queue SET last_error=? WHERE event_id=?').run(String(error||'تعذر المزامنة').slice(0,500),eventId); });
// تسديدات الآجل: محلية على الجهاز فقط — لا تدخل قائمة المزامنة (الخادم لا يدعم نوع حركة جديد)
ipcMain.handle('pos:customer-payment', (_e, payload) => {
  initDb();
  const sale = db.prepare('SELECT total FROM sales WHERE sale_id=?').get(String(payload.sale_id));
  if (!sale) throw new Error('الفاتورة غير موجودة على هذا الجهاز');
  const paid = db.prepare('SELECT coalesce(sum(amount),0) AS s FROM customer_payments WHERE sale_id=?').get(String(payload.sale_id)).s;
  const outstanding = Number(sale.total) - Number(paid);
  if (Number(payload.amount) <= 0 || Number(payload.amount) > outstanding) throw new Error('مبلغ التسديد غير صحيح — المتبقي: ' + outstanding);
  db.prepare('INSERT INTO customer_payments(payment_id,sale_id,amount,note,created_at) VALUES(?,?,?,?,?)')
    .run(String(payload.payment_id), String(payload.sale_id), Number(payload.amount), String(payload.note || ''), new Date().toISOString());
  return snapshot();
});

// فحص الشبكة: يرجّع سبب الفشل الحقيقي (مثل ERR_NAME_NOT_RESOLVED) بدل رسالة عامة
ipcMain.handle('app:net-diag', async () => {
  const probe = (url) => new Promise((resolve) => {
    const started = Date.now();
    let settled = false;
    const finish = (value) => { if (!settled) { settled = true; resolve({ url, ms: Date.now() - started, ...value }); } };
    let req;
    try { req = net.request({ method: 'GET', url, useSessionCookies: false }); } catch (err) { return finish({ ok: false, error: String(err?.message || err) }); }
    const timer = setTimeout(() => { try { req.abort(); } catch {} finish({ ok: false, error: 'انتهت المهلة بدون رد' }); }, 12000);
    req.on('response', (res) => { clearTimeout(timer); res.on('data', () => {}); res.on('end', () => {}); finish({ ok: true, status: res.statusCode }); });
    req.on('error', (err) => { clearTimeout(timer); finish({ ok: false, error: String(err?.message || err) }); });
    req.end();
  });
  const [supabase, updateFeed] = await Promise.all([
    probe(SUPABASE_URL + '/auth/v1/health'),
    probe(UPDATE_FEED_FILE),
  ]);
  return { online: net.isOnline(), supabase, updateFeed, checkedAt: new Date().toISOString() };
});

ipcMain.handle('pos:list-printers', async () => {
  const win = BrowserWindow.getAllWindows()[0];
  if (!win) return [];
  const printers = await win.webContents.getPrintersAsync();
  return printers.map(p => ({ name: p.name, isDefault: Boolean(p.isDefault) }));
});

// طباعة حرارية: نافذة خفية بعرض الورق الحراري وطباعة صامتة على الطابعة المختارة
ipcMain.handle('app:open-external', async (_e, url) => {
  if (typeof url !== 'string' || !/^https:\/\/wa\.me\/\d{8,15}(\?|$)/.test(url)) throw new Error('رابط غير مسموح');
  await shell.openExternal(url);
  return true;
});

ipcMain.handle('pos:print-receipt', async (_e, { html, printerName, paperWidthMm, heightMm }) => {
  const widthMm = [50, 58].includes(paperWidthMm) ? paperWidthMm : 80;
  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  try {
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(String(html || '')));
    const options = {
      silent: Boolean(printerName),
      deviceName: printerName || undefined,
      printBackground: true,
      margins: { marginType: 'none' },
      pageSize: { width: widthMm * 1000, height: heightMm ? Math.round(Number(heightMm) * 1000) : 297000 },
    };
    await new Promise((resolve, reject) => {
      win.webContents.print(options, (success, failureReason) => {
        if (success) resolve();
        else reject(new Error(failureReason === 'cancelled' ? 'أُلغيت الطباعة' : 'تعذرت الطباعة: ' + (failureReason || 'خطأ غير معروف')));
      });
    });
    return { ok: true };
  } finally {
    win.destroy();
  }
});

// كل جداول التشغيل في مكان واحد — التصدير والاسترجاع والنسخة اللي قبل التصفير كلهم بيستخدموها
const SCHEMA_VERSION = 3;
const ALL_TABLES = ['products','variants','sales','sale_items','returns','exchanges','expenses','stock_movements','customer_payments','sync_queue','purchases','purchase_items','variant_costs','closings','sale_edits'];
const CORE_TABLES = ['products','variants','sales','sale_items'];
// ترتيب الحذف: الجداول اللي بتشاور على غيرها الأول
const DELETE_ORDER = ['sale_items','purchase_items','purchases','variant_costs','variants','products','sales','returns','exchanges','expenses','stock_movements','customer_payments','closings','sale_edits'];
function dumpAllTables() {
  const out = { schema_version: SCHEMA_VERSION, exported_at: new Date().toISOString(), app: 'REMONTADA POS' };
  for (const t of ALL_TABLES) { try { out[t] = db.prepare('SELECT * FROM ' + t).all(); } catch { out[t] = []; } }
  return out;
}
ipcMain.handle('pos:backup-export', async () => {
  initDb();
  const win = BrowserWindow.getAllWindows()[0];
  const date = new Date().toISOString().slice(0, 10);
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'نسخة احتياطية من بيانات الكاشير',
    defaultPath: `remontada-pos-backup-${date}.json`,
    filters: [{ name: 'JSON', extensions: ['json'] }],
  });
  if (canceled || !filePath) return { canceled: true };
  const dump = dumpAllTables();
  fs.writeFileSync(filePath, JSON.stringify(dump, null, 2), 'utf-8');
  return { path: filePath };
});
// تصفير البيانات: نسخة احتياطية كاملة الأول (باسم فيه التاريخ والوقت)، وبعدها مسح الحركة المالية فقط
ipcMain.handle('pos:reset-data', async (_e, scope = {}) => {
  initDb();
  const sc = {
    sales: scope.sales !== false,
    returns: scope.returns !== false,
    expenses: scope.expenses !== false,
    closings: scope.closings !== false,
    products: !!scope.products,
    purchases: !!scope.purchases,
  };
  const win = BrowserWindow.getAllWindows()[0];
  const scopeTypes = [];
  if (sc.sales) scopeTypes.push('sale', 'invoice_edit');
  if (sc.returns) scopeTypes.push('return');
  if (sc.expenses) scopeTypes.push('expense');
  if (sc.products) scopeTypes.push('product_upsert', 'restock', 'adjustment');
  if (scopeTypes.length) {
    const ph = scopeTypes.map(() => '?').join(',');
    const notSynced = db.prepare('SELECT count(*) n FROM sync_queue WHERE synced=0 AND event_type IN (' + ph + ')').get(...scopeTypes).n;
    if (notSynced > 0) return { blocked: true, pending: notSynced, message: 'فيه ' + notSynced + ' حركة من اللي هتتمسح لسه ما اترفعتش للسيرفر. اعمل مزامنة الأول وبعدين صفّر — عشان ما تضيعش.' };
  }
  const now = new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  const stamp = now.getFullYear() + '-' + p2(now.getMonth() + 1) + '-' + p2(now.getDate()) + '_' + p2(now.getHours()) + '-' + p2(now.getMinutes());
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'نسخة احتياطية كاملة قبل تصفير البيانات',
    defaultPath: `remontada-pos-backup-${stamp}.json`,
    filters: [{ name: 'JSON', extensions: ['json'] }],
  });
  if (canceled || !filePath) return { canceled: true };
  const dump = dumpAllTables();
  dump.reason = 'backup before reset';
  fs.writeFileSync(filePath, JSON.stringify(dump, null, 2), 'utf-8');
  const cleared = [];
  const countOf = (sql) => { try { return db.prepare(sql).get().n; } catch { return 0; } };
  const tx = db.transaction(() => {
    if (sc.sales) {
      cleared.push({ label: 'فواتير المبيعات', count: countOf('SELECT count(*) n FROM sales') });
      cleared.push({ label: 'دفعات العملاء', count: countOf('SELECT count(*) n FROM customer_payments') });
      db.prepare('DELETE FROM sale_items').run();
      db.prepare('DELETE FROM sales').run();
      db.prepare('DELETE FROM sale_edits').run();
      db.prepare('DELETE FROM exchanges').run();
      db.prepare('DELETE FROM customer_payments').run();
      db.prepare("DELETE FROM sync_queue WHERE synced=1 AND event_type IN ('sale','invoice_edit')").run();
    }
    if (sc.returns) {
      cleared.push({ label: 'المرتجعات', count: countOf('SELECT count(*) n FROM returns') });
      db.prepare('DELETE FROM returns').run();
      db.prepare("DELETE FROM sync_queue WHERE synced=1 AND event_type='return'").run();
    }
    if (sc.expenses) {
      cleared.push({ label: 'المصروفات', count: countOf('SELECT count(*) n FROM expenses') });
      db.prepare('DELETE FROM expenses').run();
      db.prepare("DELETE FROM sync_queue WHERE synced=1 AND event_type='expense'").run();
    }
    if (sc.closings) {
      cleared.push({ label: 'تقفيل اليوم والشهر', count: countOf('SELECT count(*) n FROM closings') });
      db.prepare('DELETE FROM closings').run();
    }
    if (sc.purchases) {
      cleared.push({ label: 'فواتير الشراء', count: countOf('SELECT count(*) n FROM purchases') });
      db.prepare('DELETE FROM purchase_items').run();
      db.prepare('DELETE FROM purchases').run();
      db.prepare('DELETE FROM variant_costs').run();
    }
    if (sc.products) {
      cleared.push({ label: 'المنتجات والمقاسات', count: countOf('SELECT count(*) n FROM products') });
      db.prepare('DELETE FROM stock_movements').run();
      db.prepare('DELETE FROM variants').run();
      db.prepare('DELETE FROM products').run();
      db.prepare("DELETE FROM sync_queue WHERE synced=1 AND event_type IN ('product_upsert','restock','adjustment')").run();
    }
  });
  tx();
  return { path: filePath, cleared, scope: sc, snapshot: snapshot() };
});
// استرجاع نسخة احتياطية: بتاخد نسخة أمان من الوضع الحالي الأول، وبعدين ترجّع البيانات
const BACKUP_TABLES = ['products','variants','sales','sale_items','returns','exchanges','expenses','stock_movements','customer_payments','sync_queue','purchases','purchase_items','variant_costs','closings','sale_edits'];
// طابور المزامنة مش بنرجعه: الحركات القديمة اترفعت خلاص للسيرفر، ورجوعها كان ممكن يزوّد المبيعات مرتين
const RESTORE_INSERT = ['products','variants','sales','sale_items','returns','exchanges','expenses','stock_movements','customer_payments','purchases','purchase_items','variant_costs','closings','sale_edits'];
// الحذف لازم يبدأ من الجداول اللي بتشاور على غيرها، وإلا قيد المفتاح الأجنبي هيرفض
const RESTORE_DELETE = ['sale_items','purchase_items','purchases','variant_costs','variants','products','sales','returns','exchanges','expenses','stock_movements','customer_payments','closings','sale_edits'];
ipcMain.handle('pos:backup-restore', async () => {
  initDb();
  const win = BrowserWindow.getAllWindows()[0];
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'اختار ملف النسخة الاحتياطية',
    properties: ['openFile'],
    filters: [{ name: 'JSON', extensions: ['json'] }],
  });
  if (canceled || !filePaths || !filePaths[0]) return { canceled: true };
  const raw = JSON.parse(fs.readFileSync(filePaths[0], 'utf-8'));
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.products)) throw new Error('الملف ده مش نسخة احتياطية صحيحة من البرنامج');
  if (!Number.isFinite(Number(raw.schema_version))) throw new Error('الملف ده قديم ومفيهوش رقم إصدار، وممكن يكون ناقص جداول. اعمل نسخة احتياطية جديدة من النسخة الحالية واسترجع بيها.');
  for (const t of CORE_TABLES) if (!Array.isArray(raw[t])) throw new Error('النسخة ناقصة جدول «' + t + '» — مش هنسترجع عشان ما نمسحش بيانات.');
  const pendingNow = db.prepare('SELECT count(*) n FROM sync_queue WHERE synced=0').get().n;
  if (pendingNow > 0) throw new Error('فيه ' + pendingNow + ' حركة لسه ما اترفعتش للسيرفر. اعمل مزامنة الأول، وبعدين استرجع النسخة.');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safetyPath = path.join(app.getPath('userData'), 'before-restore-' + stamp + '.json');
  const safety = {};
  for (const t of BACKUP_TABLES) { try { safety[t] = db.prepare('SELECT * FROM ' + t).all(); } catch { safety[t] = []; } }
  fs.writeFileSync(safetyPath, JSON.stringify({ exported_at: new Date().toISOString(), app: 'REMONTADA POS', ...safety }, null, 2), 'utf-8');
  const counts = {};
  // بنمسح وبنرجّع الجداول اللي الملف فيه بس — عشان ملف ناقص ما يمسحش بيانات مش موجودة فيه
  // طابور المزامنة مش بيترجع: الحركات القديمة اترفعت خلاص، ورجوعها ممكن يزوّد مبيعات مرتين
  const present = ALL_TABLES.filter(t => t !== 'sync_queue' && Array.isArray(raw[t]));
  // نسخة قديمة مفيهاش جدول الاستبدال: لو الفواتير نفسها بتترجع، سجل الاستبدال القديم بيتشال كمان عشان ما يفضلش صفوف يتيمة
  const clearOrphanExchanges = Array.isArray(raw.sales) && !present.includes('exchanges');
  const tx = db.transaction(() => {
    for (const t of DELETE_ORDER) if (present.includes(t)) db.prepare('DELETE FROM ' + t).run();
    if (clearOrphanExchanges) { try { db.prepare('DELETE FROM exchanges').run(); } catch {} }
    for (const t of present) {
      const rows = raw[t];
      counts[t] = 0;
      if (!rows.length) continue;
      for (const row of rows) {
        const cols = Object.keys(row).filter(k => row[k] !== undefined);
        if (!cols.length) continue;
        db.prepare('INSERT OR REPLACE INTO ' + t + '(' + cols.join(',') + ') VALUES(' + cols.map(() => '?').join(',') + ')')
          .run(...cols.map(k => row[k]));
      }
      counts[t] = rows.length;
    }
  });
  tx();
  return { ...snapshot(), restored: counts, from: filePaths[0], safety: safetyPath };
});

function createWindow() {
  const win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 1050, minHeight: 700,
    backgroundColor: '#050914', title: 'REMONTADA POS',
    webPreferences: { preload: path.join(__dirname,'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  win.loadFile(path.join(__dirname,'..','dist','index.html'));
}
app.whenReady().then(() => { initDb(); createWindow(); app.on('activate',()=>{if(BrowserWindow.getAllWindows().length===0)createWindow();}); });
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit();});

// ملاحظة: أي تعديل في واجهة الكاشير (src/pos) بيتبني في نسخة Windows عن طريق الملف ده

// build bump: تصنيف المنتجات (النوع + القسم) في واجهة الكاشير
