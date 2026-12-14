import {expect,it} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync,readdirSync} from 'node:fs';
import {randomUUID} from 'node:crypto';

it('keeps zero cash declarations attached to closing, preserves outstanding balance, and prevents double deposits',async()=>{
 const db=new PGlite();
 const owner=randomUUID(),sales=randomUUID();
 const migration='202612140015_cash_handover.sql';
 const login=(id:string)=>db.exec(`reset role;set role authenticated;select set_config('request.jwt.claim.sub','${id}',false)`);
 const rpc=async (fn:string,action:string,payload:object,id=randomUUID())=>
  (await db.query<{result:{id:string}}>(`select public.${fn}($1,$2::jsonb,$3::uuid) as result`,[action,JSON.stringify(payload),id])).rows[0].result;
 const due=async ()=>(await db.query("select sum(amount-handed)::int as due from payments where confirmed and method='cash'")).rows[0].due;
 const apply=(name:string)=>db.exec(readFileSync('supabase/migrations/'+name,'utf8'));
 try{
  await db.exec(`
   create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);
   create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
   grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;
   create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
   create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text,primary key(bucket_id,name));
   alter table storage.objects enable row level security;grant usage on schema storage to authenticated;
   grant select,insert,delete on storage.objects to authenticated;`);
  for(const name of readdirSync('supabase/migrations').sort())if(name.endsWith('.sql')&&name<'202612130013')await apply(name);
  const update=readFileSync('supabase/updates/Ceria_013-015.sql','utf8');
  for(let i=0;i<2;i++){
   const results=await db.exec(update);
   expect(results.at(-1)?.rows[0]).toMatchObject({status:'Ceria 013-015 berhasil'});
  }
  await apply(migration);
  await db.exec(`insert into auth.users values('${owner}'),('${sales}');
   insert into profiles values('${owner}','Owner','owner',true),('${sales}','Sales','salesman',true);`);
  await login(sales);
  const store=await rpc('command','create_store',{name:'Warung',address:'Jalan'});
  await db.exec(`reset role;insert into payments(actor_id,store_id,method,amount,confirmed) values('${sales}','${store.id}','cash',9000,true);`);
  await expect(db.exec(`insert into handovers(actor_id,amount) values('${sales}',0)`)).rejects.toThrow('handovers_amount_check');
  await login(sales);
  const run=await rpc('stock_workflow','start',{});
  await expect(rpc('command','handover',{amount:9000})).rejects.toThrow('bersama laporan');
  const report={run_id:run.id,counts:[],cash_expected:9000,cash_declared:0};
  await expect(rpc('close_work','submit_close',report)).rejects.toThrow('Alasan');
  const key=randomUUID();
  await rpc('close_work','submit_close',{...report,note:'Uang tertinggal'},key);
  await rpc('close_work','submit_close',{...report,note:'Uang tertinggal'},key);
  const pending=(await db.query<{id:string;amount:number}>('select id,amount::int from handovers')).rows;
  expect(pending).toHaveLength(1);
  expect(pending[0].amount).toBe(0);
  await expect(rpc('command','handover',{amount:9000})).rejects.toThrow('bersama laporan');
  await login(owner);
  await expect(rpc('command','accept_handover',{id:pending[0].id,received:0})).rejects.toThrow('bersama laporan');
  await rpc('close_work','accept_close',{run_id:run.id,counts:[],cash_received:0});
  expect(await due()).toBe(9000);
  expect((await db.query('select status,cash_received::int from stock_runs')).rows).toEqual([{status:'closed',cash_received:0}]);
  await login(sales);
  await rpc('command','handover',{amount:9000});
  const second=(await db.query<{id:string}>("select id from handovers where status='pending'")).rows[0];
  await login(owner);
  await rpc('command','accept_handover',{id:second.id,received:9000});
  expect(await due()).toBe(0);
 }finally{await db.close()}
},60000);
