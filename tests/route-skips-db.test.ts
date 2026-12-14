import {it,expect} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync,readdirSync} from 'node:fs';
import {randomUUID} from 'node:crypto';

it('isolates skipped stops by salesman and WIB date without altering sales, stock, money or route order',async()=>{
 const db=new PGlite();
 const owner=randomUUID(),a=randomUUID(),b=randomUUID();
 const migration='202612140014_daily_route_skips.sql';
 const apply=(name:string)=>db.exec(readFileSync('supabase/migrations/'+name,'utf8'));
 const login=(id:string)=>db.exec(`reset role; set role authenticated; select set_config('request.jwt.claim.sub','${id}',false)`);
 const rpc=async(fn:string,action:string,payload:unknown,id=randomUUID())=>
  (await db.query<any>(`select public.${fn}($1,$2::jsonb,$3::uuid) as result`,[action,JSON.stringify(payload),id])).rows[0].result;
 const rows=async()=>(await db.query('select actor_id,store_id,reason from route_skips order by actor_id')).rows;
 const ledger=async()=>Promise.all(['weekly_routes','weekly_stops','stock_runs','stock','stock_events','visits','invoices','payments','handovers'].map(
  async table=>(await db.query(`select * from ${table} order by id`)).rows
 ));
 try{
  await db.exec(`
   create role anon; create role authenticated;
   create schema auth; create table auth.users(id uuid primary key);
   create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
   grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
   create schema storage;
   create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
   create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text,primary key(bucket_id,name));
   alter table storage.objects enable row level security;
   grant usage on schema storage to authenticated; grant select,insert,delete on storage.objects to authenticated;
  `);
  for(const file of readdirSync('supabase/migrations').sort()){
   if(file.endsWith('.sql')&&file<=migration)await apply(file);
  }
  await db.exec(`insert into auth.users values('${owner}'),('${a}'),('${b}');
   insert into profiles values('${owner}','Owner','owner',true),('${a}','A','salesman',true),('${b}','B','salesman',true)`);
  const {business_date,weekday}=(await db.query<{business_date:string;weekday:number}>(`
    select to_char(now() at time zone 'Asia/Jakarta','YYYY-MM-DD') business_date,
     extract(isodow from now() at time zone 'Asia/Jakarta')::int weekday`)).rows[0];
  await login(a);
  const store_id=(await rpc('command','create_store',{name:'Toko',address:'Jl. A'})).id;
  const outside=(await rpc('command','create_store',{name:'Toko Lain',address:'Jl. B'})).id;
  await rpc('operations','weekly_save',{actor_id:a,weekday,version:0,stores:[store_id]});
  const payload={store_id,business_date,reason:'Toko tutup'};
  const skip=(extra:object={},id=randomUUID())=>rpc('route_skip','skip_store',{...payload,...extra},id);
  const undo=(id=randomUUID())=>rpc('route_skip','undo_skip',{store_id,business_date},id);
  await expect(skip()).rejects.toThrow('Mulai kerja');
  await login(owner);
  await rpc('command','assign',{store_id,salesman_id:b,enabled:true});
  await expect(skip()).rejects.toThrow('Hanya salesman');
  const product=await rpc('inventory_manage','product',{name:'Pie',price:1500,cost:800});
  const batch=await rpc('inventory_manage','stock_in',{product_id:product.id,received_on:'2026-01-01',qty:100});
  const stock=(await db.query<any>('select id from stock where batch_id=$1',[batch.id])).rows[0];
  const dispatch=await rpc('stock_workflow','dispatch',{actor_id:a,lines:[{stock_id:stock.id,qty:20}]});
  await login(a);
  const run=await rpc('stock_workflow','receive_start',{dispatch_id:dispatch.id});
  await expect(skip({actor_id:b})).rejects.toThrow('Hanya rute sendiri');
  await expect(skip({store_id:outside})).rejects.toThrow('tidak tersedia');
  await expect(skip({business_date:'2000-01-01'})).rejects.toThrow('Tanggal rute');
  await expect(skip({reason:''})).rejects.toThrow('Pilih alasan');
  await expect(db.exec('delete from route_skips')).rejects.toThrow('permission denied');

  const before=await ledger();
  const req=randomUUID(),first=await skip({},req);
  expect(first).toMatchObject({...payload,actor_id:a,skipped:true,run_id:run.id,id:expect.any(String),created_at:expect.any(String)});
  expect(await skip({},req)).toEqual(first);
  await expect(skip()).rejects.toThrow('sudah dilewati');
  expect(await rows()).toHaveLength(1);
  const reversal=randomUUID(),removed=await undo(reversal);
  expect(removed).toEqual({...first,skipped:false});
  expect(await undo(reversal)).toEqual(removed);
  expect(await rows()).toEqual([]);
  await skip({reason:'Pemilik tidak ada'});
  expect(await ledger()).toEqual(before);
  await login(b);
  expect(await rows()).toEqual([]);
  await rpc('operations','weekly_save',{actor_id:b,weekday,version:0,stores:[store_id]});
  await rpc('stock_workflow','start',{});
  await skip({reason:'Tidak sempat'});
  expect(await rows()).toEqual([{actor_id:b,store_id,reason:'Tidak sempat'}]);
  await login(owner);
  expect(await rows()).toHaveLength(2);
  expect((await db.query("select action from audit_log where action in ('skip_store','undo_skip')")).rows).toHaveLength(4);
  await rpc('command','assign',{store_id,salesman_id:b,enabled:false});
  await login(b);
  expect(await rows()).toEqual([]);
  await expect(undo()).rejects.toThrow('tidak tersedia');

  await db.exec('reset role');
  await apply(migration);
  await login(a);
  expect(await rows()).toHaveLength(1);
  const carried=(await db.query<any>("select id from stock where location=$1",['user:'+a])).rows[0];
  await rpc('command','visit',{store_id,version:0,counts:[],deliveries:[{stock_id:carried.id,qty:10}],payment:0});
  await expect(skip()).rejects.toThrow('sudah dikunjungi');
  await db.exec(`reset role;update profiles set active=false where id='${a}'`);
  await login(a);
  expect(await rows()).toHaveLength(0);
  await expect(skip()).rejects.toThrow('Hanya salesman');
  await db.exec('reset role; set role anon');
  await expect(skip()).rejects.toThrow('permission denied');
 }finally{await db.close()}
},60000);
