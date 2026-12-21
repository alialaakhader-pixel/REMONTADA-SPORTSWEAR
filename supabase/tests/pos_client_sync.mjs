// End-to-end regression test for the POS sync loop, run against a real PostgREST.
// It lifts syncPending/hydrateFromServer verbatim out of src/pos/TabletPos.tsx, drives them with the
// real webSupabase client, and asserts what the shop device does with one queued exchange:
//   MODE=migrated  migration applied: the exchange must upload and the run must not halt.
//   MODE=plain     migration absent: the exchange must stay queued, the sale behind it must still
//                  upload, and the pull must still work.
// Usage: SB_URL=http://127.0.0.1:8141 SB_KEY=<jwt> MODE=migrated node supabase/tests/pos_client_sync.mjs
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = path.resolve(new URL('../..', import.meta.url).pathname);
const mode = process.env.MODE || 'migrated';
const SB_URL = process.env.SB_URL, SB_KEY = process.env.SB_KEY;
if (!SB_URL || !SB_KEY) { console.error('SB_URL and SB_KEY are required'); process.exit(2); }

const src = fs.readFileSync(path.join(root, 'src/pos/TabletPos.tsx'), 'utf8');
const extract = (name) => {
  const i = src.indexOf('async function ' + name + '(');
  const j = src.indexOf('{', i);
  let d = 0;
  for (let k = j; k < src.length; k++) {
    if (src[k] === '{') d++;
    else if (src[k] === '}') { d--; if (d === 0) return src.slice(i, k + 1); }
  }
  throw new Error('could not extract ' + name);
};

const prelude = `
import { createWebSupabaseClient } from ${JSON.stringify(path.join(root, 'src/pos/webSupabase.ts'))};
const SB_URL = process.env.SB_URL, SB_KEY = process.env.SB_KEY;
const requests = [];
const rf = globalThis.fetch;
globalThis.fetch = async (u, init = {}) => {
  const body = init && init.body ? String(init.body) : '';
  const r = await rf(u, init);
  const txt = await r.clone().text();
  requests.push({ method: (init && init.method) || 'GET', url: String(u), body, status: r.status, response: txt });
  return r;
};
try { Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true, writable: true }); } catch { globalThis.navigator.onLine = true; }
const supabase = createWebSupabaseClient(SB_URL, SB_KEY);
const rows = [];
let merged = null;
const snapshot = () => ({ queue: rows.map(r => ({ ...r })) });
const desktop = {
  pending: () => rows.filter(r => !r.synced).map(r => ({ event_id: r.event_id, event_type: r.event_type, payload: JSON.parse(JSON.stringify(r.payload)), created_at: r.created_at, last_error: r.last_error || null })),
  markSynced: (eventId) => { const r = rows.find(x => x.event_id === eventId); if (r) { r.synced = 1; r.last_error = null; } return snapshot(); },
  syncError: ({ eventId, error }) => { const r = rows.find(x => x.event_id === eventId); if (r) r.last_error = String(error || '').slice(0, 500); return snapshot(); },
  init: async () => snapshot(),
  mergeRemote: async (p) => { merged = p; return snapshot(); },
};
const messages = [];
const setMessage = (m) => { messages.push(m); };
const applySnapshot = () => {};
const loadPending = () => {};
const ls = {};
const lsGet = (k, d) => (k in ls ? ls[k] : d);
const lsSet = (k, v) => { ls[k] = v; };
const LS = { hydrateCursor: 'remontada-pos-hydrate-cursor' };
const session = { access_token: SB_KEY };
`;

