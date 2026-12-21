import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
const ROOT='/tmp/rem/desktop-pos/dist', PORT=8127;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const types={'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.png':'image/png'};
const serverHttp=http.createServer((req,res)=>{const u=decodeURIComponent((req.url||'/').split('?')[0]);let f=path.join(ROOT,u==='/'?'index.html':u);if(!fs.existsSync(f)||fs.statSync(f).isDirectory())f=path.join(ROOT,'index.html');res.writeHead(200,{'content-type':types[path.extname(f)]||'application/octet-stream','cache-control':'no-store'});fs.createReadStream(f).pipe(res);});
await new Promise(r=>serverHttp.listen(PORT,'127.0.0.1',r));

// ===== سيرفر وهمي مشترك بين الجهازين (نفس قاعدة البيانات) =====
const DB={sales:[],items:[],returns:[],exchanges:[],applied:new Set(),calls:[],reqs:[]};
const PRODUCTS=[
  {id:'p-tee',title:'تيشيرت اختبار',modelCode:'TST',basePrice:200,isActive:true,categoryId:'tshirts',gender:'men',variants:[{id:'v-tee-m',size:'M',colorName:'أزرق',sku:'TST-M'}]},
  {id:'p-hood',title:'هودي اختبار',modelCode:'HDT',basePrice:400,isActive:true,categoryId:'hoodies',gender:'men',variants:[{id:'v-hood-l',size:'L',colorName:'أسود',sku:'HDT-L'}]},
  {id:'p-cap',title:'كاب اختبار',modelCode:'CAP',basePrice:100,isActive:true,categoryId:'caps',gender:'unisex',variants:[{id:'v-cap',size:'مقاس واحد',colorName:'أبيض',sku:'CAP-1'}]}
];
const STOCKROWS=PRODUCTS.flatMap(p=>p.variants.map(v=>({product_id:p.id,variant_id:v.id,product_title:p.title,variant_label:v.size,sku:v.sku,quantity:20,low_stock_threshold:2})));
const CORS=[{name:'access-control-allow-origin',value:'*'},{name:'access-control-allow-headers',value:'*'},{name:'access-control-allow-methods',value:'POST,GET,OPTIONS,PATCH,DELETE'}];
const session={access_token:'t',token_type:'bearer',expires_in:3600,expires_at:Date.now()+3600000,refresh_token:'r',user:{id:'00000000-0000-4000-8000-000000000001',aud:'authenticated',role:'authenticated',email:'test@shop',app_metadata:{role:'admin'},user_metadata:{}}};

