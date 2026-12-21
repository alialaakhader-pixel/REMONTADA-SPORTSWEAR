const DB_NAME='remontada-pos-tablet', STORE='state';
const fresh=()=>({products:[],stock:{},pending:0,sales:[],returns:[],exchanges:[],expenses:[],movements:[],payments:[],edits:[],purchases:[],costs:{},offlineAuthorized:false,queue:[],credentials:null});
function openDb(){return new Promise((resolve,reject)=>{const req=indexedDB.open(DB_NAME,1);req.onupgradeneeded=()=>req.result.createObjectStore(STORE,{keyPath:'key'});req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
async function read(){const db=await openDb();return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readonly'),req=tx.objectStore(STORE).get('main');req.onsuccess=()=>resolve(req.result?.value||fresh());req.onerror=()=>reject(req.error);});}
async function write(value){const db=await openDb();return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).put({key:'main',value});tx.oncomplete=()=>resolve(value);tx.onerror=()=>reject(tx.error);});}
const copy=x=>structuredClone(x);
const snap=s=>({...s,pending:(s.queue||[]).filter(x=>!x.synced).length,queue:undefined});
const now=()=>new Date().toISOString();
// سعر القطعة الصافي بعد خصم الصنف — أساس حساب قيمة الاستبدال والمرتجع
const effectiveUnitPrice=it=>Math.max(0,Number(it.unit_price||0)-Number(it.item_discount||0)/Math.max(1,Number(it.quantity||1)));
function recalcSaleTotals(sale:any){
  sale.items=(sale.items||[]).filter((it:any)=>Number(it.quantity)>0);
  sale.subtotal=(sale.items||[]).reduce((n:number,it:any)=>n+Number(it.unit_price)*Number(it.quantity),0);
  const itemDisc=(sale.items||[]).reduce((n:number,it:any)=>n+Number(it.item_discount||0),0);
  const maxDisc=Math.max(0,sale.subtotal-itemDisc);
  sale.discount=Math.min(Number(sale.discount||0),maxDisc);
  sale.total=Math.max(0,sale.subtotal-Number(sale.discount||0)-itemDisc);
  return sale;
}
function queueInvoiceEditFor(s:any,sale:any){
  const items=(sale.items||[]).map((it:any)=>({product_id:String(it.product_id),variant_id:String(it.variant_id),product_title:it.product_title||'',variant_label:it.variant_label||'',quantity:Number(it.quantity),unit_price:Number(it.unit_price),line_total:Number(it.unit_price)*Number(it.quantity),item_discount:Number(it.item_discount||0)}));
  const payload:any={sale_id:String(sale.sale_id),items,subtotal:Number(sale.subtotal||0),discount:Number(sale.discount||0),total:Number(sale.total||0),customer_name:String(sale.customer_name||''),customer_phone:String(sale.customer_phone||'')};
  const existing=(s.queue||[]).find((x:any)=>x.event_type==='invoice_edit'&&!x.synced&&String(x.payload&&x.payload.sale_id)===String(sale.sale_id));
  if(existing){existing.payload={event_id:existing.event_id,...payload};existing.created_at=now();return;}
  const eventId=crypto.randomUUID();
  s.queue.push({event_id:eventId,event_type:'invoice_edit',payload:{event_id:eventId,...payload},created_at:now(),synced:false});
}
// حركة مخزون واحدة (نفس نوع حركة التسوية الموجود) + سجل الحركة المحلي
function pushStockMove(s:any,{productId,variantId,delta,note}:any){
  const key=String(productId)+':'+String(variantId);
  const product=(s.products||[]).find((x:any)=>String(x.id)===String(productId));
  const variant=(product?.variants||[]).find((v:any)=>String(v.id)===String(variantId));
  const eventId=crypto.randomUUID();
  s.movements=[{movement_id:eventId,product_id:String(productId),variant_id:String(variantId),quantity_delta:Number(delta),movement_type:'adjustment',note,created_at:now()},...(s.movements||[])].slice(0,2000);
  s.queue.push({event_id:eventId,event_type:'adjustment',payload:{event_id:eventId,product_id:String(productId),variant_id:String(variantId),product_title:product?.title||'',variant_label:variant?[variant.size,variant.colorName].filter(Boolean).join(' / ')||'':'',sku:s.stock[key]?.sku||variant?.sku||variant?.variantCode||'',quantity_delta:Number(delta),note},created_at:now(),synced:false});
}
// الحركات المرفوعة للخادم منذ أكثر من 30 يومًا تُحذف من الطابور المحلي فقط (نسختها محفوظة في الموقع، والفواتير نفسها تبقى كاملة) لتقليل حجم قاعدة الجهاز
const pruneQueue=s=>{const cut=Date.now()-30*86400000;s.queue=(s.queue||[]).filter(x=>!x.synced||new Date(x.created_at).getTime()>cut);return s;};
async function update(fn){const s=await read();const out=await fn(s)||s;return snap(await write(pruneQueue(out)));}
const browserDesktop={
 platform:'web',appName:'REMONTADA POS',
 init:async()=>snap(await read()),
 authorize:()=>update(s=>{s.offlineAuthorized=true;return s;}),
 offlineInfo:async()=>{const s=await read();return {authorized:!!s.offlineAuthorized,email:s.offlineEmail||'',hasPassword:!!s.passwordHash};},
 saveOfflineCredentials:async({email,password})=>{const salt=crypto.getRandomValues(new Uint8Array(16));const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(String(password)),'PBKDF2',false,['deriveBits']);const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt,iterations:150000,hash:'SHA-256'},key,256);return update(s=>{s.offlineAuthorized=true;s.offlineEmail=String(email||'');s.passwordSalt=Array.from(salt);s.passwordHash=Array.from(new Uint8Array(bits));return s;});},
 verifyOfflinePassword:async(password)=>{const s=await read();if(!s.passwordSalt||!s.passwordHash)return false;const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(String(password)),'PBKDF2',false,['deriveBits']);const bits=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt:new Uint8Array(s.passwordSalt),iterations:150000,hash:'SHA-256'},key,256));return bits.every((v,i)=>v===s.passwordHash[i]);},
 logout:()=>update(s=>{s.offlineAuthorized=false;s.offlineEmail='';s.passwordSalt=null;s.passwordHash=null;return s;}),
 replaceCatalog:({products,stockRows})=>update(s=>{const deltas={};for(const ev of s.queue.filter(x=>!x.synced)){const p=ev.payload;if(ev.event_type==='sale')for(const it of p.items||[]){const k=it.product_id+':'+it.variant_id;deltas[k]=(deltas[k]||0)-Number(it.quantity||0);}if(['restock','adjustment'].includes(ev.event_type)){const k=p.product_id+':'+p.variant_id;deltas[k]=(deltas[k]||0)+Number(p.quantity_delta||0);}if(ev.event_type==='return'&&p.restock){const k=p.product_id+':'+p.variant_id;deltas[k]=(deltas[k]||0)+Number(p.quantity||0);}}
 const server=new Map((stockRows||[]).map(r=>[r.product_id+':'+r.variant_id,Number(r.quantity||0)]));s.products=copy(products||[]);const stock={};for(const p of s.products)for(const v of p.variants||[]){const k=p.id+':'+v.id;stock[k]={quantity:Math.max(0,(server.get(k)??Number(v.stockQty||0))+(deltas[k]||0)),sku:v.sku||v.variantCode||''};}s.stock=stock;return s;}),
 pending:async()=>{const s=await read();return (s.queue||[]).filter(x=>!x.synced).map(x=>copy(x));},
 markSynced:(eventId)=>update(s=>{const e=s.queue.find(x=>x.event_id===eventId);if(e)e.synced=true;return s;}),
 syncError:({eventId,error})=>update(s=>{const e=s.queue.find(x=>x.event_id===eventId);if(e)e.last_error=String(error||'').slice(0,500);return s;}),
 createSale:(p)=>update(s=>{for(const it of p.items||[]){const k=it.product_id+':'+it.variant_id;if(!s.stock[k]||s.stock[k].quantity<Number(it.quantity))throw Error('الكمية المتاحة لا تكفي: '+it.product_title+' '+it.variant_label);}for(const it of p.items||[]){const k=it.product_id+':'+it.variant_id;s.stock[k].quantity-=Number(it.quantity);}s.sales.unshift({sale_id:p.sale_id,receipt_number:p.receipt_number,subtotal:p.subtotal,discount:p.discount,total:p.total,total_at_sale:Number(p.total||0),payment_method:p.payment_method,customer_name:p.customer_name||'',customer_phone:p.customer_phone||'',coupon_code:p.discount_code||'',created_at:now(),synced:0,items:copy(p.items)});s.queue.push({event_id:p.event_id,event_type:'sale',payload:copy(p),created_at:now(),synced:false});return s;}),
 addStock:(p)=>update(s=>{const k=p.product_id+':'+p.variant_id;if(!s.stock[k])throw Error('الصنف غير موجود في قاعدة البيانات المحلية');s.stock[k].quantity+=Number(p.quantity_delta);s.queue.push({event_id:p.event_id,event_type:'restock',payload:copy(p),created_at:now(),synced:false});return s;}),
 saveProduct:(p)=>update(s=>{if(!p.title?.trim()||!p.variants?.length)throw Error('أدخل اسم المنتج ومقاسًا أو لونًا واحدًا على الأقل');const product=copy(p);s.products=[product,...s.products.filter(x=>String(x.id)!==String(product.id))];for(const v of product.variants){const k=product.id+':'+v.id;if(!s.stock[k])s.stock[k]={quantity:Math.max(0,Number(v.stockQty||0)),sku:v.variantCode||v.sku||''};}s.queue.push({event_id:crypto.randomUUID(),event_type:'product_upsert',payload:{product},created_at:now(),synced:false});return s;}),
 adjustStock:(p)=>update(s=>{const k=p.product_id+':'+p.variant_id;const hasTarget=p.target_quantity!==undefined&&p.target_quantity!==null&&String(p.target_quantity).trim()!==''&&Number.isFinite(Number(p.target_quantity));const current=Number(s.stock[k]?.quantity||0);const delta=hasTarget?Math.trunc(Number(p.target_quantity))-current:Math.trunc(Number(p.quantity_delta));if(!Number.isFinite(delta))throw Error('أدخل كمية صحيحة');if(delta===0)throw Error('الكمية الجديدة هي نفس الكمية الحالية — مفيش تغيير يتسجل.');if(current+delta<0)throw Error('الكمية الجديدة غير صحيحة');if(!s.stock[k])s.stock[k]={quantity:0,sku:String(p.sku||'')};s.stock[k].quantity+=delta;s.movements.unshift({movement_id:p.movement_id,product_id:p.product_id,variant_id:p.variant_id,quantity_delta:delta,movement_type:'adjustment',note:p.note||'',created_at:now()});const product=s.products.find(x=>String(x.id)===String(p.product_id)),variant=product?.variants?.find(x=>String(x.id)===String(p.variant_id));const payload={...p,product_title:product?.title||'',variant_label:variant?[variant.size,variant.colorName].filter(Boolean).join(' / '):'',sku:variant?.sku||variant?.variantCode||''};s.queue.push({event_id:p.event_id,event_type:'adjustment',payload,created_at:now(),synced:false});return s;}),
 returnSaleItem:(p)=>update(s=>{const sold=s.sales.find(x=>x.sale_id===p.sale_id)?.items?.filter(x=>x.product_id===p.product_id&&x.variant_id===p.variant_id).reduce((n,x)=>n+Number(x.quantity),0)||0;const returned=s.returns.filter(x=>x.sale_id===p.sale_id&&x.product_id===p.product_id&&x.variant_id===p.variant_id).reduce((n,x)=>n+Number(x.quantity),0);if(Number(p.quantity)<=0||Number(p.quantity)>sold-returned)throw Error('كمية المرتجع أكبر من الكمية المباعة المتبقية');if(p.restock){const k=p.product_id+':'+p.variant_id;if(s.stock[k])s.stock[k].quantity+=Number(p.quantity);}const r={...copy(p),refund_method:String(p.refund_method||'cash'),created_at:now()};s.returns.unshift(r);s.queue.push({event_id:p.event_id,event_type:'return',payload:{...copy(r),event_id:p.event_id},created_at:now(),synced:false});return s;}),
