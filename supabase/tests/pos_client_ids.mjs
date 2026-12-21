// Regression guard for the queue event ids the POS clients send to the server.
// pos_apply_exchange / pos_apply_return_batch take p_event_id uuid, so the id must be a bare UUID.
// A suffix like `<uuid>-x` makes PostgREST reject the call with 22P02, which the client treats as a
// hard failure: the sync loop breaks and every event behind it stays stuck on the device.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(new URL('../..', import.meta.url).pathname);
const failures = [];
const ok = [];
const must = (file, patterns) => {
  const src = fs.readFileSync(path.join(root, file), 'utf8');
  for (const [re, want, why] of patterns) {
    const found = re.test(src);
    if (found !== want) failures.push(`${file}: ${why}`);
    else ok.push(`${file}: ${why}`);
  }
};

must('desktop-pos/electron/main.cjs', [
  [/const exchangeEventId = randomUUID\(\);/, true, 'exchange event id is a bare randomUUID()'],
  [/const batchEventId = randomUUID\(\);/, true, 'return batch event id is a bare randomUUID()'],
  [/const exchangeEventId = [^;]*\+\s*'-x'/, false, 'no "-x" suffix on the exchange event id'],
  [/const batchEventId = [^;]*\+\s*'-b'/, false, 'no "-b" suffix on the return batch event id'],
]);

must('src/pos/browserDesktop.ts', [
  [/const exchEventId=crypto\.randomUUID\(\);/, true, 'exchange event id is a bare crypto.randomUUID()'],
  [/const batchEventId=crypto\.randomUUID\(\);/, true, 'return batch event id is a bare crypto.randomUUID()'],
  [/const exchEventId=[^;]*\+\s*'-x'/, false, 'no "-x" suffix on the exchange event id'],
  [/const batchEventId=[^;]*\+\s*'-b'/, false, 'no "-b" suffix on the return batch event id'],
]);

// A quantity edit must never be lost on the device: both storage layers accept an absolute target
// quantity and create the local variant row when it is missing, instead of refusing the edit.
must('desktop-pos/electron/main.cjs', [
  [/const hasTarget=p\.target_quantity!==undefined/, true, 'windows adjustStock accepts an absolute target quantity'],
  [/INSERT INTO variants\(product_id,variant_id,label,size,color,sku,quantity,price,raw_json\) VALUES\(\?,\?,\?,\?,\?,\?,\?,\?,\?\) ON CONFLICT/, true, 'windows adjustStock creates a missing local variant row'],
]);
must('src/pos/browserDesktop.ts', [
  [/const hasTarget=p\.target_quantity!==undefined/, true, 'tablet adjustStock accepts an absolute target quantity'],
  [/if\(!s\.stock\[k\]\)s\.stock\[k\]=\{quantity:0/, true, 'tablet adjustStock creates a missing local stock row'],
]);
must('src/pos/TabletPos.tsx', [
  [/target_quantity:nq/, true, 'the product screen sends the typed quantity, not only a delta'],
  [/qtyFails\.push/, true, 'a quantity that cannot be queued is reported on screen'],
]);

{
  const src = fs.readFileSync(path.join(root, 'src/pos/TabletPos.tsx'), 'utf8');
  const start = src.indexOf('async function hydrateFromServer');
  const body = src.slice(start, src.indexOf('async function refreshDataInner'));
  if (/const \{data,error\}=await q;\s*\n\s*if\(error\) break;/.test(body)) ok.push('TabletPos: a missing pos_exchanges does not abort the whole pull');
  else failures.push('TabletPos: hydrateFromServer must break (not return false) when the pos_exchanges read fails');
}

for (const line of ok) console.log('ok   ' + line);
for (const line of failures) console.log('FAIL ' + line);
if (failures.length) { console.error(`\n${failures.length} failure(s)`); process.exit(1); }
console.log(`\n${ok.length}/${ok.length} client event-id guards pass`);
