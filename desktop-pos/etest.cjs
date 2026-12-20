// هارنس ويندوز: بيحمّل main.cjs الحقيقي على قاعدة SQLite مؤقتة، من غير Electron حقيقي.
const Module=require('module'), path=require('path'), fs=require('fs'), os=require('os');
const TMP=fs.mkdtempSync(path.join(os.tmpdir(),'epos-'));
fs.mkdirSync(path.join(TMP,'userData'),{recursive:true});
const handlers={};
const stubs={
  app:{getPath:(k)=>path.join(TMP,k||'x'),getName:()=>'RemontadaPOS',getVersion:()=>'1.2.111',on(){},whenReady:()=>Promise.resolve(),quit(){},requestSingleInstanceLock:()=>true},
  ipcMain:{handle:(n,f)=>{handlers[n]=f;},on(){}},
  BrowserWindow:{getAllWindows:()=>[],fromWebContents:()=>({})},
  dialog:{showSaveDialog:async()=>({canceled:false,filePath:path.join(TMP,'backup.json')}),showOpenDialog:async()=>({canceled:false,filePaths:[path.join(TMP,'backup.json')]}),showMessageBox:async()=>({response:0})},
  shell:{openExternal(){}}, safeStorage:{isEncryptionAvailable:()=>false},
  Menu:{setApplicationMenu(){},buildFromTemplate:()=>({})},
  session:{defaultSession:{webRequest:{onBeforeSendHeaders(){}}}}
};
const orig=Module._load;
Module._load=function(req){ if(req==='electron') return stubs; return orig.apply(this,arguments); };
process.env.REMT_TEST_USERDATA=TMP;
require(path.join(__dirname,'electron','main.cjs'));
const call=(n,p)=>{ const f=handlers[n]; if(!f) throw new Error('no handler '+n); return f({},p); };
const res=[]; const ok=(name,cond,detail)=>{res.push({name,pass:!!cond,detail});};
const P=[
  {id:'p-tee',title:'تيشيرت اختبار',modelCode:'TST',basePrice:200,isActive:true,categoryId:'tshirts',gender:'men',variants:[{id:'v-tee-m',size:'M',colorName:'أزرق',sku:'TST-M'}]},
  {id:'p-hood',title:'هودي اختبار',modelCode:'HDT',basePrice:400,isActive:true,categoryId:'hoodies',gender:'men',variants:[{id:'v-hood-l',size:'L',colorName:'أسود',sku:'HDT-L'}]},
  {id:'p-cap',title:'كاب اختبار',modelCode:'CAP',basePrice:100,isActive:true,categoryId:'caps',gender:'unisex',variants:[{id:'v-cap',size:'مقاس واحد',colorName:'أبيض',sku:'CAP-1'}]}
];
const STOCK=P.flatMap(p=>p.variants.map(v=>({product_id:p.id,variant_id:v.id,product_title:p.title,variant_label:v.size,sku:v.sku,quantity:10,low_stock_threshold:2})));
(async()=>{
  call('pos:init');
  call('pos:replace-catalog',{products:P,stockRows:STOCK});
  const snap0=call('pos:init');
  ok('تهيئة القاعدة والكتالوج',(snap0.products||[]).length===3&&Object.keys(snap0.stock||{}).length===3,{products:(snap0.products||[]).length,stock:Object.keys(snap0.stock||{}).length});
  const Q={ 'p-tee':'p-tee:v-tee-m','p-hood':'p-hood:v-hood-l','p-cap':'p-cap:v-cap' };
  const qty=(id)=>Number(((call('pos:init').stock||{})[Q[id]]||{}).quantity);
  call('pos:create-sale',{event_id:'ev-sale-1',sale_id:'sale-1',receipt_number:'RMT-1',subtotal:900,discount:0,total:900,payment_method:'cash',
    items:[{product_id:'p-tee',variant_id:'v-tee-m',product_title:'تيشيرت اختبار',variant_label:'M',quantity:2,unit_price:200,line_total:400,item_discount:0},
           {product_id:'p-hood',variant_id:'v-hood-l',product_title:'هودي اختبار',variant_label:'L',quantity:1,unit_price:400,line_total:400,item_discount:0},
           {product_id:'p-cap',variant_id:'v-cap',product_title:'كاب اختبار',variant_label:'مقاس واحد',quantity:1,unit_price:100,line_total:100,item_discount:0}]});
  ok('بيع: المخزون نقص',qty('p-tee')===8&&qty('p-hood')===9&&qty('p-cap')===9,{tee:qty('p-tee'),hood:qty('p-hood'),cap:qty('p-cap')});
  call('pos:exchange-sale-item',{sale_id:'sale-1',index:0,quantity:1,new_product_id:'p-hood',new_variant_id:'v-hood-l',new_unit_price:400,method:'cash',actor:'test'});
  const s1=(call('pos:init').sales||[]).find(s=>s.sale_id==='sale-1');
  ok('استبدال: الفاتورة بقت 1100',Math.abs(Number(s1.total)-1100)<0.01,s1.total);
  ok('استبدال: المخزون في الاتجاهين',qty('p-tee')===9&&qty('p-hood')===8,{tee:qty('p-tee'),hood:qty('p-hood')});
  const pend=call('pos:pending');
  const exch=pend.filter(e=>e.event_type==='exchange');
  ok('استبدال: حدث واحد بس من نوع exchange',exch.length===1&&pend.filter(e=>e.event_type==='adjustment'||e.event_type==='invoice_edit').length===0,pend.map(e=>e.event_type));
  const edits=call('pos:sale-edits','sale-1');
  const ed=(edits||[]).find(e=>String(e.kind)==='exchange');
  ok('سجل التعديل: قبل 900 بعد 1100',!!ed&&Number(ed.before_total)===900&&Number(ed.after_total)===1100,ed&&{b:ed.before_total,a:ed.after_total});
  ok('الفاتورة بتحتفظ بإجمالي وقت البيع',Number(s1.total_at_sale)===900,s1.total_at_sale);
  // إعادة نفس الاستبدال بنفس المعرف
  call('pos:exchange-sale-item',{sale_id:'sale-1',index:0,quantity:1,new_product_id:'p-hood',new_variant_id:'v-hood-l',new_unit_price:400,method:'cash',exchange_id:(call('pos:init').exchanges||[])[0].exchange_id});
  ok('إعادة نفس exchange_id ما بتكررش الحركة (حماية التكرار المحلي)',call('pos:pending').filter(e=>e.event_type==='exchange').length===1,{exchanges:call('pos:pending').filter(e=>e.event_type==='exchange').length});
  call('pos:batch-return-items',{sale_id:'sale-1',restock:true,refund_method:'cash',reason:'مقاس',
    lines:[{product_id:'p-cap',variant_id:'v-cap',product_title:'كاب اختبار',variant_label:'مقاس واحد',quantity:1,refund_amount:100},
           {product_id:'p-hood',variant_id:'v-hood-l',product_title:'هودي اختبار',variant_label:'L',quantity:1,refund_amount:400}]});
  const pend2=call('pos:pending');
  ok('مرتجع جماعي: حدث واحد للدفعة',pend2.filter(e=>e.event_type==='return_batch').length===1,pend2.map(e=>e.event_type));
  ok('مرتجع جماعي: المخزون رجع',qty('p-cap')===10,{cap:qty('p-cap')});
  // نسخة احتياطية أولاً، وبعدين نتأكد إن الاسترجاع بيترفض وفيه حركات لسه ما اترفعتش
  const bk=await call('pos:backup-export');
  let refused=false;
  try { await call('pos:backup-restore'); } catch(e){ refused=/لسه ما اترفعتش/.test(e.message||''); }
  ok('الاسترجاع بيترفض وفيه حركات مش مرفوعة',refused);
  for(const e of call('pos:pending')) call('pos:mark-synced',e.event_id);
  ok('بعد المزامنة: مفيش حركات معلقة',call('pos:pending').length===0);
  const file=bk&&(bk.path||bk.file||path.join(TMP,'backup.json'));
  const before=(call('pos:init').sales||[]).map(s=>({id:s.sale_id,total:Number(s.total)}));
  call('pos:create-sale',{event_id:'ev-sale-2',sale_id:'sale-2',receipt_number:'RMT-2',subtotal:200,discount:0,total:200,payment_method:'cash',items:[{product_id:'p-cap',variant_id:'v-cap',product_title:'كاب اختبار',variant_label:'مقاس واحد',quantity:2,unit_price:100,line_total:200,item_discount:0}]});
  for(const e of call('pos:pending')) call('pos:mark-synced',e.event_id);
  await call('pos:backup-restore');
  const after=(call('pos:init').sales||[]).map(s=>({id:s.sale_id,total:Number(s.total)}));
  ok('نسخة احتياطية: الاسترجاع رجّع نفس الفواتير',JSON.stringify(after)===JSON.stringify(before),{before:before.length,after:after.length,file});
  const fail=res.filter(r=>!r.pass);
  console.log(res.map(r=>(r.pass?'PASS':'FAIL')+' | '+r.name+(r.pass?'':' | '+JSON.stringify(r.detail))).join('\n'));
  console.log('RESULT passed='+(res.length-fail.length)+'/'+res.length);
  process.exit(fail.length?1:0);
})().catch(e=>{console.error('FATAL',e&&e.message);process.exit(1);});
