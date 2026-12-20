import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT='/tmp/rem/desktop-pos/dist';
const PORT=8125;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const types={'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.png':'image/png'};
const server=http.createServer((req,res)=>{
  const u=decodeURIComponent((req.url||'/').split('?')[0]);
  let f=path.join(ROOT,u==='/'?'index.html':u);
  if(!fs.existsSync(f)||fs.statSync(f).isDirectory())f=path.join(ROOT,'index.html');
  res.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream','cache-control':'no-store'});
  fs.createReadStream(f).pipe(res);
});
await new Promise(r=>server.listen(PORT,'127.0.0.1',r));

const profile='/tmp/cdp-cash-profile';
fs.rmSync(profile,{recursive:true,force:true});
const chrome=spawn('google-chrome',['--headless=new','--remote-debugging-port=9297','--user-data-dir='+profile,'--no-first-run','--no-default-browser-check','--disable-gpu','--window-size=1400,1000','about:blank'],{stdio:'ignore'});
let ok=false;
for(let i=0;i<80;i++){try{const r=await fetch('http://127.0.0.1:9297/json/version');await r.json();ok=true;break;}catch{await sleep(200);}}
if(!ok)throw Error('chrome failed');
const target=await (await fetch('http://127.0.0.1:9297/json/new?about:blank',{method:'PUT'})).json();
const ws=new WebSocket(target.webSocketDebuggerUrl);
let msgId=0;const pending=new Map();
const events=[];
ws.addEventListener('message',e=>{
  const m=JSON.parse(e.data);
  if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id);}
  else if(m.method){events.push(m);if(onEvent[m.method])onEvent[m.method](m.params);}
});
await new Promise(r=>ws.addEventListener('open',r));
const send=(method,params={})=>new Promise((res,rej)=>{const i=++msgId;pending.set(i,m=>m.error?rej(Error(JSON.stringify(m.error))):res(m.result));ws.send(JSON.stringify({id:i,method,params}));});
const run=async(expression)=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails).slice(0,400));return r.result.value;};

