const ROLE='admin';
export function createWebSupabaseClient(url,key){
 const storageKey='remontada-pos-web-session';
 const readSession=()=>{try{return JSON.parse(localStorage.getItem(storageKey)||'null')}catch{return null}};
 const saveSession=s=>{if(s)localStorage.setItem(storageKey,JSON.stringify(s));else localStorage.removeItem(storageKey);};
 async function refresh(){let s=readSession();if(!s?.refresh_token)return s;if((s.expires_at||0)*1000>Date.now()+60000)return s;const r=await fetch(url+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:s.refresh_token})});const j=await r.json();if(!r.ok){saveSession(null);throw new Error(j.msg||j.message||'انتهت جلسة الدخول، سجّل الدخول مجددًا');}s={...j,expires_at:Math.floor(Date.now()/1000)+Number(j.expires_in||3600)};saveSession(s);return s;}
 async function request(path,init={},session){const s=session||await refresh();const headers={apikey:key,'Content-Type':'application/json',...(init.headers||{}),Authorization:'Bearer '+(s?.access_token||key)};const r=await fetch(url+path,{...init,headers});const raw=await r.text();let data;try{data=raw?JSON.parse(raw):null}catch{data=raw;}if(!r.ok){const error=new Error(data?.message||data?.msg||data?.error_description||raw||'تعذر الاتصال بالخادم');error.status=r.status;throw error;}return data;}
 const auth={getSession:async()=>({data:{session:readSession()},error:null}),signInWithPassword:async({email,password})=>{const r=await fetch(url+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({email,password})});const j=await r.json();if(!r.ok)return {data:{session:null,user:null},error:Object.assign(new Error(j.msg||j.message||'بيانات الدخول غير صحيحة'),{status:r.status})};const s={...j,expires_at:Math.floor(Date.now()/1000)+Number(j.expires_in||3600)};saveSession(s);return {data:{session:s,user:s.user},error:null};},signOut:async()=>{const s=readSession();try{if(s?.access_token)await request('/auth/v1/logout',{method:'POST'},s);}finally{saveSession(null);}return {error:null};}};
 const storage={from:(bucket)=>({
  upload:async(path,file,options={})=>{try{const session=await refresh();const safePath=String(path).split('/').map(encodeURIComponent).join('/');const r=await fetch(url+'/storage/v1/object/'+encodeURIComponent(bucket)+'/'+safePath,{method:'POST',headers:{apikey:key,Authorization:'Bearer '+(session?.access_token||key),'Content-Type':file.type||'application/octet-stream','x-upsert':options.upsert?'true':'false'},body:file});const raw=await r.text();let data;try{data=raw?JSON.parse(raw):null}catch{data=raw;}if(!r.ok)throw new Error(data?.message||data?.error||raw||'تعذر رفع الصورة');return {data:{...data,path:data?.Key?.replace(bucket+'/','')||path},error:null};}catch(error){return {data:null,error};}},
  getPublicUrl:(path)=>({data:{publicUrl:url+'/storage/v1/object/public/'+encodeURIComponent(bucket)+'/'+String(path).split('/').map(encodeURIComponent).join('/')}})
 })};
 const client={auth,storage,rpc:async(name,args)=>{try{return {data:await request('/rest/v1/rpc/'+name,{method:'POST',body:JSON.stringify(args)}),error:null};}catch(error){return {data:null,error};}},from:(table)=>{let query='';const add=(k,v)=>{query+=(query?'&':'?')+k+'='+v;return builder;};
  const builder={select:(columns='*')=>{query='?select='+encodeURIComponent(columns);return builder;},
   eq:(column,value)=>add(encodeURIComponent(column),'eq.'+encodeURIComponent(String(value))),
   gt:(column,value)=>add(encodeURIComponent(column),'gt.'+encodeURIComponent(String(value))),
   gte:(column,value)=>add(encodeURIComponent(column),'gte.'+encodeURIComponent(String(value))),
   in:(column,values)=>add(encodeURIComponent(column),'in.('+ (values||[]).map(v=>encodeURIComponent(String(v))).join(',') +')'),
   order:(column,opts)=>add('order',encodeURIComponent(column)+'.'+((opts&&opts.ascending===false)?'desc':'asc')),
   limit:(n)=>add('limit',String(n)),
single:async()=>{try{const data=await request('/rest/v1/'+table+query+'&limit=1');return {data:data?.[0]||null,error:null};}catch(error){return {data:null,error};}},then:(resolve,reject)=>request('/rest/v1/'+table+query).then(data=>resolve({data,error:null})).catch(error=>resolve({data:null,error}))};return builder;}};
 return client;
}