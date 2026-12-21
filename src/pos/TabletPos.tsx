import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createWebSupabaseClient } from './webSupabase';
import { browserDesktop } from './browserDesktop';
import { ShoppingCart, Package, RefreshCw, LogOut, Plus, Minus, Search, Printer, AlertCircle, CheckCircle2, Boxes, Wifi, WifiOff, CloudUpload, Tag, Users, BarChart3, Settings, Share2, Download, Banknote, Trash2 } from 'lucide-react';
import './pos.css';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'https://fkywyxiazbcbzqhlaqfm.supabase.co';
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_bT_Y-bbtOCWzffKi7rQgKg_qKaq4Dn6';
const supabase = createWebSupabaseClient(SUPABASE_URL, SUPABASE_KEY);
const money = n => new Intl.NumberFormat('ar-EG',{maximumFractionDigits:2}).format(Number(n||0))+' ج.م';
const id = () => crypto.randomUUID();
const desktop = window.remontadaDesktop || browserDesktop;
const variantLabel = v => [v.size,v.colorName].filter(Boolean).join(' / ') || 'بدون مقاس';
const lineDiscOf=(price:number,qty:number,dv:any)=>{const t=String(dv??'').trim();if(!t)return 0;const n=parseFloat(t.replace('%','').replace(',','.'));if(!(n>0))return 0;const gross=price*qty;return Math.min(gross,t.endsWith('%')?Math.round(gross*Math.min(n,100))/100:n);};
/* صافي المبيعات لكل تصنيف = (سعر×كمية − خصم الصنف − نصيب الصنف من خصم الفاتورة) − المرتجعات؛ فمجموع التصنيفات = صافي الفواتير − المرتجعات */
function netBreakdown(salesArr:any[],returnsArr:any[],keyOf:(productId:any)=>string){
  const m:any={};
  for(const sx of salesArr){
    const its=sx.items||[];const nets=its.map((i:any)=>Math.max(0,Number(i.quantity||0)*Number(i.unit_price||0)-Number(i.item_discount||0)));
    const base=nets.reduce((n:number,x:number)=>n+x,0);const disc=Math.min(base,Number(sx.discount||0));
    its.forEach((i:any,ix:number)=>{const k=keyOf(i.product_id);const share=base>0?disc*nets[ix]/base:0;m[k]=(m[k]||0)+nets[ix]-share;});
  }
  for(const r of returnsArr){const k=keyOf(r.product_id);m[k]=(m[k]||0)-Number(r.refund_amount||0);}
  const rows=Object.entries(m).map(([k,v]:any)=>[k,Math.round(v*100)/100]).sort((a:any,b:any)=>b[1]-a[1]);
  return {rows,total:Math.round(rows.reduce((n:number,x:any)=>n+x[1],0)*100)/100};
}

/* فرق الاستبدال بيتحسب في يوم ما الفلوس اتحركت فعلاً: بنضيفه في يوم الاستبدال، وبنشيله من يوم الفاتورة الأصلية
   (لأن تعديل الفاتورة بغيّر إجماليها) — كده مفيش احتساب مزدوج ومفيش تعديل على تقفيلة يوم قديم. */
function exchangeAdjust(exchangesArr:any[],salesArr:any[],inPeriod:(iso:any)=>boolean){
  const byId=new Map((salesArr||[]).map((x:any)=>[String(x.sale_id),x]));
  let total=0;const byMethod:any={};let count=0;
  for(const e of exchangesArr||[]){
    const d=Number(e?.difference||0);if(!d)continue;
    const sale:any=byId.get(String(e.sale_id));
    const saleDay=sale?.created_at||e.sale_date||'';
    const cashDay=e.at||'';
    if(inPeriod(cashDay)&&!inPeriod(saleDay)){
      total+=d;const m=String(e.method||'cash');byMethod[m]=(byMethod[m]||0)+d;count++;
    }else if(inPeriod(saleDay)&&!inPeriod(cashDay)){
      total-=d;const m=String(sale?.payment_method||'cash');byMethod[m]=(byMethod[m]||0)-d;
    }
  }
  return {total:Math.round(total*100)/100,byMethod,count};
}

// سجل تعديلات الفاتورة: قبل/بعد وإيه اللي اتغير وفرق المبلغ
function saleEditTimeline(editsArr:any[],sale:any){
  const rows=(editsArr||[]).filter((e:any)=>String(e?.sale_id||'')===String(sale?.sale_id)).slice().sort((a:any,b:any)=>new Date(a.at).getTime()-new Date(b.at).getTime());
  let prev=Number(sale?.total_at_sale!=null?sale.total_at_sale:(sale?.total||0));
  return rows.map((e:any)=>{
    const before=Number.isFinite(Number(e.before_total))?Number(e.before_total):prev;
    const after=Number.isFinite(Number(e.after_total))?Number(e.after_total):null;
    if(after!==null)prev=after;
    return {...e,before,after,diff:after===null?null:Math.round((after-before)*100)/100};
  });
}

const LTR=(c:any)=>'\u2066'+String(c??'')+'\u2069';
const variantCode = (p,v) => v.variantCode || v.sku || (p.modelCode ? String(p.modelCode)+(v.size?'-'+v.size:'') : String(v.id));
const productImageUrl = p => { const image=p?.images?.[0]; return typeof image==='string'?image:(image?.url||''); };

// أقسام المتجر نفسها المعروضة في الموقع — لتجميع المنتجات في الكاشير
const DEFAULT_CATS=[
  {id:'tshirts',name:'تيشيرت'},{id:'hoodies',name:'هودي'},{id:'tracksuits',name:'ترنج / طقم رياضي'},{id:'pants-shorts',name:'بنطلون / شورت'},
  {id:'football-kits',name:'طقم كرة'},{id:'shoes',name:'حذاء'},{id:'socks',name:'شرابات'},{id:'caps',name:'كاب'},{id:'bags',name:'شنطة'},
  {id:'equipment',name:'أدوات رياضية'},{id:'accessories',name:'إكسسوارات'},{id:'other',name:'أخرى'}];
const DEFAULT_SECS=[{id:'men',name:'رجالي'},{id:'women',name:'حريمي'},{id:'kids',name:'أطفال'},{id:'unisex',name:'يونيسكس'}];
function loadTaxo(){try{const t=JSON.parse(localStorage.getItem('remontada-pos-taxo')||'null');if(t&&Array.isArray(t.cats)&&Array.isArray(t.secs))return t;}catch{}return {cats:DEFAULT_CATS,secs:DEFAULT_SECS};}
let TAXO:any=loadTaxo();
// القوائم الظاهرة (من غير المخفي) — والمخفي بيفضل اسمه معروف للمنتجات القديمة
const buildCats=()=>[{id:'all',name:'كل الأنواع'},...TAXO.cats.filter((c:any)=>!c.hidden)];
const buildSecs=()=>[{id:'all',name:'كل الأقسام'},...TAXO.secs.filter((c:any)=>!c.hidden)];
let POS_CATEGORIES:any[]=buildCats();
let POS_SECTIONS:any[]=buildSecs();
function setTaxo(t:any){TAXO=t;try{localStorage.setItem('remontada-pos-taxo',JSON.stringify(t));}catch{}POS_CATEGORIES=buildCats();POS_SECTIONS=buildSecs();}
const BASE_COLORS=[['أسود','#111111'],['أبيض','#ffffff'],['رمادي','#808080'],['رمادي فاتح','#c8c8c8'],['رمادي غامق','#3d3d3d'],['كحلي','#0b1f4b'],['أزرق','#1565c0'],['أزرق سماوي','#4fc3f7'],['أزرق ملكي','#1a3fd0'],['تركواز','#1abc9c'],['أخضر','#2e7d32'],['أخضر فاتح','#8bc34a'],['زيتي','#556b2f'],['أصفر','#fdd835'],['برتقالي','#fb8c00'],['أحمر','#d32f2f'],['نبيتي','#6d1230'],['وردي','#ec7aa8'],['فوشيا','#d81b8c'],['بنفسجي','#7b3fb3'],['بني','#6d4c41'],['بيج','#d9c3a0'],['كريمي','#f3ead3'],['ذهبي','#c9a227'],['فضي','#b8bcc4']];
const sectionName=g=>TAXO.secs.find((s:any)=>s.id===g)?.name||'غير محدد';
const categoryName=cid=>TAXO.cats.find((c:any)=>c.id===cid)?.name||'أخرى';
const PAYMENT_LABELS={cash:'نقدي',card:'بطاقة',wallet:'محفظة',other:'أخرى'};
const RET_METHOD_LABELS={cash:'كاش من الدرج',other:'تحويل أو بطاقة'};
const effectiveUnitPriceOf=it=>Math.max(0,Number(it?.unit_price||0)-Number(it?.item_discount||0)/Math.max(1,Number(it?.quantity||1)));
const EVENT_LABELS={sale:'بيع',restock:'توريد',adjustment:'تسوية جرد',return:'مرتجع',expense:'مصروف',expense_edit:'تعديل مصروف',product_upsert:'حفظ منتج',customer_payment:'دفعة عميل',closing:'تقفيلة',purchase:'فاتورة شراء',invoice_edit:'تعديل فاتورة'};
const LS={modelCodes:'remontada-pos-model-codes',coupons:'remontada-pos-coupons',thresholds:'remontada-pos-thresholds',lastSync:'remontada-pos-last-sync',printer:'remontada-pos-printer',paper:'remontada-pos-paper',lowDefault:'remontada-pos-low-default',hydrateCursor:'remontada-pos-hydrate-cursor'};
const LS_OFFLINE_NOTICE='remontada.pos.offlinenotice.off';
const lsGet=(k,f)=>{try{const v=localStorage.getItem(k);return v==null?f:JSON.parse(v);}catch{return f;}};
const lsSet=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));}catch{}};
const isNative=()=>typeof window!=='undefined'&&!!window.Capacitor?.isNativePlatform?.();
const hasDesktopPrint=()=>typeof window!=='undefined'&&!!window.remontadaDesktop?.printReceipt;
const ymd=d=>{const p=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate());};
const todayStr=()=>ymd(new Date());
const dateStr=(off=0)=>{const d=new Date();d.setDate(d.getDate()+Number(off||0));return ymd(d);};
const sameDay=(iso,day)=>{if(!iso)return false;const d=new Date(iso),t=new Date(day);return d.getFullYear()===t.getFullYear()&&d.getMonth()===t.getMonth()&&d.getDate()===t.getDate();};
const calcDiscount=(c,sub)=>!c?0:(c.discountType==='percentage'?Math.round(sub*Number(c.discountValue||0)/100):Math.min(sub,Number(c.discountValue||0)));

// صيغ HEIC/HEIF (صور الآيفون وبعض الموبايلات) — المتصفح على ويندوز مش بيفتحها، فبنحوّلها JPG
function isHeicFile(file:any){
  const type=String(file?.type||'').toLowerCase();
  const name=String(file?.name||'').toLowerCase();
  return type==='image/heic'||type==='image/heif'||type==='image/heic-sequence'||type==='image/heif-sequence'||/\.(heic|heif)$/.test(name);
}
let heicDecoderPromise:any=null;
function loadHeicDecoder():Promise<any>{
  if((window as any).heic2any) return Promise.resolve((window as any).heic2any);
  if(heicDecoderPromise) return heicDecoderPromise;
  heicDecoderPromise=new Promise((resolve,reject)=>{
    const s=document.createElement('script');
    s.src=new URL('vendor/heic2any.min.js',document.baseURI).href;s.async=true;
    s.onload=()=>{(window as any).heic2any?resolve((window as any).heic2any):reject(new Error('decoder'));};
    s.onerror=()=>reject(new Error('decoder'));
    document.head.appendChild(s);
  });
  return heicDecoderPromise;
}
async function convertHeicToJpeg(file:any){
  try{
    const heic2any=await loadHeicDecoder();
    const out=await heic2any({blob:file,toType:'image/jpeg',quality:0.85});
    const blob=Array.isArray(out)?out[0]:out;
    return new File([blob],String(file?.name||'image').replace(/\.[^.]+$/,'')+'.jpg',{type:'image/jpeg'});
  }catch{
    throw new Error('صورة HEIC مش مدعومة على الجهاز ده. حوّلها JPG (أو من إعدادات الكاميرا اختار JPG) أو ارفعها من الموبايل.');
  }
}
// أي صيغة تانية المتصفح بيعرف يفتحها (gif/bmp/avif…) بتتحول JPG قبل الرفع
async function toJpegFile(file:any,maxSide=1600,quality=0.85){
  const bmp=await createImageBitmap(file);
  const scale=Math.min(1,maxSide/Math.max(bmp.width||1,bmp.height||1));
  const w=Math.max(1,Math.round(bmp.width*scale)),h=Math.max(1,Math.round(bmp.height*scale));
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,w,h);ctx.drawImage(bmp,0,0,w,h);
  const blob=await new Promise<any>(res=>canvas.toBlob(res,'image/jpeg',quality));
  if(!blob) throw new Error('تعذر تجهيز الصورة، جرّب صورة تانية.');
  return new File([blob],String(file?.name||'image').replace(/\.[^.]+$/,'')+'.jpg',{type:'image/jpeg'});
}
const STORAGE_IMAGE_TYPES=['image/jpeg','image/png','image/webp'];

async function uploadProductImage(file, productId, session) {
  if(!file) return null;
  if(!navigator.onLine) throw new Error('رفع صورة المنتج يحتاج اتصالًا بالإنترنت.');
  // 1) نوع الصورة: بنرفع JPG/PNG/WebP بس — الباقي بيتحول قبل الرفع
  let upload:any=file;
  const type=String(file.type||'').toLowerCase();
  if(!STORAGE_IMAGE_TYPES.includes(type)){
    if(isHeicFile(file)) upload=await convertHeicToJpeg(file);
    else {
      try{ upload=await toJpegFile(file); }
      catch{ throw new Error('صيغة الصورة مش مدعومة. حوّلها JPG أو PNG وحاول تاني.'); }
    }
  }
  if(!String(upload.type||'').startsWith('image/')) throw new Error('اختر ملف صورة صالحًا (JPG أو PNG أو WebP).');
  if(upload.size>5*1024*1024) throw new Error('الصورة أكبر من ٥ ميجابايت حتى بعد الضغط. اختار صورة أصغر.');
  // 2) الجلسة: بنجدد التوكن قبل الرفع عشان الصور ما تترفضش لو الجلسة قديمة
  let token=String(session?.access_token||'');
  try{ const {data}=await supabase.auth.getSession(); token=String(data?.session?.access_token||token); }catch{}
  if(!token) throw new Error('سجّل دخول الإدارة على الكاشير الأول (زر «تسجيل الدخول للمزامنة»)، وبعدها ارفع الصور.');
  const ext=(upload.name?.split('.').pop()||'jpg').toLowerCase().replace(/[^a-z0-9]/g,'')||'jpg';
  const path=String(productId)+'/'+crypto.randomUUID()+'.'+ext;
  const r=await fetch(`${SUPABASE_URL}/storage/v1/object/product-images/${path}`,{method:'POST',headers:{apikey:SUPABASE_KEY,Authorization:'Bearer '+token,'Content-Type':upload.type,'x-upsert':'false'},body:upload});
  if(!r.ok){
    let code='',msg='';
    try{const j=await r.json();code=String(j?.code||j?.error||'');msg=String(j?.message||'');}catch{}
    const both=(code+' '+msg).toLowerCase();
    if(both.includes('mimetype')||both.includes('mime type')) throw new Error('صيغة الصورة مش مدعومة على المخزن. حوّلها JPG أو PNG وحاول تاني.');
    if(both.includes('security')||both.includes('accessdenied')||both.includes('unauthorized')||both.includes('jwt')) throw new Error('محتاج تسجيل دخول الإدارة على الكاشير عشان الصور ترفع. سجّل دخول وبعدها احفظ المنتج تاني.');
    if(r.status===413||both.includes('too large')||both.includes('payload')) throw new Error('حجم الصورة أكبر من المسموح (٥ ميجابايت).');
    throw new Error('تعذر رفع الصورة ('+r.status+')'+(msg?' — '+msg:'')+'.');
  }
  return `${SUPABASE_URL}/storage/v1/object/public/product-images/${path}`;
}
// أرقام عربية/فارسية تتحول لأرقام إنجليزية — الكيبورد العربي بيكتب ٤٥٠ بدل 450
const arDigits=(v:any)=>String(v??'').replace(/[\u0660-\u0669]/g,d=>String('\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669'.indexOf(d))).replace(/[\u06F0-\u06F9]/g,d=>String('\u06F0\u06F1\u06F2\u06F3\u06F4\u06F5\u06F6\u06F7\u06F8\u06F9'.indexOf(d))).replace(/[\u060C,]/g,'.');
const num=(v:any)=>{const n=Number(arDigits(v).trim());return Number.isFinite(n)?n:0;};
// ضغط الصورة قبل الرفع — المتجر يفضل سريع مهما كان عدد الصور
async function compressImage(file,maxSide=1280,quality=0.8){
  if(!file||(!String(file.type||'').startsWith('image/')&&!isHeicFile(file))) throw new Error('اختر ملف صورة صالحًا.');
  let source:any=file;
  try{
    let bmp;
    try{ bmp=await createImageBitmap(source); }
    catch(err){ if(isHeicFile(source)){ source=await convertHeicToJpeg(source); bmp=await createImageBitmap(source); } else throw err; }
    const scale=Math.min(1,maxSide/Math.max(bmp.width||1,bmp.height||1));
    const w=Math.max(1,Math.round(bmp.width*scale)),h=Math.max(1,Math.round(bmp.height*scale));
    const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,w,h);ctx.drawImage(bmp,0,0,w,h);
    const blob=await new Promise<any>(res=>canvas.toBlob(res,'image/jpeg',quality));
    if(!blob) return source;
    const name=String(source.name||'image').replace(/\.[^.]+$/,'')+'.jpg';
    return new File([blob],name,{type:'image/jpeg'});
  }catch(e:any){
    // لو دي HEIC وفشل تحويلها، لازم نوقف ونقول السبب — مش نرفع الملف زي ما هو
    if(isHeicFile(file)) throw (e instanceof Error ? e : new Error('تعذر تجهيز صورة HEIC. حوّلها JPG وحاول تاني.'));
    return source;
  }
}

// نص الفاتورة للطابعات الحرارية عبر مشاركة Android (RawBT وغيرها)
function receiptText(r){
  const isRet=r.kind==='return';
  const lines=['REMONTADA SPORTSWEAR',r.title||'فاتورة بيع المحل','--------------------------------',
    (isRet?'رقم المرتجع: ':'رقم الفاتورة: ')+r.receiptNumber,'التاريخ: '+r.date];
  if(isRet&&r.saleNumber) lines.push('الفاتورة الأصلية: '+r.saleNumber);
  if(r.customerName) lines.push('العميل: '+r.customerName+(r.customerPhone?' — '+r.customerPhone:''));
  lines.push('--------------------------------');
  for(const it of r.items){lines.push(it.title,it.label+' · '+LTR(it.code),'   '+it.qty+' × '+money(it.price)+' = '+money(it.qty*it.price)); if(it.disc>0) lines.push('   خصم الصنف: -'+money(it.disc)+' ← '+money(it.qty*it.price-it.disc));}
  lines.push('--------------------------------');
  const idt=r.items.reduce((n:number,it:any)=>n+(it.disc||0),0);if(idt>0)lines.push('خصم الأصناف: -'+money(idt));
  if(r.discount>0){lines.push('الإجمالي قبل الخصم: '+money(r.subtotal),'خصم'+(r.couponCode?' ('+r.couponCode+')':'')+': -'+money(r.discount));}
  if(isRet){
    lines.push('المبلغ المرتجع: '+money(r.total),'طريقة رد الفلوس: '+(RET_METHOD_LABELS[r.returnMethod]||r.returnMethod||'كاش من الدرج'));
    if(r.reason) lines.push('السبب: '+r.reason);
  } else {
    lines.push('الإجمالي: '+money(r.total),'طريقة الدفع: '+(PAYMENT_LABELS[r.paymentMethod]||r.paymentMethod||'نقدي'));
  }
  if(Array.isArray(r.exchanges)&&r.exchanges.length){
    lines.push('--------------------------------','الاستبدال في الفاتورة');
    for(const ex of r.exchanges){
      lines.push('رجع: '+((ex.out&&ex.out.product_title)||'')+' '+((ex.out&&ex.out.variant_label)||'')+' × '+Number((ex.out&&ex.out.quantity)||0));
      lines.push('خد: '+((ex.in&&ex.in.product_title)||'')+' '+((ex.in&&ex.in.variant_label)||'')+' × '+Number((ex.in&&ex.in.quantity)||0));
      const df=Number(ex.difference||0);
      lines.push(df>0?'دفع العميل فرق: '+money(df):(df<0?'اترد للعميل فرق: '+money(-df):'مفيش فرق مبلغ'));
    }
  }
  if(Array.isArray(r.edits)&&r.edits.length){
    lines.push('--------------------------------','الفاتورة اتعدلت');
    for(const e of r.edits.slice(-6)){lines.push(String(e.detail||''));if(e.after!==null&&e.after!==undefined)lines.push('  قبل: '+money(e.before)+' ← بعد: '+money(e.after)+' — '+(e.diff>0?'فرق +'+money(e.diff):(e.diff<0?'فرق -'+money(-e.diff):'بدون فرق')));}
  }
  lines.push('','شكراً لزيارتكم');
  return lines.join('\n');
}

// صفحة الفاتورة للطباعة الحرارية الصامتة على Windows
function receiptHtml(r,paperWidthMm){
  const rows=r.items.map(it=>'<div class="item"><b>'+it.title+'</b><div class="sub">'+it.label+' · '+LTR(it.code)+'</div><div class="line"><span>'+it.qty+' × '+money(it.price)+'</span><b>'+money(it.qty*it.price)+'</b></div>'+(it.disc>0?'<div class="line"><span>خصم الصنف</span><b>-'+money(it.disc)+' ← '+money(it.qty*it.price-it.disc)+'</b></div>':'')+'</div>').join('');
  return '<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><style>@page{margin:0}body{font-family:Arial,Tahoma,sans-serif;width:'+paperWidthMm+'mm;margin:0;padding:3mm 2mm;font-size:12px;color:#000}h1{font-size:15px;text-align:center;margin:0 0 2px}p.sub2{text-align:center;margin:0 0 6px;font-size:11px}.meta{font-size:11px;margin:2px 0}hr{border:0;border-top:1px dashed #000;margin:6px 0}.item{margin:4px 0}.sub{font-size:10px;color:#222}.line{display:flex;justify-content:space-between}.tot{font-size:14px;font-weight:900;text-align:center;margin:6px 0}.thanks{text-align:center;margin-top:8px}</style></head><body>'
    +'<h1>REMONTADA SPORTSWEAR</h1><p class="sub2">'+(r.title||'فاتورة بيع المحل')+'</p><hr/>'
    +'<div class="meta">'+(r.kind==='return'?'رقم المرتجع: ':'رقم الفاتورة: ')+r.receiptNumber+'</div><div class="meta">التاريخ: '+r.date+'</div>'
    +(r.kind==='return'&&r.saleNumber?'<div class="meta">الفاتورة الأصلية: '+r.saleNumber+'</div>':'')
    +(r.customerName?'<div class="meta">العميل: '+r.customerName+(r.customerPhone?' — '+r.customerPhone:'')+'</div>':'')
    +'<hr/>'+rows+'<hr/>'
    +(r.discount>0?'<div class="line"><span>الإجمالي قبل الخصم</span><span>'+money(r.subtotal)+'</span></div><div class="line"><span>خصم'+(r.couponCode?' ('+r.couponCode+')':'')+'</span><span>-'+money(r.discount)+'</span></div>':'')
    +'<div class="tot">'+(r.kind==='return'?'المبلغ المرتجع: ':(((Array.isArray(r.exchanges)&&r.exchanges.length)||(Array.isArray(r.edits)&&r.edits.length))?'إجمالي الفاتورة بعد التعديل: ':'الإجمالي: '))+money(r.total)+'</div>'
    +'<div class="meta">'+(r.kind==='return'?'طريقة رد الفلوس: '+(RET_METHOD_LABELS[r.returnMethod]||r.returnMethod||'كاش من الدرج'):'طريقة الدفع: '+(PAYMENT_LABELS[r.paymentMethod]||r.paymentMethod||'نقدي'))+'</div>'
    +((r.kind==='return'&&r.reason)?'<div class="meta">السبب: '+r.reason+'</div>':'')
    +((Array.isArray(r.exchanges)&&r.exchanges.length)?('<hr/><div class="meta" style="font-weight:700">الاستبدال في الفاتورة</div>'+r.exchanges.map(ex=>{const df=Number(ex.difference||0);return '<div class="item"><div class="sub">رجع: '+((ex.out&&ex.out.product_title)||'')+' '+((ex.out&&ex.out.variant_label)||'')+' × '+Number((ex.out&&ex.out.quantity)||0)+'</div><div class="sub">خد: '+((ex.in&&ex.in.product_title)||'')+' '+((ex.in&&ex.in.variant_label)||'')+' × '+Number((ex.in&&ex.in.quantity)||0)+'</div><div class="line"><span>الفرق</span><b>'+(df>0?'دفع العميل '+money(df):(df<0?'رد للعميل '+money(-df):'مفيش'))+'</b></div></div>';}).join('')):'')
    +((Array.isArray(r.edits)&&r.edits.length)?('<hr/><div class="meta" style="font-weight:700">الفاتورة اتعدلت</div>'+r.edits.slice(-6).map(e=>'<div class="item"><div class="sub">'+String(e.detail||'')+'</div>'+((e.after!==null&&e.after!==undefined)?'<div class="line"><span>قبل '+money(e.before)+' ← بعد '+money(e.after)+'</span><b>'+(e.diff>0?'+'+money(e.diff):(e.diff<0?'-'+money(-e.diff):'بدون فرق'))+'</b></div>':'')+'</div>').join('')):'')
    +'<p class="thanks">شكراً لزيارتكم</p></body></html>';
}

/* ===== باركود (Code128) + ملصقات + PDF الفاتورة + واتساب ===== */
const C128=["212222","222122","222221","121223","121322","131222","122213","122312","132212","221213","221312","231212","112232","122132","122231","113222","123122","123221","223211","221132","221231","213212","223112","312131","311222","321122","321221","312212","322112","322211","212123","212321","232121","111323","131123","131321","112313","132113","132311","211313","231113","231311","112133","112331","132131","113123","113321","133121","313121","211331","231131","213113","213311","213131","311123","311321","331121","312113","312311","332111","314111","221411","431111","111224","111422","121124","121421","141122","141221","112214","112412","122114","122411","142112","142211","241211","221114","413111","241112","134111","111242","121142","121241","114212","124112","124211","411212","421112","421211","212141","214121","412121","111143","111341","131141","114113","114311","411113","411311","113141","114131","311141","411131","211412","211214","211232","2331112"];
function code128Svg(text:string,h=50){
  const t=String(text||'').replace(/[^\x20-\x7e]/g,'');
  const codes=[104];let sum=104;
  for(let i=0;i<t.length;i++){const c=t.charCodeAt(i)-32;codes.push(c);sum+=c*(i+1);}
  codes.push(sum%103);codes.push(106);
  let x=10,bars='';
  for(const c of codes){const pat=C128[c];for(let i=0;i<pat.length;i++){const w=Number(pat[i]);if(i%2===0)bars+='<rect x="'+x+'" y="0" width="'+w+'" height="'+h+'"/>';x+=w;}}
  const W=x+10;
  return {svg:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+W+' '+h+'" preserveAspectRatio="none" width="100%" height="'+h+'" fill="#000">'+bars+'</svg>',W};
}
function labelHtml(title:string,sub:string,price:string,code:string,copies:number,wMm:number,hMm:number){
  const esc=(x:any)=>String(x||'').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}as any)[c]);
  const b=code128Svg(code,60);
  const one='<div class="lb"><div class="t">'+esc(title)+'</div><div class="s">'+esc(sub)+' — '+esc(price)+'</div><div class="bc">'+b.svg+'</div><div class="c">'+esc(code)+'</div></div>';
  return '<!doctype html><html dir="rtl"><head><meta charset="utf-8"><style>@page{margin:0;size:'+wMm+'mm '+hMm+'mm}body{margin:0;font-family:Arial,Tahoma,sans-serif}.lb{width:'+wMm+'mm;height:'+hMm+'mm;box-sizing:border-box;padding:1.5mm 2mm;text-align:center;page-break-after:always;overflow:hidden}.t{font-size:10px;font-weight:700;white-space:nowrap;overflow:hidden}.s{font-size:9px}.bc{margin:1px 0;height:'+(Math.max(8,hMm-14))+'mm}.bc svg{height:100%}.c{font-size:10px;letter-spacing:1px;font-family:monospace;direction:ltr;unicode-bidi:isolate}</style></head><body>'+Array(Math.max(1,Math.min(200,copies))).fill(one).join('')+'</body></html>';
}
function receiptCanvasJpeg(r:any){
  const W=576,pad=22,LH=34,rows:any[]=[];
  const add=(l:string,rr?:string,o:any={})=>rows.push({l,r:rr,...o});
  add('REMONTADA SPORTSWEAR','',{c:1,b:1,sz:30});add(r.title||'فاتورة بيع المحل','',{c:1});add('------------------------------','',{c:1});
  add((r.kind==='return'?'رقم المرتجع: ':'رقم الفاتورة: ')+r.receiptNumber);add('التاريخ: '+r.date);
  if(r.kind==='return'&&r.saleNumber)add('الفاتورة الأصلية: '+r.saleNumber);
  if(r.customerName)add('العميل: '+r.customerName+(r.customerPhone?' — '+r.customerPhone:''));
  add('------------------------------','',{c:1});
  for(const it of r.items){add(String(it.title||''),'',{b:1});add(String(it.label||''),'',{sz:20});add(it.qty+' × '+money(it.price),money(it.qty*it.price));if(it.disc>0)add('خصم الصنف: -'+money(it.disc),money(it.qty*it.price-it.disc),{b:1});}
  add('------------------------------','',{c:1});
  if(r.discount>0){add('الإجمالي قبل الخصم',money(r.subtotal));add('خصم'+(r.couponCode?' ('+r.couponCode+')':''),'-'+money(r.discount));}
  add((r.kind==='return'?'المبلغ المرتجع: ':((Array.isArray(r.exchanges)&&r.exchanges.length)||(Array.isArray(r.edits)&&r.edits.length))?'إجمالي الفاتورة بعد التعديل: ':'الإجمالي: ')+money(r.total),'',{c:1,b:1,sz:30});
  add((r.kind==='return'?'طريقة رد الفلوس: '+(RET_METHOD_LABELS[r.returnMethod]||r.returnMethod||'كاش من الدرج'):'طريقة الدفع: '+(PAYMENT_LABELS[r.paymentMethod]||r.paymentMethod||'نقدي')));
  if(r.kind==='return'&&r.reason)add('السبب: '+r.reason);
  if(Array.isArray(r.exchanges)&&r.exchanges.length){add('------------------------------','',{c:1});add('الاستبدال في الفاتورة','',{b:1});for(const ex of r.exchanges){const df=Number(ex.difference||0);add('رجع: '+((ex.out&&ex.out.product_title)||'')+' × '+Number((ex.out&&ex.out.quantity)||0));add('خد: '+((ex.in&&ex.in.product_title)||'')+' × '+Number((ex.in&&ex.in.quantity)||0));add(df>0?'تحصيل من العميل':(df<0?'رد للعميل':'مفيش فرق فلوس'),df!==0?money(Math.abs(df)):'—',{b:1});}}
  if(Array.isArray(r.edits)&&r.edits.length){add('------------------------------','',{c:1});add('الفاتورة اتعدلت','',{b:1});for(const e of r.edits.slice(-6)){add(String(e.detail||''));if(e.after!==null&&e.after!==undefined)add('قبل '+money(e.before)+' ← بعد '+money(e.after),(e.diff>0?'+'+money(e.diff):(e.diff<0?'-'+money(-e.diff):'بدون فرق')),{b:1});}}
  add('شكراً لزيارتكم','',{c:1});
  const H=rows.length*LH+pad*2;const cv=document.createElement('canvas');cv.width=W;cv.height=H;const g=cv.getContext('2d') as any;
  g.fillStyle='#fff';g.fillRect(0,0,W,H);g.fillStyle='#000';g.direction='rtl';g.textBaseline='middle';
  rows.forEach((row,i)=>{const y=pad+i*LH+LH/2;g.font=(row.b?'bold ':'')+(row.sz||24)+'px Cairo,Tahoma,Arial,sans-serif';
    if(row.c){g.textAlign='center';g.fillText(row.l,W/2,y);}else{g.textAlign='right';g.fillText(row.l,W-pad,y);if(row.r){g.textAlign='left';g.fillText(row.r,pad,y);}}});
  return {data:cv.toDataURL('image/jpeg',0.92),W,H};
}
function jpegToPdfBytes(dataUrl:string,W:number,H:number){
  const bin=atob(dataUrl.split(',')[1]);const jpg=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)jpg[i]=bin.charCodeAt(i);
  const pw=227;const ph=Math.round(H*pw/W);
  const enc=(x:string)=>new TextEncoder().encode(x);const parts:Uint8Array[]=[];const offs:number[]=[];let len=0;
  const push=(u:Uint8Array)=>{parts.push(u);len+=u.length;};
  push(enc('%PDF-1.4\n'));
  const obj=(n:number,body:string|Uint8Array[])=>{offs[n]=len;push(enc(n+' 0 obj\n'));if(typeof body==='string')push(enc(body));else body.forEach(push);push(enc('\nendobj\n'));};
  obj(1,'<< /Type /Catalog /Pages 2 0 R >>');obj(2,'<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+pw+' '+ph+'] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>');
  obj(4,[enc('<< /Type /XObject /Subtype /Image /Width '+W+' /Height '+H+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpg.length+' >>\nstream\n'),jpg,enc('\nendstream')]);
  const cs='q '+pw+' 0 0 '+ph+' 0 0 cm /Im0 Do Q';obj(5,'<< /Length '+cs.length+' >>\nstream\n'+cs+'\nendstream');
  const xr=len;let x='xref\n0 6\n0000000000 65535 f \n';for(let n=1;n<=5;n++)x+=String(offs[n]).padStart(10,'0')+' 00000 n \n';
  x+='trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xr+'\n%%EOF';push(enc(x));
  const out=new Uint8Array(len);let o=0;for(const u of parts){out.set(u,o);o+=u.length;}return out;
}
const waNumber=(raw:string)=>{let d=arDigits(raw).replace(/\D/g,'');if(d.startsWith('00'))d=d.slice(2);if(d.startsWith('0'))d='20'+d.slice(1);return d;};