// ===== اعتراض شبكة Supabase (بيئة معزولة تمامًا) =====
const net={mode:'ok',applied:[],calls:[],failAt:0,failKind:'http'};
const PRODUCTS=[
  {id:'p-tee',title:'تيشيرت اختبار',modelCode:'TST',basePrice:200,isActive:true,categoryId:'tshirts',gender:'men',variants:[{id:'v-tee-m',size:'M',colorName:'أزرق',sku:'TST-M'},{id:'v-tee-l',size:'L',colorName:'أزرق',sku:'TST-L'}]},
  {id:'p-hood',title:'هودي اختبار',modelCode:'HDT',basePrice:450,isActive:true,categoryId:'hoodies',gender:'men',variants:[{id:'v-hood-m',size:'M',colorName:'أسود',sku:'HDT-M'},{id:'v-hood-l',size:'L',colorName:'أسود',sku:'HDT-L'}]},
  {id:'p-cap',title:'كاب اختبار',modelCode:'CAP',basePrice:100,isActive:true,categoryId:'caps',gender:'unisex',variants:[{id:'v-cap',size:'مقاس واحد',colorName:'أبيض',sku:'CAP-1'}]}
];
const STOCKROWS=PRODUCTS.flatMap(p=>p.variants.map(v=>({product_id:p.id,variant_id:v.id,product_title:p.title,variant_label:v.size,sku:v.sku,quantity:20,low_stock_threshold:2})));
const CORS=[{name:'access-control-allow-origin',value:'*'},{name:'access-control-allow-headers',value:'*'},{name:'access-control-allow-methods',value:'POST,GET,OPTIONS,PATCH,DELETE'}];
const fulfill=async(requestId,code,obj)=>{
  const body=Buffer.from(JSON.stringify(obj)).toString('base64');
  await send('Fetch.fulfillRequest',{requestId,responseCode:code,responseHeaders:[{name:'content-type',value:'application/json'},...CORS],body});
};
const session={access_token:'test-token',token_type:'bearer',expires_in:3600,expires_at:Date.now()+3600000,refresh_token:'test-refresh',user:{id:'00000000-0000-4000-8000-000000000001',aud:'authenticated',role:'authenticated',email:'test@shop',app_metadata:{role:'admin'},user_metadata:{}}};
const onEvent={};
onEvent['Fetch.requestPaused']=async(p)=>{
  const url=p.request.url;
  try{
    if(p.request.method==='OPTIONS'){await send('Fetch.fulfillRequest',{requestId:p.requestId,responseCode:204,responseHeaders:CORS});return;}
    if(/\/auth\/v1\/token/.test(url)){await fulfill(p.requestId,200,session);return;}
    if(/\/auth\/v1\//.test(url)){await fulfill(p.requestId,200,{});return;}
    if(/\/rest\/v1\/rpc\/pos_apply_(offline_event|invoice_edit|exchange|return_batch)/.test(url)){
      const body=JSON.parse(p.request.postData||'{}');
      const rpc=url.split('/rpc/')[1].split('?')[0];
      net.calls.push({rpc,type:body.p_event_type||(rpc==='pos_apply_exchange'?'exchange':rpc==='pos_apply_return_batch'?'return_batch':'invoice_edit'),id:body.p_event_id||body.p_event_type,at:Date.now()});
      if(net.mode==='fail-network'&&net.calls.length===net.failAt){await send('Fetch.failRequest',{requestId:p.requestId,errorReason:'ConnectionReset'});return;}
      if(net.mode==='fail-http'&&net.calls.length===net.failAt){await fulfill(p.requestId,500,{message:'خطأ مؤقت في السيرفر'});return;}
      if(net.applied.includes(body.p_event_id)){await fulfill(p.requestId,200,{already_applied:true});return;}
      net.applied.push(body.p_event_id);
      await fulfill(p.requestId,200,{ok:true});
      return;
    }
    if(/\/rest\/v1\/store_state/.test(url)){await fulfill(p.requestId,200,{public_state:{products:PRODUCTS,coupons:[]}});return;}
    if(/\/rest\/v1\/inventory_stock/.test(url)){await fulfill(p.requestId,200,STOCKROWS);return;}
    if(/\/rest\/v1\/rpc\//.test(url)){await fulfill(p.requestId,200,{});return;}
    await fulfill(p.requestId,200,[]);
  }catch(e){ try{await fulfill(p.requestId,200,{});}catch{} }
};

await send('Page.enable');await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride',{width:1400,height:1000,deviceScaleFactor:1,mobile:false});
const results={steps:[],failures:[]};
const okk=(name,cond,detail)=>{results.steps.push({name,pass:!!cond,detail});if(!cond)results.failures.push({name,detail});};
const norm=(t)=>String(t==null?'':t).replace(/[\u0660-\u0669]/g,c=>String(c.charCodeAt(0)-1632)).replace(/\u066C/g,',');

const yesterday=new Date(Date.now()-86400000);
const isoY=yesterday.toISOString();
const dayY=yesterday.getFullYear()+'-'+String(yesterday.getMonth()+1).padStart(2,'0')+'-'+String(yesterday.getDate()).padStart(2,'0');
const today=new Date();
const dayT=today.getFullYear()+'-'+String(today.getMonth()+1).padStart(2,'0')+'-'+String(today.getDate()).padStart(2,'0');

// ===== تحميل التطبيق + بذر بيانات: فاتورة أمس + فاتورة النهاردة =====
await send('Page.addScriptToEvaluateOnNewDocument',{source:"Object.defineProperty(Navigator.prototype,'onLine',{get(){return false;},configurable:true});"});
await send('Page.navigate',{url:'http://127.0.0.1:'+PORT+'/'});
await sleep(1500);
const seed=await run(`(async()=>{
  const salt=crypto.getRandomValues(new Uint8Array(16));
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode('test1234'),'PBKDF2',false,['deriveBits']);
  const bits=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt,iterations:150000,hash:'SHA-256'},key,256));
  const products=${JSON.stringify(PRODUCTS)};
  const stock={'p-tee:v-tee-m':{quantity:8,sku:'TST-M'},'p-tee:v-tee-l':{quantity:10,sku:'TST-L'},'p-hood:v-hood-m':{quantity:5,sku:'HDT-M'},'p-hood:v-hood-l':{quantity:5,sku:'HDT-L'},'p-cap:v-cap':{quantity:8,sku:'CAP-1'}};
  const mk=(id,receipt,total,items,created)=>({sale_id:id,receipt_number:receipt,subtotal:total,discount:0,total,payment_method:'cash',customer_name:'عميل اختبار',customer_phone:'01000000000',coupon_code:'',created_at:created,synced:0,items:items.map(i=>({sale_id:id,...i,line_total:i.unit_price*i.quantity,item_discount:0}))});
  const oldSale=mk('11111111-1111-4111-8111-111111111111','RMT-YEST',900,[
    {product_id:'p-tee',variant_id:'v-tee-m',product_title:'تيشيرت اختبار',variant_label:'M / أزرق',quantity:2,unit_price:200},
    {product_id:'p-hood',variant_id:'v-hood-m',product_title:'هودي اختبار',variant_label:'M / أسود',quantity:1,unit_price:400},
    {product_id:'p-cap',variant_id:'v-cap',product_title:'كاب اختبار',variant_label:'مقاس واحد / أبيض',quantity:1,unit_price:100}],${JSON.stringify(isoY)});
  const newSale=mk('22222222-2222-4222-8222-222222222222','RMT-TODAY',500,[
    {product_id:'p-tee',variant_id:'v-tee-l',product_title:'تيشيرت اختبار',variant_label:'L / أزرق',quantity:1,unit_price:200},
    {product_id:'p-cap',variant_id:'v-cap',product_title:'كاب اختبار',variant_label:'مقاس واحد / أبيض',quantity:1,unit_price:300}],new Date().toISOString());
  const state={products,stock,sales:[newSale,oldSale],returns:[],exchanges:[],expenses:[],movements:[],payments:[],edits:[],purchases:[],costs:{},offlineAuthorized:true,offlineEmail:'test@shop',passwordSalt:Array.from(salt),passwordHash:Array.from(bits),queue:[]};
  const db=await new Promise((res,rej)=>{const r=indexedDB.open('remontada-pos-tablet',1);r.onupgradeneeded=()=>r.result.createObjectStore('state',{keyPath:'key'});r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});
  await new Promise((res,rej)=>{const tx=db.transaction('state','readwrite');tx.objectStore('state').put({key:'main',value:state});tx.oncomplete=res;tx.onerror=()=>rej(tx.error);});
  return true;
})()`);
okk('بذر: فاتورة أمس 900 + فاتورة النهاردة 500',seed===true,seed);

await send('Page.reload',{ignoreCache:true});
await sleep(1800);
const doLogin=async()=>{
  await run(`(()=>{const set=(el,v)=>{const d=Object.getOwnPropertyDescriptor(el.constructor.prototype,'value');d.set.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));};const p=document.querySelector('.login-card input[type=password]');set(p,'test1234');document.querySelector('.login-card button.primary').click();return true;})()`);
  for(let i=0;i<40;i++){await sleep(250);if(await run(`!!document.querySelector('.tabs')`))return true;}
  return false;
};
okk('دخول محلي',await doLogin());
await sleep(700);
await run(`(()=>{window.__printed=0;window.print=()=>{window.__printed++;};window.confirm=()=>true;window.alert=()=>{};return true;})()`);
const clickText=(t)=>run(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.replace(/\\s+/g,' ').includes(${JSON.stringify(t)}));if(!b)return false;b.click();return true;})()`);
const setSel=(sel,v)=>run(`(()=>{const el=document.querySelector(${JSON.stringify(sel)});if(!el)return false;const d=Object.getOwnPropertyDescriptor(el.constructor.prototype,'value');d.set.call(el,${JSON.stringify(v)});el.dispatchEvent(new Event('change',{bubbles:true}));return el.value;})()`);
const setInput=(sel,v)=>run(`(()=>{const el=document.querySelector(${JSON.stringify(sel)});if(!el)return false;const d=Object.getOwnPropertyDescriptor(el.constructor.prototype,'value');d.set.call(el,${JSON.stringify(v)});el.dispatchEvent(new Event('input',{bubbles:true}));return el.value;})()`);
const readState=()=>run(`(async()=>{const db=await new Promise((res,rej)=>{const r=indexedDB.open('remontada-pos-tablet',1);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});const v=await new Promise((res,rej)=>{const tx=db.transaction('state','readonly');const q=tx.objectStore('state').get('main');q.onsuccess=()=>res(q.result.value);q.onerror=()=>rej(q.error);});return {sales:v.sales.map(s=>({id:s.sale_id,total:s.total,at:s.created_at})),exchanges:v.exchanges,returns:v.returns,stock:v.stock,queue:v.queue.map(e=>({t:e.event_type,id:e.event_id,synced:!!e.synced,err:e.last_error||''})),pending:v.queue.filter(e=>!e.synced).length};})()`);

// ===== استبدالين على فاتورة أمس: تحصيل 250 ثم رد 350 =====
const openInvoice=async(receipt)=>{
  await clickText('الفواتير');await sleep(700);
  await run(`(()=>{const cards=[...document.querySelectorAll('.inv-card')];const c=cards.find(x=>x.textContent.includes(${JSON.stringify(receipt)}));if(!c)return false;if(c.querySelector('.inv-table'))return true;const b=[...c.querySelectorAll('button')].find(x=>x.textContent.includes('تعديل الفاتورة')||x.textContent.includes('إغلاق'));if(!b)return false;b.click();return true;})()`);
  await sleep(800);
};
const openOld=()=>openInvoice('RMT-YEST');
const exchange=async(idx,newProduct,newVariant,price)=>{
  await run(`(()=>{const rows=[...document.querySelectorAll('.inv-table-row')];const b=[...rows[${idx}].querySelectorAll('button')].find(x=>x.textContent.includes('استبدال'));b.click();return true;})()`);
  await sleep(400);
  await run(`(()=>{const sels=[...document.querySelectorAll('.inv-exchange select')];const d=Object.getOwnPropertyDescriptor(sels[0].constructor.prototype,'value');d.set.call(sels[0],${JSON.stringify(newProduct)});sels[0].dispatchEvent(new Event('change',{bubbles:true}));return true;})()`);
  await sleep(400);
  await run(`(()=>{const sels=[...document.querySelectorAll('.inv-exchange select')];const d=Object.getOwnPropertyDescriptor(sels[1].constructor.prototype,'value');d.set.call(sels[1],${JSON.stringify(newVariant)});sels[1].dispatchEvent(new Event('change',{bubbles:true}));return true;})()`);
  await sleep(300);
  await run(`(()=>{const ins=[...document.querySelectorAll('.inv-exchange input')];const d=Object.getOwnPropertyDescriptor(ins[0].constructor.prototype,'value');d.set.call(ins[0],'1');ins[0].dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);
  await sleep(300);
  if(price!=null){await run(`(()=>{const ins=[...document.querySelectorAll('.inv-exchange input')];const d=Object.getOwnPropertyDescriptor(ins[1].constructor.prototype,'value');d.set.call(ins[1],'${price}');ins[1].dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);await sleep(300);}
  await clickText('تأكيد الاستبدال');await sleep(1200);
};

const shot=async(name)=>{
  const r=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
  fs.writeFileSync('/downloads/'+name,Buffer.from(r.data,'base64'));
  return '/downloads/'+name;
};
await openOld();
okk('فتح فاتورة أمس',await run(`document.body.innerText.includes('RMT-YEST')&&!!document.querySelector('.inv-table')`));
await exchange(0,'p-hood','v-hood-l',450);   // 200 -> 450 : +250
let st=await readState();
okk('الاستبدال اتسجل +250',st.exchanges.length===1&&Number(st.exchanges[0].difference)===250,st.exchanges.map(e=>e.difference));
// الفاتورة معروضة بعد الاستبدال: الإجمالي النهائي وسطر التعديل
const cardText=await run(`(()=>{const c=[...document.querySelectorAll('.inv-card')].find(x=>x.textContent.includes('RMT-YEST'));return c?c.innerText:'';})()`);
okk('المعروض: الإجمالي النهائي 1,150',/1,150/.test(norm(cardText)),norm(cardText).slice(0,200));
okk('المعروض: سطر تعديل بالفرق +250',/\+?250/.test(norm(cardText))&&/استبدال/.test(cardText),norm(cardText).slice(0,400));
await run(`(()=>{const c=[...document.querySelectorAll('.inv-card')].find(x=>x.textContent.includes('RMT-YEST'));if(c)c.scrollIntoView({block:'start'});return true;})()`);await sleep(400);
const s1=await shot('pos-invoice-after-exchange.png');
// إعادة الطباعة
const printedBefore=await run(`window.__printed||0`);
await run(`(()=>{const c=[...document.querySelectorAll('.inv-card')].find(x=>x.textContent.includes('RMT-YEST'));if(!c)return false;const b=[...c.querySelectorAll('button')].find(x=>x.textContent.includes('إعادة طباعة'));if(!b)return false;b.click();return true;})()`);await sleep(1200);
let printedAfter=await run(`window.__printed||0`);
if(printedAfter===printedBefore){ await clickText('طباعة'); await sleep(900); printedAfter=await run(`window.__printed||0`); }
const receipt=await run(`(()=>{const el=document.querySelector('.print-receipt');return el?el.textContent:'';})()`);
await send('Emulation.setDeviceMetricsOverride',{width:302,height:900,deviceScaleFactor:3,mobile:false});
await send('Emulation.setEmulatedMedia',{media:'print'});
await sleep(500);
const s2=await shot('pos-invoice-reprint.png');
fs.mkdirSync('/downloads/pdfout',{recursive:true});
await send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:'/downloads/pdfout'});
await run(`(()=>{const c=[...document.querySelectorAll('.inv-card')].find(x=>x.textContent.includes('RMT-YEST'));const b=[...c.querySelectorAll('button')].find(x=>x.textContent.trim()==='PDF');if(b)b.click();return true;})()`);
let pdfFile='';
for(let i=0;i<25;i++){await sleep(400);const f=fs.readdirSync('/downloads/pdfout').filter(x=>x.endsWith('.pdf'));if(f.length){pdfFile='/downloads/pdfout/'+f[0];break;}}
okk('ملف PDF اتنزل',!!pdfFile,fs.readdirSync('/downloads/pdfout'));
await send('Emulation.setEmulatedMedia',{media:'screen'});
okk('الطباعة اتنفذت',printedAfter>printedBefore,{before:printedBefore,after:printedAfter});
okk('الإيصال المطبوع فيه الإجمالي النهائي 1,150',/1,150/.test(norm(receipt)),norm(receipt).slice(0,400));
okk('الإيصال المطبوع بنفس رقم الفاتورة RMT-YEST',/RMT-YEST/.test(receipt),norm(receipt).slice(0,200));
okk('الإيصال المطبوع فيه قسم الاستبدال',/الاستبدال في الفاتورة/.test(receipt),norm(receipt).slice(0,400));
okk('الإيصال المطبوع فيه الفرق +250',/\+?250/.test(norm(receipt)),norm(receipt).slice(-200));
okk('الإيصال المطبوع فيه سطر الفاتورة اتعدلت',/اتعدلت/.test(receipt),norm(receipt).slice(-200));
const fails=results.failures;
console.log(results.steps.map(s=>(s.pass?'PASS':'FAIL')+' | '+s.name+(s.pass?'':' | '+JSON.stringify(s.detail).slice(0,200))).join('\n'));
console.log(JSON.stringify({total:results.steps.length,failed:fails.length,screenshots:[s1,s2],pdf:pdfFile},null,1));
ws.close();server.close();chrome.kill();
process.exit(fails.length?1:0);
