import json,collections
m=json.load(open('/tmp/prod/meta.json'))
TYPE={'text':'text','uuid':'uuid','numeric':'numeric','int4':'integer','int8':'bigint','bool':'boolean','timestamptz':'timestamptz','timestamp':'timestamp','date':'date','jsonb':'jsonb','float8':'double precision','varchar':'varchar','bpchar':'char','int2':'smallint','_text':'text[]','_uuid':'uuid[]','_jsonb':'jsonb[]','inet':'inet','time':'time'}
tables=[r['relname'] for r in m['rls'] if r['relkind']=='r']
cols=collections.defaultdict(list)
for c in m['columns']:
    if c['table_name'] in tables: cols[c['table_name']].append(c)
out=[]
out.append("-- scratch schema GENERATED from production metadata (columns, constraints, indexes, policies, grants, function source). No rows copied.")
out.append("create schema if not exists auth;")
out.append("""do $$ begin if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated; end if; if not exists (select 1 from pg_roles where rolname='anon') then create role anon; end if; if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if; end $$;""")
for f in m['authfn']:
    out.append(f['def'].strip()+';')
out.append("create table if not exists auth.users(id uuid primary key, email text);")
out.append("grant usage on schema auth to authenticated, anon, service_role;")
for fn in ['uid','jwt','role']:
    out.append(f"grant execute on function auth.{fn}() to authenticated, anon, service_role;")
out.append("grant usage on schema public to authenticated, anon, service_role;")
for t in sorted(cols):
    lines=[]
    for c in cols[t]:
        ty=TYPE.get(c['udt_name'],c['udt_name'])
        d=f" default {c['column_default']}" if c['column_default'] else ''
        nn=' not null' if c['is_nullable']=='NO' else ''
        lines.append(f'  "{c["column_name"]}" {ty}{d}{nn}')
    out.append(f'create table if not exists public."{t}" (\n'+',\n'.join(lines)+'\n);')
connames=set()
for ct in ('p','u','c','f'):
    for c in m['constraints']:
        tbl=c['tbl'].replace('public.','').strip('"')
        if tbl not in cols or c['contype']!=ct: continue
        out.append(f'alter table public."{tbl}" add constraint "{c["conname"]}" {c["def"]};')
        connames.add(c['conname'])
for i in m['indexes']:
    if i['tablename'] in cols and i['indexname'] not in connames: out.append(i['indexdef']+';')
for r in m['rls']:
    if r['relkind']=='r' and r['relrowsecurity']:
        out.append(f'alter table public."{r["relname"]}" enable row level security;')
for p in m['policies']:
    roles=p['roles'].strip('{}').replace('"','')
    using=f" using ({p['qual']})" if p['qual'] else ''
    chk=f" with check ({p['with_check']})" if p['with_check'] else ''
    cmd={'ALL':'all','SELECT':'select','INSERT':'insert','UPDATE':'update','DELETE':'delete'}.get(p['cmd'],p['cmd'].lower())
    out.append(f'create policy "{p["policyname"]}" on public."{p["tablename"]}" for {cmd} to {roles}{using}{chk};')
for v in m['views']:
    out.append(f'create or replace view public."{v["viewname"]}" as {v["definition"]};')
seen=set()
for g in m['grants']:
    if g['grantee'] in ('authenticated','anon','service_role'):
        k=(g['table_name'],g['grantee'],g['privilege_type'])
        if k in seen: continue
        seen.add(k)
        out.append(f'grant {g["privilege_type"].lower()} on public."{g["table_name"]}" to {g["grantee"]};')
for f in m['functions']:
    out.append(f['def'].strip()+';')
open('/tmp/prod/schema-prod.sql','w').write('\n'.join(out)+'\n')
print('lines',len(out),'tables',len(cols))
