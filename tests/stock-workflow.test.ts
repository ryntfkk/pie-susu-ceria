import {beforeAll,beforeEach,afterEach,afterAll,it,expect} from 'vitest';
import {PGlite} from '@electric-sql/pglite';import {readFileSync,readdirSync} from 'node:fs';import {randomUUID} from 'node:crypto';
const db=new PGlite(),owner=randomUUID(),a=randomUUID(),b=randomUUID(),legacy=randomUUID(),legacyBatch=randomUUID();let product:string,store:string,warehouse:any;
const rows=async(sql:string,args:any[]=[]) => {await db.exec('savepoint statement_test');try{const result=(await db.query<any>(sql,args)).rows;await db.exec('release savepoint statement_test');return result}catch(e){await db.exec('rollback to savepoint statement_test;release savepoint statement_test');throw e}};
const login=async(id:string)=>db.exec(`reset role;set role authenticated;select set_config('request.jwt.claim.sub','${id}',false)`);
const rpc=async(fn:string,action:string,payload:any,id=randomUUID())=>(await rows(`select ${fn}($1,$2::jsonb,$3::uuid) r`,[action,JSON.stringify(payload),id]))[0].r;
const flow=(action:string,payload:any={},id=randomUUID())=>rpc('stock_workflow',action,payload,id);
const cmd=(action:string,payload:any,id=randomUUID())=>rpc('command',action,payload,id);
const custody=()=>rows(`select * from stock where qty>0 and location in ('user:${a}','return_good:${a}','return_bad:${a}') order by id`);
const counts=async()=> (await custody()).map(s=>({stock_id:s.id,expected:s.qty,qty:s.qty,damaged:s.location.startsWith('return_bad:')?s.qty:0}));
const shipment=async(qty=100)=>flow('dispatch',{actor_id:a,lines:[{stock_id:warehouse.id,qty}]});
const start=async(qty=100)=>{await login(owner);const d=await shipment(qty);await login(a);return flow('receive_start',{dispatch_id:d.id})};
beforeAll(async()=>{
 await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text,primary key(bucket_id,name));alter table storage.objects enable row level security;grant usage on schema storage to authenticated;grant select,insert,delete on storage.objects to authenticated;`);
 for(const name of readdirSync('supabase/migrations').filter(n=>n.endsWith('.sql')&&n<='202611290009_stock_workflow.sql').sort()){
  if(name.startsWith('202611290009'))await db.exec(`insert into auth.users values('${legacy}');insert into profiles values('${legacy}','Sales lama','salesman',true);insert into products(id,name,price) values('${legacyBatch}','Produk lama',1500);insert into batches values('${legacyBatch}','${legacyBatch}','LAMA','2026-01-01','2099-01-01');insert into stock(batch_id,location,qty,price) values('${legacyBatch}','user:${legacy}',7,1500),('${legacyBatch}','transit:${legacy}',3,1500);insert into work_days(actor_id,work_date,opening) values('${legacy}','2026-11-28','[]');`);
  await db.exec(readFileSync('supabase/migrations/'+name,'utf8'));
 }
 await db.exec(`insert into auth.users values('${owner}'),('${a}'),('${b}');insert into profiles values('${owner}','Owner','owner',true),('${a}','Sales A','salesman',true),('${b}','Sales B','salesman',true);`);
},30000);
beforeEach(async()=>{await db.exec('begin');await login(owner);product=(await rpc('inventory_manage','product',{name:'Pie',price:1500,cost:800})).id;const bat=await rpc('inventory_manage','stock_in',{product_id:product,received_on:'2026-01-01',expires_on:'2099-01-01',qty:500});warehouse=(await rows('select * from stock where batch_id=$1',[bat.id]))[0];store=(await cmd('create_store',{name:'Toko',address:'Alamat'})).id;await cmd('assign',{store_id:store,salesman_id:a,enabled:true})});
afterEach(async()=>{await db.exec('rollback')});afterAll(async()=>db.close());
it('100 received, 80 consigned, 20 undelivered + 8 good/2 bad returned; owner closes custody exactly once',async()=>{
 await cmd('opening',{store_id:store,lines:[{batch_id:warehouse.batch_id,qty:20,price:1500}],debt:0});
 const run=await start();const r=(await rows('select * from stock_runs where id=$1',[run.id]))[0];expect(r.opening[0].qty).toBe(100);
 const own=(await rows(`select * from stock where location='user:${a}'`))[0],retail=(await rows(`select * from stock where location='store:${store}'`))[0];
 const visit=await cmd('visit',{store_id:store,version:1,counts:[{stock_id:retail.id,physical:10,damaged:2,returned:8}],deliveries:[{stock_id:own.id,qty:80}],payment:10000,method:'cash'});
 expect(visit.total).toBe(15000);expect((await rows('select * from visits where id=$1',[visit.id]))[0].run_id).toBe(run.id);expect((await rows('select * from payments'))[0].run_id).toBe(run.id);
 const items=await custody();expect(items.map(s=>s.qty).sort((a,b)=>a-b)).toEqual([2,8,20]);expect(await rows("select * from stock where location='quarantine'")).toHaveLength(0);
 const req=randomUUID(),payload={run_id:run.id,counts:await counts()};await flow('submit',payload,req);await flow('submit',payload,req);
 await expect(cmd('visit',{store_id:store,version:2,counts:[]})).rejects.toThrow('Mulai kerja');await expect(flow('start')).rejects.toThrow('Tunggu');
 await login(b);expect(await rows('select * from stock_runs')).toHaveLength(0);expect(await rows('select * from stock_dispatches')).toHaveLength(0);expect(await rows(`select * from stock where location like 'return_%'`)).toHaveLength(0);
 await login(owner);const receive={run_id:run.id,counts:items.map(s=>({stock_id:s.id,received:s.qty,restock:s.location.startsWith('user:')?s.qty:0}))};const rid=randomUUID();await flow('accept_return',receive,rid);await flow('accept_return',receive,rid);
 expect((await rows('select * from stock where id=$1',[warehouse.id]))[0].qty).toBe(420);expect((await rows("select * from stock where location='quarantine'"))[0].qty).toBe(8);expect((await rows("select * from stock where location='quarantine_bad'"))[0].qty).toBe(2);expect((await custody())).toHaveLength(0);expect((await rows('select * from stock_runs where id=$1',[run.id]))[0].status).toBe('closed');
 await login(a);expect((await rows("select * from stock_events where run_id=$1 and kind='return_restock'",[run.id]))).toHaveLength(1);
});
it('rejects missing, duplicate, stale and fractional counts; discrepancies require reasons and explicit owner reconciliation',async()=>{
 const run=await start(10),c=await counts();await expect(flow('submit',{run_id:run.id,counts:[]})).rejects.toThrow('Stok berubah');await expect(flow('submit',{run_id:run.id,counts:[...c,...c]})).rejects.toThrow('duplikat');
 await expect(flow('submit',{run_id:run.id,counts:[{...c[0],qty:1.5}]})).rejects.toThrow();await expect(flow('submit',{run_id:run.id,counts:[{...c[0],expected:9}]})).rejects.toThrow('saldo berubah');
 await expect(flow('submit',{run_id:run.id,counts:[{...c[0],qty:9}]})).rejects.toThrow('Alasan selisih');
 await flow('submit',{run_id:run.id,counts:[{...c[0],qty:9,damaged:1}],note:'Satu hilang dan satu pecah'});
 await login(owner);const receipt={run_id:run.id,counts:[{stock_id:c[0].stock_id,received:8,restock:7}]};await expect(flow('accept_return',receipt)).rejects.toThrow('Alasan penyelesaian');await flow('accept_return',{...receipt,note:'Hitung bersama delapan; dua selisih disetujui'});
 const r=(await rows('select * from stock_runs where id=$1',[run.id]))[0];expect(r.closing[0]).toMatchObject({expected:10,qty:9});expect(r.receipt[0]).toMatchObject({expected:10,declared:9,received:8,restock:7,difference:-2});expect((await rows("select * from stock_events where kind='return_adjustment_out'"))[0].qty).toBe(2);
});
it('supports additional receipt in the same run, pending cancellation and zero-stock days',async()=>{
 const run=await start(10);await login(owner);const d=await shipment(5);await login(a);await expect(flow('submit',{run_id:run.id,counts:await counts()})).rejects.toThrow('tertunda');expect((await flow('receive_start',{dispatch_id:d.id})).id).toBe(run.id);
 expect((await rows('select * from stock_runs where id=$1',[run.id]))[0].opening[0].qty).toBe(10);expect((await rows("select * from stock_events where kind='receipt_extra'"))[0].qty).toBe(5);
 await login(owner);const cancel=await shipment(4);const req=randomUUID();await flow('cancel_dispatch',{id:cancel.id},req);await flow('cancel_dispatch',{id:cancel.id},req);await login(a);await expect(flow('receive_start',{dispatch_id:cancel.id})).rejects.toThrow('diproses');
 await login(b);const empty=await flow('start');await flow('submit',{run_id:empty.id,counts:[]});await login(owner);await flow('accept_return',{run_id:empty.id,counts:[]});
});
it('only owners ship/accept/inspect; legacy and private bypasses are blocked, active actor cannot be deactivated',async()=>{
 await login(a);await expect(shipment()).rejects.toThrow('Hanya owner');await expect(rows('select private.command($1,$2::jsonb,$3::uuid)',['receive','{}',randomUUID()])).rejects.toThrow('permission');await expect(cmd('receive',{})).rejects.toThrow('Gunakan alur');await expect(rpc('operations','day_close',{})).rejects.toThrow('Gunakan alur');
 const run=await start(10);await login(owner);await expect(rpc('owner_manage','profile_update',{id:a,name:'Sales A',active:false})).rejects.toThrow('Selesaikan stok');const own=(await custody())[0];await expect(rpc('owner_manage','adjust_stock',{id:own.id,qty:0,expected:10,reason:'bypass'})).rejects.toThrow('tanggungan');
 await login(a);await flow('submit',{run_id:run.id,counts:await counts()});await login(owner);await expect(shipment()).rejects.toThrow('Periksa laporan');await login(b);await expect(flow('accept_return',{run_id:run.id,counts:[]})).rejects.toThrow('Hanya owner');
});
it('expired or retail-return stock cannot directly restock; owner inspection is explicit',async()=>{
 const run=await start(10);const own=(await custody())[0];await flow('submit',{run_id:run.id,counts:await counts()});await db.exec(`reset role;update batches set produced_on='2000-01-01',expires_on='2000-01-02' where id='${warehouse.batch_id}'`);await login(owner);
 await expect(flow('accept_return',{run_id:run.id,counts:[{stock_id:own.id,received:10,restock:10}]})).rejects.toThrow('kedaluwarsa');await flow('accept_return',{run_id:run.id,counts:[{stock_id:own.id,received:10,restock:0}]});const q=(await rows("select * from stock where location='quarantine'"))[0];
 await expect(flow('inspect_return',{stock_id:q.id,restock:1,discard:0,note:'cek'})).rejects.toThrow('kedaluwarsa');await flow('inspect_return',{stock_id:q.id,restock:0,discard:10,note:'Kedaluwarsa, dibuang'});expect((await rows('select qty from stock where id=$1',[q.id]))[0].qty).toBe(0);
});

it('zero ledger lot found physically is declared and reconciled without inventing a sale',async()=>{
 const run=await start(10),own=(await custody())[0];await cmd('visit',{store_id:store,version:0,counts:[],deliveries:[{stock_id:own.id,qty:10}],payment:0});
 await expect(flow('submit',{run_id:run.id,counts:[{stock_id:own.id,expected:0,qty:1,damaged:0}]})).rejects.toThrow('Alasan selisih');
 await flow('submit',{run_id:run.id,counts:[{stock_id:own.id,expected:0,qty:1,damaged:0}],note:'Satu ditemukan di tas; perlu pemeriksaan'});
 await login(owner);await flow('accept_return',{run_id:run.id,counts:[{stock_id:own.id,received:1,restock:1}],note:'Temuan diperiksa; tambahan fisik tercatat'});
 expect((await rows("select * from stock_events where kind='return_adjustment_in'"))[0].qty).toBe(1);expect(await rows("select * from stock_events where kind='sale'")).toHaveLength(0);
});
it('damaged returns remain segregated and cannot be restored to saleable stock',async()=>{
 const run=await start(10),own=(await custody())[0];await flow('submit',{run_id:run.id,counts:[{stock_id:own.id,expected:10,qty:10,damaged:3}]});await login(owner);
 await flow('accept_return',{run_id:run.id,counts:[{stock_id:own.id,received:10,restock:7}]});const bad=(await rows("select * from stock where location='quarantine_bad'"))[0];expect(bad.qty).toBe(3);
 await expect(flow('inspect_return',{stock_id:bad.id,restock:1,discard:0,note:'Tidak boleh'})).rejects.toThrow('rusak');await flow('inspect_return',{stock_id:bad.id,restock:0,discard:3,note:'Afkir setelah pemeriksaan'});expect((await rows('select qty from stock where id=$1',[bad.id]))[0].qty).toBe(0);
});
it('owner receipt rejects incomplete and duplicate rows, and stores retain their consignment history',async()=>{
 const run=await start(10),own=(await custody())[0];const payload={run_id:run.id,counts:await counts()};await flow('submit',payload);await login(owner);
 await expect(flow('accept_return',{run_id:run.id,counts:[]})).rejects.toThrow('seluruh');const line={stock_id:own.id,received:10,restock:10};await expect(flow('accept_return',{run_id:run.id,counts:[line,line]})).rejects.toThrow('duplikat');
 await flow('accept_return',{run_id:run.id,counts:[line]});await expect(flow('accept_return',{run_id:run.id,counts:[line]})).rejects.toThrow('selesai');expect((await rows('select qty from stock where id=$1',[warehouse.id]))[0].qty).toBe(500);
});
it('cancelling and receiving one dispatch cannot both move goods; direct table writes stay denied',async()=>{
 const d=await shipment(10);await login(b);await expect(flow('receive_start',{dispatch_id:d.id})).rejects.toThrow();await login(a);await flow('receive_start',{dispatch_id:d.id});await login(owner);await expect(flow('cancel_dispatch',{id:d.id})).rejects.toThrow('diproses');
 await login(a);await expect(rows("update stock_runs set status='closed'")).rejects.toThrow();await expect(rows("insert into stock_dispatches(actor_id,lines) values($1,'[]')",[a])).rejects.toThrow();await expect(rows('truncate stock_runs cascade')).rejects.toThrow();
});

it('upgrade wraps transit without moving balances and carries historical stock into the new run',async()=>{
 await login(legacy);const pending=(await rows('select * from stock_dispatches where actor_id=$1',[legacy]))[0];expect(pending.status).toBe('pending');expect(pending.lines[0].qty).toBe(3);
 expect((await rows('select sum(qty)::int qty from stock where batch_id=$1',[legacyBatch]))[0].qty).toBe(10);const req=randomUUID();const run=await flow('receive_start',{dispatch_id:pending.id},req);expect(await flow('receive_start',{dispatch_id:pending.id},req)).toEqual(run);
 expect((await rows('select * from stock_runs where id=$1',[run.id]))[0].opening[0].qty).toBe(10);expect((await rows('select * from work_days where actor_id=$1',[legacy]))).toHaveLength(1);
 expect((await rows('select sum(qty)::int qty from stock where batch_id=$1',[legacyBatch]))[0].qty).toBe(10);
});

it('migration 010 removes expiry gates while keeping stock, history and return custody',async()=>{
 await db.exec('reset role');
 await db.exec(readFileSync('supabase/migrations/202611300010_remove_expiry.sql','utf8').replace(/^begin;/,'').replace(/commit;\s*$/,''));
 await db.query('update batches set produced_on=$1,expires_on=$2 where id=$3',['2020-01-01','2020-01-08',warehouse.batch_id]);
 await login(owner);
 const incoming=await rpc('inventory_manage','stock_in',{product_id:product,received_on:'2026-01-01',qty:5});
 expect((await rows('select expires_on from batches where id=$1',[incoming.id]))[0].expires_on).toBeNull();
 const run=await start(20),own=(await custody())[0];
 await cmd('visit',{store_id:store,version:0,counts:[],deliveries:[{stock_id:own.id,qty:10}],payment:0});
 const retail=(await rows('select * from stock where location=$1',['store:'+store]))[0];
 await cmd('visit',{store_id:store,version:1,counts:[{stock_id:retail.id,physical:4,returned:4,damaged:0}],deliveries:[],payment:0});
 const returning=await counts();await flow('submit',{run_id:run.id,counts:returning});await login(owner);
 await flow('accept_return',{run_id:run.id,counts:returning.map(c=>({stock_id:c.stock_id,received:c.qty,restock:c.stock_id===own.id?c.qty:0}))});
 expect((await rows('select sum(total)::int total from visits where store_id=$1',[store]))[0].total).toBe(9000);
 expect((await rows("select sum(qty)::int qty from stock where location='quarantine' and batch_id=$1",[warehouse.batch_id]))[0].qty).toBe(4);
 expect((await rows('select expires_on::text from batches where id=$1',[warehouse.batch_id]))[0].expires_on).toBe('2020-01-08');
});

it.each([20,30])('bills only 18 sold from 20 with 2 returned, regardless of %i refill',async(refillQty)=>{
 await cmd('opening',{store_id:store,lines:[{batch_id:warehouse.batch_id,qty:20,price:1500}],debt:0});
 await start(50);const own=(await custody())[0];const retail=(await rows('select * from stock where location=$1',['store:'+store]))[0];
 const result=await cmd('visit',{store_id:store,version:1,counts:[{stock_id:retail.id,physical:2,returned:2,damaged:0}],deliveries:[{stock_id:own.id,qty:refillQty}],payment:27000,method:'cash'});
 expect(result.total).toBe(18*1500);
 expect((await rows('select total,paid from invoices where store_id=$1',[store]))[0]).toMatchObject({total:27000,paid:27000});
 expect((await rows('select sum(qty)::int qty from stock where location=$1',['store:'+store]))[0].qty).toBe(refillQty);
 expect((await rows('select sum(qty)::int qty from stock where location=$1',['return_good:'+a]))[0].qty).toBe(2);
});

it('unpaid sale carries to next visit and cash pays previous debt plus new sale',async()=>{
 await cmd('opening',{store_id:store,lines:[{batch_id:warehouse.batch_id,qty:20,price:1500}],debt:0});
 await start(60);const own=(await custody())[0];let retail=(await rows('select * from stock where location=$1',['store:'+store]))[0];
 await cmd('visit',{store_id:store,version:1,counts:[{stock_id:retail.id,physical:2,returned:2,damaged:0}],deliveries:[{stock_id:own.id,qty:20}],payment:0,method:'cash'});
 expect((await rows('select sum(total-paid)::int debt from invoices where store_id=$1',[store]))[0].debt).toBe(27000);
 retail=(await rows('select * from stock where location=$1',['store:'+store]))[0];
 await cmd('visit',{store_id:store,version:2,counts:[{stock_id:retail.id,physical:10,returned:10,damaged:0}],deliveries:[{stock_id:own.id,qty:20}],payment:42000,method:'cash'});
 expect((await rows('select sum(total-paid)::int debt from invoices where store_id=$1',[store]))[0].debt).toBe(0);
 expect((await rows('select amount,method,confirmed from payments where store_id=$1',[store]))[0]).toMatchObject({amount:42000,method:'cash',confirmed:true});
});

it('six workdays conserve inventory and settle shared-store debt across two salesmen after migration 010',async()=>{
 await db.exec('reset role');
 await db.exec(readFileSync('supabase/migrations/202611300010_remove_expiry.sql','utf8').replace(/^begin;/,'').replace(/commit;\s*$/,''));
 await login(owner);
 await cmd('assign',{store_id:store,salesman_id:b,enabled:true});
 // Product costs remain private and each intake retains its own HPP snapshot.
 await rpc('inventory_manage','product_update',{id:product,name:'Pie',price:1500,cost:900,active:true});
 const intakeId=randomUUID(),intake={product_id:product,received_on:'2026-11-30',qty:5};
 const incoming=await rpc('inventory_manage','stock_in',intake,intakeId);
 expect(await rpc('inventory_manage','stock_in',intake,intakeId)).toEqual(incoming);
 expect((await rows('select expires_on from batches where id=$1',[incoming.id]))[0].expires_on).toBeNull();
 expect((await rows('select cost from batch_costs where batch_id=$1',[warehouse.batch_id]))[0].cost).toBe(800);
 expect((await rows('select cost from batch_costs where batch_id=$1',[incoming.id]))[0].cost).toBe(900);
 await login(a);expect(await rows('select * from product_costs')).toHaveLength(0);
 // Mon: first consignment. Tue: debt. Wed: another salesman collects it with
 // the new sale. Thu-Sat: normal visits. Every evening closes the stock run.
 const leftovers=[null,2,5,0,1,4],cash=[0,0,49500,30000,28500,24000];
 const cashByActor=new Map([[a,0],[b,0]]);
 for(let day=0;day<6;day++){
  const actor=day%2===0?a:b;
  await login(owner);const shipId=randomUUID(),shipping={actor_id:actor,lines:[{stock_id:warehouse.id,qty:60}]};
  const sent=await flow('dispatch',shipping,shipId);expect(await flow('dispatch',shipping,shipId)).toEqual(sent);
  await login(actor);const receiveId=randomUUID(),run=await flow('receive_start',{dispatch_id:sent.id},receiveId);
  expect(await flow('receive_start',{dispatch_id:sent.id},receiveId)).toEqual(run);
  expect((await rows('select opening from stock_runs where id=$1',[run.id]))[0].opening.reduce((n:number,s:any)=>n+s.qty,0)).toBe(60);
  const own=(await rows('select * from stock where location=$1 and batch_id=$2',['user:'+actor,warehouse.batch_id]))[0];
  const retail=(await rows('select * from stock where location=$1 and qty>0',['store:'+store]))[0];
  const version=(await rows('select version from stores where id=$1',[store]))[0].version;
  const visit={store_id:store,version,counts:retail?[{stock_id:retail.id,physical:leftovers[day],returned:leftovers[day],damaged:0,loss:0}]:[],deliveries:[{stock_id:own.id,qty:20}],payment:cash[day],method:'cash'};
  const visitId=randomUUID(),recorded=await cmd('visit',visit,visitId);
  expect(await cmd('visit',visit,visitId)).toEqual(recorded);
  expect(recorded.total).toBe(day===0?0:(20-Number(leftovers[day]))*1500);
  await expect(cmd('visit',visit)).rejects.toThrow('Saldo toko berubah');
  expect((await rows('select sum(qty)::int qty from stock where location=$1',['store:'+store]))[0].qty).toBe(20);
  if(day===1)expect((await rows('select sum(total-paid)::int debt from invoices where store_id=$1',[store]))[0].debt).toBe(27000);
  if(day===2)expect((await rows('select sum(total-paid)::int debt from invoices where store_id=$1',[store]))[0].debt).toBe(0);
  cashByActor.set(actor,cashByActor.get(actor)!+cash[day]);
  const custody=(await rows('select * from stock where qty>0 and location=any($1)',[['user:'+actor,'return_good:'+actor,'return_bad:'+actor]]));
  const closing={run_id:run.id,counts:custody.map(s=>({stock_id:s.id,expected:s.qty,qty:s.qty,damaged:0}))},closeId=randomUUID();
  await flow('submit',closing,closeId);await flow('submit',closing,closeId);
  await expect(flow('start')).rejects.toThrow('Tunggu');
  await login(owner);const receipt={run_id:run.id,counts:custody.map(s=>({stock_id:s.id,received:s.qty,restock:s.location==='user:'+actor?s.qty:0}))},receiptId=randomUUID();
  await flow('accept_return',receipt,receiptId);await flow('accept_return',receipt,receiptId);
  expect((await rows('select status from stock_runs where id=$1',[run.id]))[0].status).toBe('closed');
  expect((await rows('select coalesce(sum(qty),0)::int qty from stock where location=any($1)',[['user:'+actor,'return_good:'+actor,'return_bad:'+actor]]))[0].qty).toBe(0);
 }
 await login(owner);
 expect((await rows('select qty from stock where id=$1',[warehouse.id]))[0].qty).toBe(380);
 expect((await rows('select sum(qty)::int qty from stock where batch_id=$1 and location=$2',[warehouse.batch_id,'quarantine']))[0].qty).toBe(12);
 expect((await rows('select sum(qty)::int qty from stock_events where batch_id=$1 and kind=$2',[warehouse.batch_id,'sale']))[0].qty).toBe(88);
 expect((await rows('select sum(qty)::int qty from stock where batch_id=$1',[warehouse.batch_id]))[0].qty).toBe(412);
 expect((await rows('select sum(total)::int total,sum(total-paid)::int debt from invoices where store_id=$1',[store]))[0]).toMatchObject({total:132000,debt:0});
 expect(await rows('select * from visits where store_id=$1',[store])).toHaveLength(6);
 // Cash settlement is separate from the already closed goods reports.
 for(const actor of [a,b]){
  await login(actor);const amount=cashByActor.get(actor)!;const handoverId=randomUUID();
  await cmd('handover',{amount},handoverId);await cmd('handover',{amount},handoverId);
  const handover=(await rows('select * from handovers where actor_id=$1 and status=$2',[actor,'pending']))[0];
  await login(owner);const acceptId=randomUUID();await cmd('accept_handover',{id:handover.id,received:amount},acceptId);await cmd('accept_handover',{id:handover.id,received:amount},acceptId);
 }
 expect((await rows("select sum(amount-handed)::int cash from payments where method='cash'"))[0].cash).toBe(0);
 expect((await rows('select sum(amount)::int total from payment_allocations'))[0].total).toBe(132000);
 await cmd('assign',{store_id:store,salesman_id:a,enabled:false});
 await login(a);expect(await rows('select * from stores where id=$1',[store])).toHaveLength(0);
 expect(await rows('select * from visits where actor_id=$1',[a])).toHaveLength(3);
 await expect(rpc('inventory_manage','stock_in',intake)).rejects.toThrow('Hanya owner');
 await login(owner);await rpc('owner_manage','profile_update',{id:a,name:'Sales A',active:false});
 await login(a);await expect(flow('start')).rejects.toThrow('Akun tidak aktif');
 await login(b);expect(await rows('select * from stores where id=$1',[store])).toHaveLength(1);
},30000);

async function installCashClose(){
 await db.exec('reset role');
 await db.exec(readFileSync('supabase/migrations/202611300010_remove_expiry.sql','utf8').replace(/^begin;/i,'').replace(/commit;\s*$/i,''));
 await db.exec(readFileSync('supabase/migrations/202612020012_stock_history_cash_close.sql','utf8').replace(/^begin;/i,'').replace(/commit;\s*$/i,''));
 await login(owner);
}
it('closes stock and cash atomically, merges pending cash, preserves shortage and exact stock audit',async()=>{
 await installCashClose();
 await cmd('opening',{store_id:store,lines:[{batch_id:warehouse.batch_id,qty:20,price:1500}],debt:0});
 const run=await start(20),own=(await custody())[0],retail=(await rows('select * from stock where location=$1',['store:'+store]))[0];
 await cmd('visit',{store_id:store,version:1,counts:[{stock_id:retail.id,physical:2,returned:2,damaged:0,loss:0}],deliveries:[{stock_id:own.id,qty:20}],payment:27000,method:'cash'});
 await cmd('handover',{amount:5000,note:'Pengajuan sebelumnya'});
 const payload={run_id:run.id,counts:await counts(),cash_expected:27000,cash_declared:25000,note:'Kurang uang dibawa 2000'};
 await expect(rpc('close_work','submit_close',{...payload,cash_expected:26000})).rejects.toThrow('Saldo uang berubah');
 expect((await rows('select status from stock_runs where id=$1',[run.id]))[0].status).toBe('working');
 const request=randomUUID();await rpc('close_work','submit_close',payload,request);await rpc('close_work','submit_close',payload,request);
 const pending=(await rows('select * from handovers where actor_id=$1',[a]));expect(pending).toHaveLength(1);expect(pending[0].amount).toBe(25000);expect(pending[0].run_id).toBe(run.id);
 await login(b);await expect(rpc('close_work','accept_close',{run_id:run.id,counts:[],cash_received:0})).rejects.toThrow('Akses laporan');
 await login(owner);await expect(cmd('accept_handover',{id:pending[0].id,received:24000})).rejects.toThrow('bersama laporan');
 const closing=(await rows('select closing from stock_runs where id=$1',[run.id]))[0].closing;
 const receive={run_id:run.id,counts:closing.map((c:any)=>({stock_id:c.stock_id,received:c.qty,restock:0})),cash_received:24000,note:'Uang fisik kurang 1000 dari laporan'};
 await expect(rpc('close_work','accept_close',{...receive,cash_received:26000})).rejects.toThrow('melebihi');
 expect((await rows('select status from stock_runs where id=$1',[run.id]))[0].status).toBe('submitted');
 const acceptRequest=randomUUID();await rpc('close_work','accept_close',receive,acceptRequest);await rpc('close_work','accept_close',receive,acceptRequest);
 expect((await rows('select cash_received,status from stock_runs where id=$1',[run.id]))[0]).toMatchObject({cash_received:24000,status:'closed'});
 expect((await rows('select sum(amount-handed)::int due from payments where actor_id=$1',[a]))[0].due).toBe(3000);
 const quarantine=(await rows("select * from stock where location='quarantine'"))[0];
 await rpc('close_work','discard_stock',{stock_id:quarantine.id,expected:quarantine.qty,qty:1,note:'Produk rusak dimusnahkan'});
 const disposal=(await rows("select * from stock_events where kind='disposal'"))[0];expect(disposal).toMatchObject({source_before:2,source_after:1,qty:1,note:'Produk rusak dimusnahkan',destination:null});
 const wh=(await rows('select * from stock where id=$1',[warehouse.id]))[0];
 await rpc('owner_manage','adjust_stock',{id:wh.id,expected:wh.qty,qty:wh.qty-3,reason:'Koreksi hitung gudang'});
 expect((await rows("select * from stock_events where kind='owner_adjustment'"))[0]).toMatchObject({source_before:wh.qty,source_after:wh.qty-3,note:'Koreksi hitung gudang',actor_id:owner});
 await expect(rows('update stock_events set qty=99 where id=$1',[disposal.id])).rejects.toThrow();
 await login(a);await expect(rpc('close_work','discard_stock',{stock_id:wh.id,expected:wh.qty-3,qty:1,note:'Tidak boleh'})).rejects.toThrow('Hanya owner');
},30000);
it('zero-cash closing creates no fake cash deposit and still returns fresh stock',async()=>{
 await installCashClose();const run=await start(10);const c=await counts();
 await rpc('close_work','submit_close',{run_id:run.id,counts:c,cash_expected:0,cash_declared:0});
 await login(owner);await rpc('close_work','accept_close',{run_id:run.id,counts:c.map(x=>({stock_id:x.stock_id,received:x.qty,restock:x.qty})),cash_received:0});
 expect(await rows('select * from handovers where run_id=$1',[run.id])).toHaveLength(0);
 expect((await rows('select qty from stock where id=$1',[warehouse.id]))[0].qty).toBe(500);
 expect((await rows("select * from stock_events where kind='return_restock'"))[0]).toMatchObject({source_before:10,source_after:0,destination_before:490,destination_after:500});
},30000);