const driver = `
const saleId = crypto.randomUUID();
const exId = crypto.randomUUID();
const exEventId = crypto.randomUUID();
const saleEventId = crypto.randomUUID();
const sale2Id = crypto.randomUUID();
const sale2EventId = crypto.randomUUID();
const mkSale = (sid, eid, receipt) => ({ event_id: eid, event_type: 'sale', payload: { event_id: eid, sale_id: sid, receipt_number: receipt, subtotal: 200, discount: 0, total: 200, payment_method: 'cash', items: [{ product_id: 'p-tee', variant_id: 'v-tee-m', product_title: 'Tee', variant_label: 'M', quantity: 1, unit_price: 200, line_total: 200 }] } });
const stamp = Date.now().toString().slice(-7);
const R1 = 'INV-' + stamp + '-1', R2 = 'INV-' + stamp + '-2';
const SALE = mkSale(saleId, saleEventId, R1);
const SALE2 = mkSale(sale2Id, sale2EventId, R2);
const EX = { event_id: exEventId, event_type: 'exchange', payload: { event_id: exEventId, exchange_id: exId, sale_id: saleId, receipt_number: R1, business_date: new Date().toISOString(), difference: 50, cash_action: 'collect', method: 'cash', before_total: 200, actor: 'admin@shop', out: { product_id: 'p-tee', variant_id: 'v-tee-m', product_title: 'Tee', variant_label: 'M', quantity: 1, unit_price: 200, value: 200, sku: 'TST-M' }, in: { product_id: 'p-hood', variant_id: 'v-hood-l', product_title: 'Hoodie', variant_label: 'L', quantity: 1, unit_price: 250, value: 250, sku: 'HDT-L' } } };
const push = (e, at) => rows.push({ event_id: e.event_id, event_type: e.event_type, payload: e.payload, created_at: at, synced: 0, last_error: null });
(async () => {
  push(SALE, '2026-12-21T11:00:00.000Z');
  const saleSynced = await syncPending(session);
  const saleReqs = requests.splice(0);
  push(EX, '2026-12-21T12:00:00.000Z');
  const exchangeSynced = await syncPending(session);
  const exchangeReqs = requests.splice(0);
  const messagesAfterExchange = messages.slice();
  push(SALE2, '2026-12-21T12:30:00.000Z');
  const laterSynced = await syncPending(session);
  requests.splice(0);
  const hydrate = await hydrateFromServer(session);
  console.log(JSON.stringify({ saleSynced, exchangeSynced, laterSynced, messagesAfterExchange, rows, hydrate, mergeRemoteCalled: !!merged, saleReqs, exchangeReqs }));
})().catch(e => { console.error('HARNESS ERROR', e && e.stack); process.exit(1); });
`;

const entry = path.join('/tmp', 'pos_client_sync_entry.ts');
fs.writeFileSync(entry, prelude + '\n' + extract('syncPending') + '\n\n' + extract('hydrateFromServer') + '\n\n' + driver);
const out = path.join(root, 'desktop-pos', '.pos_client_sync.cjs');
execFileSync(path.join(root, 'node_modules/.bin/esbuild'), [entry, '--bundle', '--platform=node', '--format=cjs', '--log-level=warning', '--outfile=' + out], { stdio: 'inherit' });
const raw = execFileSync(process.execPath, [out], { env: { ...process.env, SB_URL, SB_KEY }, encoding: 'utf8' });
fs.rmSync(out, { force: true });
const res = JSON.parse(raw.trim().split('\n').pop());
if (process.env.DEBUG) console.log(raw);

const failures = [];
const check = (cond, msg) => { if (!cond) failures.push(msg); else console.log('ok   ' + msg); };
const byType = (t) => res.rows.filter(r => r.event_type === t);
const exRow = byType('exchange')[0];
const sales = byType('sale');
const exReq = res.exchangeReqs.find(r => /pos_apply_exchange/.test(r.url));
const sentId = exReq ? JSON.parse(exReq.body).p_event_id : null;

check(res.saleSynced === true && sales[0] && sales[0].synced === 1, 'the invoice syncs first, as it does in the shop');
check(!!exReq, 'the client posts the exchange to pos_apply_exchange');
check(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(sentId)), 'p_event_id is a bare UUID (got ' + sentId + ')');
check(res.hydrate === true, 'hydrateFromServer completes the pull');

if (mode === 'migrated') {
  check(res.exchangeSynced === true, 'the sync run that carries the exchange is not halted');
  check(exReq && exReq.status === 200, 'exchange RPC accepted by the server (status ' + (exReq && exReq.status) + ')');
  check(exRow && exRow.synced === 1 && !exRow.last_error, 'exchange marked synced with no error');
  check(sales[1] && sales[1].synced === 1, 'the sale made after the exchange also syncs');
} else {
  check(exReq && exReq.status === 404, 'exchange RPC rejected because the function is absent (status ' + (exReq && exReq.status) + ')');
  check(exRow && exRow.synced === 0 && /Could not find the function|does not exist/.test(String(exRow.last_error)), 'exchange stays queued with a "not on the server yet" error');
  check(res.exchangeSynced === true, 'a queued exchange does not halt the run');
  check(res.messagesAfterExchange.some(m => /مدعومة على السيرفر|مدعوم على السيرفر/.test(m)), 'the device shows the "not supported yet" message');
  check(sales[1] && sales[1].synced === 1, 'the sale made after the exchange still uploads');
}

if (failures.length) { for (const f of failures) console.log('FAIL ' + f); console.error(`\n${failures.length} failure(s) in MODE=${mode}`); process.exit(1); }
console.log(`\nMODE=${mode}: all checks pass`);
