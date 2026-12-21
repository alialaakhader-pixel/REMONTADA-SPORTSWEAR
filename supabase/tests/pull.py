import json,os,urllib.request
T=open('/home/sandbox/.vault/supabase-access-token-c30c6f/password').read().strip()
REF='fkywyxiazbcbzqhlaqfm'
def q(sql):
    req=urllib.request.Request(f'https://api.supabase.com/v1/projects/{REF}/database/query',
        data=json.dumps({'query':sql}).encode(), headers={'Authorization':'Bearer '+T,'Content-Type':'application/json'}, method='POST')
    with urllib.request.urlopen(req,timeout=60) as r: return json.loads(r.read())
QS={
 'columns':"select table_name,ordinal_position,column_name,data_type,udt_name,is_nullable,column_default,character_maximum_length,numeric_precision,numeric_scale from information_schema.columns where table_schema='public' order by table_name,ordinal_position",
 'constraints':"select conrelid::regclass::text as tbl, conname, contype, pg_get_constraintdef(oid) as def from pg_constraint where connamespace='public'::regnamespace order by 1,2",
 'indexes':"select tablename,indexname,indexdef from pg_indexes where schemaname='public' order by 1,2",
 'policies':"select tablename,policyname,cmd,roles::text,qual,with_check from pg_policies where schemaname='public' order by 1,2",
 'grants':"select table_name,grantee,privilege_type from information_schema.role_table_grants where table_schema='public' order by 1,2,3",
 'functions':"select p.proname, pg_get_functiondef(p.oid) as def from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and (p.proname like 'pos%' or p.proname like 'inventory%') order by 1",
 'views':"select viewname,definition from pg_views where schemaname='public' order by 1",
 'rls':"select c.relname, c.relrowsecurity, c.relkind from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','v') order by 1",
 'authfn':"select p.proname, pg_get_functiondef(p.oid) as def from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='auth' and p.proname in ('uid','jwt','role') order by 1",
 'seqs':"select sequence_name from information_schema.sequences where sequence_schema='public'",
}
out={}
for k,s in QS.items():
    try: out[k]=q(s)
    except Exception as e: out[k]={'error':str(e)}
json.dump(out,open('/tmp/prod/meta.json','w'),ensure_ascii=False)
print({k:(len(v) if isinstance(v,list) else v) for k,v in out.items()})
