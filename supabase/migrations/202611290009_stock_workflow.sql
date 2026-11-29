begin;
create table public.stock_runs(id uuid primary key default gen_random_uuid(),actor_id uuid not null references public.profiles,status text not null default 'working' check(status in ('working','submitted','closed')),opened_at timestamptz not null default now(),submitted_at timestamptz,closed_at timestamptz,opening jsonb not null default '[]',closing jsonb,receipt jsonb,note text not null default '',owner_note text not null default '',closed_by uuid references public.profiles);
create unique index one_active_stock_run on public.stock_runs(actor_id) where status<>'closed';
create table public.stock_dispatches(id uuid primary key default gen_random_uuid(),actor_id uuid not null references public.profiles,status text not null default 'pending' check(status in ('pending','received','cancelled')),lines jsonb not null,created_at timestamptz not null default now(),received_at timestamptz,created_by uuid references public.profiles,run_id uuid references public.stock_runs,note text not null default '');
alter table public.stock_events add column run_id uuid references public.stock_runs;
alter table public.visits add column run_id uuid references public.stock_runs;
alter table public.payments add column run_id uuid references public.stock_runs;
create index stock_events_run on public.stock_events(run_id);
create index visits_run on public.visits(run_id);
-- Own recorded work remains auditable even if a store assignment changes later.
create policy read_own_run_visits on public.visits for select to authenticated using(private.is_active() and actor_id=auth.uid() and run_id is not null);
create index dispatch_actor_status on public.stock_dispatches(actor_id,status);
alter table public.stock_runs enable row level security;
alter table public.stock_dispatches enable row level security;
revoke all on public.stock_runs,public.stock_dispatches from public,anon,authenticated;
grant select on public.stock_runs,public.stock_dispatches to authenticated;
create policy read_stock_runs on public.stock_runs for select to authenticated using(private.is_owner() or (private.is_active() and actor_id=auth.uid()));
create policy read_stock_dispatches on public.stock_dispatches for select to authenticated using(private.is_owner() or (private.is_active() and actor_id=auth.uid()));
create or replace function private.can_location(l text) returns boolean language plpgsql stable security definer set search_path='' as $$ begin
 if private.is_owner() then return true;end if;
 if not private.is_active() then return false;end if;
 if l=any(array['user:'||auth.uid()::text,'transit:'||auth.uid()::text,'return_good:'||auth.uid()::text,'return_bad:'||auth.uid()::text]) then return true;end if;
 if l like 'store:%' then return private.can_store(substring(l from 7)::uuid);end if;
 return false;end $$;
drop policy read_events on public.stock_events;
create policy read_events on public.stock_events for select to authenticated using(private.is_owner() or (private.is_active() and (actor_id=auth.uid() or exists(select 1 from public.stock_runs r where r.id=run_id and r.actor_id=auth.uid()))));
-- Existing transit becomes pending documents; no stock is created or moved.
insert into public.stock_dispatches(actor_id,lines,note) select substring(s.location from 9)::uuid,jsonb_agg(jsonb_build_object('batch_id',s.batch_id,'price',s.price,'qty',s.qty) order by s.id),'Pengiriman sebelum pembaruan alur stok' from public.stock s where s.location like 'transit:%' and s.qty>0 group by s.location;
create function private.custody_snapshot(actor uuid) returns jsonb language sql stable security definer set search_path='' as $$ select coalesce(jsonb_agg(jsonb_build_object('stock_id',s.id,'batch_id',s.batch_id,'price',s.price,'location',s.location,'qty',s.qty) order by s.id),'[]'::jsonb) from public.stock s where s.qty>0 and s.location=any(array['user:'||actor::text,'return_good:'||actor::text,'return_bad:'||actor::text]) $$;
create or replace function private.move(b uuid,src text,dst text,n int,pr bigint,k text) returns void language plpgsql security definer set search_path='' as $$
declare rid uuid:=nullif(current_setting('ceria.stock_run',true),'')::uuid; dest text:=dst;
begin
 if n is null or n<=0 or pr is null then raise exception 'Jumlah harus positif';end if;
 if k in ('damaged_return','return_review') and not private.is_owner() then
  if rid is null or not exists(select 1 from public.stock_runs where id=rid and actor_id=auth.uid() and status='working') then raise exception 'Mulai kerja sebelum mencatat retur';end if;
  dest:=case when k='damaged_return' then 'return_bad:' else 'return_good:' end||auth.uid()::text;
 end if;
 if k='damaged_return' and private.is_owner() then dest:='quarantine_bad';end if;
 if src is not null then update public.stock set qty=qty-n where batch_id=b and location=src and price=pr and qty>=n;if not found then raise exception 'Stok tidak mencukupi atau sudah berubah';end if;end if;
 if dest is not null then insert into public.stock(batch_id,location,qty,price) values(b,dest,n,pr) on conflict(batch_id,location,price) do update set qty=public.stock.qty+n;end if;
 insert into public.stock_events(actor_id,batch_id,source,destination,qty,kind,run_id) values(auth.uid(),b,src,dest,n,k,rid);