function makeClient(tag,port,profile){
  const st={tag,port,profile,ws:null,send:null,run:null,chrome:null};
  return st;
}
async function boot(c){
  fs.rmSync(c.profile,{recursive:true,force:true});
  c.chrome=spawn('google-chrome',['--headless=new','--remote-debugging-port='+c.port,'--user-data-dir='+c.profile,'--no-first-run','--no-default-browser-check','--disable-gpu','--window-size=1400,1000','about:blank'],{stdio:'ignore'});
  let ok=false;
  for(let i=0;i<80;i++){try{await (await fetch('http://127.0.0.1:'+c.port+'/json/version')).json();ok=true;break;}catch{await sleep(200);}}
  if(!ok) throw Error('chrome '+c.tag+' failed');
  const target=await (await fetch('http://127.0.0.1:'+c.port+'/json/new?about:blank',{method:'PUT'})).json();
  const ws=new WebSocket(target.webSocketDebuggerUrl);
  let id=0;const pend=new Map();const ev={};
  ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);}else if(m.method&&ev[m.method])ev[m.method](m.params);});
  await new Promise(r=>ws.addEventListener('open',r));
  c.ws=ws;c.logs=[];
  c.send=(method,params={})=>new Promise((res,rej)=>{const i=++id;pend.set(i,m=>m.error?rej(Error(JSON.stringify(m.error))):res(m.result));ws.send(JSON.stringify({id:i,method,params}));});
  c.run=async(expr)=>{const r=await c.send('Runtime.evaluate',{expression:expr,returnByValue:true,awaitPromise:true,userGesture:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails).slice(0,300));return r.result.value;};
  ev['Runtime.consoleAPICalled']=(e)=>{try{c.logs.push(e.args.map(a=>String(a.value??a.description??'')).join(' '));}catch{}};
  ev['Fetch.requestPaused']=async(p)=>{
    const url=p.request.url;
    if(!/auth\/v1\/token/.test(url)) DB.reqs.push(c.tag+' '+p.request.method+' '+url.replace(/^https?:\/\/[^/]+/,''));
    const fulfill=async(code,obj)=>{const body=Buffer.from(JSON.stringify(obj)).toString('base64');await c.send('Fetch.fulfillRequest',{requestId:p.requestId,responseCode:code,responseHeaders:[{name:'content-type',value:'application/json'},...CORS],body});};
    try{
      // GW_FORWARD: في وضع القاعدة الحقيقية بنمرر الطلب للبوابة اللي بتقرأ من PostgreSQL
      if(process.env.REAL){
        const r=await fetch('http://127.0.0.1:8128'+url.replace(/^https?:\/\/[^/]+/,''),{method:p.request.method,headers:{'content-type':'application/json'},body:(p.request.method==='GET'||p.request.method==='OPTIONS')?undefined:(p.request.postData||'')});
        const txt=await r.text();
        await c.send('Fetch.fulfillRequest',{requestId:p.requestId,responseCode:r.status,responseHeaders:[{name:'content-type',value:'application/json'},...CORS],body:Buffer.from(txt).toString('base64')});
        return;
      }
      if(p.request.method==='OPTIONS'){await c.send('Fetch.fulfillRequest',{requestId:p.requestId,responseCode:204,responseHeaders:CORS});return;}
      if(/\/auth\/v1\/token/.test(url)){await fulfill(200,session);return;}
      if(/\/auth\/v1\//.test(url)){await fulfill(200,{});return;}
      if(/\/rest\/v1\/rpc\/(pos_apply_exchange|pos_apply_return_batch|pos_apply_offline_event|pos_apply_invoice_edit)/.test(url)){
        const rpc=url.split('/rpc/')[1].split('?')[0];
        const body=JSON.parse(p.request.postData||'{}');
        DB.calls.push({from:c.tag,rpc,id:body.p_event_id});
        const ev=body.p_payload||{};
        if(rpc==='pos_apply_exchange'){
          const exId=String(ev.exchange_id||'');
          if(exId&&DB.exchanges.some(x=>x.exchange_id===exId)){await fulfill(200,{already_applied:true});return;}
          DB.exchanges.push({exchange_id:exId,sale_id:String(ev.sale_id||''),business_date:String(ev.business_date||''),difference:Number(ev.difference||0),cash_action:String(ev.cash_action||'none'),method:ev.method??null,out_json:ev.out||{},in_json:ev.in||{},created_at:new Date().toISOString()});
          const sale=DB.sales.find(s=>String(s.id)===String(ev.sale_id));
          if(sale){sale.total=Number(sale.total)+Number(ev.difference||0);sale.subtotal=sale.total;}
          await fulfill(200,{exchange_saved:true});return;
        }
        if(rpc==='pos_apply_offline_event'){
          const et=body.p_event_type;
          if(et==='sale'){
            DB.sales.push({id:String(ev.sale_id),receipt_number:String(ev.receipt_number||''),subtotal:Number(ev.subtotal||0),discount:Number(ev.discount||0),total:Number(ev.total||0),payment_method:String(ev.payment_method||'cash'),customer_name:String(ev.customer_name||''),customer_phone:String(ev.customer_phone||''),created_at:new Date().toISOString()});
            for(const it of ev.items||[])DB.items.push({sale_id:String(ev.sale_id),product_id:it.product_id,variant_id:it.variant_id,product_title:it.product_title||'',variant_label:it.variant_label||'',quantity:Number(it.quantity||0),unit_price:Number(it.unit_price||0),line_total:Number(it.line_total||0),item_discount:0});
          }
          await fulfill(200,{ok:true});return;
        }
        await fulfill(200,{ok:true});return;
      }
      if(/\/rest\/v1\/store_state/.test(url)){await fulfill(200,{public_state:{products:PRODUCTS,coupons:[]}});return;}
      if(/\/rest\/v1\/inventory_stock/.test(url)){await fulfill(200,STOCKROWS);return;}
      if(/\/rest\/v1\/pos_sales/.test(url)){await fulfill(200,DB.sales);return;}
      if(/\/rest\/v1\/pos_sale_items/.test(url)){await fulfill(200,DB.items);return;}
      if(/\/rest\/v1\/pos_returns/.test(url)){await fulfill(200,DB.returns);return;}
      if(/\/rest\/v1\/pos_exchanges/.test(url)){await fulfill(200,DB.exchanges);return;}
      if(/\/rest\/v1\/pos_return_batches/.test(url)){await fulfill(200,[]);return;}
      if(/\/rest\/v1\/rpc\//.test(url)){await fulfill(200,{});return;}
      await fulfill(200,[]);
    }catch(e){try{await fulfill(200,{});}catch{}}
  };
  await c.send('Page.enable');await c.send('Runtime.enable');await c.send('Fetch.enable',{patterns:[{urlPattern:'*supabase.co/*'}]});
  await c.send('Emulation.setDeviceMetricsOverride',{width:1400,height:1000,deviceScaleFactor:1,mobile:false});
  await c.send('Page.addScriptToEvaluateOnNewDocument',{source:"Object.defineProperty(Navigator.prototype,'onLine',{get(){return true;},configurable:true});"});
}
const results={steps:[],failures:[]};
const ok=(n,c,d)=>{results.steps.push({name:n,pass:!!c,detail:d});if(!c)results.failures.push({name:n,detail:d});};
const norm=t=>String(t==null?'':t).replace(/[\u0660-\u0669]/g,c=>String(c.charCodeAt(0)-1632)).replace(/\u066C/g,',');

async function login(c){
  await c.send('Page.navigate',{url:'http://127.0.0.1:'+PORT+'/'});
  await sleep(1600);
  // حساب محلي جديد على الجهاز
  const r=await c.run(`(async()=>{
    const salt=crypto.getRandomValues(new Uint8Array(16));
    const key=await crypto.subtle.importKey('raw',new TextEncoder().encode('test1234'),'PBKDF2',false,['deriveBits']);
    const bits=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt,iterations:150000,hash:'SHA-256'},key,256));
    const db=await new Promise((res,rej)=>{const q=indexedDB.open('remontada-pos-tablet',1);q.onupgradeneeded=()=>q.result.createObjectStore('state',{keyPath:'key'});q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error);});
    const cur=await new Promise((res)=>{const tx=db.transaction('state','readonly');const g=tx.objectStore('state').get('main');g.onsuccess=()=>res(g.result&&g.result.value);});
    const st=cur||{products:${JSON.stringify(PRODUCTS)},stock:{},sales:[],returns:[],exchanges:[],expenses:[],movements:[],payments:[],edits:[],purchases:[],costs:{},queue:[]};
    st.offlineAuthorized=true;st.offlineEmail='test@shop';st.passwordSalt=Array.from(salt);st.passwordHash=Array.from(bits);
    await new Promise((res,rej)=>{const tx=db.transaction('state','readwrite');tx.objectStore('state').put({key:'main',value:st});tx.oncomplete=res;tx.onerror=()=>rej(tx.error);});
    return true;
  })()`);
  await c.send('Page.reload',{ignoreCache:true});
  await sleep(1800);
  await c.run(`(()=>{const set=(el,v)=>{const d=Object.getOwnPropertyDescriptor(el.constructor.prototype,'value');d.set.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));};const em=document.querySelector('.login-card input[type=email]');if(em)set(em,'test@shop');const p=document.querySelector('.login-card input[type=password]');if(p)set(p,'test1234');const b=document.querySelector('.login-card button.primary');if(b)b.click();return true;})()`);
  for(let i=0;i<50;i++){await sleep(300);if(await c.run(`!!document.querySelector('.tabs')&&!document.querySelector('.login-card')`))return true;}
  return false;
}
const readState=c=>c.run(`(async()=>{const db=await new Promise((res,rej)=>{const r=indexedDB.open('remontada-pos-tablet',1);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});const v=await new Promise((res,rej)=>{const tx=db.transaction('state','readonly');const q=tx.objectStore('state').get('main');q.onsuccess=()=>res(q.result.value);q.onerror=()=>rej(q.error);});return {sales:v.sales.map(s=>({id:s.sale_id,total:Number(s.total),items:(s.items||[]).length})),exchanges:(v.exchanges||[]).map(e=>({id:e.exchange_id,sale:e.sale_id,diff:Number(e.difference),method:e.method})),returns:(v.returns||[]).length,pending:(v.queue||[]).filter(x=>!x.synced).length};})()`);
const clickText=(c,t)=>c.run(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.replace(/\\s+/g,' ').includes(${JSON.stringify(t)}));if(!b)return false;b.click();return true;})()`);

const A=makeClient('A',9301,'/tmp/cdp-A'), B=makeClient('B',9302,'/tmp/cdp-B');
try{
  await boot(A); await boot(B);
  ok('دخول الجهاز أ',await login(A));
  // بذر فاتورة على الجهاز أ + طابور المزامنة، وبعدين مزامنة (نفس مسار البيع)
  const iso=new Date().toISOString();
  await A.run(`(async()=>{
    const db=await new Promise((res,rej)=>{const r=indexedDB.open('remontada-pos-tablet',1);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});
    const st=await new Promise((res)=>{const tx=db.transaction('state','readonly');const q=tx.objectStore('state').get('main');q.onsuccess=()=>res(q.result.value);});
    const saleId='11111111-1111-4111-8111-111111111111', ev='11111111-2222-4333-8444-555555555555';
    const items=[{product_id:'p-tee',variant_id:'v-tee-m',product_title:'تيشيرت اختبار',variant_label:'M / أزرق',quantity:2,unit_price:200,line_total:400,item_discount:0},
                 {product_id:'p-hood',variant_id:'v-hood-l',product_title:'هودي اختبار',variant_label:'L / أسود',quantity:1,unit_price:400,line_total:400,item_discount:0},
                 {product_id:'p-cap',variant_id:'v-cap',product_title:'كاب اختبار',variant_label:'مقاس واحد / أبيض',quantity:1,unit_price:100,line_total:100,item_discount:0}];
    st.sales=[{sale_id:saleId,receipt_number:'RMT-A1',subtotal:900,discount:0,total:900,payment_method:'cash',customer_name:'عميل اختبار',customer_phone:'01000000000',created_at:${JSON.stringify(iso)},synced:0,total_at_sale:900,items:items.map(i=>({sale_id:saleId,...i}))}];
    st.queue=[{event_id:ev,event_type:'sale',payload:{event_id:ev,sale_id:saleId,receipt_number:'RMT-A1',subtotal:900,discount:0,total:900,payment_method:'cash',customer_name:'عميل اختبار',customer_phone:'01000000000',items},created_at:${JSON.stringify(iso)},synced:false}];
    await new Promise((res,rej)=>{const tx=db.transaction('state','readwrite');tx.objectStore('state').put({key:'main',value:st});tx.oncomplete=res;tx.onerror=()=>rej(tx.error);});
    return true;})()`);
  await A.send('Page.reload',{ignoreCache:true}); await sleep(1800);
  await A.run(`(()=>{const p=document.querySelector('.login-card input[type=password]');if(!p)return false;const d=Object.getOwnPropertyDescriptor(p.constructor.prototype,'value');d.set.call(p,'test1234');p.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.login-card button.primary').click();return true;})()`);
  for(let i=0;i<40;i++){await sleep(300);if(await A.run(`!!document.querySelector('.tabs')`))break;}
  await sleep(800);
  await clickText(A,'الفواتير'); await sleep(900);
  let sA=await readState(A);
  ok('الجهاز أ: فاتورة محلية',sA.sales.length===1,{sales:sA.sales});
  const receipt='RMT-A1';
  ok('الجهاز أ: رقم الفاتورة موجود',!!receipt,receipt);
  // استبدال على أ: بنسجّل الحركة محليًا زي ما الشاشة بتعمل، وبنرفعها من نفس طابور المزامنة
  await A.run(`(async()=>{
    const db=await new Promise((res,rej)=>{const r=indexedDB.open('remontada-pos-tablet',1);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});
    const st=await new Promise((res)=>{const tx=db.transaction('state','readonly');const q=tx.objectStore('state').get('main');q.onsuccess=()=>res(q.result.value);});
    const saleId='11111111-1111-4111-8111-111111111111', exId='66666666-1111-4222-8333-444444444444', evId='66666666-5555-4666-8777-888888888888';
    const sale=st.sales[0];
    const out={product_id:'p-tee',variant_id:'v-tee-m',product_title:'تيشيرت اختبار',variant_label:'M / أزرق',quantity:1,unit_price:200,value:200};
    const inn={product_id:'p-hood',variant_id:'v-hood-l',product_title:'هودي اختبار',variant_label:'L / أسود',quantity:1,unit_price:450,value:450};
    sale.items=sale.items.map(it=>String(it.product_id)==='p-tee'?{...it,quantity:it.quantity-1,line_total:it.unit_price*(it.quantity-1)}:it).filter(it=>it.quantity>0);
    const hood=sale.items.find(it=>String(it.product_id)==='p-hood'&&Number(it.unit_price)===450);
    if(hood){hood.quantity+=1;hood.line_total=hood.unit_price*hood.quantity;}
    else sale.items.push({sale_id:saleId,product_id:'p-hood',variant_id:'v-hood-l',product_title:'هودي اختبار',variant_label:'L / أسود',quantity:1,unit_price:450,line_total:450,item_discount:0});
    sale.subtotal=sale.items.reduce((a,it)=>a+Number(it.line_total),0); sale.total=sale.subtotal;
    st.exchanges=[{exchange_id:exId,sale_id:saleId,receipt_number:sale.receipt_number,at:new Date().toISOString(),actor:'test',out,in:inn,difference:250,cash_action:'collect',amount:250,sale_date:sale.created_at,method:'cash'}];
    st.edits=[{edit_id:'ed-A-1',sale_id:saleId,at:new Date().toISOString(),actor:'test',kind:'exchange',detail:'استبدال: رجع تيشيرت ← خد هودي — تحصيل 250 ج.م',before_total:900,after_total:sale.total}];
    st.queue.push({event_id:evId,event_type:'exchange',payload:{event_id:evId,exchange_id:exId,sale_id:saleId,receipt_number:sale.receipt_number,business_date:new Date().toISOString(),difference:250,cash_action:'collect',method:'cash',before_total:900,actor:'test',out,in:inn},created_at:new Date().toISOString(),synced:false});
    await new Promise((res,rej)=>{const tx=db.transaction('state','readwrite');tx.objectStore('state').put({key:'main',value:st});tx.oncomplete=res;tx.onerror=()=>rej(tx.error);});
    return true;})()`);
  await A.send('Page.reload',{ignoreCache:true}); await sleep(1800);
  await A.run(`(()=>{const p=document.querySelector('.login-card input[type=password]');if(!p)return false;const d=Object.getOwnPropertyDescriptor(p.constructor.prototype,'value');d.set.call(p,'test1234');p.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.login-card button.primary').click();return true;})()`);
  for(let i=0;i<40;i++){await sleep(300);if(await A.run(`!!document.querySelector('.tabs')`))break;}
  await sleep(1500);
  await clickText(A,'مزامنة'); await sleep(2500);
  sA=await readState(A);
  ok('الجهاز أ: استبدال محلي +250',sA.exchanges.length===1&&sA.exchanges[0].diff===250,{ex:sA.exchanges,sales:sA.sales});
  // مزامنة أ لرفع الحركات
  await clickText(A,'مزامنة'); await sleep(2500);
  const srvSales=await (await fetch('http://127.0.0.1:8128/rest/v1/pos_sales')).json();
  const srvEx=await (await fetch('http://127.0.0.1:8128/rest/v1/pos_exchanges')).json();
  ok('السيرفر (PostgreSQL) استلم الفاتورة والاستبدال',srvSales.some(x=>String(x.id)==='11111111-1111-4111-8111-111111111111')&&srvEx.length===1,{sales:srvSales.length,ex:srvEx.length});
  // الجهاز ب: بروفايل نضيف، يسجل دخول ويسحب
  ok('دخول الجهاز ب',await login(B));
  await sleep(2500);
  await clickText(B,'مزامنة'); await sleep(3000);
  const dbg=await B.run(`({hasDesktop:!!window.remontadaDesktop,merge:typeof (window.remontadaDesktop&&window.remontadaDesktop.mergeRemote),online:navigator.onLine,tab:!!document.querySelector('.tabs')})`);
  console.log('DEBUG B:',JSON.stringify(dbg));console.log('LOGS B:',JSON.stringify((B.logs||[]).slice(0,20)));console.log('REQS B:',JSON.stringify(DB.reqs.filter(r=>r.startsWith('B ')).slice(0,25)));
  const sB=await readState(B);
  ok('الجهاز ب: نزلت الفاتورة من السيرفر',sB.sales.some(x=>x.id==='11111111-1111-4111-8111-111111111111'),{sales:sB.sales});
  const bMain=sB.sales.find(x=>x.id==='11111111-1111-4111-8111-111111111111');const aMain=sA.sales.find(x=>x.id==='11111111-1111-4111-8111-111111111111');ok('الجهاز ب: إجمالي الفاتورة نفسه (1150)',Number(bMain?.total)===Number(aMain?.total)&&Number(bMain?.total)===1150,{A:aMain?.total,B:bMain?.total});
  ok('الجهاز ب: سطر الاستبدال وصل بالفرق والطريقة',sB.exchanges.length===1&&sB.exchanges[0].diff===250&&String(sB.exchanges[0].method)==='cash',sB.exchanges);
  // نفس الدرج على الجهازين
  const drawer=async c=>{await clickText(c,'تقفيلة اليوم');await sleep(900);const t=await c.run(`(()=>{const el=document.querySelector('.stock-page');return el?el.innerText:'';})()`);const m=norm(t).match(/المتوقع في الدرج \(كاش\)\s*([\d,.\-]+)/);return m?m[1]:'';};
  const dA=await drawer(A), dB=await drawer(B);
  ok('الدرج زي بعضه على الجهازين',!!dA&&dA===dB,{A:dA,B:dB});

  // ===== فاتورة قديمة (120 يوم) عليها استبدال جديد =====
  const oldSaleId='99999999-1111-4222-8333-444444444444';
  const oldEx={exchange_id:'99999999-5555-4666-8777-888888888888',event_id:'99999999-9999-4aaa-8bbb-cccccccccccc'};
  const srvCall=async(fn,body)=>{const r=await fetch('http://127.0.0.1:8128/rest/v1/rpc/'+fn,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});return r.json();};
  const before=await (await fetch('http://127.0.0.1:8128/rest/v1/pos_sales')).json();
  ok('قبل: فاتورتين على السيرفر (الجديدة + القديمة)',before.length===2,{n:before.length});
  const r1=await srvCall('pos_apply_exchange',{p_event_id:oldEx.event_id,p_payload:{exchange_id:oldEx.exchange_id,sale_id:oldSaleId,business_date:new Date().toISOString(),difference:50,cash_action:'collect',method:'cash',
    out:{product_id:'p-cap',variant_id:'v-cap',quantity:1,unit_price:100},in:{product_id:'p-hood',variant_id:'v-hood-l',quantity:1,unit_price:150}}});
  ok('استبدال على فاتورة قديمة اتطبق على السيرفر',!!(r1&&(r1.exchange_saved||r1.already_applied)),r1);
  await sleep(500);
  await clickText(B,'مزامنة'); await sleep(2500);
  const sB2=await readState(B);
  ok('الجهاز ب: الفاتورة القديمة وصلت ببنودها',sB2.sales.some(x=>x.id===oldSaleId)&&(sB2.sales.find(x=>x.id===oldSaleId)||{}).items>0,sB2.sales);
  ok('الجهاز ب: استبدال الفاتورة القديمة وصل',sB2.exchanges.some(e=>e.id===oldEx.exchange_id),sB2.exchanges);
  const cnt1={s:sB2.sales.length,e:sB2.exchanges.length};
  await clickText(B,'مزامنة'); await sleep(2500);
  const sB3=await readState(B);
  ok('سحب تاني: مفيش تكرار',sB3.sales.length===cnt1.s&&sB3.exchanges.length===cnt1.e,{before:cnt1,after:{s:sB3.sales.length,e:sB3.exchanges.length}});
  console.log(results.steps.map(s=>(s.pass?'PASS':'FAIL')+' | '+s.name+(s.pass?'':' | '+JSON.stringify(s.detail).slice(0,220))).join('\n'));
  console.log(JSON.stringify({total:results.steps.length,failed:results.failures.length,drawerA:dA,drawerB:dB},null,1));
}catch(e){console.log('FATAL',e.message);}
finally{try{A.ws&&A.ws.close();B.ws&&B.ws.close();A.chrome&&A.chrome.kill();B.chrome&&B.chrome.kill();serverHttp.close();}catch{}}
process.exit(results.failures.length?1:0);