/* ===== تحديث البرنامج: إشعار + زر «تحديث» (ويندوز: تنزيل وتثبيت — أندرويد: فتح رابط الـ APK) ===== */
const UPD_REPO='alialaakhader-pixel/REMONTADA-SPORTSWEAR';
const updCmp=(a:string,b:string)=>{const x=String(a).split('.').map(Number),y=String(b).split('.').map(Number);for(let i=0;i<Math.max(x.length,y.length);i++){const d=(x[i]||0)-(y[i]||0);if(d)return d;}return 0;};
const updValid=(v:any)=>/^\d+(\.\d+){1,3}$/.test(String(v||'').trim());
// البانر يظهر بس لو النسخة المنشورة أحدث رقميًا (مش نصيًا) من المثبتة، والاتنين أرقام صحيحة
const updIsNewer=(pub:any,cur:any)=>updValid(pub)&&updValid(cur)&&updCmp(String(pub).trim(),String(cur).trim())>0;
const updStore:{st:any;ver:string;subs:Set<()=>void>;dismissed:boolean;manual:boolean}={st:{state:'idle'},ver:'',subs:new Set(),dismissed:false,manual:false};
const updSet=(patch:any)=>{updStore.st={...updStore.st,...patch};updStore.subs.forEach(f=>f());};
const updWin=()=>typeof window!=='undefined'&&!!(window as any).remontadaDesktop?.onUpdateStatus;
async function updCheck(manual:boolean){
  updStore.manual=manual;if(manual)updStore.dismissed=false;
  const d:any=(window as any).remontadaDesktop;
  if(updWin()){
    updSet({state:'checking',message:'بنشوف لو فيه تحديث...'});
    try{const r=await d.checkForUpdates();if(r&&r.state==='unsupported')updSet({state:'current',message:'التحديث بالزرار شغال على نسخة ويندوز المثبتة بس.'});else if(r&&r.state==='error')updSet({state:'error',message:r.message});}catch(e:any){updSet({state:'error',message:String(e?.message||e)});}
    return;
  }
  if(isNative()){
    if(!navigator.onLine){updSet({state:'error',message:'مفيش إنترنت دلوقتي.'});return;}
    updSet({state:'checking',message:'بنشوف لو فيه تحديث...'});
    try{
      const r=await fetch('https://api.github.com/repos/'+UPD_REPO+'/releases?per_page=20',{headers:{Accept:'application/vnd.github+json'},cache:'no-store'});
      if(!r.ok)throw Error('مقدرناش نفحص التحديث دلوقتي');
      const rel:any[]=await r.json();
      const latest=rel.find(x=>!x.draft&&!x.prerelease&&String(x.tag_name||'').startsWith('pos-android-')&&(x.assets||[]).some((a:any)=>a.name==='REMONTADA-POS-Android.apk'));
      if(latest){const v=String(latest.tag_name).replace('pos-android-v','');
        if(updIsNewer(v,updStore.ver))updSet({state:'available',version:v,url:latest.assets.find((a:any)=>a.name==='REMONTADA-POS-Android.apk').browser_download_url,message:''});
        else updSet({state:'current',message:'إنت على آخر نسخة'+(updValid(updStore.ver)?' ('+updStore.ver+')':'')+'.'});}
      else updSet({state:'current',message:'مفيش تحديث جديد.'});
    }catch(e:any){updSet({state:'error',message:e?.message||'مقدرناش نفحص التحديث'});}
  }
}
let updInit=false;
function updBoot(){
  if(updInit||typeof window==='undefined')return;updInit=true;
  const d:any=(window as any).remontadaDesktop;
  if(updWin()){
    d.appVersion?.().then((v:string)=>{updStore.ver=v;updSet({});}).catch(()=>{});
    d.onUpdateStatus(async(s:any)=>{
      if(s&&(s.state==='available'||s.state==='downloaded')){
        if(!updValid(updStore.ver)){try{updStore.ver=await d.appVersion();}catch{}}
        if(!updIsNewer(s.version,updStore.ver)){updSet({state:'current',version:undefined,message:'إنت على آخر نسخة'+(updStore.ver?' ('+updStore.ver+')':'')+'.'});return;}
      }
      updSet(s);
    });
  }else if(isNative()){
    updStore.ver=document.querySelector('meta[name="app-version"]')?.getAttribute('content')||'';
  }
}
function useUpd(){const [,f]=React.useState(0);React.useEffect(()=>{updBoot();const fn=()=>f(n=>n+1);updStore.subs.add(fn);return()=>{updStore.subs.delete(fn);};},[]);return updStore;}
const UPD_LOG='remontada-pos-upd-log';
function UpdateSettings(){
  const u=useUpd();const st=u.st;
  const [net,setNet]=React.useState<any>({state:'idle',lines:[] as string[]});
  const [log,setLog]=React.useState<string[]>(()=>{try{const v=JSON.parse(localStorage.getItem(UPD_LOG)||'[]');return Array.isArray(v)?v:[];}catch{return [];}});
  const pushLog=(t:string)=>{setLog(prev=>{const d=new Date();const ts=String(d.getDate()).padStart(2,'0')+'/'+String(d.getMonth()+1).padStart(2,'0')+' '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');const next=[ts+' — '+t,...prev].slice(0,20);try{localStorage.setItem(UPD_LOG,JSON.stringify(next));}catch{}return next;});};
  const lastState=React.useRef('');
  React.useEffect(()=>{
    const s=String(st.state||'');
    if(s===lastState.current)return;lastState.current=s;
    if(s==='current')pushLog('فحص التحديثات: '+(st.message||'إنت على آخر نسخة'));
    else if(s==='available')pushLog('فيه نسخة أحدث: '+st.version);
    else if(s==='error')pushLog('فحص التحديثات فشل: '+(st.message||''));
    else if(s==='downloaded')pushLog('التحديث نزل وجاهز للتثبيت: '+(st.version||''));
  },[st.state,st.message,st.version]);
  async function netCheck(){
    setNet({state:'checking',lines:[]});
    const lines:string[]=[];
    lines.push('الجهاز: '+(navigator.onLine?'متصل بالإنترنت':'غير متصل'));
    let t=Date.now();
    try{const r=await fetch('https://fkywyxiazbcbzqhlaqfm.supabase.co/auth/v1/health',{cache:'no-store'});lines.push('سيرفر البيانات: متصل (رد '+r.status+') في '+(Date.now()-t)+' مللي');}
    catch(e:any){lines.push('سيرفر البيانات: فشل — '+String(e?.message||'مفيش اتصال')+' (شبكة أو DNS)');}
    t=Date.now();
    try{const r=await fetch('https://remontada-sportswear.vercel.app/api/order-feed',{cache:'no-store'});lines.push('الموقع: متصل (رد '+r.status+') في '+(Date.now()-t)+' مللي');}
    catch(e:any){lines.push('الموقع: فشل — '+String(e?.message||'مفيش اتصال'));}
    pushLog('فحص الشبكة: '+lines[lines.length-1]);
    setNet({state:'done',lines});
  }
  const busy=st.state==='checking'||st.state==='downloading';
  return <div className="z-panel"><h3>التحديثات</h3>
    <p className="muted">النسخة الحالية: <b>{u.ver||'—'}</b>{st.state==='available'?' · فيه نسخة أحدث: '+st.version:''}</p>
    <div className="upd-row">
      <button className="ghost" onClick={()=>updCheck(true)} disabled={busy}><RefreshCw size={15}/> فحص التحديثات</button>
      <button className="ghost" onClick={netCheck} disabled={net.state==='checking'}><Wifi size={15}/> فحص الشبكة</button>
    </div>
    {st.state==='checking'?<p className="muted">بنشوف لو فيه تحديث…</p>:null}
    {st.state==='available'?<div className="upd-note"><b>فيه نسخة أحدث: {st.version}</b><button className="primary" onClick={async()=>{if(updWin()){updSet({state:'downloading',percent:0});try{await (window as any).remontadaDesktop.downloadUpdate();}catch(e:any){updSet({state:'error',message:String(e?.message||e)});}}else{const url=st.url;try{const B=(window as any).Capacitor?.Plugins?.Browser;if(B?.open)await B.open({url});else window.open(url,'_blank','noopener');}catch{window.open(url,'_blank','noopener');}}}}>تحديث الآن</button></div>:null}
    {st.state==='downloading'?<div className="upd-bar"><i style={{width:Math.max(4,Number(st.percent||0))+'%'}}/><small>جارٍ التنزيل… {Number(st.percent||0)}%</small></div>:null}
    {st.state==='downloaded'?<div className="upd-note"><b>التحديث نزل وجاهز</b><button className="primary" onClick={()=>(window as any).remontadaDesktop.installUpdate()}>أعد التشغيل وثبّت</button></div>:null}
    {st.state==='current'&&u.manual?<p className="muted">{st.message}</p>:null}
    {st.state==='error'?<p className="low">{st.message}</p>:null}
    {net.state==='done'?<div className="upd-net">{net.lines.map((l:string,i:number)=><div key={i}>{l}</div>)}</div>:null}
    <div className="upd-log"><b>سجل آخر تحديث</b>{log.length?log.slice(0,6).map((l:string,i:number)=><div key={i} className="muted">{l}</div>):<div className="muted">مفيش سجل لسه.</div>}</div>
  </div>;
}

function App() {
  const [session,setSession]=useState(null), [authorized,setAuthorized]=useState(false), [offlineMode,setOfflineMode]=useState(false);
  const [email,setEmail]=useState(''), [password,setPassword]=useState('');
  const catalogHashRef=React.useRef('');
  const refreshingRef=React.useRef<any>(null);
  const [busy,setBusy]=useState(false), [message,setMessage]=useState(''), [products,setProducts]=useState([]), [stock,setStock]=useState({});
  const [cart,setCart]=useState([]), [query,setQuery]=useState(''), [payment,setPayment]=useState('cash'), [tab,setTab]=useState('sale');
  const [lastReceipt,setLastReceipt]=useState(null), [restock,setRestock]=useState({productId:'',variantId:'',qty:'1'}), [pending,setPending]=useState(0);
  const [manageOpen,setManageOpen]=useState(false), [editingId,setEditingId]=useState('');
  const [productForm,setProductForm]=useState({title:'',modelCode:'',basePrice:'',categoryId:'tshirts',gender:'men',description:'',brand:'REMONTADA',variants:[],imageItems:[],mainIndex:0,supportsNamePrinting:false});
  const [adjust,setAdjust]=useState({productId:'',variantId:'',delta:'',note:'جرد فعلي'});
  const [retQuery,setRetQuery]=useState(''),[retList,setRetList]=useState<any[]|null>(null),[retListQuery,setRetListQuery]=useState('');
  const [retExtra,setRetExtra]=useState<any[]>([]);
  const [returnForm,setReturnForm]=useState({saleId:'',itemIndex:'0',quantity:'1',refund:'',reason:'استرجاع',restock:true,refund_method:'cash'});
  const [exch,setExch]=useState<any>(null);
  const [retPick,setRetPick]=useState<any>({});
  const [retBatchForm,setRetBatchForm]=useState({reason:'استرجاع',restock:true,refund_method:'cash'});
  const [lastReturnReceipt,setLastReturnReceipt]=useState<any>(null);
  const [expenseForm,setExpenseForm]=useState({title:'',amount:'',category:'عام',note:'',paid_from:'drawer'});
  const [resetOpen,setResetOpen]=useState(false),[resetWord,setResetWord]=useState(''),[resetScope,setResetScope]=useState<any>({sales:true,returns:true,expenses:true,closings:true,purchases:false,products:false});
  const [sales,setSales]=useState([]),[returns,setReturns]=useState([]),[exchanges,setExchanges]=useState<any[]>([]),[editsLog,setEditsLog]=useState<any[]>([]),[expenses,setExpenses]=useState([]),[payments,setPayments]=useState([]);
  // الترقيات الجديدة
  const [catFilter,setCatFilter]=useState('all');
  const [couponInput,setCouponInput]=useState(''),[appliedCoupon,setAppliedCoupon]=useState(null);
  const [coupons,setCoupons]=useState(()=>lsGet(LS.coupons,[]));
  const [customerName,setCustomerName]=useState(''),[customerPhone,setCustomerPhone]=useState('');
  const [thresholds,setThresholds]=useState(()=>lsGet(LS.thresholds,{}));
  const [lowDefault,setLowDefault]=useState(()=>Number(lsGet(LS.lowDefault,3))||3);
  const [stockFilter,setStockFilter]=useState<'all'|'low'|'out'>('all');
  const [sectionFilter,setSectionFilter]=useState('all');
  function setVariantThreshold(key:string,value:any){const v=Math.max(0,Math.floor(Number(value)||0));const next={...thresholds,[key]:v};setThresholds(next);lsSet(LS.thresholds,next);}
  const [lastSyncAt,setLastSyncAt]=useState(()=>lsGet(LS.lastSync,''));
  const [pendingEvents,setPendingEvents]=useState([]);
  // منع رسائل التحقق الإنجليزية من المتصفح — كل التنبيهات بالعربي من الكود
  useEffect(()=>{
    const onInvalid=(e:any)=>{
      e.preventDefault();
      const el=e?.target as HTMLElement|null;
      const lab=el?.closest?.('label');
      const raw=String(lab?.textContent||'').replace(/\s+/g,' ').trim();
      const name=raw.split(/[:：]/)[0].slice(0,45);
      setMessage(name?('كمّل «'+name+'» الأول.'):'كمّل الحقول المطلوبة الأول.');
      setTimeout(()=>{const bar=document.querySelector('.notice-bar') as any;if(bar&&bar.scrollIntoView)bar.scrollIntoView({block:'center'});},40);
      try{el?.focus();}catch{}
    };
    document.addEventListener('invalid',onInvalid,true);
    return ()=>document.removeEventListener('invalid',onInvalid,true);
  },[]);
  const [zDate,setZDate]=useState(()=>ymd(new Date()));
  const [printers,setPrinters]=useState([]),[printerName,setPrinterName]=useState(()=>lsGet(LS.printer,''));
  // نافذة إدخال داخل البرنامج بدل window.prompt (مش مدعومة في تطبيق ويندوز)
  const [askBox,setAskBox]=useState<any>(null);
  const askResolve=useRef<any>(null);
  function askText(title:string,def='',password=false):Promise<string|null>{
    return new Promise(res=>{askResolve.current=res;setAskBox({title,value:def,password});});
  }
  function askFinish(v:string|null){const r=askResolve.current;askResolve.current=null;setAskBox(null);if(r)r(v);}
  const [paperWidth,setPaperWidth]=useState(()=>Number(lsGet(LS.paper,80))===58?58:80);
  const [mHist,setMHist]=useState(null);
  const [manualDisc,setManualDisc]=useState('');
  const [held,setHeld]=useState(()=>lsGet('remontada-pos-held',[]));
  const [invQuery,setInvQuery]=useState(''),[openInv,setOpenInv]=useState(''),[editInv,setEditInv]=useState(null),[editExp,setEditExp]=useState(null);
  const [invFrom,setInvFrom]=useState(''),[invTo,setInvTo]=useState('');
  const [invList,setInvList]=useState(null as any),[invTick,setInvTick]=useState(0),[editItem,setEditItem]=useState(null);
  const [closeForm,setCloseForm]=useState({opening:'',counted:'',note:''});
  const [closeList,setCloseList]=useState<any[]>([]);
  const [addLine,setAddLine]=useState({productId:'',variantId:'',qty:'1',price:''});
  const [discForm,setDiscForm]=useState({type:'amount',value:''});
  const [invEdits,setInvEdits]=useState([]);
  const [rptFrom,setRptFrom]=useState(()=>dateStr(-30)),[rptTo,setRptTo]=useState(()=>todayStr());
  const [rptRows,setRptRows]=useState<any[]|null>(null),[rptBusy,setRptBusy]=useState(false);
  const [purForm,setPurForm]=useState({supplier:'',invoice_no:'',note:'',paid:''});
  const [purLine,setPurLine]=useState({productId:'',variantId:'',qty:'1',cost:''});
  const [purLines,setPurLines]=useState<any[]>([]);
  const [purList,setPurList]=useState<any[]>([]);
  const [costs,setCosts]=useState<Record<string,number>>({});
  const [colorLib,setColorLib]=useState<any[]>(()=>lsGet('remontada-pos-colors',[]));
  const [sizeLib,setSizeLib]=useState<string[]>(()=>lsGet('remontada-pos-sizes',[]));
  const [palRow,setPalRow]=useState(-1);
  const [taxoTick,setTaxoTick]=useState(0);
  const [newCat,setNewCat]=useState(''),[newSec,setNewSec]=useState('');
  const [delAsk,setDelAsk]=useState<any>(null);
  function saveTaxo(t:any){setTaxo(t);setTaxoTick(n=>n+1);}
  // أقسام المتجر بتنزل للكاشير — أي قسم معمول في لوحة الموقع يبقى متاح هنا
  function mergeStoreTaxo(ps:any){
    const cats=Array.isArray(ps?.categories)?ps.categories:[];
    if(!cats.length)return;
    const next=[...TAXO.cats];let changed=false;
    for(const c of cats){
      if(!c?.id)continue;
      const k=next.findIndex((x:any)=>x.id===c.id);
      if(k>=0){if(c.name&&next[k].name!==c.name){next[k]={...next[k],name:c.name};changed=true;}}
      else{next.push({id:c.id,name:c.name||'قسم',fromStore:true});changed=true;}
    }
    if(changed)saveTaxo({...TAXO,cats:next});
  }
  // أي قسم جديد في الكاشير بيتبعت للموقع الأول — عشان المنتج يظهر تحت قسم موجود فعلًا
  async function ensureStoreCategory(categoryId:string,activeSession:any=session){
    try{
      const cat=TAXO.cats.find((c:any)=>c.id===categoryId);
      if(!cat||!navigator.onLine)return false;
      if(cat.fromStore)return true;
      const token=(activeSession as any)?.access_token||SUPABASE_KEY;
      const r=await fetch(`${SUPABASE_URL}/rest/v1/store_state?id=eq.1&select=public_state,updated_at`,{headers:{apikey:SUPABASE_KEY,Authorization:'Bearer '+token}});
      if(!r.ok)return false;
      const rows=await r.json();const row=Array.isArray(rows)?rows[0]:null;
      if(!row)return false;
      const ps=row.public_state||{};
      const cats=Array.isArray(ps.categories)?ps.categories:[];
      if(cats.some((c:any)=>c.id===categoryId)){saveTaxo({...TAXO,cats:TAXO.cats.map((c:any)=>c.id===categoryId?{...c,fromStore:true}:c)});return true;}
      const next=[...cats,{id:cat.id,name:cat.name,icon:'',image:'',description:''}];
      const w=await fetch(`${SUPABASE_URL}/rest/v1/store_state?id=eq.1&updated_at=eq.${encodeURIComponent(row.updated_at)}`,{method:'PATCH',headers:{apikey:SUPABASE_KEY,Authorization:'Bearer '+token,'Content-Type':'application/json','Prefer':'return=representation'},body:JSON.stringify({public_state:{...ps,categories:next}})});
      if(!w.ok)return false;
      const saved=await w.json();
      const ok=Array.isArray(saved)&&saved.length>0;
      if(ok)saveTaxo({...TAXO,cats:TAXO.cats.map((c:any)=>c.id===categoryId?{...c,fromStore:true}:c)});
      return ok;
    }catch{return false;}
  }
  const taxoId=(name:string,list:any[])=>{let base='c-'+Date.now().toString(36);let k=base,n=1;while(list.some((x:any)=>x.id===k))k=base+'-'+(n++);return k;};
  function taxoAdd(kind:'cats'|'secs',name:string){const nm=name.trim();if(!nm){setMessage('اكتب الاسم الأول.');return;}if(TAXO[kind].some((x:any)=>x.name===nm)){setMessage('الاسم ده موجود بالفعل.');return;}const newId=taxoId(nm,TAXO[kind]);saveTaxo({...TAXO,[kind]:[...TAXO[kind],{id:newId,name:nm}]});setMessage('تمت الإضافة: '+nm);if(kind==='cats'){ensureStoreCategory(newId).then(ok=>{setMessage(ok?('تمت إضافة القسم «'+nm+'» في الكاشير والموقع.'):('القسم «'+nm+'» اتضاف في الكاشير، ولسه ما وصلش للموقع — اتأكد من الإنترنت وحاول تاني.'));});}}
  async function taxoRename(kind:'cats'|'secs',id:string){const cur=TAXO[kind].find((x:any)=>x.id===id);const nm=await askText('الاسم الجديد',cur?.name||'');if(!nm||!nm.trim())return;saveTaxo({...TAXO,[kind]:TAXO[kind].map((x:any)=>x.id===id?{...x,name:nm.trim()}:x)});setMessage('اتغير الاسم — المنتجات والمخزون زي ما هم.');}
  function taxoMove(kind:'cats'|'secs',id:string,d:number){const a=[...TAXO[kind]];const i=a.findIndex((x:any)=>x.id===id),j=i+d;if(j<0||j>=a.length)return;[a[i],a[j]]=[a[j],a[i]];saveTaxo({...TAXO,[kind]:a});}
  function taxoHide(kind:'cats'|'secs',id:string){saveTaxo({...TAXO,[kind]:TAXO[kind].map((x:any)=>x.id===id?{...x,hidden:!x.hidden}:x)});}
  const taxoCount=(kind:'cats'|'secs',id:string)=>products.filter((p:any)=>(kind==='cats'?(p.categoryId||'other'):(p.gender||'unisex'))===id).length;
  function taxoDelete(kind:'cats'|'secs',id:string){
    const n=taxoCount(kind,id);const others=TAXO[kind].filter((x:any)=>x.id!==id);
    if(!others.length){setMessage('لازم يفضل واحد على الأقل.');return;}
    if(n===0){if(window.confirm('حذف «'+TAXO[kind].find((x:any)=>x.id===id)?.name+'»؟ مفيش منتجات عليه.'))saveTaxo({...TAXO,[kind]:others});return;}
    setDelAsk({kind,id,n,target:others[0].id});
  }
  async function taxoConfirmDelete(){
    const {kind,id,target}=delAsk;setBusy(true);
    try{
      let snap:any=null;
      for(const p of products.filter((x:any)=>(kind==='cats'?(x.categoryId||'other'):(x.gender||'unisex'))===id)){
        snap=await desktop.saveProduct({...p,[kind==='cats'?'categoryId':'gender']:target});
      }
      if(snap)applySnapshot(snap);
      saveTaxo({...TAXO,[kind]:TAXO[kind].filter((x:any)=>x.id!==id)});
      setDelAsk(null);setMessage('اتنقلت '+delAsk.n+' منتج واتحذف الفئة. المخزون والأسعار والأكواد زي ما هي.');
    }catch(err){setMessage(err.message||'تعذر النقل');}
    finally{setBusy(false);}
  }
  async function moveProduct(p:any,kind:'cats'|'secs',target:string){
    try{const snap=await desktop.saveProduct({...p,[kind==='cats'?'categoryId':'gender']:target});applySnapshot(snap);setMessage('اتنقل «'+p.title+'» — المخزون والسعر والكود زي ما هم.');}catch(err){setMessage(err.message||'تعذر النقل');}
  }
  const allColors=[...BASE_COLORS.map(([name,hex])=>({name,hex})),...colorLib.filter((c:any)=>!BASE_COLORS.some(b=>b[0]===c.name))];
  const allSizes=Array.from(new Set(['XS','S','M','L','XL','2XL','3XL','4XL','5XL','فري سايز','2','4','6','8','10','12','14','16','36','37','38','39','40','41','42','43','44','45','46',...sizeLib]));
  const colorHexOf=(n:string)=>allColors.find((c:any)=>c.name===String(n||'').trim())?.hex||'';
  const [hasPin,setHasPin]=useState(false),[pinOkUntil,setPinOkUntil]=useState(0);
  const [light,setLight]=useState(()=>lsGet('remontada-pos-theme','light')!=='dark');
  const [counts,setCounts]=useState(()=>lsGet('remontada.pos.count',{}));
  const [countQuery,setCountQuery]=useState('');
  const [mMonth,setMMonth]=useState(()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');});
  const online = typeof navigator !== 'undefined' && navigator.onLine;
  // ألوان فاتحة افتراضيًا (أوضح للقراءة) مع إمكانية الرجوع للغامق
  useEffect(()=>{document.documentElement.classList.toggle('light',light);lsSet('remontada-pos-theme',light?'light':'dark');},[light]);
  const isAdmin = authorized;
  const cartTotal = useMemo(()=>cart.reduce((n,x)=>n+x.price*x.qty,0),[cart]);
  const cartItemDisc = useMemo(()=>cart.reduce((n,x)=>n+lineDiscOf(x.price,x.qty,x.dv),0),[cart]);
  const cartDiscount = useMemo(()=>{const t=String(manualDisc||'').trim();let m=0;if(t){const n=parseFloat(t.replace('%',''));if(n>0)m=t.endsWith('%')?Math.round((cartTotal-cartItemDisc)*Math.min(n,100)/100):n;}return Math.min(cartTotal-cartItemDisc,calcDiscount(appliedCoupon,cartTotal-cartItemDisc)+m);},[appliedCoupon,cartTotal,cartItemDisc,manualDisc]);
  const cartFinal = Math.max(0,cartTotal-cartItemDisc-cartDiscount);
  const visibleProducts = useMemo(()=>{
    const q=query.trim().toLowerCase();
    let active=products.filter(p=>p.isActive!==false);
    if(catFilter!=='all') active=active.filter(p=>(p.categoryId||'other')===catFilter);
    if(sectionFilter!=='all') active=active.filter(p=>(p.gender||'unisex')===sectionFilter);
    if(!q) return active;
    return active.filter(p => [p.title,p.modelCode,...(p.variants||[]).flatMap(v=>[variantCode(p,v),v.size,v.colorName,v.sku])].some(x=>String(x||'').toLowerCase().includes(q)));
  },[products,query,catFilter,sectionFilter]);

  function applySnapshot(s) {
    if(!s) return;
    setProducts(s.products||[]); setStock(s.stock||{}); setCosts(s.costs||{}); setPending(s.pending||0); setSales(s.sales||[]);setReturns(s.returns||[]);setExchanges(s.exchanges||[]);setEditsLog(s.edits||[]);setExpenses(s.expenses||[]);setPayments(s.payments||[]);
  }
  async function loadPending(){ try{ setPendingEvents(await desktop?.pending?.()||[]); }catch{ setPendingEvents([]); } }

  useEffect(()=>{
    let alive=true;
    (async()=>{
      try {
        const local=await desktop?.init();
        if(!alive) return;
        applySnapshot(local);
        const info=await desktop?.offlineInfo();
        if(info?.email) setEmail(info.email);
        const {data}=await supabase.auth.getSession();
        const user=data?.session?.user;
        if(user?.app_metadata?.role==='admin') {
          setSession(data.session); setAuthorized(true); await desktop?.authorize();
          if(!navigator.onLine) setOfflineMode(true);
        } else if(info?.authorized && info?.hasPassword && !navigator.onLine) {
          setOfflineMode(true); setAuthorized(false);
        }
      } catch(e) { if(alive) setMessage('تعذر فتح قاعدة بيانات المحل: '+(e.message||'')); }
    })();
    const onlineHandler=async()=>{
      setOfflineMode(false);
      try {
        const {data}=await supabase.auth.getSession();
        if(data?.session?.user?.app_metadata?.role==='admin') {
          setSession(data.session); setAuthorized(true);
          await refreshData(data.session);
        } else {
          setMessage('عاد الإنترنت. سجّل دخول الإدارة لإرسال المبيعات المحفوظة إلى الموقع.');
        }
      } catch { setMessage('عاد الإنترنت، لكن تعذر استعادة جلسة الإدارة. أعد تسجيل الدخول للمزامنة.'); }
    };
    const offlineHandler=()=>{setOfflineMode(true);setMessage('انقطع الإنترنت؛ ستُحفظ المبيعات محليًا حتى عودة الاتصال.');};
    window.addEventListener('online',onlineHandler); window.addEventListener('offline',offlineHandler);
    return ()=>{alive=false;window.removeEventListener('online',onlineHandler);window.removeEventListener('offline',offlineHandler);};
  },[]);

  useEffect(()=>{ if(tab==='sync') loadPending(); },[tab,pending]);
  // Windows: الأشهر الأقدم تُقرأ مباشرة من قاعدة SQLite المحلية (لا حد لعدد السنوات)
  useEffect(()=>{
    if(tab!=='monthly'||!window.remontadaDesktop?.monthHistory){setMHist(null);return;}
    const [y,m]=mMonth.split('-').map(Number); if(!y||!m){setMHist(null);return;}
    let alive=true;
    window.remontadaDesktop.monthHistory({start:new Date(y,m-1,1).toISOString(),end:new Date(y,m,1).toISOString()}).then(r=>{if(alive)setMHist(r);}).catch(()=>{if(alive)setMHist(null);});
    return ()=>{alive=false;};
  },[tab,mMonth,pending,sales.length]);

  async function login(e) {
    e.preventDefault(); setBusy(true); setMessage('');
    try {
      if(!navigator.onLine) {
        const valid=await desktop?.verifyOfflinePassword(password);
        if(!valid) throw new Error('كلمة المرور غير صحيحة أو لم يتم تفعيل الدخول دون إنترنت من قبل.');
        setAuthorized(true); setOfflineMode(true); setPassword('');
        if(!lsGet(LS_OFFLINE_NOTICE,false)) setMessage('تم فتح الكاشير دون إنترنت. ستتم المزامنة عند عودة الاتصال.');
        return;
      }
      try {
        const {data,error}=await supabase.auth.signInWithPassword({email:email.trim(),password});
        if(error) throw error;
        if(data.user?.app_metadata?.role!=='admin') { await supabase.auth.signOut(); throw new Error('الحساب غير مصرح له باستخدام الكاشير'); }
        setSession(data.session); setAuthorized(true); setOfflineMode(false);
        setMessage('تم تسجيل الدخول. جارٍ تنزيل المنتجات والمخزون لأول مرة.');
        const ready=await refreshData(data.session);
        if(ready) {
          await desktop?.saveOfflineCredentials({email:email.trim(),password});
          setMessage('تم تفعيل جهاز المحل. يمكنك الآن العمل دون إنترنت بعد تحميل المخزون.');
        } else {
          setMessage('تم تسجيل الدخول، لكن لم يكتمل تحميل المخزون. أعد المزامنة قبل الاعتماد على وضع عدم الاتصال.');
        }
        setPassword('');
      } catch(onlineError) {
        if(onlineError?.status && onlineError.status < 500) throw onlineError;
        const valid=await desktop?.verifyOfflinePassword(password);
        if(!valid) throw onlineError;
        setAuthorized(true); setOfflineMode(true); setPassword('');
        setMessage('تعذر الوصول للخادم؛ تم فتح النسخة المحلية. المزامنة ستبدأ عند استقرار الاتصال.');
      }
    } catch(err) {
      const raw=String(err?.message||'');
      if(/Failed to fetch|NetworkError|Load failed|ERR_NAME|ERR_INTERNET|ERR_CONNECTION|ERR_TIMED_OUT/i.test(raw))
        setMessage('الجهاز مش قادر يوصل بالسيرفر — مشكلة شبكة أو DNS على الكمبيوتر. على نسخة الكمبيوتر افتح تبويب «التحديثات» واضغط «فحص الشبكة» لمعرفة السبب بالضبط.');
      else setMessage(raw||'تعذر تسجيل الدخول.');
    }
    finally { setBusy(false); }
  }

  async function syncPending(activeSession=session) {
    if(!activeSession || !navigator.onLine) return;
    const queue=await desktop?.pending()||[];
    let allSynced=true;
    const skipped=[];
    for(const ev of queue) {
      try {
        const {error}=ev.event_type==='invoice_edit'
          ? await supabase.rpc('pos_apply_invoice_edit',{p_event_id:ev.event_id,p_payload:ev.payload})
          : (ev.event_type==='exchange'
            ? await supabase.rpc('pos_apply_exchange',{p_event_id:ev.event_id,p_payload:ev.payload})
            : (ev.event_type==='return_batch'
            ? await supabase.rpc('pos_apply_return_batch',{p_event_id:ev.event_id,p_payload:ev.payload})
            : await supabase.rpc('pos_apply_offline_event',{p_event_id:ev.event_id,p_event_type:ev.event_type,p_payload:ev.payload})));
        if(error) throw error;
        await desktop.markSynced(ev.event_id);
      } catch(err) {
        const rawMsg=String(err?.message||'');
        const extra=['customer_payment','closing','purchase','expense_edit','exchange','return_batch'].includes(String(ev.event_type));
        if(extra && /نوع الحركة غير مدعوم|event_type_check|Could not find the function|schema cache|does not exist/i.test(rawMsg)) {
          await desktop?.syncError({eventId:ev.event_id,error:'غير مدعوم على السيرفر بعد: '+rawMsg});
          skipped.push(ev.event_type);
          continue;
        }
        await desktop?.syncError({eventId:ev.event_id,error:err.message});
        setMessage('المزامنة متوقفة عند حركة لم تُرفع بعد: '+(err.message||'خطأ اتصال'));
        allSynced=false;
        break;
      }
    }
    const latest=await desktop?.init(); applySnapshot(latest);
    loadPending();
    if(skipped.length) setMessage('حركات لسه مش مدعومة على السيرفر وفضلت محفوظة على الجهاز (هتترفع لوحدها بعد التحديث): '+Array.from(new Set(skipped)).join(', '));
    return allSynced;
  }

  async function refreshData(activeSession=session, opts:any={}) {
    const silent=opts?.silent===true;
    // لو فيه تحديث شغّال بالفعل، بنستنى نفس التحديث بدل ما نفتح واحد تاني
    if(refreshingRef.current) return await refreshingRef.current;
    const job=refreshDataInner(activeSession,silent);
    refreshingRef.current=job;
    try{ return await job; }
    finally{ if(refreshingRef.current===job) refreshingRef.current=null; }
  }
  // سحب بيانات السيرفر لجهاز تاني: صفحات بمفتاح (created_at) والمؤشر بيتحرك بعد الدمج بس
  async function hydrateFromServer(activeSession:any){
    if(!activeSession||!navigator.onLine) return false;
    try{
      const cur=lsGet(LS.hydrateCursor,{at:''})||{at:''};
      let at=String(cur.at||'');
      const seenEx=new Set<string>();
      const newEx:any[]=[];
      let lastAt=at;
      for(let page=0;page<10;page++){
        let q:any=supabase.from('pos_exchanges').select('exchange_id,sale_id,business_date,difference,cash_action,method,out_json,in_json,created_at').order('created_at').limit(200);
        if(at) q=q.gte('created_at',at);
        const {data,error}=await q;
        if(error) break; // pos_exchanges not on the server yet (pre-migration): keep pulling sales/returns instead of aborting the whole pull
        const rows=Array.isArray(data)?data:[];
        for(const r of rows){ if(!r||!r.exchange_id||seenEx.has(String(r.exchange_id)))continue; seenEx.add(String(r.exchange_id)); newEx.push(r); if(String(r.created_at)>lastAt) lastAt=String(r.created_at); }
        if(rows.length<200) break;
        at=String(rows[rows.length-1].created_at||at);
      }
      const saleIds=Array.from(new Set(newEx.map((r:any)=>String(r.sale_id||'')).filter(Boolean)));
      let sales:any[]=[],items:any[]=[];
      for(let i=0;i<saleIds.length;i+=80){
        const chunk=saleIds.slice(i,i+80);
        const sr=await supabase.from('pos_sales').select('id,receipt_number,subtotal,discount,total,payment_method,customer_name,customer_phone,created_at').in('id',chunk);
        if(sr.error) return false;
        sales=sales.concat(Array.isArray(sr.data)?sr.data:[]);
        const ir=await supabase.from('pos_sale_items').select('sale_id,product_id,variant_id,product_title,variant_label,quantity,unit_price,line_total,item_discount').in('sale_id',chunk);
        if(ir.error) return false;
        items=items.concat(Array.isArray(ir.data)?ir.data:[]);
      }
      const retRes=await supabase.from('pos_returns').select('return_id,sale_id,product_id,variant_id,product_title,variant_label,quantity,refund_amount,restock,reason,created_at,refund_method');
      if(retRes.error) return false;
      const payload:any={
        sales:sales.map((r:any)=>({sale_id:r.id,receipt_number:r.receipt_number,subtotal:r.subtotal,discount:r.discount,total:r.total,payment_method:r.payment_method,customer_name:r.customer_name,customer_phone:r.customer_phone,created_at:r.created_at})),
        items,
        returns:Array.isArray(retRes.data)?retRes.data:[],
        exchanges:newEx.map((r:any)=>({exchange_id:r.exchange_id,sale_id:r.sale_id,at:r.created_at,sale_date:r.business_date,difference:r.difference,cash_action:r.cash_action,method:r.method,out:r.out_json||{},in:r.in_json||{}})),
      };
      const merged=await (desktop as any)?.mergeRemote?.(payload);
      if(!merged) return false;
      applySnapshot(merged);
      lsSet(LS.hydrateCursor,{at:lastAt});
      return true;
    }catch{ return false; }
  }

  async function refreshDataInner(activeSession:any,silent:boolean) {
    if(!activeSession && navigator.onLine) {
      const local=await desktop?.init(); applySnapshot(local);
      setMessage('لإرسال المبيعات والتوريدات للموقع، اضغط تسجيل الدخول للمزامنة وأدخل حساب الإدارة.');
      return false;
    }
    if(!navigator.onLine) {
      const local=await desktop?.init(); applySnapshot(local);
      if(!silent) setMessage('أنت تعمل دون إنترنت. المبيعات محفوظة على جهاز المحل وستتزامن عند عودة الاتصال.');
      return false;
    }
    if(!silent) setBusy(true);
    try {
      const allSynced=await syncPending(activeSession);
      if(!allSynced) throw new Error('توجد حركة محلية لم تُزامن؛ أوقفنا البيع الإلكتروني مؤقتًا لحماية المخزون.');
      await hydrateFromServer(activeSession);
      const {data:stateRow,error:stateError}=await supabase.from('store_state').select('public_state').eq('id',1).single();
      if(stateError) throw stateError;
      const list=Array.isArray(stateRow?.public_state?.products)?stateRow.public_state.products:[];
      mergeStoreTaxo(stateRow?.public_state);
      // كوبونات الموقع نفسها تُخزن محليًا لتعمل في الكاشير حتى دون إنترنت
      const freshCoupons=Array.isArray(stateRow?.public_state?.coupons)?stateRow.public_state.coupons:[];
      setCoupons(freshCoupons); lsSet(LS.coupons,freshCoupons);
      const {data:rows,error}=await supabase.from('inventory_stock').select('*');
      if(error) throw error;
      const stockRows=rows||[];
      const rowByKey=new Map(stockRows.map((r:any)=>[String(r.product_id)+':'+String(r.variant_id),r]));
      // كاش أكواد الموديل: بنسأل السيرفر مرة واحدة بس لكل موديل/لون، والباقي من كاش الجهاز أو من السيرفر نفسه
      const codeCache:any=lsGet(LS.modelCodes,{});
      const enriched=[];
      for(const p of list) {
        const variants=[];
        const assignedCodes=new Set();
        for(const v of p.variants||[]) {
          const color=String(v.colorName||'').trim();
          const modelKey=String(p.id)+'::color::'+(color?color.toLocaleLowerCase('ar-EG'):'default');
          const row:any=rowByKey.get(String(p.id)+':'+String(v.id));
          const sizeSuffix=v.size?'-'+String(v.size):'';
          let modelCode=String(codeCache[modelKey]||'');
          let code='';
          if(row&&row.sku){
            // السيرفر عنده الصنف ده بالفعل — كود المقاس الحقيقي هو sku اللي في المخزون
            code=String(row.sku);
            modelCode=(sizeSuffix&&code.endsWith(sizeSuffix))?code.slice(0,code.length-sizeSuffix.length):code;
            if(!modelCode) modelCode=code;
            codeCache[modelKey]=modelCode;
          } else {
            if(!modelCode) {
              const {data:assignedCode,error:codeError}=await supabase.rpc('inventory_assign_model_code',{
                p_product_id:modelKey,p_product_title:(p.title||'منتج')+(color?' - '+color:'')
              });
              if(codeError) throw codeError;
              modelCode=String(assignedCode);
              codeCache[modelKey]=modelCode;
            }
            code=String(modelCode+sizeSuffix);
            const {error}=await supabase.rpc('inventory_initialize_stock',{
              p_product_id:String(p.id),p_variant_id:String(v.id),p_product_title:p.title||'منتج',
              p_variant_label:variantLabel(v),p_sku:code,p_initial_quantity:Math.max(0,Number(v.stockQty||0))
            });
            if(error) throw error;
          }
          assignedCodes.add(modelCode);
          variants.push({...v,modelCode,sku:code,variantCode:code});
        }
        const productModelCode=assignedCodes.size===1?[...assignedCodes][0]:'';
        enriched.push({...p,modelCode:productModelCode,variants});
      }
      lsSet(LS.modelCodes,codeCache);
      // حدود انخفاض المخزون من لوحة الإدارة المركزية
      const thMap={};
      for(const r of stockRows){ const t=Number(r.low_stock_threshold); if(Number.isFinite(t)&&t>0) thMap[r.product_id+':'+r.variant_id]=t; }
      setThresholds(thMap); lsSet(LS.thresholds,thMap);
      // لو مفيش أي تغيير في المنتجات أو المخزون، مش بنعيد كتابة الكتالوج على الجهاز كل 20 ثانية
      const hash=JSON.stringify({p:enriched,s:stockRows});
      if(hash!==catalogHashRef.current){
        const snap=await desktop.replaceCatalog({products:enriched,stockRows});
        catalogHashRef.current=hash;
        applySnapshot(snap);
      }
      const {error:heartbeatError}=await supabase.rpc('pos_device_heartbeat');
      if(heartbeatError) throw heartbeatError;
      const nowIso=new Date().toISOString(); setLastSyncAt(nowIso); lsSet(LS.lastSync,nowIso);
      setOfflineMode(false); if(!silent) setMessage('تم تحديث المنتجات والمخزون والمزامنة بنجاح.');
      return true;
    } catch(err) {
      const local=await desktop?.init(); applySnapshot(local); setOfflineMode(true);
      if(!silent) setMessage('تعذر الاتصال بالمخزون المركزي؛ تم الاحتفاظ بالبيانات المحلية. '+(err.message||''));
      return false;
    } finally { if(!silent) setBusy(false); }
  }

  useEffect(()=>{
    if(!isAdmin) return;
    const timer=setInterval(()=>{if(navigator.onLine && session && !document.hidden) refreshData(session,{silent:true});},20000);
    return ()=>clearInterval(timer);
  },[isAdmin,session]);

  async function addToCart(p,v) {
    const key=String(p.id)+':'+String(v.id), qty=Number(stock[key]?.quantity??v.stockQty??0);
    const inCart=cart.find(x=>x.key===key)?.qty||0;
    if(qty<=inCart){setMessage('الكمية المطلوبة أكبر من المتاح في مخزون هذا المقاس');return;}
    setCart(prev=>{const old=prev.find(x=>x.key===key);return old?prev.map(x=>x.key===key?{...x,qty:x.qty+1}:x):[...prev,{key,productId:String(p.id),variantId:String(v.id),title:p.title,label:variantLabel(v),code:variantCode(p,v),price:Number(p.basePrice||0),qty:1}];});
  }
  function changeQty(key,delta) {
    setCart(prev=>prev.map(x=>x.key===key?{...x,qty:Math.max(0,Math.min(x.qty+delta,Number(stock[key]?.quantity||0)))}:x).filter(x=>x.qty>0));
  }

  function applyCoupon() {
    const code=couponInput.trim().toUpperCase();
    if(!code){setAppliedCoupon(null);return;}
    const found=(coupons||[]).find(c=>String(c.code||'').toUpperCase()===code&&c.isActive);
    if(!found){setAppliedCoupon(null);setMessage('كود الخصم غير صالح أو غير نشط');return;}
    setAppliedCoupon(found);setMessage('تم تفعيل كود الخصم ('+found.code+') في الكاشير');
  }

  async function completeSale() {
    if(!cart.length)return;
    setBusy(true);setMessage('');
    const saleId=id(),eventId=id(),receiptNumber='RMT-'+Date.now().toString().slice(-8);
    const payload={sale_id:saleId,event_id:eventId,receipt_number:receiptNumber,subtotal:cartTotal,discount:cartDiscount,total:cartFinal,payment_method:payment,cashier_note:null,
      discount_code:appliedCoupon?.code||'',customer_name:customerName.trim(),customer_phone:customerPhone.trim(),
      items:cart.map(x=>({product_id:x.productId,variant_id:x.variantId,product_title:x.title,variant_label:x.label,quantity:x.qty,unit_price:x.price,item_discount:lineDiscOf(x.price,x.qty,x.dv)}))};
    try {
      let centrallyApplied=false;
      if(session && navigator.onLine) {
        const inventoryReady=await refreshData(session);
        if(!inventoryReady) throw new Error('تعذر تحديث المخزون المركزي. لم يتم تسجيل البيع؛ أعد المزامنة أولاً.');
        const {error:centralError}=await supabase.rpc('pos_apply_offline_event',{p_event_id:eventId,p_event_type:'sale',p_payload:payload});
        if(!centralError) centrallyApplied=true;
        else if(/رصيد المخزون|الكمية المطلوبة|مخزون/i.test(centralError.message||'')) throw centralError;
      }
      const snap=await desktop.createSale(payload); applySnapshot(snap);
      if(centrallyApplied) { const synced=await desktop.markSynced(eventId); applySnapshot(synced); }
      setLastReceipt({receiptNumber,items:cart.map((x:any)=>({...x,disc:lineDiscOf(x.price,x.qty,x.dv)})),subtotal:cartTotal,discount:cartDiscount,total:cartFinal,paymentMethod:payment,couponCode:appliedCoupon?.code||'',customerName:customerName.trim(),customerPhone:customerPhone.trim(),date:new Date().toLocaleString('ar-EG')});
      setCart([]);setAppliedCoupon(null);setCouponInput('');setManualDisc('');setCustomerName('');setCustomerPhone('');
      if(centrallyApplied) { await refreshData(session); setMessage('تم تسجيل البيع في المخزون المركزي وحفظ الفاتورة محليًا.'); }
      else if(session && navigator.onLine) { await syncPending(session); setMessage('تم حفظ الفاتورة محليًا، وستُرفع عند استقرار الاتصال.'); }
      else setMessage('تم حفظ الفاتورة محليًا دون إنترنت. ستُرفع تلقائيًا عند عودة الاتصال.');
    } catch(err){setMessage(err.message||'تعذر حفظ الفاتورة محليًا');}
    finally{setBusy(false);}
  }

  // طباعة الفاتورة: صامتة على الطابعة الحرارية في Windows، ومشاركة لتطبيق الطباعة (RawBT) على Android
  async function printReceiptFlow(receipt) {
    if(!receipt) return;
    try {
      if(hasDesktopPrint()) {
        await desktop.printReceipt({html:receiptHtml(receipt,paperWidth),printerName:printerName||'',paperWidthMm:paperWidth});
        setMessage(printerName?'أُرسلت الفاتورة إلى الطابعة: '+printerName:'فتح نافذة الطباعة — اختر الطابعة الحرارية.');
        return;
      }
      if(isNative()) {
        try {
          const mod=await import(/* @vite-ignore */ '@capacitor/share');
          await mod.Share.share({title:'فاتورة '+receipt.receiptNumber,dialogTitle:'طباعة / مشاركة الفاتورة',text:receiptText(receipt)});
          setMessage('اختر تطبيق الطابعة الحرارية (مثل RawBT) من قائمة المشاركة للطباعة.');
        } catch(shareErr) {
          if(String(shareErr?.message||'').match(/cancel/i)) return;
          setMessage('تعذر فتح المشاركة. ثبّت تطبيق طباعة حرارية مثل RawBT وحاول مجددًا.');
        }
        return;
      }
      // على المتصفح: نجهّز بلوك الطباعة من نفس الإيصال الأول، وبعدين نطبع
      setLastReceipt(receipt);
      setTimeout(()=>{ try { window.print(); } catch{} }, 150);
    } catch(err){ setMessage(err.message||'تعذرت الطباعة'); }
  }


  // ===== باركود / PDF / واتساب =====
  const scanRef=React.useRef<any>(null);
  scanRef.current=(code:string)=>{
    const q=String(code).trim().toLowerCase();if(q.length<3)return false;
    const hits=products.flatMap((pp:any)=>(pp.variants||[]).map((v:any)=>({p:pp,v})).filter(({p:pp,v}:any)=>[variantCode(pp,v),pp.modelCode,v.sku,v.barcode].some((x:any)=>String(x||'').toLowerCase()===q)));
    if(hits.length===1){setTab('sale');addToCart(hits[0].p,hits[0].v);setMessage('باركود '+code+' ← '+hits[0].p.title+' '+variantLabel(hits[0].v));return true;}
    if(hits.length>1){setMessage('الباركود '+code+' بيطابق أكتر من صنف.');return true;}
    setMessage('الباركود '+code+' مش موجود في المنتجات.');return true;
  };
  useEffect(()=>{
    let buf='',last=0,fast=0;
    const onKey=(e:KeyboardEvent)=>{
      const t:any=e.target;const tag=t?.tagName;const typing=tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT'||t?.isContentEditable;
      const now=performance.now();
      if(e.key==='Enter'){
        const code=buf;const ok=buf.length>=4&&fast>=3;buf='';fast=0;
        if(ok&&!typing){e.preventDefault();scanRef.current?.(code);}
        return;
      }
      if(e.key.length!==1||e.ctrlKey||e.metaKey||e.altKey)return;
      if(now-last>60){buf='';fast=0;}else fast++;
      buf+=e.key;last=now;
    };
    window.addEventListener('keydown',onKey,true);return()=>window.removeEventListener('keydown',onKey,true);
  },[]);
  async function printLabel(pp:any,v:any){
    const n=Number(await askText('كام ملصق تطبع؟','1')||0);if(!n)return;
    const html=labelHtml(pp.title,variantLabel(v),money(v.price??pp.basePrice),variantCode(pp,v),n,50,30);
    try{
      if(hasDesktopPrint()){await desktop.printReceipt({html,printerName:printerName||'',paperWidthMm:50,heightMm:30});setMessage('أُرسل '+n+' ملصق باركود للطابعة.');}
      else if(isNative()){await exportTextFile('ملصق-'+variantCode(pp,v)+'.html',html,'text/html;charset=utf-8');}
      else{const w=window.open('','_blank');if(w){w.document.write(html);w.document.close();w.print();}}
    }catch(err:any){setMessage(err.message||'تعذرت طباعة الملصق');}
  }
  async function saveReceiptPdf(r:any){
    if(!r)return;
    try{
      const c=receiptCanvasJpeg(r);const bytes=jpegToPdfBytes(c.data,c.W,c.H);const name='فاتورة-'+r.receiptNumber+'.pdf';
      if(isNative()){
        let b64='';for(let i=0;i<bytes.length;i+=0x8000)b64+=String.fromCharCode(...bytes.subarray(i,i+0x8000));b64=btoa(b64);
        const fs=await import(/* @vite-ignore */ '@capacitor/filesystem');
        const res=await fs.Filesystem.writeFile({path:name,data:b64,directory:fs.Directory.Documents,recursive:true});
        try{const sh=await import(/* @vite-ignore */ '@capacitor/share');await sh.Share.share({title:name,url:res.uri});}catch{}
        setMessage('اتحفظت الفاتورة PDF في مستندات الجهاز: '+name);return;
      }
      const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),4000);
      setMessage('اتحفظت الفاتورة PDF: '+name);
    }catch(err:any){setMessage(err.message||'تعذر إنشاء PDF');}
  }
  // فتح واتساب: ويندوز عبر النظام، أندرويد عبر المتصفح الخارجي، والويب في تاب جديد
  async function openWaUrl(url:string){
    const d=(window as any).remontadaDesktop;
    if(d?.openExternal){await d.openExternal(url);return;}
    if(isNative()){
      const B=(window as any).Capacitor?.Plugins?.Browser;
      if(B?.open){try{await B.open({url});return;}catch{}}
      window.open(url,'_system');
      return;
    }
    window.open(url,'_blank','noopener');
  }

  // رسالة مرتجع جاهزة على واتساب العميل
  async function whatsappReturn(r:any){
    if(!r)return;
    const sale=retPool.find((z:any)=>z.sale_id===r.sale_id);
    let num=waNumber(sale?.customer_phone||'');
    if(num.length<10){const typed=await askText('رقم واتساب العميل (مثال 01012345678):','');if(!typed)return;num=waNumber(typed);}
    if(num.length<10){setMessage('رقم الواتساب مش مظبوط.');return;}
    const lines=['REMONTADA SPORTSWEAR','مرتجع','--------------------------------',
      'فاتورة: '+(sale?.receipt_number||'—'),
      'التاريخ: '+new Date(r.created_at||Date.now()).toLocaleString('ar-EG')];
    if(sale?.customer_name)lines.push('العميل: '+sale.customer_name);
    lines.push('--------------------------------',String(r.product_title||''),String(r.variant_label||''));
    lines.push('الكمية المرتجعة: '+r.quantity);
    lines.push('المبلغ المرتجع: '+money(r.refund_amount));
    lines.push('طريقة الرد: '+(r.refund_method==='cash'?'كاش من الدرج':'تحويل أو بطاقة'));
    if(r.reason)lines.push('السبب: '+r.reason);
    lines.push('','تم تسجيل المرتجع في الكاشير.');
    const url='https://wa.me/'+num+'?text='+encodeURIComponent(lines.join('\n'));
    try{await openWaUrl(url);setMessage('اتفتح واتساب برسالة المرتجع، دوس إرسال.');}
    catch(err:any){setMessage(err.message||'تعذر فتح واتساب');}
  }

  async function whatsappReceipt(r:any){
    if(!r)return;
    let num=waNumber(r.customerPhone);
    if(num.length<10){const typed=await askText('رقم واتساب العميل (مثال 01012345678):','');if(!typed)return;num=waNumber(typed);}
    if(num.length<10){setMessage('رقم الواتساب مش مظبوط.');return;}
    const url='https://wa.me/'+num+'?text='+encodeURIComponent(receiptText(r));
    try{
      await openWaUrl(url);
      setMessage('اتفتح واتساب برسالة الفاتورة، دوس إرسال.');
    }catch(err:any){setMessage(err.message||'تعذر فتح واتساب');}
  }

  // زرار واتساب PDF: بيعمل ملف الفاتورة وبعدين يفتح مشاركة الملف نفسه (واتساب أول القايمة)
  async function whatsappReceiptPdf(r:any){
    if(!r)return;
    if(!isNative()){
      // ويندوز والمتصفح: مفيش طريقة تربط ملف بمحادثة واتساب من البرنامج، فبنحفظ الـPDF وبنفتح رسالة الواتساب بالنص
      await saveReceiptPdf(r);
      await whatsappReceipt(r);
      return;
    }
    try{
      const c=receiptCanvasJpeg(r);const bytes=jpegToPdfBytes(c.data,c.W,c.H);const name='فاتورة-'+r.receiptNumber+'.pdf';
      let b64='';for(let i=0;i<bytes.length;i+=0x8000)b64+=String.fromCharCode(...bytes.subarray(i,i+0x8000));b64=btoa(b64);
      const fs=await import(/* @vite-ignore */ '@capacitor/filesystem');
      const res=await fs.Filesystem.writeFile({path:name,data:b64,directory:fs.Directory.Cache,recursive:true});
      const sh=await import(/* @vite-ignore */ '@capacitor/share');
      await sh.Share.share({title:name,text:'فاتورة '+r.receiptNumber,dialogTitle:'ابعت الفاتورة PDF على واتساب',url:res.uri});
      setMessage('اختار واتساب من القايمة وهتتبعت الفاتورة PDF.');
    }catch(err:any){setMessage(err.message||'تعذر إرسال الفاتورة PDF');}
  }

  async function exportTextFile(filename,content,mime) {
    if(isNative()) {
      try {
        const fs=await import(/* @vite-ignore */ '@capacitor/filesystem');
        const result=await fs.Filesystem.writeFile({path:filename,data:content,directory:fs.Directory.Documents,recursive:true});
        try{const sh=await import(/* @vite-ignore */ '@capacitor/share');await sh.Share.share({title:filename,url:result.uri});}catch{}
        setMessage('تم حفظ الملف في مستندات الجهاز: '+filename);
        return;
      } catch(err){ setMessage('تعذر حفظ الملف على الجهاز: '+(err.message||'')); return; }
    }
    const blob=new Blob([content],{type:mime||'application/json;charset=utf-8'});
    const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename;a.click();URL.revokeObjectURL(url);
  }

  async function backupNow() {
    try {
      if(hasDesktopPrint()&&window.remontadaDesktop?.backupExport) {
        const res=await desktop.backupExport();
        if(res?.canceled) return;
        setMessage('تم حفظ النسخة الاحتياطية: '+(res?.path||''));
        return;
      }
      const data=await desktop.exportData?await desktop.exportData():null;
      if(!data) throw new Error('التصدير غير متاح على هذا الجهاز');
      await exportTextFile('remontada-pos-backup-'+new Date().toISOString().slice(0,10)+'.json',JSON.stringify({exported_at:new Date().toISOString(),app:'REMONTADA POS',...data},null,2));
    } catch(err){ setMessage(err.message||'تعذر إنشاء النسخة الاحتياطية'); }
  }

  async function doReset(){
    if(resetWord.trim()!=='تصفير'){setMessage('اكتب كلمة «تصفير» بالظبط للتأكيد.');return;}
    setBusy(true);
    try{
      const bridge=window.remontadaDesktop;
      let backupPath='';let cleared:any[]=[];
      if(bridge?.resetData){
        const res:any=await bridge.resetData(resetScope);
        if(res?.canceled){setMessage('اتلغى التصفير — لازم تختار مكان النسخة الاحتياطية الأول.');setBusy(false);return;}
        if(res?.blocked){setMessage(res.message||'فيه حركات لسه ما اترفعتش للسيرفر.');setBusy(false);return;}
        backupPath=res?.path||'';cleared=res?.cleared||[];
        if(res?.snapshot)applySnapshot(res.snapshot);
      } else {
        const data=await (desktop as any).exportData?.();
        const d=new Date(),p2=(n:number)=>String(n).padStart(2,'0');
        const stamp=d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate())+'_'+p2(d.getHours())+'-'+p2(d.getMinutes());
        await exportTextFile('remontada-pos-backup-'+stamp+'.json',JSON.stringify({exported_at:d.toISOString(),app:'REMONTADA POS',...(data||{})},null,2));
        const res:any=await (desktop as any).resetData?.(resetScope);
        if(res?.blocked){setMessage(res.message||'فيه حركات لسه ما اترفعتش للسيرفر.');setBusy(false);return;}
        cleared=res?.cleared||[];
        if(res?.snapshot)applySnapshot(res.snapshot);
      }
      const lines=cleared.filter(x=>x.count>0).map(x=>x.label+': '+x.count).join(' · ');
      setResetOpen(false);setResetWord('');
      setMessage('تم التصفير. النسخة الاحتياطية محفوظة في: '+(backupPath||'ملف على الجهاز')+' — اللي اتمسح: '+(lines||'مفيش حاجة كانت متسجلة')+'. ملاحظة: بيانات الموقع (المتجر والتقارير المركزية) ما اتمسحتش.');
      try{await loadPending();}catch{}
    }catch(err:any){setMessage(err?.message||'تعذر تصفير البيانات');}
    finally{setBusy(false);}
  }


  async function loadPrinters() {
    try {
      const list=await window.remontadaDesktop?.listPrinters?.()||[];
      setPrinters(list);
      if(!list.length) setMessage('لم يتم العثور على طابعات مثبتة على Windows. ثبّت تعريف الطابعة الحرارية أولاً.');
    } catch(err){ setMessage('تعذر قراءة الطابعات: '+(err.message||'')); }
  }

  async function testPrint() {
    const test={receiptNumber:'TEST-'+Date.now().toString().slice(-6),date:new Date().toLocaleString('ar-EG'),items:[{title:'اختبار طباعة',label:'—',code:'—',qty:1,price:0}],subtotal:0,discount:0,total:0,paymentMethod:'other',customerName:'',customerPhone:'',couponCode:''};
    await printReceiptFlow(test);
  }

  async function addStock(e) {
    e.preventDefault();
    const p=products.find(x=>String(x.id)===restock.productId),v=p?.variants?.find(x=>String(x.id)===restock.variantId);
    const qty=Math.floor(Number(restock.qty));
    if(!p||!v||qty<=0)return;
    setBusy(true);
    const payload={event_id:id(),product_id:String(p.id),variant_id:String(v.id),product_title:p.title,variant_label:variantLabel(v),sku:variantCode(p,v),quantity_delta:qty,note:'توريد من برنامج الكاشير'};
    try {
      const snap=await desktop.addStock(payload);applySnapshot(snap);
      if(session&&navigator.onLine){
        const synced=await syncPending(session);
        setMessage(synced?'تمت إضافة الكمية ومزامنتها.':'تم حفظ التوريد محليًا، والمزامنة متوقفة مؤقتًا حتى حل تعارض المخزون.');
      } else setMessage('تم حفظ التوريد محليًا وسيُزامن عند عودة الإنترنت.');
    } catch(err){setMessage(err.message||'تعذر إضافة المخزون');}
    finally{setBusy(false);}
  }

  function openProductEditor(p) {
    setEditingId(p?.id||'');
    setProductForm(p?{title:p.title,modelCode:p.modelCode||'',basePrice:String(p.basePrice||0),categoryId:p.categoryId||'other',gender:p.gender||'unisex',description:String(p.description||''),brand:String(p.brand||'REMONTADA'),variants:(p.variants||[]).map(v=>({id:String(v.id),size:v.size||'',colorName:v.colorName||'',colorHex:v.colorHex||'',qty:String(Number(stock[String(p.id)+':'+String(v.id)]?.quantity??v.stockQty??0)),orig:Number(stock[String(p.id)+':'+String(v.id)]?.quantity??v.stockQty??0),isNew:false})),imageItems:(p?.images||[]).map((u:any,k:number)=>({id:'old-'+k,url:typeof u==='string'?u:(u?.url||''),file:null})),mainIndex:0,supportsNamePrinting:p?.supportsNamePrinting===true}:{title:'',modelCode:'',basePrice:'',categoryId:'tshirts',gender:'men',description:'',brand:'REMONTADA',variants:[{id:id(),size:'',colorName:'',colorHex:'',qty:'0',orig:0,isNew:true}],imageItems:[],mainIndex:0,supportsNamePrinting:false});
    setManageOpen(true);
  }
  function showFormError(m:string){
    setMessage(m);
    setTimeout(()=>{const el=document.querySelector('.notice-bar') as any;if(el&&el.scrollIntoView)el.scrollIntoView({block:'center'});},40);
  }
  async function saveProduct(e) {
    e.preventDefault();
    try {
      const p=products.find(x=>x.id===editingId);
      const rows=productForm.variants.filter(r=>String(r.size).trim()||String(r.colorName).trim());
      if(!String(productForm.title||'').trim()){showFormError('اكتب اسم القطعة الأول.');return;}
      if(!String(productForm.modelCode||'').trim()){showFormError('اكتب رقم / كود الموديل.');return;}
      if(!(num(productForm.basePrice)>0)){showFormError('اكتب سعر صحيح أكبر من صفر.');return;}
      if(!rows.length){showFormError('ضيف مقاس أو لون واحد على الأقل بالكمية.');return;}
      const variants=rows.map(r=>{const size=String(r.size).trim(),colorName=String(r.colorName).trim();const old=p?.variants?.find(x=>String(x.id)===String(r.id));return {...(old||{}),id:r.id,size,colorName,colorHex:String(r.colorHex||colorHexOf(colorName)||''),stockQty:Math.max(0,Math.floor(num(r.qty))),variantCode:productForm.modelCode+(size?'-'+size:'')+(colorName&&rows.filter(z=>String(z.size).trim()===size).length>1?'-'+colorName:'')};});
      const ns=Array.from(new Set([...sizeLib,...rows.map(r=>String(r.size).trim()).filter(z=>z&&!allSizes.includes(z))]));
      if(ns.length!==sizeLib.length){setSizeLib(ns);lsSet('remontada-pos-sizes',ns);}
      const nc=[...colorLib];for(const r of rows){const n=String(r.colorName).trim();if(n&&!allColors.some((c:any)=>c.name===n)&&!nc.some((c:any)=>c.name===n))nc.push({name:n,hex:r.colorHex||'#888888'});else if(n&&r.colorHex&&nc.some((c:any)=>c.name===n)){const c=nc.find((c:any)=>c.name===n);c.hex=r.colorHex;}}
      if(nc.length!==colorLib.length||rows.some(r=>r.colorHex&&String(r.colorName).trim()&&nc.some((c:any)=>c.name===String(r.colorName).trim()))){setColorLib(nc);lsSet('remontada-pos-colors',nc);}
      const productId=editingId||id();
      // صور المنتج: أي عدد — الرئيسية الأول، وكل صورة تتضغط قبل الرفع
      const imgItems=[...(productForm.imageItems||[])];
      const mainIdx=imgItems.length?Math.min(Math.max(0,Number(productForm.mainIndex)||0),imgItems.length-1):0;
      const ordered=imgItems.length?[imgItems[mainIdx],...imgItems.filter((_:any,k:number)=>k!==mainIdx)]:imgItems;
      const images:string[]=[];
      const failedImages:string[]=[];
      for(const it of ordered){
        if(it?.file){
          try{const url=await uploadProductImage(it.file,productId,session);if(url)images.push(url);else failedImages.push(String(it.name||'صورة'));}
          catch(imgErr:any){failedImages.push(String(it.name||'صورة')+' — '+(imgErr?.message||'تعذر الرفع'));}
        }
        else if(it?.url)images.push(it.url);
      }
      if(session&&navigator.onLine) await ensureStoreCategory(productForm.categoryId,session);
      const productPayload={...(p||{}),id:productId,title:productForm.title,modelCode:productForm.modelCode,basePrice:num(productForm.basePrice),categoryId:productForm.categoryId,brand:String(productForm.brand||'').trim()||'REMONTADA',sportId:p?.sportId||'sport-apparel',gender:productForm.gender||'unisex',description:String(productForm.description||'').trim(),images,isActive:p?.isActive??true,supportsNamePrinting:!!productForm.supportsNamePrinting,variants};
      let snap=await desktop.saveProduct(productPayload);
      const qtyFails:string[]=[];
      for(const r of rows){
        if(r.isNew) continue;
        const nq=Math.max(0,Math.floor(num(r.qty)));
        const d=nq-Number(r.orig);
        if(d===0) continue;
        try{
          snap=await desktop.adjustStock({event_id:id(),movement_id:id(),product_id:productId,variant_id:r.id,quantity_delta:d,target_quantity:nq,product_title:String(productForm.title||''),variant_label:[r.size,r.colorName].filter(Boolean).join(' / '),sku:'',note:'تعديل الكمية من شاشة المنتج'});
        }catch(err:any){
          qtyFails.push(String(r.size||'')+(r.colorName?' / '+r.colorName:'')+' — '+(err?.message||'تعذر حفظ الكمية'));
        }
      }
      const qtyWarn=qtyFails.length?(' لكن الكمية ما اتسجلتش في: '+qtyFails.join('، ')+'. سجّلها من «تسوية الجرد» أو جرّب تاني.'):'';
      applySnapshot(snap);setManageOpen(false);
      if(failedImages.length){
        const why=String(failedImages[0]||'');
        const hint=/دخول الإدارة/.test(why)?' سجّل دخول الإدارة وبعدها احفظ المنتج تاني.':' جرّب صورة بصيغة JPG أو PNG.';
        setMessage('اتحفظ المنتج، بس '+(failedImages.length)+' صورة ما اترفعتش ('+why+').'+hint+qtyWarn);
        // مهم: نعمل تحديث للمخزون المركزي حتى لو الصور فشلت، عشان مقاسات المنتج الجديد
        // تتسجل في مخزون الموقع فورًا وما تظهرش «نفد» في المتجر
        if(session&&navigator.onLine){const ok=await syncPending(session);if(ok) await refreshData(session);}
        return;
      }
      if(session&&navigator.onLine){const ok=await syncPending(session);if(ok){await refreshData(session);setMessage('تم حفظ المنتج ومزامنته مع الموقع.'+qtyWarn);}else setMessage('تم حفظ المنتج محليًا وسيُزامن عند عودة الاتصال.'+qtyWarn);}
      else setMessage('تم حفظ المنتج محليًا وسيظهر على الموقع بعد عودة الإنترنت والمزامنة.'+qtyWarn);
    } catch(err:any){showFormError(err?.message||'تعذر حفظ المنتج');}
  }
  async function archiveProduct(p) {
    const currentlyArchived=p.isActive===false;
    if(!window.confirm(currentlyArchived?'إعادة تفعيل المنتج ليظهر في الكاشير؟':'إخفاء المنتج من البيع؟ ستظل الفواتير والمخزون التاريخي محفوظين.')) return;
    try {
      const snap=await desktop.saveProduct({...p,isActive:currentlyArchived});
      applySnapshot(snap);
      if(session&&navigator.onLine){const ok=await syncPending(session);if(ok){await refreshData(session);setMessage(currentlyArchived?'تمت إعادة تفعيل المنتج.':'تم إخفاء المنتج من البيع مع الاحتفاظ بسجلاته.');}else setMessage('تم حفظ التغيير محليًا والمزامنة معلقة.');}
      else setMessage('تم حفظ حالة المنتج محليًا وستُزامن عند الاتصال.');
    } catch(err){setMessage(err.message||'تعذر تغيير حالة المنتج');}
  }
  async function adjustStockNow(e) {
    e.preventDefault();
    const p=products.find(x=>String(x.id)===adjust.productId),v=p?.variants?.find(x=>String(x.id)===adjust.variantId);
    if(!p||!v)return setMessage('اختر المنتج والمقاس أولاً.');
    try {
      const snap=await desktop.adjustStock({event_id:id(),movement_id:id(),product_id:adjust.productId,variant_id:adjust.variantId,quantity_delta:Number(adjust.delta),note:adjust.note});
      applySnapshot(snap);
      if(session&&navigator.onLine){const ok=await syncPending(session);if(ok){await refreshData(session);setMessage('تم تسجيل الجرد وتحديث رصيد الموقع.');}else setMessage('تم حفظ الجرد محليًا والمزامنة معلقة.');}
      else setMessage('تم حفظ تسوية الجرد محليًا وستُزامن عند عودة الإنترنت.');
    } catch(err){setMessage(err.message||'تعذر تعديل الجرد');}
  }
  function retLeft(saleId:any, it:any){
    const sold=Number(it?.quantity||0);
    const already=(returns||[]).filter((r:any)=>String(r.sale_id)===String(saleId)&&String(r.product_id)===String(it?.product_id)&&String(r.variant_id)===String(it?.variant_id)).reduce((n:number,r:any)=>n+Number(r.quantity||0),0);
    return Math.max(0,sold-already);
  }
  async function recordReturn(e) {
    e.preventDefault();
    const sale=retPool.find(x=>x.sale_id===returnForm.saleId), item=sale?.items?.[Number(returnForm.itemIndex)];
    if(!returnForm.saleId){showFormError('اختر الفاتورة الأول من القايمة.');return;}
    if(!item){showFormError('الفاتورة دي ملهاش أصناف مسجلة — اختار فاتورة تانية.');return;}
    const left=retLeft(returnForm.saleId,item);
    const retQty=Math.floor(num(returnForm.quantity));
    if(!(retQty>=1)){showFormError('اكتب كمية صحيحة (1 أو أكتر).');return;}
    if(left<=0){showFormError('الصنف ده اترجع بالكامل — مفيش باقي منه في الفاتورة دي.');return;}
    if(retQty>left){showFormError('المتبقي من الصنف ده '+left+' قطعة بس.');return;}
    try {
      const snap=await desktop.returnSaleItem({event_id:id(),return_id:id(),sale_id:sale.sale_id,product_id:item.product_id,variant_id:item.variant_id,product_title:item.product_title,variant_label:item.variant_label,quantity:retQty,refund_amount:Number(returnForm.refund||Math.round((Number(item.unit_price)-Number(item.item_discount||0)/Math.max(1,Number(item.quantity)))*retQty*100)/100),reason:returnForm.reason,restock:returnForm.restock,refund_method:returnForm.refund_method});
      applySnapshot(snap);
      if(session&&navigator.onLine){const ok=await syncPending(session);if(ok){await refreshData(session);setMessage('تم تسجيل المرتجع وتحديث المخزون المركزي.');}else setMessage('تم تسجيل المرتجع محليًا والمزامنة معلقة.');}
      else setMessage('تم تسجيل المرتجع محليًا وسيُزامن عند عودة الإنترنت.');
    } catch(err){setMessage(err.message||'تعذر تسجيل المرتجع');}
  }
  // ===== استبدال منتج بمنتج داخل نفس الفاتورة =====
  function openExchange(sale:any,index:number,item:any){
    const left=retLeft(sale.sale_id,item);
    if(left<=0){setMessage('الصنف ده اترجع بالكامل — مفيش قطع متبقية للاستبدال.');return;}
    setExch({sale_id:sale.sale_id,index,item,left,qty:'1',productId:'',variantId:'',price:'',method:'cash'});
    setMessage('اختار البديل والمقاس، وبعدها أكّد الاستبدال.');
  }
  // مدخل واضح للاستبدال من كارت الفاتورة نفسه: يفتح الفاتورة ويبدأ استبدال أول صنف لسه فيه قطع متبقية
  function startExchange(sale:any){
    const items=sale.items||[];
    const idx=items.findIndex((it:any)=>retLeft(sale.sale_id,it)>0);
    if(idx<0){setMessage('كل أصناف الفاتورة دي اترجعت — مفيش قطع متبقية للاستبدال.');return;}
    setOpenInv(String(sale.sale_id));
    openExchange(sale,idx,items[idx]);
  }
  function exchValues(){
    if(!exch)return {qty:0,outValue:0,inValue:0,diff:0,price:0,ok:false};
    const qty=Math.max(0,Math.min(Number(exch.left)||0,Math.floor(Number(exch.qty)||0)));
    const p=products.find((z:any)=>String(z.id)===String(exch.productId));
    const price=Number(exch.price===''?(p?.basePrice??0):exch.price)||0;
    const outValue=Math.round(effectiveUnitPriceOf(exch.item)*qty*100)/100;
    const inValue=Math.round(price*qty*100)/100;
    return {qty,outValue,inValue,diff:Math.round((inValue-outValue)*100)/100,price,ok:!!exch.productId&&!!exch.variantId&&qty>0};
  }
  async function doExchange(sale:any){
    if(!exch)return;
    const p=products.find((z:any)=>String(z.id)===String(exch.productId));
    const v=(p?.variants||[]).find((z:any)=>String(z.id)===String(exch.variantId));
    if(!p||!v){setMessage('اختار الصنف البديل والمقاس الأول.');return;}
    const vals=exchValues();
    if(!vals.ok||vals.qty<1){setMessage('الكمية لازم تكون من 1 لـ '+exch.left+'.');return;}
    if(!Number.isFinite(vals.price)||vals.price<0){setMessage('سعر البديل غير صحيح.');return;}
    const fn=(desktop as any)?.exchangeSaleItem;
    if(typeof fn!=='function'){setMessage('نسخة الكاشير المثبتة قديمة — حدّث البرنامج من تبويب «التحديثات» الأول.');return;}
    const diffMsg=vals.diff>0?'تحصيل '+money(vals.diff)+' من العميل':vals.diff<0?'رد '+money(-vals.diff)+' للعميل':'مفيش فرق مبلغ';
    if(!window.confirm('تأكيد الاستبدال؟\nرجع: '+exch.item.product_title+' — '+exch.item.variant_label+' × '+vals.qty+'\nخد: '+p.title+' — '+variantLabel(v)+' × '+vals.qty+'\n'+diffMsg))return;
    setBusy(true);
    try{
      const snap=await fn({exchange_id:id(),sale_id:sale.sale_id,index:exch.index,quantity:vals.qty,new_product_id:p.id,new_variant_id:v.id,new_unit_price:vals.price,method:exch.method||'cash',actor:email||'admin'});
      applySnapshot(snap); setExch(null); setInvTick(n=>n+1);
      await loadInvEdits(sale.sale_id);
      if(session&&navigator.onLine){const ok=await syncPending(session);setMessage(ok?'تم الاستبدال ومزامنته مع الموقع. '+diffMsg:'تم الاستبدال على الجهاز، والمزامنة معلقة. '+diffMsg);}
      else setMessage('تم الاستبدال على الجهاز وسيُزامن عند عودة الإنترنت. '+diffMsg);
    }catch(err){setMessage(err.message||'تعذر الاستبدال');}
    finally{setBusy(false);}
  }
  // ===== مرتجع لأكتر من صنف في نفس الوقت =====
  function pickRefundValue(it:any,qty:number){const q=Math.floor(Number(qty)||0);if(q<=0)return 0;return Math.round(effectiveUnitPriceOf(it)*q*100)/100;}
  async function recordBatchReturn(){
    if(!retBatchSale){showFormError('اختار الفاتورة الأول.');return;}
    if(!retBatchLines.length){showFormError('علّم على صنف واحد على الأقل واكتب كميته.');return;}
    const fn=(desktop as any)?.batchReturnItems;
    if(typeof fn!=='function'){setMessage('نسخة الكاشير المثبتة قديمة — حدّث البرنامج من تبويب «التحديثات» الأول.');return;}
    const batchId=id();
    const lines=retBatchLines.map((l:any)=>({return_id:id(),event_id:id(),product_id:l.it.product_id,variant_id:l.it.variant_id,product_title:l.it.product_title,variant_label:l.it.variant_label,quantity:l.qty,refund_amount:l.refund}));
    if(!window.confirm('تأكيد المرتجع؟\n'+lines.map((l:any)=>l.product_title+' — '+l.variant_label+' × '+l.quantity).join('\n')+'\nإجمالي الاسترداد: '+money(retBatchTotal)))return;
    setBusy(true);
    try{
      const snap=await fn({sale_id:retBatchSale.sale_id,batch_id:batchId,lines,reason:retBatchForm.reason,restock:retBatchForm.restock,refund_method:retBatchForm.refund_method});
      applySnapshot(snap);
      const receipt:any={kind:'return',title:'إيصال مرتجع',receiptNumber:'RET-'+String(batchId).replace(/-/g,'').slice(-8),date:new Date().toLocaleString('ar-EG'),
        items:lines.map((l:any)=>({title:l.product_title,label:l.variant_label,code:'',qty:l.quantity,price:Math.round((Number(l.refund_amount)/Math.max(1,Number(l.quantity)))*100)/100,disc:0})),
        subtotal:retBatchTotal,discount:0,total:retBatchTotal,paymentMethod:'',customerName:retBatchSale.customer_name||'',customerPhone:retBatchSale.customer_phone||'',
        returnMethod:retBatchForm.refund_method,reason:retBatchForm.reason,saleNumber:retBatchSale.receipt_number};
      setLastReturnReceipt(receipt); setRetPick({});
      if(session&&navigator.onLine){const ok=await syncPending(session);setMessage(ok?'تم تسجيل مرتجع '+lines.length+' صنف بإجمالي '+money(retBatchTotal)+' ومزامنته مع الموقع.':'تم تسجيل المرتجع على الجهاز، والمزامنة معلقة.');}
      else setMessage('تم تسجيل المرتجع على الجهاز وسيُزامن عند عودة الإنترنت.');
      void printReceiptFlow(receipt);
    }catch(err){setMessage(err.message||'تعذر تسجيل المرتجع');}
    finally{setBusy(false);}
  }
  async function recordExpense(e) {
    e.preventDefault();
    try {
      const snap=await desktop.addExpense({event_id:id(),expense_id:id(),...expenseForm,amount:Number(expenseForm.amount)});applySnapshot(snap);
      if(session&&navigator.onLine){const ok=await syncPending(session);setMessage(ok?'تم حفظ المصروف ومزامنته مع التقارير المركزية.':'تم حفظ المصروف محليًا والمزامنة معلقة.');}
      else setMessage('تم حفظ المصروف محليًا وسيُزامن عند عودة الإنترنت.');
      setExpenseForm({title:'',amount:'',category:'عام',note:'',paid_from:'drawer'});
    } catch(err){setMessage(err.message||'تعذر حفظ المصروف');}
  }
  async function logout() {
    try{await supabase.auth.signOut();}catch{}
    await desktop?.logout();setSession(null);setAuthorized(false);setProducts([]);setStock({});setCart([]);setPending(0);
  }

  // بيانات التقفيلة اليومية — كلها من سجلات الجهاز الحقيقية
  const zSales=useMemo(()=>sales.filter(s=>sameDay(s.created_at,zDate)),[sales,zDate]);
  const zReturns=useMemo(()=>returns.filter(r=>sameDay(r.created_at,zDate)),[returns,zDate]);
  const zExpenses=useMemo(()=>expenses.filter(x=>sameDay(x.created_at,zDate)),[expenses,zDate]);
  const zExch=exchangeAdjust(exchanges as any[],sales as any[],(iso:any)=>sameDay(iso,zDate));
  const zExchToday=(exchanges as any[]).filter((e:any)=>sameDay(e.at,zDate)).length;
  const zGross=Math.round((zSales.reduce((n,s)=>n+Number(s.total||0),0)+Number(zExch.total||0))*100)/100;
  const zRefunds=zReturns.reduce((n,r)=>n+Number(r.refund_amount||0),0);
  const zExpTotal=zExpenses.reduce((n,x)=>n+Number(x.amount||0),0);
  const zByPayment={}; for(const s of zSales){const k=s.payment_method||'cash';zByPayment[k]=(zByPayment[k]||0)+Number(s.total||0);}
  for(const [k,v] of Object.entries(zExch.byMethod)) zByPayment[k]=Math.round(((zByPayment[k]||0)+Number(v||0))*100)/100;
  const zItems={}; for(const s of zSales) for(const it of s.items||[]){const k=it.product_title;zItems[k]=(zItems[k]||0)+Number(it.quantity||0);}
  const zTop=Object.entries(zItems).sort((a,b)=>b[1]-a[1]).slice(0,5);
  const zNetType=netBreakdown(zSales,zReturns,(pid:any)=>categoryName(products.find((x:any)=>String(x.id)===String(pid))?.categoryId||'other'));
  const zNetSection=netBreakdown(zSales,zReturns,(pid:any)=>sectionName(products.find((x:any)=>String(x.id)===String(pid))?.gender||'unisex'));
  const zByType=zNetType.rows,zBySection=zNetSection.rows;

  // الدرج: رصيد أول اليوم + كاش المبيعات − مرتجعات الكاش − المصروفات المدفوعة من الدرج
  const zCashSales=Number(zByPayment['cash']||0);
  const zCashRefunds=zReturns.filter((r:any)=>String(r.refund_method||'unknown')==='cash').reduce((n:number,r:any)=>n+Number(r.refund_amount||0),0);
  const zOtherRefunds=zRefunds-zCashRefunds;
  const zDrawerExp=zExpenses.filter((x:any)=>String(x.paid_from||'unknown')==='drawer').reduce((n:number,x:any)=>n+Number(x.amount||0),0);
  const zNonDrawerExp=zExpTotal-zDrawerExp;
  const zUnknownExp=zExpenses.filter((x:any)=>String(x.paid_from||'unknown')==='unknown').reduce((n:number,x:any)=>n+Number(x.amount||0),0);
  const zOpening=Number(closeForm.opening||0)||0;
  const zExpectedCash=Math.round((zOpening+zCashSales-zCashRefunds-zDrawerExp)*100)/100;
  const zUnknownRefunds=zReturns.filter((r:any)=>!['cash','other'].includes(String(r.refund_method||'unknown'))).length;
  const zEstimate=zUnknownRefunds>0||zUnknownExp>0;
  const zDiff=closeForm.counted===''?null:Math.round((Number(closeForm.counted)-zExpectedCash)*100)/100;
  async function loadClosings(){
    try{ const rows=await (desktop as any)?.closings?.({limit:60}); if(Array.isArray(rows)) setCloseList(rows); }catch{}
  }
  useEffect(()=>{ if(tab==='zreport') void loadClosings(); },[tab]);
  async function saveClosing(){
    const counted=Number(closeForm.counted);
    if(!Number.isFinite(counted)||counted<0){setMessage('اكتب المبلغ المعدود.');return;}
    setBusy(true);
    try{
      await (desktop as any).saveClosing({day:zDate,expected_cash:zExpectedCash,counted_cash:counted,sales_total:zGross,returns_total:zRefunds,expenses_total:zExpTotal,net:zGross-zRefunds-zExpTotal,note:closeForm.note,actor:email||'admin',opening_cash:zOpening,cash_refunds:zCashRefunds,drawer_expenses:zDrawerExp,basis:zEstimate?'estimated':'drawer'});
      setCloseForm({opening:'',counted:'',note:''});
      await loadClosings();
      if(session&&navigator.onLine){await syncPending(session);}
      setMessage('تم حفظ تقفيلة '+zDate+(zEstimate?' — المتوقع (تقديري) ':' — المتوقع ')+money(zExpectedCash)+' والمعدود '+money(counted)+'.');
    }catch(err){setMessage(err.message||'تعذر حفظ التقفيلة');}
    finally{setBusy(false);}
  }
  function exportZCsv(){
    const rows=[['التقرير اليومي',zDate],[],['إجمالي المبيعات',zGross],['المرتجعات',zRefunds],['المصروفات',zExpTotal],['الصافي',zGross-zRefunds-zExpTotal],[],['طريقة الدفع','الإجمالي']];
    for(const k of Object.keys(zByPayment)) rows.push([PAYMENT_LABELS[k]||k,zByPayment[k]]);
    rows.push([],['الفاتورة','الوقت','العميل','طريقة الدفع','الإجمالي']);
    for(const s of zSales) rows.push([s.receipt_number,new Date(s.created_at).toLocaleTimeString('ar-EG'),s.customer_name||'',PAYMENT_LABELS[s.payment_method]||s.payment_method,s.total]);
    const csv='﻿'+rows.map(r=>r.map(c=>'"'+String(c??'').replace(/"/g,'""')+'"').join(',')).join('\n');
    exportTextFile('remontada-zreport-'+zDate+'.csv',csv,'text/csv;charset=utf-8');
  }

  // ===== تقارير أي فترة: مبيعات وأفضل أصناف وأفضل عملاء =====
  async function loadReport(){
    setRptBusy(true);
    try{
      const from=rptFrom?rptFrom+'T00:00:00':'';
      const to=rptTo?new Date(new Date(rptTo+'T00:00:00').getTime()+86400000).toISOString():'';
      const api:any=desktop;
      let rows:any=null;
      if(api?.invoices){ try{ rows=await api.invoices({from,to,limit:1000}); }catch{ rows=null; } }
      if(!Array.isArray(rows)){
        const f=from?new Date(from).getTime():0, t=to?new Date(to).getTime():Infinity;
        rows=((sales as any[])||[]).filter(x=>{const ts=new Date(x.created_at).getTime();return ts>=f&&ts<t;});
      }
      setRptRows(rows);
    }catch(err){ setMessage(err.message||'تعذر تحميل التقرير'); }
    finally{ setRptBusy(false); }
  }
  useEffect(()=>{ if(tab==='analytics') void loadReport(); },[tab,rptFrom,rptTo]);
  const rptRangeOk=(()=>{ if(rptFrom&&rptTo&&rptFrom>rptTo) return false; return true; })();
  const rptSales=useMemo(()=>((rptRows||[]) as any[]).filter(x=>!x.voided_at&&!x.cancelled_at),[rptRows]);
  const rptInRange=useMemo(()=>{ const f=rptFrom?new Date(rptFrom+'T00:00:00').getTime():0; const t=rptTo?new Date(rptTo+'T00:00:00').getTime()+86400000:Infinity; return (arr:any[])=>arr.filter(x=>{const ts=new Date(x.created_at).getTime();return ts>=f&&ts<t;}); },[rptFrom,rptTo]);
  const rptReturns=rptInRange(returns as any[]), rptExpenses=rptInRange(expenses as any[]);
  const rptGross=rptSales.reduce((n:number,x:any)=>n+Number(x.total||0),0);
  const rptDisc=rptSales.reduce((n:number,x:any)=>n+Number(x.discount||0),0);
  const rptRefunds=rptReturns.reduce((n:number,x:any)=>n+Number(x.refund_amount||0),0);
  const rptExp=rptExpenses.reduce((n:number,x:any)=>n+Number(x.amount||0),0);
  const rptPieces=rptSales.reduce((n:number,x:any)=>n+(x.items||[]).reduce((m:number,i:any)=>m+Number(i.quantity||0),0),0);
  const rptAvg=rptSales.length?rptGross/rptSales.length:0;
  const rptPay=(()=>{const m:any={};for(const x of rptSales as any[]){const k=x.payment_method||'cash';m[k]=(m[k]||0)+Number(x.total||0);}return Object.entries(m).sort((a:any,b:any)=>b[1]-a[1]);})();
  const rptTopProducts=(()=>{const m:any={};for(const x of rptSales as any[])for(const i of (x.items||[])){const k=(i.product_title||'صنف')+(i.variant_label?' — '+i.variant_label:'');const o=m[k]||(m[k]={qty:0,value:0});o.qty+=Number(i.quantity||0);o.value+=Number(i.quantity||0)*Number(i.unit_price||0)-Number(i.item_discount||0);}return Object.entries(m).sort((a:any,b:any)=>b[1].qty-a[1].qty).slice(0,12) as any[];})();
  const rptCustomers=(()=>{const m:any={};for(const x of rptSales as any[]){const name=String(x.customer_name||'').trim(),phone=String(x.customer_phone||'').trim();if(!name&&!phone)continue;const k=phone||name;const o=m[k]||(m[k]={name:name||'—',phone,count:0,total:0,last:x.created_at});o.count++;o.total+=Number(x.total||0);if(new Date(x.created_at)>new Date(o.last))o.last=x.created_at;if(name)o.name=name;}return Object.entries(m).sort((a:any,b:any)=>b[1].total-a[1].total).slice(0,12) as any[];})();
  const rptNetType=netBreakdown(rptSales as any[],rptReturns as any[],(pid:any)=>categoryName(products.find((z:any)=>String(z.id)===String(pid))?.categoryId||'other'));
  const rptNetSection=netBreakdown(rptSales as any[],rptReturns as any[],(pid:any)=>sectionName(products.find((z:any)=>String(z.id)===String(pid))?.gender||'unisex'));
  const rptByType=rptNetType.rows as any[],rptBySection=rptNetSection.rows as any[];
  useEffect(()=>{ (async()=>{ try{ const i=await (desktop as any)?.pinInfo?.(); setHasPin(!!i?.hasPin); }catch{} })(); },[]);
  // باسورد لوحة الإدارة: بيتطلب قبل تعديل الفواتير وإلغائها وتطبيق الجرد
  async function askPin(what:string){
    if(Date.now()<pinOkUntil) return true;
    try{ const info=await (desktop as any)?.pinInfo?.(); if(!info?.hasPin) return true; }catch{ return true; }
    const pin=await askText('اكتب باسورد لوحة الإدارة عشان '+what,'',true);
    if(pin===null) return false;
    const ok=await (desktop as any)?.verifyPin?.(pin);
    if(!ok){ window.alert('الباسورد غلط.'); return false; }
    setPinOkUntil(Date.now()+10*60*1000);
    return true;
  }
  async function savePinNow(){
    const pin=await askText('اكتب باسورد لوحة الإدارة (4 لـ 6 أرقام) — هيتطلب قبل تعديل أو إلغاء أي فاتورة','',true);
    if(!pin) return;
    try{ await (desktop as any)?.setPin?.(pin.trim()); setHasPin(true); setPinOkUntil(Date.now()+10*60*1000); setMessage('تم حفظ باسورد لوحة الإدارة على الجهاز.'); }
    catch(err){ setMessage(err.message||'تعذر حفظ الباسورد'); }
  }
  async function clearPinNow(){
    if(!window.confirm('إزالة باسورد لوحة الإدارة؟')) return;
    if(!(await askPin('إزالة الباسورد'))) return;
    try{ await (desktop as any)?.clearPin?.(); setHasPin(false); setMessage('تمت إزالة باسورد لوحة الإدارة.'); }
    catch(err){ setMessage(err.message||'تعذر إزالة الباسورد'); }
  }
  function pickJsonFile(){
    return new Promise<any>((resolve)=>{
      const input=document.createElement('input');input.type='file';input.accept='application/json,.json';
      input.onchange=()=>{const f=input.files&&input.files[0];if(!f)return resolve(null);
        const r=new FileReader();r.onload=()=>{try{resolve(JSON.parse(String(r.result||'')));}catch{setMessage('الملف مش JSON صحيح.');resolve(null);}};r.onerror=()=>resolve(null);r.readAsText(f);};
      input.click();
    });
  }
  async function restoreBackup(){
    if(!window.confirm('استرجاع نسخة احتياطية هيستبدل بيانات الجهاز الحالي باللي في الملف. البرنامج بياخد نسخة أمان من الوضع الحالي الأول. نكمل؟')) return;
    setBusy(true);
    try{
      let res:any=null;
      if(typeof (desktop as any)?.backupRestore==='function'){
        res=await (desktop as any).backupRestore();
        if(!res||res.canceled){setBusy(false);return;}
        applySnapshot(res);
        setMessage('تم استرجاع النسخة الاحتياطية: '+(res.restored?.sales||0)+' فاتورة و'+(res.restored?.products||0)+' منتج. نسخة الأمان اتحفظت في: '+(res.safety||''));
      } else {
        const raw=await pickJsonFile();
        if(!raw){setBusy(false);return;}
        res=await (desktop as any).restoreBackup(raw);
        applySnapshot(res.snapshot);
        setMessage('تم استرجاع النسخة الاحتياطية: '+(res.restored?.sales||0)+' فاتورة و'+(res.restored?.products||0)+' منتج.');
      }
    }catch(err){setMessage(err.message||'تعذر استرجاع النسخة');}
    finally{setBusy(false);}
  }
  async function loadPurchases(){ try{ const rows=await (desktop as any)?.purchases?.({limit:100}); setPurList(Array.isArray(rows)?rows:[]); }catch{ setPurList([]); } }
  useEffect(()=>{ if(tab==='purchases') void loadPurchases(); },[tab]);
  const purTotal=purLines.reduce((n,l)=>n+Number(l.qty)*Number(l.cost),0);
  function addPurLine(){
    const p=products.find(z=>String(z.id)===String(purLine.productId));
    const v=(p?.variants||[]).find(z=>String(z.id)===String(purLine.variantId));
    if(!p||!v){setMessage('اختار الصنف والمقاس.');return;}
    const qty=Math.floor(Number(purLine.qty)||0);
    if(qty<=0){setMessage('اكتب كمية صحيحة.');return;}
    const cost=purLine.cost===''?Number((costs as any)[p.id+':'+v.id]||p.basePrice||0):Number(purLine.cost);
    if(!Number.isFinite(cost)||cost<0){setMessage('اكتب سعر شراء صحيح.');return;}
    setPurLines(ls=>[...ls,{product_id:String(p.id),variant_id:String(v.id),product_title:p.title,variant_label:[v.size,v.colorName].filter(Boolean).join(' / ')||'بدون مقاس',qty,cost}]);
    setPurLine({productId:'',variantId:'',qty:'1',cost:''});
  }
  async function savePurchaseNow(){
    if(!purForm.supplier.trim()){setMessage('اكتب اسم المورد.');return;}
    if(!purLines.length){setMessage('ضيف صنف واحد على الأقل.');return;}
    setBusy(true);
    try{
      const snap=await (desktop as any).savePurchase({supplier:purForm.supplier,invoice_no:purForm.invoice_no,note:purForm.note,paid:Number(purForm.paid||0),items:purLines.map(l=>({product_id:l.product_id,variant_id:l.variant_id,product_title:l.product_title,variant_label:l.variant_label,quantity:l.qty,cost:l.cost}))});
      applySnapshot(snap);
      setPurForm({supplier:'',invoice_no:'',note:'',paid:''});setPurLines([]);
      await loadPurchases();
      if(session&&navigator.onLine){const ok=await syncPending(session);setMessage(ok?'تم حفظ فاتورة الشراء وزاد المخزون واتزامن مع الموقع.':'تم حفظ الفاتورة محليًا والمزامنة معلقة.');}
      else setMessage('تم حفظ الفاتورة محليًا وزاد المخزون، وهتتزامن مع الموقع لما النت يرجع.');
    }catch(err){setMessage(err.message||'تعذر حفظ فاتورة الشراء');}
    finally{setBusy(false);}
  }
  function rptLabel(){ const f=(d:string)=>new Date(d+'T12:00:00').toLocaleDateString('ar-EG',{day:'numeric',month:'long',year:'numeric'}); if(rptFrom&&rptTo) return rptFrom===rptTo?'يوم '+f(rptFrom):'من '+f(rptFrom)+' إلى '+f(rptTo); if(rptFrom) return 'من '+f(rptFrom); if(rptTo) return 'لحد '+f(rptTo); return 'كل الفترات'; }
  function exportReportCsv(){
    const rows:any[]=[['تقرير',rptLabel()],[],['عدد الفواتير',rptSales.length],['إجمالي المبيعات',rptGross],['الخصومات',rptDisc],['المرتجعات',rptRefunds],['المصروفات',rptExp],['الصافي',rptGross-rptRefunds-rptExp],['عدد القطع',rptPieces],['متوسط الفاتورة',Math.round(rptAvg*100)/100],[],['طريقة الدفع','الإجمالي']];
    for(const [k,v] of rptPay as any[]) rows.push([PAYMENT_LABELS[k]||k,v]);
    rows.push([],['الصنف','الكمية','القيمة']);
    for(const [k,v] of rptTopProducts as any[]) rows.push([k,v.qty,v.value]);
    rows.push([],['العميل','الموبايل','عدد الفواتير','الإجمالي','آخر فاتورة']);
    for(const [k,v] of rptCustomers as any[]) rows.push([v.name,v.phone,v.count,v.total,new Date(v.last).toLocaleDateString('ar-EG')]);
    rows.push([],['النوع','القيمة']);
    for(const [k,v] of rptByType as any[]) rows.push([k,v]);
    rows.push([],['القسم','القيمة']);
    for(const [k,v] of rptBySection as any[]) rows.push([k,v]);
    downloadCsv('remontada-report-'+(rptFrom||'all')+'_'+(rptTo||'all'),rows);
  }

  // الجرد: عدّ فعلي لكل صنف ثم تطبيق الفروقات كتسويات جرد عادية (نفس نوع حركة الجرد الموجود)

  function saveHeld(list){setHeld(list);lsSet('remontada-pos-held',list);}
  function holdCart(){
    if(!cart.length)return;
    saveHeld([{id:id(),name:customerName.trim()||'فاتورة معلقة',time:new Date().toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit'}),cart,customerName,customerPhone,couponInput,manualDisc},...held]);
    setCart([]);setAppliedCoupon(null);setCouponInput('');setManualDisc('');setCustomerName('');setCustomerPhone('');setMessage('تم تعليق الفاتورة. استرجعها من «الفواتير المعلقة».');
  }
  function recallHeld(h){
    if(cart.length&&!window.confirm('الفاتورة الحالية ستُستبدل بالمعلقة. متابعة؟'))return;
    setCart(h.cart||[]);setCustomerName(h.customerName||'');setCustomerPhone(h.customerPhone||'');setManualDisc(h.manualDisc||'');setCouponInput(h.couponInput||'');setAppliedCoupon(null);
    saveHeld(held.filter(x=>x.id!==h.id));
  }
  function saleToReceipt(sx){
    return {exchanges:retExchangesOf(sx.sale_id),edits:saleEditTimeline(editsLog,sx),receiptNumber:sx.receipt_number,date:new Date(sx.created_at).toLocaleString('ar-EG'),items:(sx.items||[]).map((it,i)=>({key:String(i),title:it.product_title,label:it.variant_label,code:String(it.variant_id||''),qty:Number(it.quantity),price:Number(it.unit_price),disc:Number(it.item_discount||0)})),subtotal:Number(sx.subtotal||sx.total||0),discount:Number(sx.discount||0),total:Number(sx.total||0),paymentMethod:sx.payment_method,couponCode:sx.discount_code||'',customerName:sx.customer_name||'',customerPhone:sx.customer_phone||''};
  }
  async function saveInvCustomer(){
    if(!editInv)return;
    try{const snap=await desktop.updateSaleCustomer({sale_id:editInv.id,customer_name:editInv.name,customer_phone:editInv.phone});applySnapshot(snap);setEditInv(null);setInvTick(n=>n+1);
      await (desktop as any)?.queueInvoiceEdit?.({sale_id:editInv.id});
      if(session&&navigator.onLine){await syncPending(session);}
      setMessage('تم تعديل بيانات العميل على الفاتورة.');}
    catch(err){setMessage(err.message||'تعذر التعديل');}
  }
  async function loadInvEdits(saleId){
    try{ setInvEdits(await desktop?.saleEdits?.(saleId)||[]); }catch{ setInvEdits([]); }
  }
  async function toggleInv(saleId){
    const next=openInv===saleId?'':saleId;
    if(next&&!(await askPin('تعديل الفاتورة'))) return;
    setOpenInv(next);setInvEdits([]);
    if(next) await loadInvEdits(next);
  }
  async function applyInvoiceDiscount(sale,clear){
    const value=clear?0:Number(discForm.value);
    if(!Number.isFinite(value)||value<0){setMessage('اكتب قيمة خصم صحيحة.');return;}
    setBusy(true);
    try{
      const snap=await desktop.setSaleDiscount({sale_id:sale.sale_id,type:clear?'amount':discForm.type,value,actor:email||'admin'});
      applySnapshot(snap);setInvTick(n=>n+1);
      await (desktop as any)?.queueInvoiceEdit?.({sale_id:sale.sale_id});
      if(session&&navigator.onLine){await syncPending(session);}
      setDiscForm({type:'amount',value:''});
      setMessage(clear?'تم إزالة خصم الفاتورة.':'تم تطبيق خصم الفاتورة وتحديث الإجمالي.');
      await loadInvEdits(sale.sale_id);
    }catch(err){setMessage(err.message||'تعذر تطبيق الخصم');}
    finally{setBusy(false);}
  }
  async function addInvItem(sale){
    if(!sale)return;
    const p=products.find(z=>String(z.id)===String(addLine.productId));
    const v=(p?.variants||[]).find(z=>String(z.id)===String(addLine.variantId));
    if(!p||!v){setMessage('اختر الصنف والمقاس أولًا.');return;}
    const qty=Math.floor(Number(addLine.qty)||0);
    if(qty<=0){setMessage('اكتب كمية صحيحة.');return;}
    const price=Number(addLine.price===''?p.basePrice:addLine.price);
    if(!Number.isFinite(price)||price<0){setMessage('اكتب سعرًا صحيحًا.');return;}
    setBusy(true);
    try{
      const snap=await desktop.addSaleItem({sale_id:sale.sale_id,product_id:p.id,variant_id:v.id,quantity:qty,unit_price:price,actor:email||'admin'});
      applySnapshot(snap);setInvTick(n=>n+1);setAddLine({productId:'',variantId:'',qty:'1',price:''});
      await (desktop as any)?.queueInvoiceEdit?.({sale_id:sale.sale_id});
      if(session&&navigator.onLine){await syncPending(session);}
      setMessage('تمت إضافة الصنف للفاتورة، واتخصم من المخزون.');
      await loadInvEdits(sale.sale_id);
    }catch(err){setMessage(err.message||'تعذر إضافة الصنف');}
    finally{setBusy(false);}
  }
  async function deleteInvItem(sale,index,item){
    if(!sale)return;
    if(!window.confirm('حذف الصنف «'+(item.product_title||'')+'» من الفاتورة وإرجاعه للمخزون؟'))return;
    setBusy(true);
    try{
      const snap=await desktop.deleteSaleItem({sale_id:sale.sale_id,index,restock:true,actor:email||'admin'});
      applySnapshot(snap);setInvTick(n=>n+1);
      await (desktop as any)?.queueInvoiceEdit?.({sale_id:sale.sale_id});
      if(session&&navigator.onLine){await syncPending(session);}
      setMessage('تم حذف الصنف من الفاتورة ورجوعه للمخزون.');
      await loadInvEdits(sale.sale_id);
    }catch(err){setMessage(err.message||'تعذر حذف الصنف');}
    finally{setBusy(false);}
  }
  async function saveItemEdit(){
    if(!editItem)return;
    const price=Number(editItem.price),disc=lineDiscOf(price,Number(editItem.qty||0),editItem.discount);
    if(!Number.isFinite(price)||price<0){setMessage('اكتب سعرًا صحيحًا للقطعة.');return;}
    const rawDisc=String(editItem.discount??'').trim();
    const numericDisc=parseFloat(rawDisc.replace('%','').replace(',','.'));
    if(rawDisc&&!(numericDisc>=0)){setMessage('اكتب خصمًا صحيحًا: مبلغ زي 50 أو نسبة زي 10%.');return;}
    if(!Number.isFinite(disc)||disc<0){setMessage('اكتب خصمًا صحيحًا.');return;}
    if(disc>price*Number(editItem.qty)){setMessage('خصم الصنف أكبر من قيمته.');return;}
    setBusy(true);
    try{
      const snap=await desktop.updateSaleItem({sale_id:editItem.sale_id,index:editItem.index,unit_price:price,item_discount:disc,actor:email||'admin'});
      applySnapshot(snap);setEditItem(null);setInvTick(n=>n+1);
      await (desktop as any)?.queueInvoiceEdit?.({sale_id:editItem.sale_id});
      if(session&&navigator.onLine){await syncPending(session);}
      setMessage(snap&&snap.editSynced===false
        ? 'تم تعديل الصنف في الفاتورة على هذا الجهاز. الفاتورة كانت اترفعت للموقع قبل التعديل، فالمبلغ المركزي عندنا لسه القديم لحد ما نفعّل مزامنة تعديل الفواتير.'
        : 'تم تعديل الصنف في الفاتورة، ولو لسه ما اترفعتش هتترفع بالمبلغ الجديد.');
      await loadInvEdits(editItem.sale_id);
    }catch(err){setMessage(err.message||'تعذر تعديل الصنف');}
    finally{setBusy(false);}
  }
  async function voidSale(sx){
    if(!(await askPin('إلغاء الفاتورة'))) return;
    const groups={};
    for(const it of sx.items||[]){const k=it.product_id+':'+it.variant_id;if(!groups[k])groups[k]={...it,quantity:0};groups[k].quantity+=Number(it.quantity);}
    const todo=[];
    for(const k of Object.keys(groups)){const g=groups[k];const back=returns.filter(r=>r.sale_id===sx.sale_id&&r.product_id===g.product_id&&r.variant_id===g.variant_id).reduce((n,r)=>n+Number(r.quantity||0),0);const left=g.quantity-back;if(left>0)todo.push({g,left});}
    if(!todo.length){setMessage('كل أصناف هذه الفاتورة مرتجعة بالفعل.');return;}
    if(!window.confirm('إلغاء الفاتورة '+sx.receipt_number+'؟ سيتم تسجيل مرتجع لكل الأصناف وإرجاعها للمخزون.'))return;
    const ratio=Number(sx.subtotal)>0?Number(sx.total)/Number(sx.subtotal):1;
    setBusy(true);
    try{
      let snap;
      for(const {g,left} of todo){snap=await desktop.returnSaleItem({event_id:id(),return_id:id(),sale_id:sx.sale_id,product_id:g.product_id,variant_id:g.variant_id,product_title:g.product_title,variant_label:g.variant_label,quantity:left,refund_amount:Math.round(Number(g.unit_price)*left*ratio*100)/100,reason:'إلغاء فاتورة',restock:true});}
      applySnapshot(snap);
      if(session&&navigator.onLine){const ok=await syncPending(session);if(ok){await refreshData(session);setMessage('تم إلغاء الفاتورة وإرجاع المخزون ومزامنته.');}else setMessage('تم إلغاء الفاتورة محليًا والمزامنة معلقة.');}
      else setMessage('تم إلغاء الفاتورة محليًا وستُزامن عند عودة الإنترنت.');
    }catch(err){setMessage(err.message||'تعذر إلغاء الفاتورة');}
    finally{setBusy(false);}
  }
  async function saveExpenseEdit(){
    if(!editExp)return;
    try{const snap=await desktop.updateExpense({expense_id:editExp.id,title:editExp.title,category:editExp.category,note:editExp.note});applySnapshot(snap);setEditExp(null);setMessage('تم تعديل المصروف (الاسم والتصنيف والملاحظة) على هذا الجهاز.');}
    catch(err){setMessage(err.message||'تعذر التعديل');}
  }
  function downloadCsv(name,rows){
    const csv='\ufeff'+rows.map(r=>r.map(c=>'"'+String(c??'').replace(/"/g,'""')+'"').join(',')).join('\n');
    exportTextFile(name+'-'+new Date().toISOString().slice(0,10)+'.csv',csv,'text/csv;charset=utf-8');
  }
  const stockKey=(p,v)=>String(p.id)+':'+String(v.id);
  const exportStockCsv=()=>downloadCsv('remontada-stock',[['المنتج','القسم','المقاس / اللون','الكود','الرصيد'],...products.flatMap(p=>(p.variants||[]).map(v=>[p.title,categoryName(p.categoryId||'other'),variantLabel(v),variantCode(p,v),Number(stock[stockKey(p,v)]?.quantity??v.stockQty??0)]))]);
  const exportCountCsv=()=>downloadCsv('remontada-inventory-count',[['المنتج','المقاس / اللون','الكود','المخزون بالنظام','العدد الفعلي','الفرق'],...countRows.map(r=>{const raw=counts[r.key];const done=raw!==undefined&&raw!=='';return [r.p.title,variantLabel(r.v),r.code,r.sys,done?raw:'',done?Math.floor(Number(raw))-r.sys:''];})]);
  const exportInvoicesCsv=()=>downloadCsv('remontada-invoices',[['الفاتورة','التاريخ','العميل','الموبايل','الدفع','قبل الخصم','الخصم','الإجمالي','الأصناف'],...invRows.map(x=>[x.receipt_number,new Date(x.created_at).toLocaleString('ar-EG'),x.customer_name||'',x.customer_phone||'',PAYMENT_LABELS[x.payment_method]||x.payment_method,x.subtotal??'',x.discount??0,x.total,(x.items||[]).map(i=>i.product_title+' '+i.variant_label+' x'+i.quantity).join(' | ')])]);
  const exportReturnsCsv=()=>downloadCsv('remontada-returns',[['التاريخ','الفاتورة','الصنف','الكمية','الاسترداد','السبب'],...returns.map(r=>[new Date(r.created_at).toLocaleString('ar-EG'),(sales.find(x=>x.sale_id===r.sale_id)||{}).receipt_number||'',(r.product_title||'')+' '+(r.variant_label||''),r.quantity,r.refund_amount,r.reason||''])]);
  const exportExpensesCsv=()=>downloadCsv('remontada-expenses',[['التاريخ','المصروف','التصنيف','القيمة','ملاحظة'],...expenses.map(x=>[new Date(x.created_at).toLocaleString('ar-EG'),x.title,x.category,x.amount,x.note||''])]);
  const exportProductsCsv=()=>downloadCsv('remontada-products',[['المنتج','كود الموديل','القسم','السعر'],...products.map(p=>[p.title,p.modelCode||'',categoryName(p.categoryId||'other'),p.basePrice])]);
  useEffect(()=>{
    if(tab!=='returns')return;
    const api=(desktop as any)?.invoices;if(typeof api!=='function')return;let alive=true;
    Promise.resolve(api({limit:1000})).then((rows:any)=>{if(alive&&Array.isArray(rows))setRetList(rows);}).catch(()=>{});
    return ()=>{alive=false;};
  },[tab,invTick,sales.length,returns.length]);
  // لو الرقم أو الاسم مش في آخر 1000 فاتورة، بنسأل قاعدة الجهاز نفسها بالبحث
  useEffect(()=>{
    if(tab!=='returns')return;
    const api=(desktop as any)?.invoices;const q=retQuery.trim();
    if(typeof api!=='function'||q.length<3){setRetExtra([]);return;}
    let alive=true;
    const t=setTimeout(()=>{Promise.resolve(api({query:q,limit:1000})).then((rows:any[])=>{if(alive&&Array.isArray(rows))setRetExtra(rows);}).catch(()=>{});},350);
    return ()=>{alive=false;clearTimeout(t);};
  },[tab,retQuery,invTick]);
  const retPool=useMemo(()=>{const base=(retList||sales) as any[];const seen=new Set();const out:any[]=[];for(const x of [...(retExtra||[]),...base]){const k=String(x?.sale_id||'');if(!k||seen.has(k))continue;seen.add(k);out.push(x);}return out;},[retList,sales,retExtra]);
  const retRows=useMemo(()=>{
    const terms=retQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if(!terms.length)return retPool.slice(0,60);
    const toLat=(t:any)=>String(t).replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776));
    const onlyDigits=(t:any)=>toLat(t).replace(/\D/g,'');
    // موبايل بأي شكل: 01151013904 أو +201151013904 أو بمسافات وشرطات
    const phoneKey=(t:any)=>{let d=onlyDigits(t);d=d.replace(/^00/,'').replace(/^20/,'').replace(/^0+/,'');return d;};
    const longPhoneTerms=terms.map(phoneKey).filter(t=>t.length>=5);
    const hay=(x:any)=>{const d=new Date(x.created_at);const dd=String(d.getDate()).padStart(2,'0'),mm=String(d.getMonth()+1).padStart(2,'0'),yy=d.getFullYear();
      return [x.receipt_number,x.customer_name,x.customer_phone,String(x.customer_phone||'').replace(/\D/g,''),x.sale_id,x.payment_method,String(x.total),(x.items||[]).map((i:any)=>i.product_title+' '+i.variant_label).join(' '),
        yy+'-'+mm+'-'+dd,dd+'/'+mm+'/'+yy,Number(dd)+'/'+Number(mm)+'/'+yy,dd+'-'+mm+'-'+yy,Number(dd)+'/'+Number(mm),dd+'/'+mm,d.toLocaleDateString('ar-EG'),d.toLocaleDateString('ar-EG',{day:'numeric',month:'long'})].join(' | ').toLowerCase();};
    return retPool.filter(x=>{
      const h=hay(x)+' | '+toLat(hay(x));
      if(terms.every(t=>h.includes(toLat(t))))return true;
      if(!longPhoneTerms.length)return false;
      const ph=onlyDigits(x.customer_phone),pk=phoneKey(x.customer_phone);
      if(!pk)return false;
      return longPhoneTerms.every(t=>pk.includes(t)||ph.includes(t)||pk.endsWith(t));
    }).slice(0,100);
  },[retQuery,retPool]);
  // بحث فوق جدول المرتجعات المسجلة: رقم الفاتورة، اسم العميل، رقم المرتجع، أو اسم الصنف
  const retSaleOf=(r:any)=>(retPool as any[]).find((z:any)=>z.sale_id===r?.sale_id);
  const retListRows=useMemo(()=>{
    const terms=String(retListQuery||'').trim().toLowerCase().split(/\s+/).filter(Boolean);
    if(!terms.length)return returns as any[];
    return (returns as any[]).filter((r:any)=>{
      const s:any=retSaleOf(r);
      const hay=[s?.receipt_number,s?.customer_name,s?.customer_phone,r?.return_id,r?.product_title,r?.variant_label,r?.reason].map(v=>String(v||'').toLowerCase()).join(' ');
      return terms.every(t=>hay.includes(t));
    });
  },[returns,retListQuery,retPool]);
  // ===== المرتجع الجماعي: بنود الفاتورة المختارة =====
  const retBatchSale:any=returnForm.saleId?(retPool as any[]).find((z:any)=>String(z.sale_id)===String(returnForm.saleId)):null;
  const retBatchRows:any[]=((retBatchSale?.items||[]) as any[]).map((it:any,i:number)=>{const left=retLeft(retBatchSale.sale_id,it);const pick=retPick[i]||{checked:false,qty:'1'};return {it,i,left,pick};});
  const retBatchLines:any[]=retBatchRows.filter((r:any)=>r.pick.checked&&r.left>0&&Math.floor(Number(r.pick.qty)||0)>0).map((r:any)=>{const qty=Math.min(r.left,Math.floor(Number(r.pick.qty)||0));return {it:r.it,qty,refund:pickRefundValue(r.it,qty)};});
  const retBatchTotal=Math.round(retBatchLines.reduce((n:number,l:any)=>n+Number(l.refund||0),0)*100)/100;
  const retBatchCount=retBatchLines.reduce((n:number,l:any)=>n+Number(l.qty||0),0);
  const retExchangesOf=(saleId:any)=>(exchanges as any[]).filter((e:any)=>String(e.sale_id)===String(saleId));
  const invRange=useMemo(()=>{const start=invFrom?new Date(invFrom+'T00:00:00').toISOString():'';const end=invTo?new Date(new Date(invTo+'T00:00:00').getTime()+86400000).toISOString():'';return {start,end};},[invFrom,invTo]);
  // الفواتير من أي تاريخ: بتتجاب من قاعدة الجهاز مباشرة (مش بس آخر 400 يوم اللي في الذاكرة)
  useEffect(()=>{
    if(tab!=='invoices')return;
    const api=(desktop as any)?.invoices;
    if(typeof api!=='function')return;
    let alive=true;
    const timer=setTimeout(()=>{
      Promise.resolve(api({from:invRange.start,to:invRange.end,query:invQuery.trim(),limit:300}))
        .then((rows:any)=>{if(alive&&Array.isArray(rows))setInvList(rows);})
        .catch(()=>{});
    },250);
    return ()=>{alive=false;clearTimeout(timer);};
  },[tab,invRange.start,invRange.end,invQuery,invTick]);
  const invRows=((invList||sales) as any[]).filter(x=>{const q=invQuery.trim().toLowerCase();const okQ=!q||[x.receipt_number,x.customer_name,x.customer_phone].some(v=>String(v||'').toLowerCase().includes(q));const t=new Date(x.created_at).getTime();const okF=!invRange.start||t>=new Date(invRange.start).getTime();const okT=!invRange.end||t<new Date(invRange.end).getTime();return okQ&&okF&&okT;}).slice(0,300);
  const topSellers=(()=>{const m={};for(const x of sales)for(const i of x.items||[]){const k=i.product_title;m[k]=(m[k]||0)+Number(i.quantity||0);}return Object.entries(m).sort((a,b)=>b[1]-a[1]).slice(0,5);})();
  function setCount(key,val){const n={...counts};if(val===''||val==null)delete n[key];else n[key]=val;setCounts(n);lsSet('remontada.pos.count',n);}
  const countRows=useMemo(()=>{
    const q=countQuery.trim().toLowerCase();
    return products.filter(p=>p.isActive!==false).flatMap(p=>(p.variants||[]).map(v=>{const key=String(p.id)+':'+String(v.id);return {p,v,key,sys:Number(stock[key]?.quantity??v.stockQty??0),code:variantCode(p,v)};})).filter(r=>!q||[r.p.title,r.p.modelCode,r.code,r.v.size,r.v.colorName].some(x=>String(x||'').toLowerCase().includes(q)));
  },[products,stock,countQuery]);
  const countedRows=countRows.filter(r=>counts[r.key]!==undefined);
  const countDiffs=countedRows.map(r=>({...r,diff:Math.floor(Number(counts[r.key]))-r.sys})).filter(r=>Number.isFinite(r.diff)&&r.diff!==0);
  async function applyCount(){
    if(!(await askPin('تطبيق فروقات الجرد'))) return;
    if(!countDiffs.length){setMessage('لا توجد فروقات لتطبيقها — كل الأصناف المعدودة مطابقة للمخزون.');return;}
    if(!window.confirm('تطبيق '+countDiffs.length+' فرق جرد على المخزون؟ سيتم تسجيل كل فرق كتسوية جرد.')) return;
    setBusy(true);
    try{
      let snap;
      for(const r of countDiffs){snap=await desktop.adjustStock({event_id:id(),movement_id:id(),product_id:String(r.p.id),variant_id:String(r.v.id),quantity_delta:r.diff,target_quantity:Math.floor(Number(counts[r.key])),product_title:String(r.p.title||''),variant_label:[r.v.size,r.v.colorName].filter(Boolean).join(' / '),sku:String(r.code||''),note:'جرد فعلي'});}
      applySnapshot(snap);setCounts({});lsSet('remontada.pos.count',{});
      if(session&&navigator.onLine){const ok=await syncPending(session);if(ok){await refreshData(session);setMessage('تم تطبيق الجرد ومزامنته مع الموقع.');}else setMessage('تم تطبيق الجرد محليًا والمزامنة معلقة.');}
      else setMessage('تم تطبيق الجرد محليًا وسيُزامن عند عودة الإنترنت.');
    }catch(err){setMessage(err.message||'تعذر تطبيق الجرد');}
    finally{setBusy(false);}
  }

  // التقفيل الشهري — من سجلات الجهاز الحقيقية
  const monthOf=v=>{const d=new Date(v);return isNaN(d)?'':d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');};
  const mSales=mHist?mHist.sales:sales.filter(s=>monthOf(s.created_at)===mMonth);
  const mReturns=mHist?mHist.returns:returns.filter(r=>monthOf(r.created_at)===mMonth);
  const mExpenses=mHist?mHist.expenses:expenses.filter(x=>monthOf(x.created_at)===mMonth);
  const mExch=exchangeAdjust(exchanges as any[],sales as any[],(iso:any)=>monthOf(iso)===mMonth);
  const mGross=mSales.reduce((n,s)=>n+Number(s.total||0),0);
  const mRefunds=mReturns.reduce((n,r)=>n+Number(r.refund_amount||0),0);
  const mExpTotal=mExpenses.reduce((n,x)=>n+Number(x.amount||0),0);
  const fmtDate=v=>{const d=new Date(v);return isNaN(d)?'':d.toLocaleDateString('ar-EG')+' '+d.toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit'});};
  function exportMonthCsv(){
    const rows=[['التقفيل الشهري',mMonth],[],['إجمالي المبيعات',mGross],['فروق استبدال',mExch.total],['المرتجعات',mRefunds],['المصروفات',mExpTotal],['الصافي',mGross+mExch.total-mRefunds-mExpTotal],[]];
    rows.push([],['المرتجعات'],['التاريخ','الصنف','الكمية','قيمة الاسترداد','السبب']);
    for(const r of mReturns) rows.push([fmtDate(r.created_at),r.product_title+' '+(r.variant_label||''),r.quantity,r.refund_amount,r.reason||'']);
    rows.push([],['فواتير الشهر'],['الفاتورة','التاريخ','اسم العميل','الموبايل','طريقة الدفع','الإجمالي']);
    for(const s of mSales) rows.push([s.receipt_number,fmtDate(s.created_at),s.customer_name||'',s.customer_phone||'',PAYMENT_LABELS[s.payment_method]||s.payment_method,s.total]);
    const csv='\ufeff'+rows.map(r=>r.map(c=>'"'+String(c??'').replace(/"/g,'""')+'"').join(',')).join('\n');
    exportTextFile('remontada-monthly-'+mMonth+'.csv',csv,'text/csv;charset=utf-8');
  }

  if(!isAdmin) return <main className="login-shell"><form className="login-card" onSubmit={login}>
    <div className="brand-mark">R</div><p className="eyebrow">REMONTADA SPORTSWEAR</p><h1>كاشير المحل</h1>
    <p className="muted">أول مرة سجّل بحساب الإدارة والإنترنت متصل. بعد التفعيل يمكنك الدخول بكلمة مرور الإدارة المحفوظة على جهاز المحل والعمل دون إنترنت.</p>
    <label>البريد الإلكتروني<input type="email" required value={email} onChange={e=>setEmail(e.target.value)} disabled={!online} placeholder="البريد الإلكتروني للإدارة"/></label>
    <label>كلمة المرور<input type="password" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="كلمة المرور"/></label>
    <button className="primary wide" disabled={busy}>{busy?'جارٍ الدخول...':online?'دخول الكاشير / تفعيل الجهاز':'دخول دون إنترنت'}</button>{message&&<p className="notice">{message}</p>}
  </form></main>;

  return <div className="app-shell">
    <header className="topbar"><div className="brand"><div className="brand-mark small">R</div><div><b>REMONTADA <span>POS</span></b><small>نظام البيع والمخزون المحلي والمركزي</small></div></div>
      <div className="top-actions"><span className={online?'online':'offline'}>{online?<Wifi size={15}/>:<WifiOff size={15}/>} {online?'متصل بالإنترنت':'وضع عدم الاتصال'}</span>
      <span className="queue-count"><CloudUpload size={15}/> حركات معلقة: {pending}</span>
      {!session&&online&&<button className="primary" onClick={()=>setAuthorized(false)}>تسجيل الدخول للمزامنة</button>}
      <button className="ghost" onClick={()=>setLight(v=>!v)}>{light?'🌙 الوضع الغامق':'☀️ الوضع الفاتح'}</button>
      <button className="ghost" onClick={()=>refreshData()} disabled={busy}><RefreshCw size={16}/> مزامنة</button><button className="ghost" onClick={logout}><LogOut size={16}/> خروج</button></div>
    </header>
    <div className="tabs">
      <button className={tab==='sale'?'active':''} onClick={()=>setTab('sale')}><ShoppingCart size={17}/> الكاشير</button>
      <button className={tab==='stock'?'active':''} onClick={()=>setTab('stock')}><Boxes size={17}/> المنتجات والجرد</button>
      <button className={tab==='invoices'?'active':''} onClick={()=>setTab('invoices')}>الفواتير</button>
      <button className={tab==='returns'?'active':''} onClick={()=>setTab('returns')}>المرتجعات</button>
      <button className={tab==='reports'?'active':''} onClick={()=>setTab('reports')}>المصروفات</button>
      <button className={tab==='taxo'?'active':''} onClick={()=>setTab('taxo')}>الأقسام والفئات</button>
      <button className={tab==='purchases'?'active':''} onClick={()=>setTab('purchases')}><Boxes size={17}/> فواتير الشراء</button>
      <button className={tab==='analytics'?'active':''} onClick={()=>setTab('analytics')}><BarChart3 size={17}/> التقارير</button>
      <button className={tab==='zreport'?'active':''} onClick={()=>setTab('zreport')}><BarChart3 size={17}/> تقفيلة اليوم</button>
      <button className={tab==='count'?'active':''} onClick={()=>setTab('count')}><Boxes size={17}/> الجرد</button>
      <button className={tab==='monthly'?'active':''} onClick={()=>setTab('monthly')}><BarChart3 size={17}/> التقفيل الشهري</button>
      <button className={tab==='sync'?'active':''} onClick={()=>setTab('sync')}><CloudUpload size={17}/> المزامنة{pending>0?' ('+pending+')':''}</button>
      <button className={tab==='export'?'active':''} onClick={()=>setTab('export')}><Download size={17}/> تصدير</button>
      <button className={tab==='settings'?'active':''} onClick={()=>setTab('settings')}><Settings size={17}/> الإعدادات</button>
      <button className={tab==='updates'?'active':''} onClick={()=>setTab('updates')}><RefreshCw size={17}/> التحديثات</button>
    </div>
    {message&&<div className="notice-bar"><AlertCircle size={17}/>{message}<button onClick={()=>{if(message.indexOf('تم فتح الكاشير دون إنترنت')===0)lsSet(LS_OFFLINE_NOTICE,true);setMessage('');}}>×</button></div>}
    {tab==='sale'?<div className="workspace">
      <section className="catalog"><div className="section-head"><div><h2>المنتجات</h2><p>ابحث باسم القطعة أو رقم الموديل أو كود المقاس</p></div><span className="count">{visibleProducts.length} منتج</span></div>
        <div className="search"><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){const q=query.trim().toLowerCase();const hits=products.flatMap(p=>(p.variants||[]).map(v=>({p,v})).filter(({p,v})=>[variantCode(p,v),p.modelCode,v.sku].some(x=>String(x||'').toLowerCase()===q)));if(hits.length===1){addToCart(hits[0].p,hits[0].v);setQuery('');}else if(hits.length>1)setMessage('الكود يطابق أكثر من اختيار، استخدم كود المقاس الكامل.');else if(q)setMessage('لم يتم العثور على كود مطابق.');}}} placeholder="اسم القطعة أو الكود مثل 102-L"/></div>
        <div className="cat-chips">{POS_SECTIONS.map(s=><button key={s.id} type="button" className={sectionFilter===s.id?'chip active':'chip'} onClick={()=>setSectionFilter(s.id)}>{s.name}</button>)}</div>
        <div className="cat-chips">{POS_CATEGORIES.map(c=><button key={c.id} type="button" className={catFilter===c.id?'chip active':'chip'} onClick={()=>setCatFilter(c.id)}>{c.name}</button>)}</div>
        <div className="product-grid">{visibleProducts.map(p=><article className="product-card" key={p.id}><div className="product-info">{productImageUrl(p)&&<img className="pos-product-image" src={productImageUrl(p)} alt={p.title}/>}<div><b>{p.title}</b><small className="model-code">كود الموديل: {p.modelCode||'—'} · {categoryName(p.categoryId||'other')} · {sectionName(p.gender||'unisex')}</small></div><strong>{money(p.basePrice)}</strong></div>
          {(p.variants||[]).map(v=>{const key=String(p.id)+':'+String(v.id),qty=Number(stock[key]?.quantity??v.stockQty??0),code=variantCode(p,v);return <div className="variant-row" key={v.id}><div><span>{(v.colorHex||colorHexOf(v.colorName))?<i className="dot" style={{background:v.colorHex||colorHexOf(v.colorName)}}/>:null}{variantLabel(v)}</span><small>الكود: <bdi dir="ltr">{code}</bdi> · المتاح: {qty}</small></div><button className="add" disabled={qty<=0||busy} onClick={()=>addToCart(p,v)}><Plus size={16}/> إضافة</button></div>;})}
        </article>)}</div>
        {!visibleProducts.length&&<div className="empty"><Package size={32}/><b>{products.length?'لا توجد منتجات في هذا القسم':'لا توجد منتجات محفوظة'}</b><span>{products.length?'جرّب قسمًا آخر أو امسح البحث.':'اتصل بالإنترنت واضغط مزامنة لتحميل المنتجات أول مرة.'}</span></div>}
      </section>
      <aside className="cart-panel"><div className="section-head"><div><h2>فاتورة البيع</h2><p>{cart.reduce((n,x)=>n+x.qty,0)} قطعة في الفاتورة</p></div><ShoppingCart/></div>
        <div className="cart-lines">{cart.map(x=><div className="cart-line" key={x.key}><div><b>{x.title}</b><small>{x.label} · <bdi dir="ltr">{x.code}</bdi></small>{lineDiscOf(x.price,x.qty,x.dv)>0?<><s className="was">{money(x.price*x.qty)}</s><strong>{money(x.price*x.qty-lineDiscOf(x.price,x.qty,x.dv))}</strong><small className="line-disc-note">خصم الصنف: -{money(lineDiscOf(x.price,x.qty,x.dv))}</small></>:<strong>{money(x.price*x.qty)}</strong>}<input className="line-disc" dir="ltr" inputMode="decimal" placeholder="خصم الصنف: 50 أو 10%" value={x.dv||''} onChange={e=>{const v=e.target.value;setCart(prev=>prev.map(y=>y.key===x.key?{...y,dv:v}:y));}}/></div><div className="qty"><button onClick={()=>changeQty(x.key,-1)}><Minus size={14}/></button><span>{x.qty}</span><button onClick={()=>changeQty(x.key,1)}><Plus size={14}/></button></div></div>)}{!cart.length&&<div className="empty compact">الفاتورة فارغة</div>}</div>
        <div className="checkout">
          <label>كود الخصم (كوبونات الموقع نفسها)<div className="coupon-row"><input value={couponInput} onChange={e=>setCouponInput(e.target.value)} placeholder="مثال: SALE10" dir="ltr"/><button type="button" className="ghost" onClick={applyCoupon}><Tag size={15}/> تفعيل</button></div></label>
          {appliedCoupon&&<div className="coupon-on">كوبون {appliedCoupon.code} مفعّل — خصم {money(cartDiscount)} <button type="button" onClick={()=>{setAppliedCoupon(null);setCouponInput('');}}>إلغاء</button></div>}
          <label>خصم يدوي (مبلغ أو نسبة، مثال: 50 أو 10%)<input value={manualDisc} onChange={e=>setManualDisc(e.target.value)} placeholder="اختياري" dir="ltr"/></label>
          <label>اسم العميل (اختياري)<input value={customerName} onChange={e=>setCustomerName(e.target.value)} placeholder="اسم العميل"/></label>
          <label>موبايل العميل (اختياري)<input value={customerPhone} onChange={e=>setCustomerPhone(e.target.value)} placeholder="01XXXXXXXXX" dir="ltr" inputMode="tel"/></label>
          <label>طريقة الدفع<select value={payment} onChange={e=>setPayment(e.target.value)}><option value="cash">نقدي</option><option value="card">بطاقة</option><option value="wallet">محفظة</option><option value="other">أخرى</option></select></label>
          <div className="held-box"><button type="button" className="ghost" disabled={!cart.length} onClick={holdCart}>تعليق الفاتورة</button>{held.map(h=><button type="button" className="ghost" key={h.id} onClick={()=>recallHeld(h)}>استرجاع: {h.name} ({h.time})</button>)}</div>
          <div className="total"><span>الإجمالي{cartDiscount>0?' بعد الخصم':''}</span><b>{money(cartFinal)}</b></div>
          {(cartDiscount>0||cartItemDisc>0)&&<div className="total-sub"><span>قبل الخصم: {money(cartTotal)}{cartItemDisc>0?' — خصم أصناف: -'+money(cartItemDisc):''}{cartDiscount>0?' — خصم الفاتورة: -'+money(cartDiscount):''}</span></div>}
          <button className="primary wide" disabled={!cart.length||busy} onClick={completeSale}>{busy?'جارٍ الحفظ...':'تأكيد البيع وحفظ الفاتورة'}</button>
          {lastReceipt&&<button className="ghost wide" onClick={()=>printReceiptFlow(lastReceipt)}><Printer size={16}/> طباعة آخر فاتورة ({lastReceipt.receiptNumber})</button>}
          {lastReceipt&&<div className="inv-actions"><button className="ghost" onClick={()=>saveReceiptPdf(lastReceipt)}>PDF</button><button className="ghost" onClick={()=>whatsappReceiptPdf(lastReceipt)}>واتساب PDF</button><button className="ghost" onClick={()=>whatsappReceipt(lastReceipt)}>واتساب نص</button></div>}
        </div>
      </aside>
    </div>:tab==='stock'?<section className="stock-page"><div className="section-head"><div><h2>إدارة المنتجات والجرد</h2><p>إضافة وتعديل المنتجات والأسعار والجرد محليًا</p></div><button className="primary" onClick={()=>openProductEditor()}><Plus size={16}/> إضافة منتج</button></div>
      <form className="restock-form" onSubmit={addStock}><label>المنتج<select required value={restock.productId} onChange={e=>{const p=products.find(x=>String(x.id)===e.target.value);setRestock({productId:e.target.value,variantId:String(p?.variants?.[0]?.id||''),qty:'1'});}}><option value="">اختر المنتج</option>{products.map(p=><option key={p.id} value={p.id}>{p.title} · {p.modelCode}</option>)}</select></label>
        <label>المقاس / اللون<select required value={restock.variantId} onChange={e=>setRestock(x=>({...x,variantId:e.target.value}))}><option value="">اختر الاختيار</option>{(products.find(p=>String(p.id)===restock.productId)?.variants||[]).map(v=><option key={v.id} value={v.id}>{variantLabel(v)} · {variantCode(products.find(p=>String(p.id)===restock.productId),v)}</option>)}</select></label>
        <label>الكمية المضافة<input type="number" min="1" step="1" required value={restock.qty} onChange={e=>setRestock(x=>({...x,qty:e.target.value}))}/></label><button className="primary" disabled={busy}><Plus size={16}/> إضافة للمخزون</button></form>
      <form className="restock-form" onSubmit={adjustStockNow}>
        <label>تسوية الجرد — المنتج<select required value={adjust.productId} onChange={e=>{const p=products.find(x=>String(x.id)===e.target.value);setAdjust(x=>({...x,productId:e.target.value,variantId:String(p?.variants?.[0]?.id||'')}));}}><option value="">اختر المنتج</option>{products.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
        <label>المقاس / اللون<select required value={adjust.variantId} onChange={e=>setAdjust(x=>({...x,variantId:e.target.value}))}><option value="">اختر الاختيار</option>{(products.find(p=>String(p.id)===adjust.productId)?.variants||[]).map(v=><option key={v.id} value={v.id}>{variantLabel(v)} · {variantCode(products.find(p=>String(p.id)===adjust.productId),v)}</option>)}</select></label>
        <label>فرق الكمية (+ زيادة / - نقص)<input type="number" step="1" required value={adjust.delta} onChange={e=>setAdjust(x=>({...x,delta:e.target.value}))} placeholder="مثال: -2 أو 5"/></label>
        <label>ملاحظة<input value={adjust.note} onChange={e=>setAdjust(x=>({...x,note:e.target.value}))}/></label>
        <button className="primary" disabled={busy}>حفظ تسوية الجرد</button>
      </form>
      <div className="stock-filter">
        <button type="button" className={stockFilter==='all'?'ghost on':'ghost'} onClick={()=>setStockFilter('all')}>كل الأصناف ({products.flatMap(p=>p.variants||[]).length})</button>
        <button type="button" className={stockFilter==='out'?'ghost on':'ghost'} onClick={()=>setStockFilter('out')}>خلص من المخزون ({products.flatMap(p=>(p.variants||[]).filter(v=>Number(stock[String(p.id)+':'+String(v.id)]?.quantity??v.stockQty??0)<=0)).length})</button>
      </div>
      <div className="stock-table"><div className="table-row table-head"><span>القطعة</span><span>المقاس / الكود</span><span>الرصيد / تعديل</span></div>
        {products.flatMap(p=>(p.variants||[]).map(v=>{const k=String(p.id)+':'+String(v.id);const qty=Number(stock[k]?.quantity??v.stockQty??0);const state=qty<=0?'out':'ok';if(stockFilter!=='all'&&state!==stockFilter)return null;return <div className="table-row" key={k}><b>{p.title} <small className="model-code">({p.modelCode})</small></b><span>{variantLabel(v)} · <bdi dir="ltr">{variantCode(p,v)}</bdi></span><strong className={state==='ok'?'':'low'}>{qty<=0?'خلص':qty+' قطعة'}</strong><button className="ghost" onClick={()=>openProductEditor(p)}>تعديل</button><button className="ghost" onClick={()=>printLabel(p,v)}>ملصق باركود</button><button className="ghost" onClick={()=>archiveProduct(p)}>{p.isActive===false?'إعادة تفعيل':'إخفاء'}</button></div>;}))}
      </div>
    </section>:null}
    {tab==='returns'?<section className="stock-page"><div className="section-head"><div><h2>المرتجعات</h2><p>اختر فاتورة وسجل القطعة المرتجعة</p></div></div>
      <form className="restock-form" onSubmit={recordReturn} noValidate>
        <label className="ret-search">ابحث عن الفاتورة (تاريخ، رقم موبايل، اسم عميل، رقم الفاتورة، اسم صنف)<input className="search-input" value={retQuery} onChange={e=>setRetQuery(e.target.value)} placeholder="مثال: 01012345678 أو أحمد أو 2026-12-06 أو 6/12 أو RMT-1234"/></label>
        {retRows.length===0?<div className="empty compact">{retPool.length===0?'لسه مفيش فواتير محفوظة على الجهاز ده.':'مفيش فواتير بالبحث ده. جرّب رقم موبايل كامل، اسم العميل، رقم الفاتورة، أو تاريخ تاني.'}</div>:<label className="ret-invoice">الفاتورة ({retRows.length} نتيجة{!retQuery.trim()&&retPool.length>60?' — آخر 60، اكتب للبحث في الباقي':''})<select value={returnForm.saleId} onChange={e=>{setRetPick({});setReturnForm(x=>({...x,saleId:e.target.value,itemIndex:'0'}));}}><option value="">اختر الفاتورة</option>{(retPool.find(z=>z.sale_id===returnForm.saleId)&&!retRows.some(z=>z.sale_id===returnForm.saleId)?[retPool.find(z=>z.sale_id===returnForm.saleId),...retRows]:retRows).map(z=><option key={z.sale_id} value={z.sale_id}>{z.receipt_number} — {new Date(z.created_at).toLocaleDateString('ar-EG')} {new Date(z.created_at).toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit'})}{z.customer_name?' — '+z.customer_name:''}{z.customer_phone?' — '+z.customer_phone:''} — {money(z.total)}</option>)}</select></label>}
      </form>
      {returnForm.saleId?<div className="ret-batch">
          <div className="ret-batch-head"><b>اختار القطع اللي راجعة</b><span>علّم على كل صنف راجع واكتب كميته — تقدر ترجع أكتر من صنف في حركة واحدة.</span></div>
          <div className="ret-batch-table">
            <div className="ret-batch-row ret-batch-title"><span></span><span>الصنف</span><span>المباع</span><span>اترجع</span><span>المتبقي</span><span>الكمية الراجعة</span><span>قيمة الاسترداد</span></div>
            {retBatchRows.map(({it,i,left,pick}:any)=><div className={'ret-batch-row'+(left<=0?' off':'')} key={i}>
              <input type="checkbox" checked={!!pick.checked} disabled={left<=0} onChange={e=>setRetPick((prev:any)=>({...prev,[i]:{checked:e.target.checked,qty:(prev[i]?.qty)||'1'}}))}/>
              <span className="ret-batch-name"><b>{it.product_title}</b><small>{it.variant_label} · {money(it.unit_price)}</small></span>
              <span>{it.quantity}</span>
              <span>{Number(it.quantity)-left}</span>
              <span>{left}</span>
              <input type="number" min="1" max={left} value={pick.qty} disabled={left<=0||!pick.checked} onChange={e=>setRetPick((prev:any)=>({...prev,[i]:{checked:true,qty:e.target.value}}))}/>
              <b>{money(pickRefundValue(it,Math.min(left,Math.floor(Number(pick.qty)||0))))}</b>
            </div>)}
            {!retBatchRows.length?<div className="empty compact">الفاتورة دي ملهاش أصناف مسجلة.</div>:null}
          </div>
          <div className="ret-batch-foot">
            <label>سبب المرتجع<input value={retBatchForm.reason} onChange={e=>setRetBatchForm(x=>({...x,reason:e.target.value}))}/></label>
            <label>طريقة رد الفلوس<select value={retBatchForm.refund_method} onChange={e=>setRetBatchForm(x=>({...x,refund_method:e.target.value}))}><option value="cash">كاش من الدرج</option><option value="other">تحويل أو بطاقة</option></select></label>
            <label className="check-line"><input type="checkbox" checked={retBatchForm.restock} onChange={e=>setRetBatchForm(x=>({...x,restock:e.target.checked}))}/> إرجاع القطع للمخزون</label>
          </div>
          <div className="ret-batch-total"><span>القطع الراجعة: {retBatchCount}</span><span>إجمالي الاسترداد</span><b>{money(retBatchTotal)}</b></div>
          <button className="primary wide" type="button" disabled={busy||!retBatchLines.length} onClick={()=>void recordBatchReturn()}>{busy?'جارٍ تسجيل المرتجع...':(retBatchLines.length?'تسجيل المرتجع ('+retBatchCount+' قطعة)':'علّم على الأصناف الأول')}</button>
          {lastReturnReceipt?<button className="ghost wide" type="button" onClick={()=>void printReceiptFlow(lastReturnReceipt)}>طباعة إيصال آخر مرتجع</button>:null}
        </div>:null}
      <details className="ret-single"><summary>مرتجع قطعة واحدة بالتفصيل (اختياري)</summary>
      <form className="restock-form" onSubmit={recordReturn} noValidate>
        {returnForm.saleId?<>
        <label>الصنف المرتجع<select value={returnForm.itemIndex} onChange={e=>setReturnForm(x=>({...x,itemIndex:Number(e.target.value)}))}>{(retPool.find(s=>s.sale_id===returnForm.saleId)?.items||[]).map((it,i)=><option key={i} value={i}>{it.product_title} — {it.variant_label} × {it.quantity} — متبقي {retLeft(returnForm.saleId,it)} — {money(it.unit_price)}{Number(it.item_discount||0)>0?' (بخصم '+money(it.item_discount)+' ← صافي '+money(Number(it.unit_price)*Number(it.quantity)-Number(it.item_discount))+')':''}</option>)}</select></label>
        <label>الكمية (المتبقي {retLeft(returnForm.saleId,(retPool.find(s=>s.sale_id===returnForm.saleId)?.items||[])[Number(returnForm.itemIndex)])})<input type="text" inputMode="numeric" value={returnForm.quantity} onChange={e=>setReturnForm(x=>({...x,quantity:e.target.value}))}/></label>
        <label>قيمة الاسترداد<input type="number" min="0" step="0.01" value={returnForm.refund} onChange={e=>setReturnForm(x=>({...x,refund:e.target.value}))} placeholder="تلقائي حسب سعر القطعة بعد خصمها"/></label>
        <label>سبب المرتجع<input value={returnForm.reason} onChange={e=>setReturnForm(x=>({...x,reason:e.target.value}))}/></label>
        <label>طريقة رد الفلوس<select value={returnForm.refund_method} onChange={e=>setReturnForm(x=>({...x,refund_method:e.target.value}))}><option value="cash">كاش من الدرج</option><option value="other">تحويل أو بطاقة</option></select></label>
        <label className="check-line"><input type="checkbox" checked={returnForm.restock} onChange={e=>setReturnForm(x=>({...x,restock:e.target.checked}))}/> إرجاع القطعة للمخزون</label>
        <button className="primary wide" type="submit" disabled={busy}>{busy?'جارٍ تسجيل المرتجع...':'تسجيل المرتجع'}</button>
        </>:null}
      </form>
      </details>
      <div className="count-bar"><div className="search"><Search size={17}/><input value={retListQuery} onChange={e=>setRetListQuery(e.target.value)} placeholder="ابحث في المرتجعات: رقم الفاتورة، اسم العميل، أو رقم المرتجع"/></div>
        <span className="queue-count">{retListQuery.trim()?('نتائج البحث: '+retListRows.length+' من '+(returns as any[]).length):('كل المرتجعات: '+(returns as any[]).length)}</span></div>
      <div className="stock-table"><div className="table-row table-head"><span>المرتجع</span><span>الفاتورة</span><span>الاسترداد</span><span>السبب</span></div>
        {retListRows.map((r:any)=>{const s:any=retSaleOf(r);return <div className="table-row" key={r.return_id}><b>{r.product_title}<small className="model-code">{s?.receipt_number||'—'}{r.batch_id?' · دفعة جماعية':''}</small></b><span>{r.variant_label} × {r.quantity}{s?.customer_name?' · '+s.customer_name:''}</span><strong>{money(r.refund_amount)}</strong><span>{r.reason||'بدون سبب'} <button type="button" className="ghost" onClick={()=>whatsappReturn(r)}>واتساب</button></span></div>;})}
        {!(returns as any[]).length&&<div className="empty compact">لا توجد مرتجعات محفوظة.</div>}
        {!!(returns as any[]).length&&!retListRows.length&&<div className="empty compact">مفيش مرتجعات بالبحث ده.</div>}
      </div>
    </section>:tab==='reports'?<section className="stock-page"><div className="section-head"><div><h2>المصروفات اليومية</h2><p>سجل مصروفات المحل اليومية محليًا وتزامنها مع التقارير المركزية</p></div></div>
      <form className="restock-form" onSubmit={recordExpense}>
        <label>اسم المصروف<input required value={expenseForm.title} onChange={e=>setExpenseForm(x=>({...x,title:e.target.value}))}/></label>
        <label>القيمة<input type="number" min="0.01" step="0.01" required value={expenseForm.amount} onChange={e=>setExpenseForm(x=>({...x,amount:e.target.value}))}/></label>
        <label>التصنيف<select value={expenseForm.category} onChange={e=>setExpenseForm(x=>({...x,category:e.target.value}))}><option>عام</option><option>أدوات</option><option>تنظيف</option><option>توصيل</option><option>صيانة</option><option>أخرى</option></select></label>
        <label>ملاحظة<input value={expenseForm.note} onChange={e=>setExpenseForm(x=>({...x,note:e.target.value}))}/></label>
        <label>مدفوع منين<select value={expenseForm.paid_from} onChange={e=>setExpenseForm(x=>({...x,paid_from:e.target.value}))}><option value="drawer">من الدرج (كاش)</option><option value="other">تحويل أو بطاقة</option><option value="personal">من جيبي</option></select></label>
        <button className="primary">حفظ المصروف</button>
      </form>
      <div className="stock-table"><div className="table-row table-head"><span>المصروف</span><span>التصنيف</span><span>القيمة</span></div>
        {expenses.map(x=><div className="table-row" key={x.expense_id}><b>{x.title}</b><span>{x.category}</span><strong>{money(x.amount)}</strong><button className="ghost" onClick={()=>setEditExp({id:x.expense_id,title:x.title,category:x.category,note:x.note||''})}>تعديل</button></div>)}
        {!expenses.length&&<div className="empty compact">لا توجد مصروفات مسجلة.</div>}
      </div>
    </section>:tab==='zreport'?<section className="stock-page"><div className="section-head"><div><h2>تقفيلة اليوم (Z-Report)</h2><p>ملخص حقيقي من سجلات مبيعات ومرتجعات ومصروفات الجهاز</p></div><button className="ghost" onClick={exportZCsv}><Download size={15}/> تصدير CSV</button></div>
      <div className="z-date"><label>تاريخ التقفيلة<input type="date" value={zDate} onChange={e=>setZDate(e.target.value)}/></label></div>
      <div className="z-cards">
        <div className="z-card"><span>إجمالي المبيعات</span><b>{money(zGross)}</b><small>{zSales.length} فاتورة</small></div>
        <div className="z-card"><span>المرتجعات</span><b>-{money(zRefunds)}</b><small>{zReturns.length} مرتجع</small></div>
        {zExch.total||zExchToday?<div className="z-card"><span>فروق استبدال (دخلت/خرجت النهاردة)</span><b>{money(zExch.total)}</b><small>{zExchToday} استبدال</small></div>:null}
        <div className="z-card"><span>المصروفات</span><b>-{money(zExpTotal)}</b><small>{zExpTotal?zExpenses.length+' مصروف':''}</small></div>
        <div className="z-card"><span>صافي اليوم</span><b>{money(zGross-zRefunds-zExpTotal)}</b></div>
      </div>
      <div className="z-panel close-panel">
        <h3>تقفيل الدرج — {zDate}</h3>
        <p className="muted" style={{marginTop:0}}>الحساب: رصيد أول اليوم + كاش المبيعات − مرتجعات الكاش − المصروفات المدفوعة من الدرج. المصروفات المدفوعة بتحويل/بطاقة أو من جيب صاحب المحل مش بتخصم من الدرج{zNonDrawerExp?(' — مستبعد اليوم '+money(zNonDrawerExp)):''}.</p>
        <div className="close-grid">
          <div><span>{zEstimate?'المتوقع التقديري في الدرج (كاش)':'المتوقع في الدرج (كاش)'}</span><b>{money(zExpectedCash)}</b>{zEstimate?<small className="low">تقديري: في {zUnknownRefunds?zUnknownRefunds+' مرتجع ':''}{zUnknownRefunds&&zUnknownExp?'و ':''}{zUnknownExp?'مصروفات ('+money(zUnknownExp)+') ':''}قديمة من غير تحديد مدفوعة منين (الدرج ولا غيره)، فمش محسوبة في الدرج. راجعها قبل ما تعتمد الفرق.</small>:null}<small>رصيد أول اليوم {money(zOpening)} + كاش المبيعات {money(zCashSales)} − مرتجعات كاش {money(zCashRefunds)} − مصروفات من الدرج {money(zDrawerExp)}</small></div>
          <label>رصيد أول اليوم في الدرج<input type="number" min="0" step="0.01" value={closeForm.opening} onChange={e=>setCloseForm(x=>({...x,opening:e.target.value}))} placeholder="0"/></label>
          <label>المبلغ المعدود فعليًا<input type="number" min="0" step="0.01" value={closeForm.counted} onChange={e=>setCloseForm(x=>({...x,counted:e.target.value}))} placeholder="اكتب اللي عدّيته"/></label>
          <div><span>الفرق</span><b className={zDiff===null?'':(Math.abs(zDiff)<0.01?'ok':'low')}>{zDiff===null?'—':money(zDiff)}</b><small>{zDiff===null?'':(Math.abs(zDiff)<0.01?'مطابق':(zDiff>0?'زيادة في الدرج':'عجز في الدرج'))}</small></div>
          <label>ملاحظة<input value={closeForm.note} onChange={e=>setCloseForm(x=>({...x,note:e.target.value}))} placeholder="مثال: عجز 10 جنيه"/></label>
          <button className="primary" disabled={busy||closeForm.counted===''} onClick={saveClosing}>حفظ التقفيلة</button>
        </div>
        {closeList.length>0?<div className="close-history"><h3>تقفيلات محفوظة</h3>
          <div className="stock-table"><div className="table-row table-head"><span>اليوم</span><span>المتوقع</span><span>المعدود</span><span>الفرق</span><span>صافي اليوم</span><span>ملاحظة</span></div>
            {closeList.slice(0,20).map((c:any)=><div className="table-row" key={c.closing_id}><b>{c.day}</b><span>{money(c.expected_cash)}</span><span>{money(c.counted_cash)}</span><strong className={Math.abs(Number(c.difference))>0.5?'low':''}>{money(c.difference)}</strong><span>{money(c.net)}</span><span>{(c.basis&&c.basis!=='drawer')?'تقديري (كاش المبيعات − المصروفات المسجلة)'+(c.note?' — '+c.note:''):(c.note||'—')}</span></div>)}
          </div></div>:null}
      </div>
      <div className="z-split"><div className="z-panel"><h3>المبيعات حسب طريقة الدفع</h3>{Object.keys(zByPayment).length?Object.entries(zByPayment).map(([k,v])=><div className="z-line" key={k}><span>{PAYMENT_LABELS[k]||k}</span><b>{money(v)}</b></div>):<p className="muted">لا توجد مبيعات في هذا اليوم.</p>}
        <h3>الأكثر مبيعًا اليوم</h3>{zTop.length?zTop.map(([name,qty])=><div className="z-line" key={name}><span>{name}</span><b>{qty} قطعة</b></div>):<p className="muted">لا توجد قطع مباعة.</p>}
        <h3>المبيعات حسب النوع <small className="muted">(صافي بعد الخصومات والمرتجعات)</small></h3>{zByType.length?<>{zByType.map(([n,v])=><div className="z-line" key={n}><span>{n}</span><b>{money(v)}</b></div>)}<div className="z-line"><span><b>المجموع</b> (= مبيعات {money(zGross)} − مرتجعات {money(zRefunds)})</span><b>{money(zNetType.total)}</b></div></>:<p className="muted">لا توجد مبيعات.</p>}
        <h3>المبيعات حسب القسم <small className="muted">(صافي بعد الخصومات والمرتجعات)</small></h3>{zBySection.length?<>{zBySection.map(([n,v])=><div className="z-line" key={n}><span>{n}</span><b>{money(v)}</b></div>)}<div className="z-line"><span><b>المجموع</b></span><b>{money(zNetSection.total)}</b></div></>:<p className="muted">لا توجد مبيعات.</p>}</div>
        <div className="z-panel"><h3>فواتير اليوم</h3><div className="stock-table"><div className="table-row table-head"><span>الفاتورة</span><span>العميل</span><span>الدفع</span><span>الإجمالي</span></div>
          {zSales.map(s=><div className="table-row" key={s.sale_id}><b>{s.receipt_number}</b><span>{s.customer_name||'—'}</span><span>{PAYMENT_LABELS[s.payment_method]||s.payment_method}</span><strong>{money(s.total)}</strong></div>)}
          {!zSales.length&&<div className="empty compact">لا توجد فواتير في هذا التاريخ.</div>}
        </div></div></div>
    </section>:tab==='count'?<section className="stock-page"><div className="section-head"><div><h2>الجرد</h2><p>اكتب الكمية الفعلية الموجودة لكل صنف، وسيظهر الفرق عن المخزون. لا يتغير المخزون إلا بعد الضغط على «تطبيق الفروقات».</p></div></div>
      <div className="count-bar"><div className="search"><Search size={17}/><input value={countQuery} onChange={e=>setCountQuery(e.target.value)} placeholder="ابحث بالاسم أو الكود"/></div>
        <button className="primary" disabled={busy||!countedRows.length} onClick={applyCount}>تطبيق الفروقات ({countDiffs.length})</button>
        <button className="ghost" disabled={!countedRows.length} onClick={()=>{if(window.confirm('مسح كل الأعداد المكتوبة؟')){setCounts({});lsSet('remontada.pos.count',{});}}}>مسح العد</button></div>
      <div className="export-grid"><button className="ghost" onClick={exportCountCsv}><Download size={14}/> تنزيل ورقة الجرد (CSV)</button></div>
      <div className="queue-count">تم عد {countedRows.length} من {countRows.length} صنف{countDiffs.length?' — '+countDiffs.length+' فرق':''}</div>
      <div className="count-progress"><i style={{width:(countRows.length?Math.round(countedRows.length/countRows.length*100):0)+'%'}}/></div>
      <div className="stock-table"><div className="table-row table-head count-row"><span>القطعة</span><span>المقاس / الكود</span><span>المخزون</span><span>العدد الفعلي</span><span>الفرق</span></div>
        {countRows.map(r=>{const raw=counts[r.key];const done=raw!==undefined;const diff=done?Math.floor(Number(raw))-r.sys:0;return <div className={'table-row count-row'+(done?' done':'')} key={r.key}><b>{r.p.title}</b><span>{variantLabel(r.v)} · <bdi dir="ltr">{r.code}</bdi></span><strong>{r.sys}</strong><input type="number" min="0" step="1" inputMode="numeric" value={raw??''} onChange={e=>setCount(r.key,e.target.value)} placeholder="—"/><span className={!done?'':diff===0?'diff-ok':diff<0?'diff-neg':'diff-pos'}>{!done?'':diff===0?'مطابق':(diff>0?'+':'')+diff}</span></div>;})}
        {!countRows.length&&<div className="empty compact">لا توجد أصناف.</div>}
      </div>
    </section>:tab==='monthly'?<section className="stock-page"><div className="section-head"><div><h2>التقفيل الشهري</h2><p>مبيعات الشهر ومرتجعاته ومصروفاته — كل فاتورة عليها اسم العميل وموبايله وتاريخها</p></div><button className="ghost" onClick={exportMonthCsv}><Download size={15}/> تصدير CSV</button></div>
      <div className="z-date"><label>الشهر<input type="month" value={mMonth} onChange={e=>setMMonth(e.target.value)}/></label></div>
      <div className="z-cards">
        <div className="z-card"><span>إجمالي المبيعات</span><b>{money(mGross)}</b><small>{mSales.length} فاتورة</small></div>
        <div className="z-card"><span>المرتجعات</span><b>-{money(mRefunds)}</b><small>{mReturns.length} مرتجع</small></div>
        <div className="z-card"><span>فروق استبدال</span><b>{money(mExch.total)}</b></div>
        <div className="z-card"><span>المصروفات</span><b>-{money(mExpTotal)}</b></div>
        <div className="z-card"><span>صافي الشهر</span><b>{money(mGross+mExch.total-mRefunds-mExpTotal)}</b></div>
      </div>
      <div className="z-split">
        <div className="z-panel"><h3>فواتير الشهر</h3><div className="stock-table"><div className="table-row table-head"><span>الفاتورة / التاريخ</span><span>العميل / الموبايل</span><span>الدفع</span><span>الإجمالي</span></div>
          {mSales.map(s=><div className="table-row" key={s.sale_id}><b>{s.receipt_number}<small className="model-code">{fmtDate(s.created_at)}</small></b><span>{s.customer_name||'—'}<small className="model-code" dir="ltr">{s.customer_phone||''}</small></span><span>{PAYMENT_LABELS[s.payment_method]||s.payment_method}</span><strong>{money(s.total)}</strong></div>)}
          {!mSales.length&&<div className="empty compact">لا توجد فواتير في هذا الشهر.</div>}</div></div>
        <div className="z-panel"><h3>مرتجعات الشهر</h3><div className="stock-table"><div className="table-row table-head"><span>الصنف</span><span>التاريخ</span><span>الاسترداد</span></div>
          {mReturns.map(r=><div className="table-row" key={r.return_id}><b>{r.product_title}<small className="model-code">{r.variant_label} × {r.quantity}</small></b><span>{fmtDate(r.created_at)}</span><strong>{money(r.refund_amount)}</strong></div>)}
          {!mReturns.length&&<div className="empty compact">لا توجد مرتجعات في هذا الشهر.</div>}</div></div>
      </div>
    </section>:tab==='sync'?<section className="stock-page"><div className="section-head"><div><h2>صحة المزامنة</h2><p>حالة رفع البيانات من الجهاز إلى الموقع</p></div><button className="primary" onClick={()=>refreshData()} disabled={busy}><RefreshCw size={15}/> مزامنة الآن</button></div>
      <div className="z-cards">
        <div className="z-card"><span>الاتصال</span><b>{online?'متصل':'غير متصل'}</b></div>
        <div className="z-card"><span>آخر مزامنة ناجحة</span><b>{lastSyncAt?new Date(lastSyncAt).toLocaleString('ar-EG'):'لم تتم بعد'}</b></div>
        <div className="z-card"><span>حركات معلقة</span><b>{pending}</b></div>
      </div>
      <div className="stock-table"><div className="table-row table-head"><span>الحركة</span><span>وقت الحفظ</span><span>الحالة / آخر خطأ</span></div>
        {pendingEvents.map(ev=><div className="table-row" key={ev.event_id}><b>{EVENT_LABELS[ev.event_type]||ev.event_type}</b><span>{ev.created_at?new Date(ev.created_at).toLocaleString('ar-EG'):'—'}</span><span className={ev.last_error?'low':''}>{ev.last_error||'بانتظار الرفع'}</span></div>)}
        {!pendingEvents.length&&<div className="empty compact">كل الحركات متزامنة.</div>}
      </div>
    </section>:tab==='updates'?<section className="stock-page"><div className="section-head"><div><h2>التحديثات</h2><p>النسخة الحالية وفحص التحديثات وحالة الشبكة وسجل آخر تحديث — القسم ده مش بيفتح لوحده، إنت اللي تفتحه</p></div></div>
      <div className="upd-wrap"><UpdateSettings/></div>
    </section>:tab==='settings'?<section className="stock-page"><div className="section-head"><div><h2>الإعدادات</h2><p>الطابعة الحرارية وتنبيهات المخزون والنسخ الاحتياطي</p></div></div>
      <div className="z-split">
        <div className="z-panel"><h3>الطابعة الحرارية</h3>
          {hasDesktopPrint()?<>
            <label>الطابعة<div className="coupon-row"><select value={printerName} onChange={e=>{setPrinterName(e.target.value);lsSet(LS_PRINTER,e.target.value);}}><option value="">الطابعة الافتراضية للنظام</option>{printers.map(p=><option key={p.name} value={p.name}>{p.displayName||p.name}</option>)}</select><button type="button" className="ghost" onClick={loadPrinters}><RefreshCw size={14}/> تحديث القائمة</button></div></label>
            <label>عرض الورق<select value={paperWidth} onChange={e=>{const v=Number(e.target.value);setPaperWidth(v);lsSet(LS_PAPER,v);}}><option value={58}>58 ملم</option><option value={80}>80 ملم</option></select></label>
            <button className="ghost" onClick={testPrint}><Printer size={15}/> طباعة تجريبية</button>
            {!printers.length&&<p className="muted">اضغط «تحديث القائمة» بعد تثبيت تعريف الطابعة الحرارية في Windows.</p>}
          </>:isNative()?<p className="muted">على Android تُطبع الفاتورة من زر «طباعة آخر فاتورة» عبر قائمة المشاركة — ثبّت تطبيقًا مجانيًا مثل RawBT واربطه بطابعتك الحرارية (Bluetooth/USB)، ثم اختره عند المشاركة.</p>
          :<p className="muted">الطباعة الحرارية متاحة في تطبيق ويندوز وتطبيق أندرويد فقط.</p>}
        </div>
        <div className="z-panel"><h3>المخزون والنسخ الاحتياطي</h3>
          <button className="primary" onClick={backupNow}><Download size={15}/> نسخة احتياطية الآن (نسخة كاملة من بيانات الجهاز)</button>
          <button className="ghost" onClick={restoreBackup} disabled={busy}><RefreshCw size={15}/> استرجاع نسخة احتياطية</button>
          <h3 style={{marginTop:18}}>باسورد لوحة الإدارة</h3>
          <p className="muted">{hasPin?'مفعّل — بيتطلب قبل تعديل أو إلغاء أي فاتورة وقبل تطبيق فروقات الجرد (بيفضل مفتوح 10 دقايق بعد أول مرة).':'مش مفعّل. لو فعّلته، أي تعديل أو إلغاء لفاتورة أو تطبيق جرد هيطلب الباسورد.'}</p>
          <button className="ghost" onClick={savePinNow}><Settings size={15}/> {hasPin?'تغيير الباسورد':'تفعيل باسورد لوحة الإدارة'}</button>
          {hasPin?<button className="ghost" onClick={clearPinNow}>إزالة الباسورد</button>:null}
          <p className="muted">النسخة الاحتياطية ملف JSON يضم المنتجات والمخزون والفواتير والمرتجعات والمصروفات وفواتير الشراء وحركات المزامنة. الاسترجاع بياخد نسخة أمان من الوضع الحالي الأول.</p>
        </div>
        <div className="z-panel"><h3>تصفير البيانات</h3>
          <p className="muted">بيمسح حركة الفلوس (فواتير ومرتجعات ومصروفات وتقفيل) عشان أرقام اليوم والشهر ترجع صفر. بياخد نسخة احتياطية كاملة الأول في ملف إنت بتختار مكانه. المنتجات والمخزون والأسعار والأقسام وإعدادات الجهاز بتفضل زي ما هي.</p>
          <button className="ghost danger" onClick={()=>{setResetWord('');setResetOpen(true);}}><Trash2 size={15}/> تصفير البيانات</button>
          <p className="muted">اللي بيتمسح على الجهاز ده بس — المتجر والتقارير المركزية على الموقع مش بيتأثروا من هنا.</p>
        </div>
      </div>
    </section>:null}
    {tab==='taxo'?<section className="stock-page" data-t={taxoTick}>
      <div className="section-head"><div><h2>الأقسام والفئات</h2><p>ضيف أو غيّر اسم أو رتّب أو اخفي أي قسم/فئة. تغيير الاسم أو الترتيب مبيأثرش على المنتجات ولا المخزون. وعند الحذف بيسألك تنقل المنتجات فين.</p></div></div>
      <div className="z-split">
        <div className="z-panel"><h3>الفئات (النوع)</h3>
          <div className="coupon-row"><input value={newCat} onChange={e=>setNewCat(e.target.value)} placeholder="اسم جديد"/><button type="button" className="primary" onClick={()=>{taxoAdd('cats',newCat);setNewCat('');}}>إضافة</button></div>
          {TAXO.cats.map((c:any,i:number)=><div className="z-line taxo-line" key={c.id}><span>{c.name}{c.hidden?' (مخفي)':''} <small className="model-code">{taxoCount('cats',c.id)} منتج</small></span><span className="taxo-btns"><button type="button" className="ghost" onClick={()=>taxoMove('cats',c.id,-1)}>↑</button><button type="button" className="ghost" onClick={()=>taxoMove('cats',c.id,1)}>↓</button><button type="button" className="ghost" onClick={()=>taxoRename('cats',c.id)}>تعديل</button><button type="button" className="ghost" onClick={()=>taxoHide('cats',c.id)}>{c.hidden?'إظهار':'إخفاء'}</button><button type="button" className="ghost danger" onClick={()=>taxoDelete('cats',c.id)}>حذف</button></span></div>)}
        </div>
        <div className="z-panel"><h3>الأقسام</h3>
          <div className="coupon-row"><input value={newSec} onChange={e=>setNewSec(e.target.value)} placeholder="اسم جديد"/><button type="button" className="primary" onClick={()=>{taxoAdd('secs',newSec);setNewSec('');}}>إضافة</button></div>
          {TAXO.secs.map((c:any,i:number)=><div className="z-line taxo-line" key={c.id}><span>{c.name}{c.hidden?' (مخفي)':''} <small className="model-code">{taxoCount('secs',c.id)} منتج</small></span><span className="taxo-btns"><button type="button" className="ghost" onClick={()=>taxoMove('secs',c.id,-1)}>↑</button><button type="button" className="ghost" onClick={()=>taxoMove('secs',c.id,1)}>↓</button><button type="button" className="ghost" onClick={()=>taxoRename('secs',c.id)}>تعديل</button><button type="button" className="ghost" onClick={()=>taxoHide('secs',c.id)}>{c.hidden?'إظهار':'إخفاء'}</button><button type="button" className="ghost danger" onClick={()=>taxoDelete('secs',c.id)}>حذف</button></span></div>)}
        </div>
      </div>
      <div className="z-panel" style={{marginTop:16}}><h3>نقل منتج لفئة أو قسم تاني (المخزون والسعر والكود بيفضلوا زي ما هم)</h3>
        {products.map((p:any)=>{const tot=(p.variants||[]).reduce((n:number,v:any)=>n+Number(stock[String(p.id)+':'+String(v.id)]?.quantity??v.stockQty??0),0);return <div className="z-line taxo-line" key={p.id}><span>{p.title} <small className="model-code">كود <bdi dir="ltr">{p.modelCode||'—'}</bdi> · مخزون {tot} · {money(p.basePrice)}</small></span><span className="taxo-btns"><select value={p.categoryId||'other'} onChange={e=>moveProduct(p,'cats',e.target.value)}>{TAXO.cats.map((c:any)=><option key={c.id} value={c.id}>{c.name}</option>)}</select><select value={p.gender||'unisex'} onChange={e=>moveProduct(p,'secs',e.target.value)}>{TAXO.secs.map((c:any)=><option key={c.id} value={c.id}>{c.name}</option>)}</select></span></div>;})}
      </div>
    </section>:null}
    {askBox?<div className="modal-backdrop"><form className="modal" onSubmit={e=>{e.preventDefault();askFinish(askBox.value);}}><h3>{askBox.title}</h3><label>{askBox.password?'الباسورد':'اكتب هنا'}<input autoFocus dir={askBox.password?'ltr':'rtl'} type={askBox.password?'password':'text'} value={askBox.value} onChange={e=>setAskBox((x:any)=>({...x,value:e.target.value}))} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();askFinish(null);}}}/></label><div className="modal-actions"><button type="button" className="ghost" onClick={()=>askFinish(null)}>إلغاء</button><button type="submit" className="primary">موافق</button></div></form></div>:null}
    {delAsk?<div className="modal-backdrop"><div className="modal"><h3>في {delAsk.n} منتج على الفئة دي</h3><p className="muted">اختار تنقلهم فين قبل الحذف. المخزون والأسعار والأكواد والصور مش هتتغير.</p><label>انقلهم إلى<select value={delAsk.target} onChange={e=>setDelAsk((x:any)=>({...x,target:e.target.value}))}>{TAXO[delAsk.kind].filter((x:any)=>x.id!==delAsk.id).map((x:any)=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label><div className="modal-actions"><button className="ghost" onClick={()=>setDelAsk(null)}>إلغاء</button><button className="primary" disabled={busy} onClick={taxoConfirmDelete}>انقل واحذف</button></div></div></div>:null}
    {tab==='purchases'?<section className="stock-page">
      <div className="section-head"><div><h2>فواتير الشراء من الموردين</h2><p>سجّل اللي اشتريته من المورد: المخزون بيزيد أوتوماتيك، وسعر الشراء بيتحفظ لكل صنف عشان تقرير المكسب بعد كده.</p></div></div>
      <div className="z-panel">
        <div className="close-grid">
          <label>المورد<input value={purForm.supplier} onChange={e=>setPurForm(x=>({...x,supplier:e.target.value}))} placeholder="اسم المورد"/></label>
          <label>رقم الفاتورة<input value={purForm.invoice_no} onChange={e=>setPurForm(x=>({...x,invoice_no:e.target.value}))} placeholder="مثال: 1145"/></label>
          <label>مدفوع للمورد<input type="number" min="0" step="0.01" value={purForm.paid} onChange={e=>setPurForm(x=>({...x,paid:e.target.value}))} placeholder="0"/></label>
          <label>ملاحظة<input value={purForm.note} onChange={e=>setPurForm(x=>({...x,note:e.target.value}))} placeholder="مثال: بضاعة الصيف"/></label>
        </div>
        <div className="coupon-row">
          <select value={purLine.productId} onChange={e=>setPurLine(x=>({...x,productId:e.target.value,variantId:''}))}><option value="">اختار الصنف</option>{products.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select>
          <select value={purLine.variantId} onChange={e=>setPurLine(x=>({...x,variantId:e.target.value}))}><option value="">المقاس/اللون</option>{(products.find(p=>String(p.id)===String(purLine.productId))?.variants||[]).map(v=><option key={v.id} value={v.id}>{[v.size,v.colorName].filter(Boolean).join(' / ')||'بدون مقاس'}</option>)}</select>
          <input type="number" min="1" step="1" value={purLine.qty} onChange={e=>setPurLine(x=>({...x,qty:e.target.value}))} placeholder="الكمية"/>
          <input type="number" min="0" step="0.01" value={purLine.cost} onChange={e=>setPurLine(x=>({...x,cost:e.target.value}))} placeholder={purLine.productId&&purLine.variantId?('سعر الشراء '+(costs[purLine.productId+':'+purLine.variantId]??'')):'سعر الشراء'}/>
          <button type="button" className="ghost" onClick={addPurLine}>إضافة صنف</button>
        </div>
        {purLines.length?<div className="stock-table pur-table"><div className="table-row table-head"><span>الصنف</span><span>الكمية</span><span>سعر الشراء</span><span>الإجمالي</span><span>حذف</span></div>
          {purLines.map((l,i)=><div className="table-row" key={i}><b>{l.product_title}<small className="model-code">{l.variant_label}</small></b><span>{l.qty}</span><span>{money(l.cost)}</span><strong>{money(Number(l.qty)*Number(l.cost))}</strong><button className="ghost danger" style={{padding:'4px 10px',fontSize:11,height:28,minHeight:0}} onClick={()=>setPurLines(ls=>ls.filter((x,n)=>n!==i))}>حذف</button></div>)}
        </div>:<p className="muted">لسه مفيش أصناف في الفاتورة.</p>}
        <div className="z-line"><span>إجمالي الفاتورة</span><b>{money(purTotal)}</b></div>
        <button className="primary" disabled={busy||!purLines.length||!purForm.supplier.trim()} onClick={savePurchaseNow}>حفظ فاتورة الشراء (زيادة المخزون)</button>
      </div>
      <div className="z-panel" style={{marginTop:16}}><h3>فواتير الشراء المحفوظة</h3>
        {purList.length?<div className="stock-table pur-hist"><div className="table-row table-head"><span>المورد</span><span>رقم الفاتورة</span><span>التاريخ</span><span>الإجمالي</span><span>مدفوع</span></div>
          {purList.slice(0,40).map((r:any)=><div className="table-row" key={r.purchase_id}><b>{r.supplier}<small className="model-code">{(r.items||[]).length} صنف</small></b><span>{r.invoice_no||'—'}</span><span>{new Date(r.created_at).toLocaleDateString('ar-EG')}</span><strong>{money(r.total)}</strong><span>{money(r.paid)}</span></div>)}
        </div>:<p className="muted">مفيش فواتير شراء مسجلة على الجهاز ده لحد الآن.</p>}
      </div>
    </section>:null}
    {tab==='analytics'?<section className="stock-page">
      <div className="section-head"><div><h2>التقارير</h2><p>اختار أي فترة بتاريخ من/إلى — المبيعات وأفضل الأصناف وأفضل العملاء والنوع والقسم. كل الأرقام من فواتير الجهاز نفسها.</p></div><button className="ghost" onClick={exportReportCsv}><Download size={15}/> تصدير CSV</button></div>
      <div className="inv-filters">
        <label className="inv-date">من تاريخ<input type="date" value={rptFrom} onChange={e=>setRptFrom(e.target.value)}/></label>
        <label className="inv-date">إلى تاريخ<input type="date" value={rptTo} onChange={e=>setRptTo(e.target.value)}/></label>
        <div className="inv-quick">
          <button type="button" className={rptFrom===todayStr()&&rptTo===todayStr()?'ghost on':'ghost'} onClick={()=>{setRptFrom(todayStr());setRptTo(todayStr());}}>اليوم</button>
          <button type="button" className={rptFrom===dateStr(-1)&&rptTo===dateStr(-1)?'ghost on':'ghost'} onClick={()=>{setRptFrom(dateStr(-1));setRptTo(dateStr(-1));}}>أمس</button>
          <button type="button" className={rptFrom===dateStr(-7)&&rptTo===todayStr()?'ghost on':'ghost'} onClick={()=>{setRptFrom(dateStr(-7));setRptTo(todayStr());}}>آخر أسبوع</button>
          <button type="button" className={rptFrom===dateStr(-30)&&rptTo===todayStr()?'ghost on':'ghost'} onClick={()=>{setRptFrom(dateStr(-30));setRptTo(todayStr());}}>آخر شهر</button>
          <button type="button" className={rptFrom===todayStr().slice(0,8)+'01'&&rptTo===todayStr()?'ghost on':'ghost'} onClick={()=>{setRptFrom(todayStr().slice(0,8)+'01');setRptTo(todayStr());}}>الشهر الحالي</button>
        </div>
      </div>
      {!rptRangeOk?<p className="inv-summary">تاريخ البداية بعد تاريخ النهاية — ظبط الفترة.</p>:<p className="inv-summary">{rptLabel()} — {rptSales.length} فاتورة{rptBusy?' (بيحمّل…)':''}</p>}
      <div className="z-cards">
        <div className="z-card"><span>إجمالي المبيعات</span><b>{money(rptGross)}</b><small>{rptSales.length} فاتورة</small></div>
        <div className="z-card"><span>الصافي</span><b>{money(rptGross-rptRefunds-rptExp)}</b><small>بعد المرتجعات والمصروفات</small></div>
        <div className="z-card"><span>الخصومات</span><b>{money(rptDisc)}</b><small>خصم فواتير وأصناف</small></div>
        <div className="z-card"><span>عدد القطع</span><b>{rptPieces}</b><small>متوسط الفاتورة {money(rptAvg)}</small></div>
        <div className="z-card"><span>المرتجعات</span><b>{money(rptRefunds)}</b><small>{rptReturns.length} مرتجع</small></div>
        <div className="z-card"><span>المصروفات</span><b>{money(rptExp)}</b><small>{rptExpenses.length} مصروف</small></div>
      </div>
      <div className="z-split">
        <div className="z-panel"><h3>أفضل الأصناف</h3>{rptTopProducts.length?<div className="stock-table"><div className="table-row table-head"><span>الصنف</span><span>الكمية</span><span>القيمة</span></div>{rptTopProducts.map(([k,v]:any)=><div className="table-row" key={k}><b>{k}</b><span>{v.qty}</span><strong>{money(v.value)}</strong></div>)}</div>:<p className="muted">لا توجد مبيعات في الفترة دي.</p>}
          <h3>حسب طريقة الدفع</h3>{rptPay.length?rptPay.map(([k,v]:any)=><div className="z-line" key={k}><span>{PAYMENT_LABELS[k]||k}</span><b>{money(v)}</b></div>):<p className="muted">لا توجد مبيعات.</p>}
        </div>
        <div className="z-panel"><h3>أفضل العملاء</h3>{rptCustomers.length?<div className="stock-table"><div className="table-row table-head"><span>العميل</span><span>فواتير</span><span>الإجمالي</span></div>{rptCustomers.map(([k,v]:any)=><div className="table-row" key={k}><b>{v.name}<small className="model-code" dir="ltr">{v.phone||''}</small></b><span>{v.count}</span><strong>{money(v.total)}</strong></div>)}</div>:<p className="muted">مفيش فواتير عليها اسم عميل في الفترة دي.</p>}
          <h3>حسب النوع <small className="muted">(صافي بعد الخصومات والمرتجعات)</small></h3>{rptByType.length?<>{rptByType.map(([n,v]:any)=><div className="z-line" key={n}><span>{n}</span><b>{money(v)}</b></div>)}<div className="z-line"><span><b>المجموع</b> (= مبيعات {money(rptGross)} − مرتجعات {money(rptRefunds)})</span><b>{money(rptNetType.total)}</b></div></>:<p className="muted">لا توجد مبيعات.</p>}
          <h3>حسب القسم <small className="muted">(صافي بعد الخصومات والمرتجعات)</small></h3>{rptBySection.length?<>{rptBySection.map(([n,v]:any)=><div className="z-line" key={n}><span>{n}</span><b>{money(v)}</b></div>)}<div className="z-line"><span><b>المجموع</b></span><b>{money(rptNetSection.total)}</b></div></>:<p className="muted">لا توجد مبيعات.</p>}
        </div>
      </div>
    </section>:null}
    {tab==='invoices'?<section className="stock-page"><div className="section-head"><div><h2>الفواتير</h2><p>ابحث برقم الفاتورة أو اسم/موبايل العميل، أو اختار تاريخ لعرض فواتير يوم معين. وتقدر تعدّل سعر أي صنف أو تحط خصم عليه.</p></div></div>
      <div className="inv-filters">
        <input className="search-input" value={invQuery} onChange={e=>setInvQuery(e.target.value)} placeholder="ابحث في الفواتير"/>
        <label className="inv-date">من تاريخ<input type="date" value={invFrom} onChange={e=>setInvFrom(e.target.value)}/></label>
        <label className="inv-date">إلى تاريخ<input type="date" value={invTo} onChange={e=>setInvTo(e.target.value)}/></label>
        <div className="inv-quick"><button type="button" className={invFrom===todayStr()&&invTo===todayStr()?'ghost on':'ghost'} onClick={()=>{setInvFrom(todayStr());setInvTo(todayStr());}}>اليوم</button><button type="button" className={invFrom===dateStr(-1)&&invTo===dateStr(-1)?'ghost on':'ghost'} onClick={()=>{setInvFrom(dateStr(-1));setInvTo(dateStr(-1));}}>أمس</button><button type="button" className={invFrom===dateStr(-7)&&invTo===todayStr()?'ghost on':'ghost'} onClick={()=>{setInvFrom(dateStr(-7));setInvTo(todayStr());}}>آخر أسبوع</button><button type="button" className={invFrom===dateStr(-30)&&invTo===todayStr()?'ghost on':'ghost'} onClick={()=>{setInvFrom(dateStr(-30));setInvTo(todayStr());}}>آخر شهر</button><button type="button" className={!invFrom&&!invTo?'ghost on':'ghost'} onClick={()=>{setInvFrom('');setInvTo('');}}>كل التواريخ</button></div>
      </div>
      {(invFrom||invTo)?<p className="inv-summary">{invFrom&&invTo?(invFrom===invTo?'فواتير يوم '+new Date(invFrom+'T12:00:00').toLocaleDateString('ar-EG',{weekday:'long',day:'numeric',month:'long'}):'فواتير من '+new Date(invFrom+'T12:00:00').toLocaleDateString('ar-EG',{day:'numeric',month:'long'})+' إلى '+new Date(invTo+'T12:00:00').toLocaleDateString('ar-EG',{day:'numeric',month:'long'})):invFrom?'فواتير من '+new Date(invFrom+'T12:00:00').toLocaleDateString('ar-EG',{day:'numeric',month:'long'}):'فواتير لحد '+new Date(invTo+'T12:00:00').toLocaleDateString('ar-EG',{day:'numeric',month:'long'})} — {invRows.length} فاتورة — إجمالي {money(invRows.reduce((n,x)=>n+Number(x.total||0),0))}</p>:null}
      {invRows.map(x=><div className="inv-card" key={x.sale_id}><div className="inv-head"><b>{x.receipt_number}</b><span>{new Date(x.created_at).toLocaleString('ar-EG')}</span><span>{x.customer_name||'—'}{x.customer_phone?' · '+x.customer_phone:''}</span><span>{PAYMENT_LABELS[x.payment_method]||x.payment_method}</span><strong>{money(x.total)}</strong></div>
        <div className="inv-actions"><button className="ghost" disabled={busy} onClick={()=>startExchange(x)}>استبدال صنف</button><button className="ghost" onClick={()=>toggleInv(x.sale_id)}>{openInv===x.sale_id?'إغلاق':'تعديل الفاتورة'}</button><button className="ghost" onClick={()=>printReceiptFlow(saleToReceipt(x))}><Printer size={14}/> إعادة طباعة</button><button className="ghost" onClick={()=>saveReceiptPdf(saleToReceipt(x))}>PDF</button><button className="ghost" onClick={()=>whatsappReceiptPdf(saleToReceipt(x))}>واتساب PDF</button><button className="ghost" onClick={()=>whatsappReceipt(saleToReceipt(x))}>واتساب نص</button><button className="ghost" onClick={()=>setEditInv({id:x.sale_id,name:x.customer_name||'',phone:x.customer_phone||''})}>تعديل العميل</button><button className="ghost danger" disabled={busy} onClick={()=>voidSale(x)}>إلغاء الفاتورة</button></div>
        {openInv===x.sale_id&&<div className="inv-items">
          <div className="inv-table">
            <div className="inv-table-head"><span>#</span><span>الصنف</span><span>الكمية</span><span>السعر</span><span>خصم الصنف</span><span>الإجمالي</span><span>تحكم</span></div>
            {(x.items||[]).map((i,n)=><div className="inv-table-row" key={n}>
              <span className="inv-num">{n+1}</span>
              <span className="inv-name"><b>{i.product_title}</b><small>{i.variant_label}</small></span>
              <span>{i.quantity}</span>
              <span>{money(i.unit_price)}</span>
              <span>{Number(i.item_discount||0)>0?money(i.item_discount):'—'}</span>
              <b className="inv-line-total">{money(Number(i.quantity)*Number(i.unit_price)-Number(i.item_discount||0))}</b>
              <span className="inv-row-actions"><button className="ghost" disabled={busy} onClick={()=>openExchange(x,n,i)}>استبدال</button><button className="ghost" disabled={busy} onClick={()=>setEditItem({sale_id:x.sale_id,index:n,title:i.product_title,label:i.variant_label,qty:Number(i.quantity),price:String(i.unit_price),discount:String(i.item_discount||0)})}>تعديل</button><button className="ghost danger" disabled={busy} onClick={()=>deleteInvItem(x,n,i)}>حذف</button></span>
            </div>)}
          </div>
          {exch&&String(exch.sale_id)===String(x.sale_id)?(()=>{const v=exchValues();return <div className="inv-exchange">
            <div className="inv-exchange-head"><b>استبدال: {exch.item.product_title} — {exch.item.variant_label}</b><span>المتبقي للاستبدال: {exch.left}</span></div>
            <div className="inv-exchange-row">
              <label>الصنف البديل<select value={exch.productId} onChange={e=>{const p=products.find((z:any)=>String(z.id)===e.target.value);setExch((f:any)=>({...f,productId:e.target.value,variantId:String(p?.variants?.[0]?.id||''),price:String(p?.basePrice??'')}));}}><option value="">اختار الصنف</option>{products.filter((p:any)=>p.isActive!==false).map((p:any)=><option key={p.id} value={p.id}>{p.title} · {p.modelCode||''}</option>)}</select></label>
              <label>المقاس / اللون<select value={exch.variantId} onChange={e=>setExch((f:any)=>({...f,variantId:e.target.value}))} disabled={!exch.productId}><option value="">اختار المقاس</option>{(products.find((p:any)=>String(p.id)===String(exch.productId))?.variants||[]).map((vv:any)=><option key={vv.id} value={vv.id}>{variantLabel(vv)} · متاح {Number(stock[String(exch.productId)+':'+String(vv.id)]?.quantity??0)}</option>)}</select></label>
              <label>الكمية<input type="number" min="1" max={exch.left} value={exch.qty} onChange={e=>setExch((f:any)=>({...f,qty:e.target.value}))}/></label>
              <label>سعر القطعة البديلة<input type="number" min="0" step="0.01" value={exch.price} onChange={e=>setExch((f:any)=>({...f,price:e.target.value}))}/></label>
            </div>
            <div className="inv-exchange-sum"><span>قيمة الراجع: {money(v.outValue)}</span><span>قيمة البديل: {money(v.inValue)}</span><b>{v.diff>0?'العميل يدفع فرق '+money(v.diff):v.diff<0?'يترد للعميل '+money(-v.diff):'مفيش فرق مبلغ'}</b></div>
            <div className="inv-exchange-actions"><label className="inv-exchange-method">طريقة الفرق<select value={exch.method||'cash'} onChange={e=>setExch((f:any)=>({...f,method:e.target.value}))}><option value="cash">كاش</option><option value="other">تحويل أو بطاقة</option></select></label><button className="primary" disabled={busy||!v.ok} onClick={()=>void doExchange(x)}>تأكيد الاستبدال</button><button className="ghost" onClick={()=>setExch(null)}>إلغاء</button></div>
          </div>;})():null}
          <div className="inv-total-bar"><span>عدد الأصناف: {(x.items||[]).length}</span><span>عدد القطع: {(x.items||[]).reduce((n,i)=>n+Number(i.quantity),0)}</span><span>قبل الخصم: {money(x.subtotal)}</span>{Number(x.discount||0)>0?<span>خصم الفاتورة: -{money(x.discount)}</span>:null}<b>الإجمالي: {money(x.total)}</b></div>
          <div className="inv-add">
            <select value={addLine.productId} onChange={e=>{const p=products.find(z=>String(z.id)===e.target.value);setAddLine({productId:e.target.value,variantId:String(p?.variants?.[0]?.id||''),qty:'1',price:String(p?.basePrice??'')});}}>
              <option value="">اختر صنفًا لإضافته للفاتورة</option>
              {products.filter(p=>p.isActive!==false).map(p=><option key={p.id} value={p.id}>{p.title} · {p.modelCode||''}</option>)}
            </select>
            <select value={addLine.variantId} onChange={e=>setAddLine(z=>({...z,variantId:e.target.value}))} disabled={!addLine.productId}>
              <option value="">المقاس / اللون</option>
              {(products.find(p=>String(p.id)===String(addLine.productId))?.variants||[]).map(v=><option key={v.id} value={v.id}>{variantLabel(v)} · {variantCode(products.find(p=>String(p.id)===String(addLine.productId)),v)}</option>)}
            </select>
            <input type="number" min="1" step="1" value={addLine.qty} onChange={e=>setAddLine(z=>({...z,qty:e.target.value}))} placeholder="الكمية"/>
            <input type="number" min="0" step="0.01" value={addLine.price} onChange={e=>setAddLine(z=>({...z,price:e.target.value}))} placeholder="السعر"/>
            <button className="primary" disabled={busy||!addLine.productId||!addLine.variantId} onClick={()=>addInvItem(x)}><Plus size={15}/> إضافة صنف</button>
          </div>
          <div className="inv-disc">
            <span>خصم على الفاتورة</span>
            <input type="number" min="0" step="0.01" value={discForm.value} onChange={e=>setDiscForm(z=>({...z,value:e.target.value}))} placeholder="القيمة"/>
            <select value={discForm.type} onChange={e=>setDiscForm(z=>({...z,type:e.target.value}))}><option value="amount">ج.م</option><option value="percent">%</option></select>
            <button className="primary" disabled={busy} onClick={()=>applyInvoiceDiscount(x)}>تطبيق الخصم</button>
            {Number(x.discount||0)>0?<button className="ghost danger" disabled={busy} onClick={()=>applyInvoiceDiscount(x,true)}>إزالة الخصم ({money(x.discount)})</button>:null}
          </div>
          {saleEditTimeline(editsLog,x).length>0?<div className="inv-audit"><b>الفاتورة دي اتعدلت بعد ما اتسجلت</b>{saleEditTimeline(editsLog,x).slice(-6).reverse().map((e:any,ei:number)=><div key={ei}><span>{new Date(e.at).toLocaleString('ar-EG')}</span><span>{e.actor||'—'}</span><span>{e.detail}{e.diff!==null?<em className={'inv-diff'+(e.diff>0?' up':(e.diff<0?' down':''))}>{' — قبل '+money(e.before)+' ← بعد '+money(e.after)+' — '+(e.diff>0?'الفرق +'+money(e.diff):(e.diff<0?'الفرق -'+money(-e.diff):'بدون فرق مبلغ'))}</em>:null}</span></div>)}</div>:null}
          {retExchangesOf(x.sale_id).length>0?<div className="inv-audit"><b>سجل الاستبدال</b>{retExchangesOf(x.sale_id).slice(0,5).map((e:any,ei:number)=><div key={ei}><span>{new Date(e.at).toLocaleString('ar-EG')}</span><span>{e.actor||'—'}</span><span>{'رجع '+(e.out?.product_title||'')+' ('+(e.out?.variant_label||'')+') × '+Number(e.out?.quantity||0)+' ← خد '+(e.in?.product_title||'')+' ('+(e.in?.variant_label||'')+') × '+Number(e.in?.quantity||0)+(Number(e.difference)>0?' — تحصيل '+money(e.difference):Number(e.difference)<0?' — رد '+money(-Number(e.difference)):' — مفيش فرق')}</span></div>)}</div>:null}
          <p className="inv-hint">أي تعديل هنا بيتحفظ فورًا على الجهاز، والإجمالي والمخزون بيتحدثوا تلقائيًا. لو الفاتورة اترفعت للموقع قبل التعديل، تقارير الموقع بتتحدّث بعد تفعيل مزامنة تعديل الفواتير.</p>
        </div>}</div>)}
      {!invRows.length&&<div className="empty compact">لا توجد فواتير.</div>}
    </section>:tab==='export'?<section className="stock-page"><div className="section-head"><div><h2>تصدير البيانات</h2><p>كل الملفات تُحفظ على جهازك وتُفتح في Excel.</p></div></div>
      <div className="export-grid">
        <button className="ghost" onClick={exportStockCsv}><Download size={14}/> المنتجات والمخزون</button>
        <button className="ghost" onClick={exportProductsCsv}><Download size={14}/> قائمة المنتجات والأسعار</button>
        <button className="ghost" onClick={exportCountCsv}><Download size={14}/> ورقة الجرد</button>
        <button className="ghost" onClick={exportInvoicesCsv}><Download size={14}/> كل الفواتير</button>
        <button className="ghost" onClick={exportReturnsCsv}><Download size={14}/> المرتجعات</button>
        <button className="ghost" onClick={exportExpensesCsv}><Download size={14}/> المصروفات</button>
        <button className="primary" onClick={backupNow}><Download size={14}/> نسخة كاملة بكل شيء (JSON)</button>
      </div>
      <div className="z-panel"><h3>الأكثر مبيعًا (من الفواتير المسجلة)</h3>{topSellers.length?topSellers.map(([t,q])=><div className="line" key={t}><span>{t}</span><b>{q} قطعة</b></div>):<p className="muted">لا توجد مبيعات بعد.</p>}</div>
    </section>:null}
    {editItem?<div className="modal-backdrop"><div className="modal"><h3>تعديل صنف في الفاتورة</h3>
      <p className="muted">{editItem.title} — {editItem.label} · الكمية {editItem.qty}</p>
      <label>سعر القطعة (ج.م)<input type="number" min="0" step="0.01" value={editItem.price} onChange={e=>setEditItem(x=>({...x,price:e.target.value}))}/></label>
      <label>خصم على الصنف (ج.م أو نسبة %)<input dir="ltr" inputMode="decimal" value={editItem.discount} onChange={e=>setEditItem(x=>({...x,discount:e.target.value}))} placeholder="50 أو 10%"/></label>
      <p className="muted">إجمالي الصنف بعد التعديل: {money(Math.max(0,Number(editItem.price||0)*Number(editItem.qty||0)-lineDiscOf(Number(editItem.price||0),Number(editItem.qty||0),editItem.discount)))}</p>
      <div className="modal-actions"><button className="ghost" onClick={()=>setEditItem(null)}>إلغاء</button><button className="primary" disabled={busy} onClick={saveItemEdit}>حفظ التعديل</button></div></div></div>:null}
    {editInv?<div className="modal-backdrop"><div className="modal"><h3>تعديل بيانات العميل</h3><label>الاسم<input value={editInv.name} onChange={e=>setEditInv(x=>({...x,name:e.target.value}))}/></label><label>الموبايل<input dir="ltr" value={editInv.phone} onChange={e=>setEditInv(x=>({...x,phone:e.target.value}))}/></label><p className="muted">التعديل محلي على هذا الجهاز ولا يغيّر المبالغ.</p><div className="modal-actions"><button className="ghost" onClick={()=>setEditInv(null)}>إلغاء</button><button className="primary" onClick={saveInvCustomer}>حفظ</button></div></div></div>:null}
    {editExp?<div className="modal-backdrop"><div className="modal"><h3>تعديل مصروف</h3><label>الاسم<input value={editExp.title} onChange={e=>setEditExp(x=>({...x,title:e.target.value}))}/></label><label>التصنيف<input value={editExp.category} onChange={e=>setEditExp(x=>({...x,category:e.target.value}))}/></label><label>ملاحظة<input value={editExp.note} onChange={e=>setEditExp(x=>({...x,note:e.target.value}))}/></label><p className="muted">التعديل محلي على هذا الجهاز ولا يغيّر القيمة.</p><div className="modal-actions"><button className="ghost" onClick={()=>setEditExp(null)}>إلغاء</button><button className="primary" onClick={saveExpenseEdit}>حفظ</button></div></div></div>:null}
    {manageOpen?<div className="modal-backdrop"><form className="modal modal-form" onSubmit={saveProduct} noValidate><div className="modal-body"><h3>{editingId?'تعديل المنتج':'إضافة منتج'}</h3>
      <label>اسم القطعة<input required value={productForm.title} onChange={e=>setProductForm(x=>({...x,title:e.target.value}))}/></label>
      <label>رقم / كود الموديل<input required value={productForm.modelCode} onChange={e=>setProductForm(x=>({...x,modelCode:e.target.value}))} placeholder="مثال: 101"/></label>
      <div className="img-editor">
        <b>صور المنتج — أي عدد من الصور، والرئيسية هي اللي تظهر في كارت المنتج</b>
        <div className="img-grid">
          {(productForm.imageItems||[]).map((im:any,k:number)=>(
            <div key={im.id} className={'img-cell'+(k===productForm.mainIndex?' main':'')}>
              <img src={im.url} alt=""/>
              {k===productForm.mainIndex
                ? <span className="img-main-tag">الصورة الرئيسية</span>
                : <button type="button" className="ghost" onClick={()=>setProductForm(x=>({...x,mainIndex:k}))}>خليها الرئيسية</button>}
              <button type="button" className="ghost danger" onClick={()=>setProductForm(x=>{const items=x.imageItems.filter((_:any,j:number)=>j!==k);return {...x,imageItems:items,mainIndex:Math.min(x.mainIndex,Math.max(0,items.length-1))};})}>حذف</button>
            </div>))}
        </div>
        <label className="img-add"><span className="img-add-btn">+ إضافة صور من معرض الجهاز (ممكن تختار كذا صورة مرة واحدة)</span>
          <input type="file" accept="image/*" multiple onChange={async e=>{const files=Array.from(e.target.files||[]);e.target.value='';if(!files.length)return;setMessage('جارٍ تجهيز الصور...');const added:any[]=[];const errs:any[]=[];for(const f of files){try{const c=await compressImage(f);added.push({id:id(),url:URL.createObjectURL(c),file:c});}catch(err){errs.push(err);}}setProductForm(x=>({...x,imageItems:[...x.imageItems,...added]}));setMessage(added.length?(errs.length?('تمت إضافة '+added.length+' صورة، و'+errs.length+' ما اتحولتش ('+(errs[0]?.message||'صيغة غير مدعومة')+')'):('تمت إضافة '+added.length+' صورة — هتترفع مضغوطة عند الحفظ.')):(errs[0]?.message||'تعذر قراءة الصور المختارة.'));}}/>
        </label>
      </div>
      <label>النوع<select value={productForm.categoryId} onChange={e=>setProductForm(x=>({...x,categoryId:e.target.value}))}>{TAXO.cats.filter((c:any)=>!c.hidden||c.id===productForm.categoryId).map((c:any)=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label>القسم<select value={productForm.gender} onChange={e=>setProductForm(x=>({...x,gender:e.target.value}))}>{TAXO.secs.filter((c:any)=>!c.hidden||c.id===productForm.gender).map((c:any)=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label>السعر<input type="text" inputMode="decimal" required value={productForm.basePrice} onChange={e=>setProductForm(x=>({...x,basePrice:e.target.value}))}/></label>
      <label>الماركة<input value={productForm.brand} onChange={e=>setProductForm(x=>({...x,brand:e.target.value}))} placeholder="REMONTADA"/></label>
      <label>وصف المنتج (بيظهر للعميل على الموقع)<textarea rows={4} value={productForm.description} onChange={e=>setProductForm(x=>({...x,description:e.target.value}))} placeholder="مثال: تيشيرت ريال مدريد خامة قطن، قصّة مريحة، طباعة عالية الجودة"/></label>
      <div className="var-editor"><b>المقاسات والألوان والكميات</b><datalist id="pos-sizes">{allSizes.map(z=><option key={z} value={z}/>)}</datalist><datalist id="pos-colors">{allColors.map((c:any)=><option key={c.name} value={c.name}/>)}</datalist>{productForm.variants.map((r,i)=><div className="var-row" key={r.id}>
        <input list="pos-sizes" placeholder="المقاس (اكتب أي مقاس)" value={r.size} onChange={e=>setProductForm(x=>({...x,variants:x.variants.map((z,j)=>j===i?{...z,size:e.target.value}:z)}))}/>
        <div className="color-cell"><input list="pos-colors" placeholder="اللون (اكتب أي لون)" value={r.colorName} onChange={e=>{const v=e.target.value;setProductForm(x=>({...x,variants:x.variants.map((z,j)=>j===i?{...z,colorName:v,colorHex:colorHexOf(v)||z.colorHex}:z)}));}}/>
          <input type="color" className="color-pick" title="اختار لون من الباليت" value={r.colorHex||colorHexOf(r.colorName)||'#888888'} onChange={e=>{const h=e.target.value;setProductForm(x=>({...x,variants:x.variants.map((z,j)=>j===i?{...z,colorHex:h}:z)}));}}/>
          <button type="button" className="ghost" onClick={()=>setPalRow(palRow===i?-1:i)}>ألوان</button></div>
        {palRow===i&&<div className="palette">{allColors.map((c:any)=><button type="button" key={c.name} className="swatch" title={c.name} onClick={()=>{setProductForm(x=>({...x,variants:x.variants.map((z,j)=>j===i?{...z,colorName:c.name,colorHex:c.hex}:z)}));setPalRow(-1);}}><i style={{background:c.hex}}/><span>{c.name}</span></button>)}</div>}
        <input type="text" inputMode="numeric" placeholder="الكمية" value={r.qty} onChange={e=>setProductForm(x=>({...x,variants:x.variants.map((z,j)=>j===i?{...z,qty:e.target.value}:z)}))}/>
        {r.isNew?<button type="button" className="ghost danger" onClick={()=>setProductForm(x=>({...x,variants:x.variants.filter((z,j)=>j!==i)}))}>حذف</button>:<span className="muted">محفوظ</span>}</div>)}
        <button type="button" className="ghost" onClick={()=>setProductForm(x=>({...x,variants:[...x.variants,{id:id(),size:'',colorName:'',colorHex:'',qty:'0',orig:0,isNew:true}]}))}><Plus size={14}/> إضافة مقاس / لون</button></div>
      <label className="check-line"><input type="checkbox" checked={!!productForm.supportsNamePrinting} onChange={e=>setProductForm(x=>({...x,supportsNamePrinting:e.target.checked}))}/> طباعة الاسم على القطعة (العميل بيشوف الخيار ده على الموقع)</label>
      </div><div className="modal-actions"><button className="ghost" type="button" onClick={()=>setManageOpen(false)}>إلغاء</button><button className="primary" type="submit">حفظ ومزامنة مع الموقع</button></div>
    </form></div>:null}
    {resetOpen?<div className="modal-backdrop"><div className="modal">
      <h3>تصفير البيانات</h3>
      <p className="muted">هيتعمل نسخة احتياطية كاملة الأول في ملف تختار مكانه. لو ألغيت النسخة، التصفير مش هيحصل.</p>
      <div className="reset-scope">
        {[['sales','فواتير المبيعات ودفعات العملاء'],['returns','المرتجعات'],['expenses','المصروفات'],['closings','تقفيل اليوم والشهر'],['purchases','فواتير الشراء وتكاليف البضاعة'],['products','المنتجات والمخزون (هيرجعوا من الموقع عند أول مزامنة)']].map(([k,label])=>(
          <label className="check-line" key={k}><input type="checkbox" checked={!!(resetScope as any)[k]} onChange={e=>setResetScope((x:any)=>({...x,[k]:e.target.checked}))}/> {label}</label>))}
      </div>
      <p className="muted">اكتب كلمة «تصفير» للتأكيد</p>
      <input value={resetWord} onChange={e=>setResetWord(e.target.value)} placeholder="تصفير"/>
      <p className="muted">تنبيه: ده بيصفّر بيانات الجهاز بس. التقارير المركزية والمتجر على الموقع مش بيتأثروا من الشاشة دي.</p>
      <div className="modal-actions"><button type="button" className="ghost" onClick={()=>setResetOpen(false)}>إلغاء</button><button type="button" className="primary" disabled={busy||resetWord.trim()!=='تصفير'} onClick={doReset}>اعمل نسخة احتياطية وصفّر</button></div>
    </div></div>:null}
    <div className="print-receipt">{lastReceipt&&<>
      <h2>REMONTADA</h2><div>فاتورة {lastReceipt.receiptNumber}</div><div>{lastReceipt.date}</div>
      {lastReceipt.customerName&&<div>العميل: {lastReceipt.customerName} {lastReceipt.customerPhone}</div>}
      {lastReceipt.items.map(x=><div className="line" key={x.key}><span>{x.title} {x.label} × {x.qty}</span><span>{money(x.price*x.qty-(x.disc||0))}</span></div>)}
      <div className="line"><span>الإجمالي</span><span>{money(lastReceipt.subtotal)}</span></div>
      {lastReceipt.discount>0&&<div className="line"><span>الخصم{lastReceipt.couponCode?' ('+lastReceipt.couponCode+')':''}</span><span>-{money(lastReceipt.discount)}</span></div>}
      <div className="line total-line"><span>{((Array.isArray(lastReceipt.exchanges)&&lastReceipt.exchanges.length)||(Array.isArray(lastReceipt.edits)&&lastReceipt.edits.length))?'إجمالي الفاتورة بعد التعديل':'المطلوب'}</span><span>{money(lastReceipt.total)}</span></div>
      <div className="line"><span>الدفع</span><span>{PAYMENT_LABELS[lastReceipt.paymentMethod]||lastReceipt.paymentMethod}</span></div>
      {(Array.isArray(lastReceipt.exchanges)&&lastReceipt.exchanges.length)?(<>
        <div className="sep-line"/>
        <div className="note-line"><b>الاستبدال في الفاتورة</b></div>
        {lastReceipt.exchanges.map((ex:any,i:number)=>{
          const df=Number(ex.difference||0);
          return <div key={'ex'+i}>
            <div className="note-line">رجع: {(ex.out&&ex.out.product_title)||''} {(ex.out&&ex.out.variant_label)||''} × {Number((ex.out&&ex.out.quantity)||0)}</div>
            <div className="note-line">خد: {(ex.in&&ex.in.product_title)||''} {(ex.in&&ex.in.variant_label)||''} × {Number((ex.in&&ex.in.quantity)||0)}</div>
            <div className="line"><span>{df>0?'تحصيل من العميل':(df<0?'رد للعميل':'مفيش فرق فلوس')}</span><b>{df!==0?money(Math.abs(df)):'—'}</b></div>
          </div>;
        })}
      </>):null}
      {(Array.isArray(lastReceipt.edits)&&lastReceipt.edits.length)?(<>
        <div className="sep-line"/>
        <div className="note-line"><b>الفاتورة اتعدلت</b></div>
        {lastReceipt.edits.slice(-6).map((e:any,i:number)=>(
          <div key={'ed'+i}>
            <div className="note-line">{String(e.detail||'')}</div>
            {(e.after!==null&&e.after!==undefined)&&<div className="line"><span>قبل {money(e.before)} ← بعد {money(e.after)}</span><b>{e.diff>0?'+'+money(e.diff):(e.diff<0?'-'+money(-e.diff):'بدون فرق')}</b></div>}
          </div>
        ))}
      </>):null}
    </>}</div>
    <footer className="footer-note">المزامنة الحرة التلقائية كل 20 ثانية وتعمل حتى بدون إنترنت.</footer>
  </div>;
}

export default App;