end $$;
-- Existing history and business logic retained internally; old bypass entrypoints retired.
alter function public.command(text,jsonb,uuid) set schema private;
alter function public.operations(text,jsonb,uuid) set schema private;
alter function public.owner_manage(text,jsonb,uuid) set schema private;
revoke all on function private.command(text,jsonb,uuid),private.operations(text,jsonb,uuid),private.owner_manage(text,jsonb,uuid),private.custody_snapshot(uuid) from public,anon,authenticated;
create function public.command(action text,payload jsonb,request_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare rid uuid; result jsonb; prior_payment uuid;
begin
 if not private.is_active() then raise exception 'Akun tidak aktif';end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
 select m.result into result from public.mutation_requests m where m.actor_id=auth.uid() and m.request_id=command.request_id;if found then return result;end if;
 if action in ('receive','transfer') then raise exception 'Gunakan alur Kirim barang / Terima & mulai kerja';end if;
 perform set_config('ceria.stock_run','',true);
 if action='visit' and not private.is_owner() then
  perform pg_advisory_xact_lock(hashtextextended('stock_actor:'||auth.uid()::text,0));
  select id into rid from public.stock_runs where actor_id=auth.uid() and status='working' for update;
  if rid is null then raise exception 'Mulai kerja dahulu atau tunggu owner memeriksa laporan pulang';end if;
  perform set_config('ceria.stock_run',rid::text,true);
 end if;
 if action='visit' and exists(select 1 from jsonb_array_elements(coalesce(payload->'deliveries','[]')) x join public.stock st on st.id=(x.value->>'stock_id')::uuid join public.batches b on b.id=st.batch_id where b.expires_on<(now() at time zone 'Asia/Jakarta')::date) then raise exception 'Barang kedaluwarsa tidak boleh dititipkan';end if;
 result:=private.command(action,payload,request_id);
 if action='visit' and rid is not null then update public.visits set run_id=rid where id=(result->>'id')::uuid;end if;
 perform set_config('ceria.stock_run','',true);return result;
end $$;
-- Payment run is captured at insertion, not inferred from timestamps.
create function private.tag_payment_run() returns trigger language plpgsql security definer set search_path='' as $$ begin new.run_id:=nullif(current_setting('ceria.stock_run',true),'')::uuid;return new;end $$;
revoke all on function private.tag_payment_run() from public,anon,authenticated;
create trigger tag_payment_run before insert on public.payments for each row execute function private.tag_payment_run();
create function public.operations(action text,payload jsonb,request_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$ begin
 if action in ('day_open','day_close') then raise exception 'Gunakan alur Terima & mulai kerja / Pulang & serahkan barang';end if;
 perform set_config('ceria.stock_run','',true);return private.operations(action,payload,request_id);end $$;
create function public.owner_manage(action text,payload jsonb,request_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$ declare loc text;begin
 if not private.is_owner() then raise exception 'Hanya owner aktif';end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
 if action='profile_update' and (payload->>'active')::boolean=false then
  perform pg_advisory_xact_lock(hashtextextended('stock_actor:'||(payload->>'id'),0));
  if exists(select 1 from public.stock_runs where actor_id=(payload->>'id')::uuid and status<>'closed') or exists(select 1 from public.stock_dispatches where actor_id=(payload->>'id')::uuid and status='pending') or exists(select 1 from public.stock where qty>0 and location=any(array['user:'||(payload->>'id'),'transit:'||(payload->>'id'),'return_good:'||(payload->>'id'),'return_bad:'||(payload->>'id')])) or exists(select 1 from public.payments where actor_id=(payload->>'id')::uuid and method='cash' and confirmed and handed<amount) or exists(select 1 from public.handovers where actor_id=(payload->>'id')::uuid and status='pending') then raise exception 'Selesaikan stok dan laporan salesman sebelum menonaktifkan akun';end if;
 end if;
 if action='adjust_stock' then select location into loc from public.stock where id=(payload->>'id')::uuid;if loc like 'user:%' or loc like 'transit:%' or loc like 'return_good:%' or loc like 'return_bad:%' then raise exception 'Stok tanggungan salesman dikoreksi melalui pemeriksaan laporan pulang atau pembatalan pengiriman';end if;if loc like 'store:%' then perform 1 from public.stores where id=substring(loc from 7)::uuid for update;end if;end if;
 perform set_config('ceria.stock_run','',true);return private.owner_manage(action,payload,request_id);end $$;
create function public.stock_workflow(action text,payload jsonb,request_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();actor uuid;did uuid;result jsonb;run public.stock_runs;dispatch public.stock_dispatches;s public.stock;x jsonb;declared jsonb;lines jsonb:='[]';snapshot jsonb:='[]';n int;expected int;damaged int;received int;restock int;discard int;created boolean:=false;v_note text:=coalesce(payload->>'note','');
begin
 if uid is null or not private.is_active() then raise exception 'Akun tidak aktif';end if;
 if request_id is null or payload is null or jsonb_typeof(payload)<>'object' then raise exception 'Request tidak valid';end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 select m.result into result from public.mutation_requests m where m.actor_id=uid and m.request_id=stock_workflow.request_id;if found then return result;end if;
 perform set_config('ceria.stock_run','',true);
 if action in ('dispatch','cancel_dispatch','accept_return','inspect_return') then
  if not private.is_owner() then raise exception 'Hanya owner aktif';end if;
 else
  if not exists(select 1 from public.profiles where id=uid and role='salesman' and active) then raise exception 'Alur kerja milik salesman';end if;
 end if;
 if action='dispatch' then actor:=(payload->>'actor_id')::uuid;
 elsif action='cancel_dispatch' then select actor_id into actor from public.stock_dispatches where id=(payload->>'id')::uuid;
 elsif action='accept_return' then select actor_id into actor from public.stock_runs where id=(payload->>'run_id')::uuid;
 else actor:=uid;end if;
 if actor is null then raise exception 'Salesman atau dokumen tidak ditemukan';end if;
 perform pg_advisory_xact_lock(hashtextextended('stock_actor:'||actor::text,0));
 if action='dispatch' then
  if not exists(select 1 from public.profiles where id=actor and role='salesman' and active) then raise exception 'Pilih salesman aktif';end if;
  if exists(select 1 from public.stock_runs where actor_id=actor and status='submitted') then raise exception 'Periksa laporan pulang terlebih dahulu';end if;
  if jsonb_typeof(payload->'lines') is distinct from 'array' or jsonb_array_length(payload->'lines')=0 then raise exception 'Pilih stok yang dikirim';end if;
  if (select count(distinct q.value->>'stock_id') from jsonb_array_elements(payload->'lines') q)<>jsonb_array_length(payload->'lines') then raise exception 'Baris stok duplikat';end if;
  for x in select value from jsonb_array_elements(payload->'lines') order by value->>'stock_id' loop
   select * into strict s from public.stock where id=(x->>'stock_id')::uuid and location='warehouse' for update;
   if exists(select 1 from public.batches where id=s.batch_id and expires_on<(now() at time zone 'Asia/Jakarta')::date) then raise exception 'Barang kedaluwarsa tidak boleh dikirim';end if;
   n:=(x->>'qty')::int;perform private.move(s.batch_id,'warehouse','transit:'||actor::text,n,s.price,'dispatch');
   lines:=lines||jsonb_build_array(jsonb_build_object('batch_id',s.batch_id,'price',s.price,'qty',n));
  end loop;
  insert into public.stock_dispatches(actor_id,lines,created_by,note) values(actor,lines,uid,v_note) returning id into did;result:=jsonb_build_object('id',did);
 elsif action='cancel_dispatch' then
  select * into strict dispatch from public.stock_dispatches where id=(payload->>'id')::uuid for update;
  if dispatch.status<>'pending' then raise exception 'Pengiriman sudah diproses';end if;
  for x in select value from jsonb_array_elements(dispatch.lines) order by value->>'batch_id',value->>'price' loop
   perform private.move((x->>'batch_id')::uuid,'transit:'||actor::text,'warehouse',(x->>'qty')::int,(x->>'price')::bigint,'dispatch_cancelled');
  end loop;
  update public.stock_dispatches set status='cancelled' where id=dispatch.id;result:=jsonb_build_object('id',dispatch.id);
 elsif action in ('start','receive_start') then
  select * into run from public.stock_runs where actor_id=actor and status<>'closed' for update;
  if found and run.status='submitted' then raise exception 'Tunggu pemeriksaan laporan pulang oleh owner';end if;
  if action='start' and run.id is not null then raise exception 'Anda sudah mulai bekerja';end if;
  if action='start' and exists(select 1 from public.stock_dispatches where actor_id=actor and status='pending') then raise exception 'Terima pengiriman terlebih dahulu';end if;
  if action='receive_start' then
   select * into strict dispatch from public.stock_dispatches where id=(payload->>'dispatch_id')::uuid and actor_id=uid for update;
   if dispatch.status<>'pending' then raise exception 'Pengiriman sudah diproses';end if;
  end if;
  if run.id is null then insert into public.stock_runs(actor_id,opening) values(actor,private.custody_snapshot(actor)) returning * into run;created:=true;end if;
  perform set_config('ceria.stock_run',run.id::text,true);
  if action='receive_start' then
   for x in select value from jsonb_array_elements(dispatch.lines) order by value->>'batch_id',value->>'price' loop
    perform private.move((x->>'batch_id')::uuid,'transit:'||actor::text,'user:'||actor::text,(x->>'qty')::int,(x->>'price')::bigint,case when created then 'receipt_start' else 'receipt_extra' end);
   end loop;
   update public.stock_dispatches set status='received',received_at=now(),run_id=run.id where id=dispatch.id;
  end if;
  if created then update public.stock_runs set opening=private.custody_snapshot(actor) where id=run.id;end if;
  result:=jsonb_build_object('id',run.id,'run_id',run.id);
 elsif action='submit' then
  select * into strict run from public.stock_runs where id=(payload->>'run_id')::uuid and actor_id=uid for update;
  if run.status<>'working' then raise exception 'Laporan sudah diajukan';end if;
  if exists(select 1 from public.stock_dispatches where actor_id=actor and status='pending') then raise exception 'Terima atau minta owner membatalkan pengiriman yang masih tertunda';end if;
  if jsonb_typeof(payload->'counts') is distinct from 'array' then raise exception 'Isi hitung fisik semua barang';end if;
  if exists(select 1 from public.stock st where st.qty>0 and st.location=any(array['user:'||actor::text,'return_good:'||actor::text,'return_bad:'||actor::text]) and not exists(select 1 from jsonb_array_elements(payload->'counts') q where q.value->>'stock_id'=st.id::text)) or (select count(distinct q.value->>'stock_id') from jsonb_array_elements(payload->'counts') q)<>jsonb_array_length(payload->'counts') then raise exception 'Stok berubah atau baris duplikat. Hitung ulang semua barang';end if;
  for x in select value from jsonb_array_elements(payload->'counts') order by value->>'stock_id' loop
   select * into strict s from public.stock where id=(x->>'stock_id')::uuid and location=any(array['user:'||actor::text,'return_good:'||actor::text,'return_bad:'||actor::text]) for update;
   n:=(x->>'qty')::int;expected:=(x->>'expected')::int;damaged:=(x->>'damaged')::int;
   if n is null or n<0 or expected is distinct from s.qty or damaged is null or damaged<0 or damaged>n then raise exception 'Hitung fisik tidak valid atau saldo berubah';end if;
   if s.location='return_bad:'||actor::text then damaged:=n;end if;
   if n<>expected and length(trim(v_note))=0 then raise exception 'Alasan selisih wajib diisi';end if;
   snapshot:=snapshot||jsonb_build_array(jsonb_build_object('stock_id',s.id,'batch_id',s.batch_id,'price',s.price,'location',s.location,'expected',expected,'qty',n,'damaged',damaged));
  end loop;
  update public.stock_runs set status='submitted',submitted_at=now(),closing=snapshot,note=v_note where id=run.id;result:=jsonb_build_object('id',run.id);
 elsif action='accept_return' then
  select * into strict run from public.stock_runs where id=(payload->>'run_id')::uuid for update;
  if run.status<>'submitted' then raise exception 'Laporan belum diajukan atau sudah selesai';end if;
  if jsonb_typeof(payload->'counts') is distinct from 'array' or jsonb_array_length(payload->'counts')<>jsonb_array_length(run.closing) or (select count(distinct q.value->>'stock_id') from jsonb_array_elements(payload->'counts') q)<>jsonb_array_length(payload->'counts') then raise exception 'Periksa seluruh barang tanpa baris duplikat';end if;
  perform set_config('ceria.stock_run',run.id::text,true);
  for x in select value from jsonb_array_elements(payload->'counts') order by value->>'stock_id' loop
   select value into declared from jsonb_array_elements(run.closing) where value->>'stock_id'=x->>'stock_id';
   if declared is null then raise exception 'Barang bukan laporan ini';end if;
   select * into strict s from public.stock where id=(x->>'stock_id')::uuid for update;
   if s.qty is distinct from (declared->>'expected')::int or s.location is distinct from declared->>'location' then raise exception 'Saldo barang berubah. Periksa ulang laporan';end if;
   received:=(x->>'received')::int;restock:=(x->>'restock')::int;damaged:=(declared->>'damaged')::int;
   if received is null or received<0 or restock is null or restock<0 or restock>greatest(0,received-damaged) then raise exception 'Jumlah diterima/layak jual tidak valid';end if;
   if restock>0 and (s.location<>'user:'||actor::text or exists(select 1 from public.batches where id=s.batch_id and expires_on<(now() at time zone 'Asia/Jakarta')::date)) then raise exception 'Retur toko atau barang kedaluwarsa tidak boleh langsung masuk stok jual';end if;
   if (received<>s.qty or received<>(declared->>'qty')::int) and length(trim(v_note))=0 then raise exception 'Alasan penyelesaian selisih wajib diisi';end if;
   if received>s.qty then perform private.move(s.batch_id,null,s.location,received-s.qty,s.price,'return_adjustment_in');elsif received<s.qty then perform private.move(s.batch_id,s.location,null,s.qty-received,s.price,'return_adjustment_out');end if;
   if restock>0 then perform private.move(s.batch_id,s.location,'warehouse',restock,s.price,'return_restock');end if;
   damaged:=case when s.location='return_bad:'||actor::text then received else least(received,damaged) end;
   if damaged>0 then perform private.move(s.batch_id,s.location,'quarantine_bad',damaged,s.price,'return_damaged');end if;
   if received-restock-damaged>0 then perform private.move(s.batch_id,s.location,'quarantine',received-restock-damaged,s.price,'return_quarantine');end if;
   snapshot:=snapshot||jsonb_build_array(jsonb_build_object('stock_id',s.id,'batch_id',s.batch_id,'price',s.price,'location',s.location,'expected',s.qty,'declared',(declared->>'qty')::int,'damaged',damaged,'received',received,'restock',restock,'difference',received-s.qty));
  end loop;
  update public.stock_runs set status='closed',closed_at=now(),closed_by=uid,receipt=snapshot,owner_note=v_note where id=run.id;result:=jsonb_build_object('id',run.id);
 elsif action='inspect_return' then
  if length(trim(v_note))=0 then raise exception 'Catatan pemeriksaan wajib diisi';end if;
  select * into strict s from public.stock where id=(payload->>'stock_id')::uuid and location in ('quarantine','quarantine_bad') for update;
  restock:=(payload->>'restock')::int;discard:=(payload->>'discard')::int;
  if restock is null or discard is null or restock<0 or discard<0 or restock+discard<=0 or restock+discard>s.qty then raise exception 'Jumlah pemeriksaan tidak valid';end if;
  if restock>0 and s.location='quarantine_bad' then raise exception 'Barang rusak tidak boleh masuk stok jual';end if;
  if restock>0 and exists(select 1 from public.batches where id=s.batch_id and expires_on<(now() at time zone 'Asia/Jakarta')::date) then raise exception 'Barang kedaluwarsa tidak boleh masuk stok jual';end if;
  if restock>0 then perform private.move(s.batch_id,s.location,'warehouse',restock,s.price,'inspection_restock');end if;
  if discard>0 then perform private.move(s.batch_id,s.location,null,discard,s.price,'inspection_discard');end if;
  result:=jsonb_build_object('id',s.id);
 else raise exception 'Aksi tidak dikenal';end if;
 perform set_config('ceria.stock_run','',true);
 insert into public.audit_log(actor_id,action,payload) values(uid,'stock_'||action,payload);
 insert into public.mutation_requests values(uid,request_id,result);return result;
end $$;
revoke all on function public.stock_workflow(text,jsonb,uuid),public.command(text,jsonb,uuid),public.operations(text,jsonb,uuid),public.owner_manage(text,jsonb,uuid) from public,anon;
grant execute on function public.stock_workflow(text,jsonb,uuid),public.command(text,jsonb,uuid),public.operations(text,jsonb,uuid),public.owner_manage(text,jsonb,uuid) to authenticated;
commit;
