import {expect,it} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync,readdirSync} from 'node:fs';
import {randomUUID} from 'node:crypto';

it('upgrades weekly routes to seven days while preserving stops, versions and access',async()=>{
 const db=new PGlite();
 const owner=randomUUID(),a=randomUUID(),b=randomUUID();
 const migration='202612130013_sunday_routes.sql';
 const apply=(file:string)=>db.exec(readFileSync('supabase/migrations/'+file,'utf8'));
 const login=(id:string)=>db.exec(`reset role; set role authenticated; select set_config('request.jwt.claim.sub','${id}',false)`);
 const store=async(name:string)=>(await db.query<{id:string}>(
  "select public.command('create_store',$1::jsonb,$2)->>'id' as id",
  [JSON.stringify({name,address:'Jalan'}),randomUUID()]
 )).rows[0].id;
 const save=(weekday:number,stores:string[],version=0,actor_id=a)=>db.query(
  "select public.operations('weekly_save',$1::jsonb,$2)",
  [JSON.stringify({actor_id,weekday,version,stores}),randomUUID()]
 );
 const routes=async()=>(await db.query(`select r.id, r.weekday, r.version, s.store_id, s.position
  from weekly_routes r join weekly_stops s on s.route_id=r.id order by r.weekday,s.position`)).rows;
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
   if(file.endsWith('.sql')&&file<migration)await apply(file);
  }
  await db.exec(`insert into auth.users values('${owner}'),('${a}'),('${b}');
   insert into profiles values('${owner}','Owner','owner',true),('${a}','A','salesman',true),('${b}','B','salesman',true)`);
  await login(b);
  const other=await store('Toko B');
  await login(a);
  const first=await store('Toko A1'),second=await store('Toko A2');
  for(let day=1;day<=6;day++)await save(day,[first]);
  const existing=await routes();
  expect(existing).toHaveLength(6);
  await expect(save(7,[first])).rejects.toThrow('weekly_routes_weekday_check');

  await db.exec('reset role');
  await apply(migration);
  await login(a);
  await save(7,[first,second]);
  await expect(save(7,[first])).rejects.toThrow('Rute berubah');
  await expect(save(7,[other],1)).rejects.toThrow('bukan penugasan');
  for(const day of [0,8])await expect(save(day,[first])).rejects.toThrow('weekly_routes_weekday_check');
  await login(b);
  expect(await routes()).toEqual([]);
  await expect(save(7,[other],1,a)).rejects.toThrow('Hanya rute sendiri');
  await login(owner);
  await save(7,[second,first],1);
  const updated=await routes();
  expect(updated.slice(0,6)).toEqual(existing);
  expect(updated.slice(6)).toMatchObject([
   {weekday:7,version:2,store_id:second,position:0},
   {weekday:7,version:2,store_id:first,position:1}
  ]);
  await db.exec('reset role');
  await apply(migration);
  await login(a);
  expect(await routes()).toEqual(updated);
 }finally{await db.close()}
},45000);