exchangeSaleItem:(p)=>update(s=>{
    const sale=(s.sales||[]).find((x:any)=>String(x.sale_id)===String(p.sale_id));
    if(!sale)throw Error('الفاتورة غير موجودة على هذا الجهاز');
    const idx=Math.max(0,Math.trunc(Number(p.index)||0));
    const oldItem=(sale.items||[])[idx];
    if(!oldItem)throw Error('الصنف غير موجود في الفاتورة');
    const qty=Math.floor(Number(p.quantity)||0);
    if(qty<1)throw Error('اكتب كمية استبدال صحيحة');
    const returnedAlready=(s.returns||[]).filter((r:any)=>String(r.sale_id)===String(sale.sale_id)&&String(r.product_id)===String(oldItem.product_id)&&String(r.variant_id)===String(oldItem.variant_id)).reduce((n:number,r:any)=>n+Number(r.quantity||0),0);
    const left=Number(oldItem.quantity)-returnedAlready;
    if(qty>left)throw Error('المتبقي من الصنف ده '+Math.max(0,left)+' قطعة بس');
    const newPrice=Number(p.new_unit_price);
    if(!Number.isFinite(newPrice)||newPrice<0)throw Error('سعر البديل غير صحيح');
    const newKey=String(p.new_product_id)+':'+String(p.new_variant_id);
    if(!s.stock[newKey])throw Error('البديل غير موجود في قاعدة البيانات المحلية');
    if(Number(s.stock[newKey].quantity)<qty)throw Error('الكمية المتاحة من البديل لا تكفي (متاح '+Number(s.stock[newKey].quantity)+')');
    const product=(s.products||[]).find((x:any)=>String(x.id)===String(p.new_product_id));
    const variant=(product?.variants||[]).find((v:any)=>String(v.id)===String(p.new_variant_id));
    const outUnit=effectiveUnitPrice(oldItem);
    const outValue=Math.round(outUnit*qty*100)/100;
    const inValue=Math.round(newPrice*qty*100)/100;
    const difference=Math.round((inValue-outValue)*100)/100;
    const beforeTotal=Number(sale.total||0);
    const oldKey=String(oldItem.product_id)+':'+String(oldItem.variant_id);
    const outRec={product_id:String(oldItem.product_id),variant_id:String(oldItem.variant_id),product_title:oldItem.product_title||'',variant_label:oldItem.variant_label||'',quantity:qty,unit_price:Number(oldItem.unit_price||0),value:outValue};
    const inRec={product_id:String(p.new_product_id),variant_id:String(p.new_variant_id),product_title:product?.title||'',variant_label:variant?[variant.size,variant.colorName].filter(Boolean).join(' / ')||'بدون مقاس':'بدون مقاس',quantity:qty,unit_price:newPrice,value:inValue};
    if(s.stock[oldKey])s.stock[oldKey].quantity+=qty;
    s.stock[newKey].quantity-=qty;
    const qtyBefore=Number(oldItem.quantity);
    oldItem.item_discount=Math.round(Number(oldItem.item_discount||0)*(qtyBefore-qty)/Math.max(1,qtyBefore)*100)/100;
    oldItem.quantity=qtyBefore-qty;
    oldItem.line_total=Number(oldItem.unit_price)*Number(oldItem.quantity);
    const merge=(sale.items||[]).find((it:any)=>it!==oldItem&&String(it.product_id)===String(p.new_product_id)&&String(it.variant_id)===String(p.new_variant_id)&&Number(it.unit_price)===newPrice);
    if(merge){merge.quantity=Number(merge.quantity)+qty;merge.line_total=Number(merge.unit_price)*Number(merge.quantity);}
    else sale.items=[...(sale.items||[]),{sale_id:sale.sale_id,product_id:String(p.new_product_id),variant_id:String(p.new_variant_id),product_title:inRec.product_title,variant_label:inRec.variant_label,quantity:qty,unit_price:newPrice,line_total:inValue,item_discount:0}];
    recalcSaleTotals(sale);

    s.exchanges=[{exchange_id:String(p.exchange_id||crypto.randomUUID()),sale_id:String(sale.sale_id),receipt_number:sale.receipt_number,at:now(),sale_date:String(sale.created_at||''),method:String(p.method||'cash'),actor:String(p.actor||''),out:outRec,in:inRec,difference,cash_action:difference>0?'collect':(difference<0?'refund':'none'),amount:Math.abs(difference)},...(s.exchanges||[])].slice(0,2000);
    s.edits=[{sale_id:String(sale.sale_id),at:now(),actor:String(p.actor||''),kind:'exchange',before_total:beforeTotal,after_total:Number(sale.total||0),detail:'استبدال: رجع '+(outRec.product_title||'')+' ('+qty+') ← خد '+(inRec.product_title||'')+(difference>0?' — تحصيل '+difference+' ج.م':(difference<0?' — رد '+Math.abs(difference)+' ج.م':' — مفيش فرق'))},...(s.edits||[])].slice(0,500);
    // استبدال = حركة واحدة على السيرفر (فاتورة + مخزون + مراجعة + فلوس بتاريخ الحركة) — مفيش كتابة مجزّأة
    const exchEventId=crypto.randomUUID();
    s.queue.push({event_id:exchEventId,event_type:'exchange',payload:{event_id:exchEventId,exchange_id:String(p.exchange_id||''),sale_id:String(sale.sale_id),receipt_number:sale.receipt_number,business_date:now(),difference,cash_action:(difference>0?'collect':(difference<0?'refund':'none')),method:String(p.method||'cash'),before_total:Number(beforeTotal||0),actor:String(p.actor||''),out:{...outRec,sku:s.stock[oldKey]?.sku||''},in:{...inRec,sku:s.stock[newKey]?.sku||''}},created_at:now(),synced:false});
    return s;
  }),
  batchReturnItems:(p)=>update(s=>{
    const sale=(s.sales||[]).find((x:any)=>String(x.sale_id)===String(p.sale_id));
    if(!sale)throw Error('الفاتورة غير موجودة على هذا الجهاز');
    const batchId=String(p.batch_id||crypto.randomUUID());
    const restock=p.restock!==false;
    const reason=String(p.reason||'استرجاع');
    const method=String(p.refund_method||'cash');
    const lines=(Array.isArray(p.lines)?p.lines:[]).map((l:any)=>({...l,quantity:Math.floor(Number(l.quantity)||0)})).filter((l:any)=>l.quantity>0);
    if(!lines.length)throw Error('اختار قطعة واحدة على الأقل');
    for(const l of lines){
      const sold=(sale.items||[]).filter((it:any)=>String(it.product_id)===String(l.product_id)&&String(it.variant_id)===String(l.variant_id)).reduce((n:number,it:any)=>n+Number(it.quantity),0);
      const returned=(s.returns||[]).filter((r:any)=>String(r.sale_id)===String(sale.sale_id)&&String(r.product_id)===String(l.product_id)&&String(r.variant_id)===String(l.variant_id)).reduce((n:number,r:any)=>n+Number(r.quantity||0),0);
      if(l.quantity>sold-returned)throw Error('كمية المرتجع أكبر من المتبقي في «'+(l.product_title||'')+'» — متبقي '+Math.max(0,sold-returned));
      if(!(Number(l.refund_amount||0)>=0))throw Error('قيمة الاسترداد غير صحيحة');
    }
    const created=[];
    for(const l of lines){
      const refund=Math.round(Number(l.refund_amount||0)*100)/100;
      const key=String(l.product_id)+':'+String(l.variant_id);
      if(restock&&s.stock[key])s.stock[key].quantity+=l.quantity;
      const rec:any={return_id:String(l.return_id||crypto.randomUUID()),event_id:String(l.event_id||crypto.randomUUID()),sale_id:String(sale.sale_id),product_id:String(l.product_id),variant_id:String(l.variant_id),product_title:l.product_title||'',variant_label:l.variant_label||'',quantity:l.quantity,refund_amount:refund,reason,restock,refund_method:method,batch_id:batchId,created_at:now()};
      s.returns.unshift(rec);
      created.push({...rec,sku:s.stock[key]?.sku||''});
    }
    // مرتجع جماعي = حركة واحدة على السيرفر: كل البنود أو ولا بند
    const batchEventId=crypto.randomUUID();
    s.queue.push({event_id:batchEventId,event_type:'return_batch',payload:{event_id:batchEventId,batch_id:batchId,sale_id:String(sale.sale_id),business_date:now(),restock,refund_method:method,reason,actor:String(p.actor||''),lines:created.map((r:any)=>({return_id:r.return_id,product_id:r.product_id,variant_id:r.variant_id,product_title:r.product_title,variant_label:r.variant_label,quantity:r.quantity,refund_amount:r.refund_amount,sku:r.sku||''}))},created_at:now(),synced:false});
    return s;
  }),
   updateSaleItem:(p)=>update(s=>{const sale=s.sales.find(x=>x.sale_id===p.sale_id);if(!sale)throw Error('الفاتورة غير موجودة على هذا الجهاز');const prevTotal=Number(sale.total||0);const idx=Math.max(0,Math.trunc(Number(p.index)||0));const item=(sale.items||[])[idx];if(!item)throw Error('الصنف غير موجود في الفاتورة');const price=Number(p.unit_price);if(!Number.isFinite(price)||price<0)throw Error('السعر غير صحيح');const disc=Math.max(0,Number(p.item_discount||0));const lineTotal=price*Number(item.quantity);if(disc>lineTotal)throw Error('خصم الصنف أكبر من قيمته');item.unit_price=price;item.line_total=lineTotal;item.item_discount=disc;sale.subtotal=(sale.items||[]).reduce((n,it)=>n+Number(it.unit_price)*Number(it.quantity),0);const itemDisc=(sale.items||[]).reduce((n,it)=>n+Number(it.item_discount||0),0);sale.total=Math.max(0,sale.subtotal-Number(sale.discount||0)-itemDisc);s.edits=[{sale_id:String(p.sale_id),at:now(),actor:String(p.actor||''),kind:'item',before_total:Number(prevTotal||0),after_total:Number(sale.total||0),detail:(item.product_title||'')+': السعر بقى '+price+(disc?' — خصم '+disc:'')},...(s.edits||[])].slice(0,500);const q=(s.queue||[]).find(x=>x.event_type==='sale'&&!x.synced&&String(x.payload&&x.payload.sale_id)===String(p.sale_id));if(q){q.payload.items=(q.payload.items||[]).map((it,i)=>i===idx?{...it,unit_price:price,line_total:lineTotal,item_discount:disc}:it);q.payload.subtotal=sale.subtotal;q.payload.total=sale.total;}return s;}),
 addSaleItem:(p)=>update(s=>{const sale=s.sales.find(x=>x.sale_id===p.sale_id);if(!sale)throw Error('الفاتورة غير موجودة على هذا الجهاز');const prevTotal=Number(sale.total||0);const qty=Math.floor(Number(p.quantity));const price=Number(p.unit_price);if(!Number.isFinite(qty)||qty<=0)throw Error('الكمية غير صحيحة');if(!Number.isFinite(price)||price<0)throw Error('السعر غير صحيح');const key=String(p.product_id)+':'+String(p.variant_id);if(!s.stock[key]||Number(s.stock[key].quantity)<qty)throw Error('الكمية المتاحة لا تكفي');const product=(s.products||[]).find(x=>String(x.id)===String(p.product_id));const variant=(product?.variants||[]).find(v=>String(v.id)===String(p.variant_id));s.stock[key].quantity-=qty;sale.items=[...(sale.items||[]),{sale_id:p.sale_id,product_id:String(p.product_id),variant_id:String(p.variant_id),product_title:product?.title||'',variant_label:variant?[variant.size,variant.colorName].filter(Boolean).join(' / ')||'بدون مقاس':'',quantity:qty,unit_price:price,line_total:price*qty,item_discount:0}];sale.subtotal=(sale.items||[]).reduce((n,it)=>n+Number(it.unit_price)*Number(it.quantity),0);const itemDisc=(sale.items||[]).reduce((n,it)=>n+Number(it.item_discount||0),0);sale.total=Math.max(0,sale.subtotal-Number(sale.discount||0)-itemDisc);s.edits=[{sale_id:String(p.sale_id),at:now(),actor:String(p.actor||''),kind:'add',before_total:Number(prevTotal||0),after_total:Number(sale.total||0),detail:'إضافة '+qty+' × '+(product?.title||'')},...(s.edits||[])].slice(0,500);s.queue.push({event_id:crypto.randomUUID(),event_type:'adjustment',payload:{event_id:crypto.randomUUID(),product_id:String(p.product_id),variant_id:String(p.variant_id),product_title:product?.title||'',variant_label:sale.items[sale.items.length-1].variant_label,sku:variant?.sku||variant?.variantCode||'',quantity_delta:-qty,note:'تعديل فاتورة '+sale.receipt_number+': إضافة صنف'},created_at:now(),synced:false});const q=(s.queue||[]).find(x=>x.event_type==='sale'&&!x.synced&&String(x.payload&&x.payload.sale_id)===String(p.sale_id));if(q){q.payload.items=sale.items.map(it=>({product_id:it.product_id,variant_id:it.variant_id,product_title:it.product_title,variant_label:it.variant_label,quantity:Number(it.quantity),unit_price:Number(it.unit_price),line_total:Number(it.unit_price)*Number(it.quantity),item_discount:Number(it.item_discount||0)}));q.payload.subtotal=sale.subtotal;q.payload.total=sale.total;}return s;}),
 deleteSaleItem:(p)=>update(s=>{const sale=s.sales.find(x=>x.sale_id===p.sale_id);if(!sale)throw Error('الفاتورة غير موجودة على هذا الجهاز');const prevTotal=Number(sale.total||0);const idx=Math.max(0,Math.trunc(Number(p.index)||0));const item=(sale.items||[])[idx];if(!item)throw Error('الصنف غير موجود في الفاتورة');if((sale.items||[]).length<=1)throw Error('لا يمكن حذف آخر صنف — استخدم «إلغاء الفاتورة»');sale.items=sale.items.filter((x,i)=>i!==idx);s.edits=[{sale_id:String(p.sale_id),at:now(),actor:String(p.actor||''),kind:'delete',before_total:Number(prevTotal||0),after_total:Number(sale.total||0),detail:'حذف '+item.quantity+' × '+(item.product_title||'')},...(s.edits||[])].slice(0,500);if(p.restock!==false){const key=String(item.product_id)+':'+String(item.variant_id);if(s.stock[key])s.stock[key].quantity+=Number(item.quantity);s.queue.push({event_id:crypto.randomUUID(),event_type:'adjustment',payload:{event_id:crypto.randomUUID(),product_id:String(item.product_id),variant_id:String(item.variant_id),product_title:item.product_title,variant_label:item.variant_label,sku:s.stock[key]?.sku||'',quantity_delta:Number(item.quantity),note:'تعديل فاتورة '+sale.receipt_number+': حذف صنف'},created_at:now(),synced:false});}sale.subtotal=(sale.items||[]).reduce((n,it)=>n+Number(it.unit_price)*Number(it.quantity),0);const itemDisc=(sale.items||[]).reduce((n,it)=>n+Number(it.item_discount||0),0);sale.total=Math.max(0,sale.subtotal-Number(sale.discount||0)-itemDisc);const q=(s.queue||[]).find(x=>x.event_type==='sale'&&!x.synced&&String(x.payload&&x.payload.sale_id)===String(p.sale_id));if(q){q.payload.items=sale.items.map(it=>({product_id:it.product_id,variant_id:it.variant_id,product_title:it.product_title,variant_label:it.variant_label,quantity:Number(it.quantity),unit_price:Number(it.unit_price),line_total:Number(it.unit_price)*Number(it.quantity),item_discount:Number(it.item_discount||0)}));q.payload.subtotal=sale.subtotal;q.payload.total=sale.total;}return s;}),
 setSaleDiscount:(p)=>update(s=>{const sale=s.sales.find(x=>x.sale_id===p.sale_id);if(!sale)throw Error('الفاتورة غير موجودة على هذا الجهاز');const prevTotal=Number(sale.total||0);const value=Number(p.value);if(!Number.isFinite(value)||value<0)throw Error('قيمة الخصم غير صحيحة');const subtotal=(sale.items||[]).reduce((n,it)=>n+Number(it.unit_price)*Number(it.quantity),0);const itemDisc=(sale.items||[]).reduce((n,it)=>n+Number(it.item_discount||0),0);const maxD=Math.max(0,subtotal-itemDisc);const amount=Math.min(maxD,Math.round((p.type==='percent'?subtotal*value/100:value)*100)/100);sale.discount=amount;sale.subtotal=subtotal;sale.total=Math.max(0,subtotal-amount-itemDisc);s.edits=[{sale_id:String(p.sale_id),at:now(),actor:String(p.actor||''),kind:'discount',before_total:Number(prevTotal||0),after_total:Number(sale.total||0),detail:(p.type==='percent'?value+'%':amount+' ج.م')+' — إجمالي الفاتورة بقى '+sale.total},...(s.edits||[])].slice(0,500);const q=(s.queue||[]).find(x=>x.event_type==='sale'&&!x.synced&&String(x.payload&&x.payload.sale_id)===String(p.sale_id));if(q){q.payload.discount=amount;q.payload.subtotal=sale.subtotal;q.payload.total=sale.total;}return s;}),
 mergeRemote:async(p:any={})=>{
  let added={sales:0,items:0,returns:0,exchanges:0};
  await update((s:any)=>{
    s.sales=s.sales||[];s.returns=s.returns||[];s.exchanges=[...(s.exchanges||[])];
    for(const x of p.sales||[]){ if(!x||!x.sale_id)continue; {const ex0=s.sales.find((y:any)=>String(y.sale_id)===String(x.sale_id)); if(ex0){ if(ex0.synced){ex0.total=Number(x.total||0);ex0.subtotal=Number(x.subtotal||0);ex0.discount=Number(x.discount||0);} continue; }}
      s.sales.push({sale_id:String(x.sale_id),receipt_number:String(x.receipt_number||''),subtotal:Number(x.subtotal||0),discount:Number(x.discount||0),total:Number(x.total||0),payment_method:String(x.payment_method||'cash'),customer_name:String(x.customer_name||''),customer_phone:String(x.customer_phone||''),created_at:String(x.created_at||now()),synced:1,items:[],total_at_sale:Number(x.total||0)});added.sales++; }
    const byId=new Map(s.sales.map((y:any)=>[String(y.sale_id),y]));
    for(const it of p.items||[]){ if(!it||!it.sale_id)continue; const sale:any=byId.get(String(it.sale_id)); if(!sale)continue;
      sale.items=sale.items||[]; if(sale.items.some((z:any)=>String(z.product_id)===String(it.product_id)&&String(z.variant_id)===String(it.variant_id)))continue;
      sale.items.push({sale_id:String(it.sale_id),product_id:String(it.product_id),variant_id:String(it.variant_id),product_title:String(it.product_title||''),variant_label:String(it.variant_label||''),quantity:Number(it.quantity||0),unit_price:Number(it.unit_price||0),line_total:Number(it.line_total||0),item_discount:Number(it.item_discount||0)});added.items++; }
    for(const r of p.returns||[]){ if(!r||!r.return_id)continue; if(s.returns.some((y:any)=>String(y.return_id)===String(r.return_id)))continue;
      s.returns.push({return_id:String(r.return_id),sale_id:r.sale_id?String(r.sale_id):null,product_id:String(r.product_id||''),variant_id:String(r.variant_id||''),product_title:String(r.product_title||''),variant_label:String(r.variant_label||''),quantity:Number(r.quantity||0),refund_amount:Number(r.refund_amount||0),restock:r.restock!==false,reason:String(r.reason||''),created_at:String(r.created_at||now()),refund_method:String(r.refund_method||'cash'),batch_id:r.batch_id?String(r.batch_id):''});added.returns++; }
    for(const ex of p.exchanges||[]){ if(!ex||!ex.exchange_id)continue; if(s.exchanges.some((y:any)=>String(y.exchange_id)===String(ex.exchange_id)))continue;
      s.exchanges.push({exchange_id:String(ex.exchange_id),sale_id:String(ex.sale_id||''),receipt_number:String(ex.receipt_number||''),at:String(ex.at||ex.created_at||now()),actor:String(ex.actor||''),out:ex.out||{},in:ex.in||{},difference:Number(ex.difference||0),cash_action:String(ex.cash_action||'none'),amount:Math.abs(Number(ex.difference||0)),sale_date:String(ex.sale_date||ex.business_date||''),method:String(ex.method||'cash')});added.exchanges++; }
    return s;
  });
  return {...(await snap(await read())),merged:added};
 },
 saleEdits:async(saleId)=>{const s=await read();return (s.edits||[]).filter(e=>String(e.sale_id||'')===String(saleId)).slice(0,20);},
 invoices:async({from,to,query,limit}:any={})=>{const s:any=await read();const q=String(query||'').trim().toLowerCase();const rows=((s.sales||[]) as any[]).filter(x=>{const t=new Date(x.created_at).getTime();if(from&&t<new Date(from).getTime())return false;if(to&&t>=new Date(to).getTime())return false;if(q&&![x.receipt_number,x.customer_name,x.customer_phone].some((v:any)=>String(v||'').toLowerCase().includes(q)))return false;return true;});return copy(rows.slice(0,Math.min(1000,Number(limit)||300)));},

 savePurchase:(p:any)=>update((s:any)=>{const items=Array.isArray(p?.items)?p.items:[];if(!items.length)throw Error('ضيف صنف واحد على الأقل للفاتورة');const supplier=String(p.supplier||'').trim();if(!supplier)throw Error('اكتب اسم المورد');const purchase_id=String(p.purchase_id||crypto.randomUUID());s.purchases=s.purchases||[];s.costs=s.costs||{};let total=0;for(const it of items){const qty=Math.max(1,Math.trunc(Number(it.quantity)||0));const cost=Math.max(0,Number(it.cost)||0);const k=String(it.product_id)+':'+String(it.variant_id);if(!s.stock[k])throw Error('الصنف غير موجود: '+String(it.product_title||''));s.stock[k].quantity+=qty;total+=qty*cost;s.costs[k]=cost;const evId=crypto.randomUUID();s.queue.push({event_id:evId,event_type:'restock',payload:{event_id:evId,product_id:String(it.product_id),variant_id:String(it.variant_id),quantity_delta:qty,note:'فاتورة شراء'+(p.invoice_no?' '+p.invoice_no:'')},created_at:now(),synced:false});}s.purchases.unshift({purchase_id,supplier,invoice_no:String(p.invoice_no||''),total:Math.round(total*100)/100,paid:Math.max(0,Number(p.paid)||0),note:String(p.note||'').slice(0,300),created_at:now(),items:copy(items)});s.queue.push({event_id:purchase_id,event_type:'purchase',payload:{event_id:purchase_id,purchase_id,supplier,invoice_no:String(p.invoice_no||''),paid_from:Number(p.paid)>=Math.round(total*100)/100?'cash':'credit',note:String(p.note||'').slice(0,300),items:items.map((it:any)=>({product_id:String(it.product_id),variant_id:String(it.variant_id),product_title:String(it.product_title||''),variant_label:String(it.variant_label||''),quantity:Math.max(1,Math.trunc(Number(it.quantity)||0)),unit_cost:Math.max(0,Number(it.cost)||0)}))},created_at:now(),synced:false});return s;}),
 purchases:async(o:any)=>{const s:any=await read();return copy((s.purchases||[]).slice(0,Math.min(300,Number(o?.limit)||60)));},
 pinInfo:async()=>{const s:any=await read();return {hasPin:!!s.pinHash};},
 setPin:async(pin)=>{if(!/^\d{4,6}$/.test(String(pin||'')))throw Error('الباسورد لازم يكون من 4 لـ 6 أرقام');const salt=crypto.getRandomValues(new Uint8Array(16));const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(String(pin)),'PBKDF2',false,['deriveBits']);const bits=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt,iterations:150000,hash:'SHA-256'},key,256));await update(s=>{s.pinSalt=Array.from(salt);s.pinHash=Array.from(bits);return s;});return {ok:true,hasPin:true};},
 verifyPin:async(pin)=>{const s:any=await read();if(!s.pinHash)return true;const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(String(pin||'')),'PBKDF2',false,['deriveBits']);const bits=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt:new Uint8Array(s.pinSalt),iterations:150000,hash:'SHA-256'},key,256));return bits.every((v,i)=>v===s.pinHash[i]);},
 clearPin:async()=>{await update(s=>{s.pinSalt=null;s.pinHash=null;return s;});return {ok:true,hasPin:false};},
 queueInvoiceEdit:(p:any)=>update((s:any)=>{
   const sale=(s.sales||[]).find((x:any)=>String(x.sale_id)===String(p?.sale_id));
   if(!sale)return s;
   const items=(sale.items||[]).map((it:any)=>({product_id:it.product_id,variant_id:it.variant_id,product_title:it.product_title||'',variant_label:it.variant_label||'',quantity:Number(it.quantity),unit_price:Number(it.unit_price),line_total:Number(it.line_total),item_discount:Number(it.item_discount||0)}));
   const payload:any={sale_id:String(sale.sale_id),items,subtotal:Number(sale.subtotal||0),discount:Number(sale.discount||0),total:Number(sale.total||0),customer_name:String(sale.customer_name||''),customer_phone:String(sale.customer_phone||'')};
   const existing=(s.queue||[]).find((x:any)=>x.event_type==='invoice_edit'&&!x.synced&&String(x.payload&&x.payload.sale_id)===String(sale.sale_id));
   if(existing){existing.payload={event_id:existing.event_id,...payload};existing.created_at=now();return s;}
   const eventId=crypto.randomUUID();
   s.queue=[...(s.queue||[]),{event_id:eventId,event_type:'invoice_edit',payload:{event_id:eventId,...payload},created_at:now(),synced:false}];
   return s;
 }),
 saveClosing:(p:any)=>update((s:any)=>{const day=String(p.day||'').slice(0,10);const row:any={closing_id:crypto.randomUUID(),day,expected_cash:Number(p.expected_cash||0),counted_cash:Number(p.counted_cash||0),sales_total:Number(p.sales_total||0),returns_total:Number(p.returns_total||0),expenses_total:Number(p.expenses_total||0),net:Number(p.net||0),opening_cash:Number(p.opening_cash||0),cash_refunds:Number(p.cash_refunds||0),drawer_expenses:Number(p.drawer_expenses||0),basis:String(p.basis||'drawer'),note:String(p.note||'').slice(0,300),actor:String(p.actor||'').slice(0,120),created_at:now()};row.difference=Math.round((row.counted_cash-row.expected_cash)*100)/100;s.closings=[row,...(s.closings||[])].slice(0,500);s.queue.push({event_id:row.closing_id,event_type:'closing',payload:{event_id:row.closing_id,closing_id:row.closing_id,business_date:day,orders_count:Number(p.orders_count||0)||((s.sales||[]).filter((x:any)=>String(x.created_at||'').slice(0,10)===day).length),total_sales:row.sales_total,total_returns:row.returns_total,total_expenses:row.expenses_total,net_total:row.net,cash_total:row.counted_cash,instapay_total:0,wallet_total:0,note:row.note},created_at:now(),synced:false});return s;}),
 closings:async(p:any={})=>{const s:any=await read();return copy((s.closings||[]).slice(0,Math.min(200,Number(p?.limit)||60)));}, updateSaleCustomer:(p)=>update(s=>{const x=s.sales.find(v=>v.sale_id===p.sale_id);if(x){x.customer_name=String(p.customer_name||'').trim();x.customer_phone=String(p.customer_phone||'').trim();}return s;}),
 updateExpense:(p)=>update(s=>{const x=s.expenses.find(v=>v.expense_id===p.expense_id);if(x){x.title=String(p.title||'مصروف');x.category=String(p.category||'عام');x.note=String(p.note||'');if(p.amount!=null)x.amount=Number(p.amount);const evId=crypto.randomUUID();s.queue.push({event_id:evId,event_type:'expense_edit',payload:{event_id:evId,expense_id:String(p.expense_id),title:String(x.title),amount:Number(x.amount||0),category:String(x.category),note:String(x.note||''),paid_from:String(x.paid_from||'cash')},created_at:now(),synced:false});}return s;}),
 addExpense:(p)=>update(s=>{const e={...copy(p),paid_from:String(p.paid_from||'drawer'),created_at:now()};s.expenses.unshift(e);s.queue.push({event_id:p.event_id,event_type:'expense',payload:copy(p),created_at:now(),synced:false});return s;}),
 // تسديدات الآجل: محلية فقط على الجهاز — لا تدخل قائمة المزامنة حتى لا توقفها (الخادم لا يدعم نوع حركة جديد)
 addCustomerPayment:(p)=>update(s=>{const sale=s.sales.find(x=>x.sale_id===p.sale_id);if(!sale)throw Error('الفاتورة غير موجودة على هذا الجهاز');const paid=s.payments.filter(x=>x.sale_id===p.sale_id).reduce((n,x)=>n+Number(x.amount||0),0);const outstanding=Number(sale.total||0)-paid;if(Number(p.amount)<=0||Number(p.amount)>outstanding)throw Error('مبلغ التسديد غير صحيح — المتبقي: '+outstanding);s.payments.unshift({payment_id:p.payment_id,sale_id:p.sale_id,amount:Number(p.amount),note:String(p.note||''),method:String(p.method||'cash'),created_at:now()});s.queue.push({event_id:p.payment_id,event_type:'customer_payment',payload:{event_id:p.payment_id,payment_id:p.payment_id,sale_id:p.sale_id,customer_name:String(sale.customer_name||''),customer_phone:String(sale.customer_phone||''),amount:Number(p.amount),method:String(p.method||'cash'),note:String(p.note||'')},created_at:now(),synced:false});return s;}),
 exportData:async()=>copy(await read()),
 restoreBackup:async(raw)=>{
   if(!raw||typeof raw!=='object')throw Error('الملف ده مش نسخة احتياطية صحيحة');
   if(!Number.isFinite(Number(raw.schema_version)))throw Error('الملف ده قديم ومفيهوش رقم إصدار، وممكن يكون ناقص. اعمل نسخة احتياطية جديدة من النسخة الحالية.');
   if(!Array.isArray(raw.products)||!Array.isArray(raw.sales))throw Error('النسخة ناقصة بيانات أساسية (منتجات أو فواتير)');
   const cur=await read();
   const notSynced=(cur.queue||[]).filter(e=>!e.synced).length;
   if(notSynced>0)throw Error('فيه '+notSynced+' حركة لسه ما اترفعتش للسيرفر. اعمل مزامنة الأول وبعدين استرجع.');
   const counts={products:(raw.products||[]).length,sales:(raw.sales||[]).length,returns:(raw.returns||[]).length,expenses:(raw.expenses||[]).length,purchases:(raw.purchases||[]).length,closings:(raw.closings||[]).length};
   const out=await update(s=>{
     s.products=copy(raw.products||[]);
     s.stock=copy(raw.stock||{});
     s.costs=copy(raw.costs||{});
     s.sales=copy(raw.sales||[]);
     s.returns=copy(raw.returns||[]);
     s.exchanges=copy(raw.exchanges||[]);
     s.expenses=copy(raw.expenses||[]);
     s.movements=copy(raw.movements||[]);
     s.payments=copy(raw.payments||[]);
     s.edits=copy(raw.edits||[]);
     s.purchases=copy(raw.purchases||[]);
     s.closings=copy(raw.closings||[]);
     return s;
   });
   return {restored:counts,snapshot:out};
 },
 resetData:async(scope={})=>{
   const sc={sales:scope.sales!==false,returns:scope.returns!==false,expenses:scope.expenses!==false,closings:scope.closings!==false,products:!!scope.products,purchases:!!scope.purchases};
   const types=[];
   if(sc.sales)types.push('sale','invoice_edit');
   if(sc.returns)types.push('return');
   if(sc.expenses)types.push('expense');
   if(sc.products)types.push('product_upsert','restock','adjustment');
   const now=await read();
   const notSynced=(now.queue||[]).filter(e=>!e.synced&&types.includes(e.event_type)).length;
   if(notSynced>0)return {blocked:true,pending:notSynced,message:'فيه '+notSynced+' حركة من اللي هتتمسح لسه ما اترفعتش للسيرفر. اعمل مزامنة الأول وبعدين صفّر — عشان ما تضيعش.'};
   let cleared=[];
   const out=await update(s=>{
     cleared=[];
     if(sc.sales){cleared.push({label:'فواتير المبيعات',count:(s.sales||[]).length});cleared.push({label:'دفعات العملاء',count:(s.payments||[]).length});s.sales=[];s.payments=[];s.edits=[];s.exchanges=[];s.queue=(s.queue||[]).filter(e=>e.event_type!=='sale'&&e.event_type!=='invoice_edit');}
     if(sc.returns){cleared.push({label:'المرتجعات',count:(s.returns||[]).length});s.returns=[];s.queue=(s.queue||[]).filter(e=>e.event_type!=='return');}
     if(sc.expenses){cleared.push({label:'المصروفات',count:(s.expenses||[]).length});s.expenses=[];s.queue=(s.queue||[]).filter(e=>e.event_type!=='expense');}
     if(sc.closings){cleared.push({label:'تقفيل اليوم والشهر',count:(s.closings||[]).length});s.closings=[];}
     if(sc.purchases){cleared.push({label:'فواتير الشراء',count:(s.purchases||[]).length});s.purchases=[];s.costs={};}
     if(sc.products){cleared.push({label:'المنتجات والمقاسات',count:(s.products||[]).length});s.products=[];s.stock={};s.movements=[];s.queue=(s.queue||[]).filter(e=>!['product_upsert','restock','adjustment'].includes(e.event_type));}
     return s;
   });
   return {path:'',cleared,scope:sc,snapshot:out};
 }
};
export {browserDesktop};
