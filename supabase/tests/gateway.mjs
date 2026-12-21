import http from 'node:http';
import { execFileSync } from 'node:child_process';
const DB=process.env.GWDB||'psg';
const psql=(sql)=>{const out=execFileSync('psql',['-d',DB,'-t','-A','-X','-v','ON_ERROR_STOP=1','-c',sql],{encoding:'utf8',env:{...process.env,PGHOST:'127.0.0.1',PGPORT:'55432',PGUSER:'postgres'}});return out.trim();};
const rows=(sql)=>{const t=psql(`select coalesce(json_agg(t),'[]'::json) from (${sql}) t`);return JSON.parse(t||'[]');};
const one=(sql)=>rows(sql)[0]??null;
const json=(sql)=>{const t=psql(sql);return t?JSON.parse(t):null;};
const quote=(s)=>String(s).replace(/'/g,"''");
const session={access_token:'t',token_type:'bearer',expires_in:3600,expires_at:Date.now()+3600000,refresh_token:'r',user:{id:'00000000-0000-4000-8000-000000000001',aud:'authenticated',role:'authenticated',email:'test@shop',app_metadata:{role:'admin'},user_metadata:{}}};
const CORS={'content-type':'application/json','access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'POST,GET,OPTIONS,PATCH,DELETE'};
const srv=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://x');
  let body='';req.on('data',c=>body+=c);req.on('end',()=>{
    const send=(code,obj)=>{res.writeHead(code,CORS);res.end(JSON.stringify(obj));};
    try{
      if(req.method==='OPTIONS'){res.writeHead(204,CORS);res.end();return;}
      const p=u.pathname;
      if(p.startsWith('/auth/v1/token'))return send(200,session);
      if(p.startsWith('/auth/v1/'))return send(200,{});
      if(p==='/rest/v1/store_state')return send(200,one("select public_state from store_state where id=1"));
      if(p==='/rest/v1/inventory_stock')return send(200,rows("select product_id,variant_id,product_title,variant_label,sku,quantity,low_stock_threshold from inventory_stock"));
      if(p==='/rest/v1/pos_sales')return send(200,rows("select id,receipt_number,subtotal,discount,total,payment_method,customer_name,customer_phone,created_at from pos_sales order by created_at"));
      if(p==='/rest/v1/pos_sale_items')return send(200,rows("select sale_id,product_id,variant_id,product_title,variant_label,quantity,unit_price,line_total,item_discount from pos_sale_items"));
      if(p==='/rest/v1/pos_returns')return send(200,rows("select return_id,sale_id,product_id,variant_id,product_title,variant_label,quantity,refund_amount,restock,reason,created_at,refund_method from pos_returns"));
      if(p==='/rest/v1/pos_exchanges')return send(200,rows("select exchange_id,sale_id,business_date,difference,cash_action,method,out_json,in_json,created_at from pos_exchanges"));
      if(p==='/rest/v1/pos_return_batches')return send(200,rows("select batch_id,sale_id,business_date,total_refund,refund_method,reason,lines_json,created_at from pos_return_batches"));
      if(p.startsWith('/rest/v1/rpc/')){
        const fn=p.split('/rpc/')[1];const b=body?JSON.parse(body):{};
        psql(`set request.jwt.claims = '${quote(JSON.stringify({sub:'00000000-0000-4000-8000-000000000001',role:'authenticated',app_metadata:{role:'admin'}}))}';`);
        let out='{}';
        if(fn==='pos_apply_offline_event') out=psql(`set request.jwt.claims='${quote(JSON.stringify({sub:'00000000-0000-4000-8000-000000000001',role:'authenticated',app_metadata:{role:'admin'}}))}'; select public.pos_apply_offline_event('${quote(b.p_event_id)}'::uuid,'${quote(b.p_event_type)}','${quote(JSON.stringify(b.p_payload||{}))}'::jsonb)::text`);
        else if(fn==='pos_apply_exchange') out=psql(`set request.jwt.claims='${quote(JSON.stringify({sub:'00000000-0000-4000-8000-000000000001',role:'authenticated',app_metadata:{role:'admin'}}))}'; select public.pos_apply_exchange('${quote(b.p_event_id)}'::uuid,'${quote(JSON.stringify(b.p_payload||{}))}'::jsonb)::text`);
        else if(fn==='pos_apply_return_batch') out=psql(`set request.jwt.claims='${quote(JSON.stringify({sub:'00000000-0000-4000-8000-000000000001',role:'authenticated',app_metadata:{role:'admin'}}))}'; select public.pos_apply_return_batch('${quote(b.p_event_id)}'::uuid,'${quote(JSON.stringify(b.p_payload||{}))}'::jsonb)::text`);
        else if(fn==='pos_device_heartbeat') out='{}';
        else out='{}';
        const lines=String(out).split('\n').filter(Boolean); const last=lines[lines.length-1]||'{}';
        try{ return send(200,JSON.parse(last)); }catch{ return send(200,{}); }
      }
      return send(200,[]);
    }catch(e){ return send(400,{message:String(e.message||e).slice(0,300)}); }
  });
});
srv.listen(8128,'127.0.0.1',()=>console.log('gw up'));
