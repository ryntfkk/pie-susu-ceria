begin;
create table public.weekly_routes(id uuid primary key default gen_random_uuid(), actor_id uuid not null references profiles, weekday int not null check(weekday between 1 and 6), version int not null default 0, updated_at timestamptz not null default now(), unique(actor_id,weekday));
create table public.weekly_stops(id uuid primary key default gen_random_uuid(), route_id uuid not null references weekly_routes on delete cascade, store_id uuid not null references stores, position int not null check(position>=0), unique(route_id,store_id), unique(route_id,position));
create table public.store_targets(id uuid primary key default gen_random_uuid(),store_id uuid not null references stores,product_id uuid not null references products,qty int not null check(qty>=0),updated_by uuid not null references profiles,unique(store_id,product_id));
create table public.work_days(id uuid primary key default gen_random_uuid(),actor_id uuid not null references profiles,work_date date not null,started_at timestamptz not null default now(),closed_at timestamptz,opening jsonb not null,closing jsonb,note text not null default '',unique(actor_id,work_date));
create unique index one_open_workday on public.work_days(actor_id) where closed_at is null;
alter table public.weekly_routes enable row level security; revoke all on public.weekly_routes from anon,authenticated; grant select on public.weekly_routes to authenticated;
alter table public.weekly_stops enable row level security; revoke all on public.weekly_stops from anon,authenticated; grant select on public.weekly_stops to authenticated;
alter table public.store_targets enable row level security; revoke all on public.store_targets from anon,authenticated; grant select on public.store_targets to authenticated;
alter table public.work_days enable row level security; revoke all on public.work_days from anon,authenticated; grant select on public.work_days to authenticated;
create policy read_weekly_routes on weekly_routes for select to authenticated using(private.is_owner() or (private.is_active() and actor_id=auth.uid()));
create policy read_weekly_stops on weekly_stops for select to authenticated using(private.can_store(store_id) and exists(select 1 from weekly_routes r where r.id=route_id));
create policy read_targets on store_targets for select to authenticated using(private.can_store(store_id));
create policy read_workdays on work_days for select to authenticated using(private.is_owner() or (private.is_active() and actor_id=auth.uid()));
create function public.operations(action text,payload jsonb,request_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
<<op>>
declare uid uuid:=auth.uid(); target uuid; rid uuid; sid uuid; rec record; x jsonb; result jsonb; current_version int; n int:=0; snapshot jsonb:='[]'; quantity int; expected int; mode text;
begin
 if not private.is_active() or uid is null then raise exception 'Akun tidak aktif'; end if;
 if request_id is null or payload is null or jsonb_typeof(payload)<>'object' then raise exception 'Request tidak valid'; end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 select m.result into result from public.mutation_requests m where m.actor_id=uid and m.request_id=operations.request_id;
 if found then return result; end if;
 result:='{}';
 if action='weekly_save' then
  target:=(payload->>'actor_id')::uuid;
  if target is distinct from uid and not private.is_owner() then raise exception 'Hanya rute sendiri'; end if;
  if not exists(select 1 from public.profiles where id=target and active and role='salesman') then raise exception 'Pilih salesman aktif'; end if;
  perform pg_advisory_xact_lock(hashtextextended('weekly:'||target::text||':'||(payload->>'weekday'),0));
  insert into public.weekly_routes(actor_id,weekday) values(target,(payload->>'weekday')::int) on conflict(actor_id,weekday) do nothing;
  select id,version into rid,current_version from public.weekly_routes where actor_id=target and weekday=(payload->>'weekday')::int for update;
  if (payload->>'version')::int is distinct from current_version then raise exception 'Rute berubah. Muat ulang terlebih dahulu'; end if;
  if jsonb_typeof(payload->'stores') is distinct from 'array' then raise exception 'Daftar toko tidak valid'; end if;
  if (select count(distinct value) from jsonb_array_elements_text(payload->'stores'))<>jsonb_array_length(payload->'stores') then raise exception 'Toko duplikat'; end if;
  delete from public.weekly_stops where route_id=rid;
  for x in select * from jsonb_array_elements(payload->'stores') loop
   sid:=(x#>>'{}')::uuid;
   if not exists(select 1 from public.stores s join public.store_assignments a on a.store_id=s.id where s.id=sid and s.active and a.salesman_id=target) then raise exception 'Toko bukan penugasan salesman'; end if;
   insert into public.weekly_stops(route_id,store_id,position) values(rid,sid,n);n:=n+1;
  end loop;
  update public.weekly_routes set version=version+1,updated_at=now() where id=rid;
 elsif action='target_save' then
  sid:=(payload->>'store_id')::uuid;
  if not private.can_store(sid) then raise exception 'Toko tidak dapat diakses'; end if;
  insert into public.store_targets(store_id,product_id,qty,updated_by) values(sid,(payload->>'product_id')::uuid,(payload->>'qty')::int,uid) on conflict(store_id,product_id) do update set qty=excluded.qty,updated_by=uid;
 elsif action='stock_add' then
  if not private.is_owner() then raise exception 'Hanya owner'; end if;
  select b.id,p.price into strict rec from public.batches b join public.products p on p.id=b.product_id where b.id=(payload->>'batch_id')::uuid and b.expires_on >= (now() at time zone 'Asia/Jakarta')::date;
  if length(trim(coalesce(payload->>'note','')))=0 then raise exception 'Alasan penambahan wajib diisi'; end if;
  perform private.move(rec.id,null,'warehouse',(payload->>'qty')::int,rec.price,'warehouse_add');
 elsif action in ('day_open','day_close') then
  if not exists(select 1 from public.profiles where id=uid and role='salesman') then raise exception 'Laporan milik salesman'; end if;
  if action='day_open' then
   if exists(select 1 from public.work_days where actor_id=uid and closed_at is null) then raise exception 'Tutup laporan sebelumnya'; end if;
   if (payload->>'date')::date is distinct from (now() at time zone 'Asia/Jakarta')::date then raise exception 'Tanggal harus hari ini (WIB)'; end if;
  else
   select id into strict rid from public.work_days where actor_id=uid and closed_at is null for update;
  end if;
  if jsonb_typeof(payload->'counts') is distinct from 'array' then raise exception 'Isi hitung fisik'; end if;
  if (select count(*) from public.stock where location='user:'||uid::text)<>jsonb_array_length(payload->'counts') or (select count(distinct entry.value->>'stock_id') from jsonb_array_elements(payload->'counts') as entry(value))<>jsonb_array_length(payload->'counts') then raise exception 'Stok berubah. Hitung ulang semua lot'; end if;
  for x in select * from jsonb_array_elements(payload->'counts') loop
   select * into strict rec from public.stock where id=(x->>'stock_id')::uuid and location='user:'||uid::text for update;
   quantity:=(x->>'qty')::int;expected:=(x->>'expected')::int;
   if quantity is null or quantity<0 or expected is distinct from rec.qty then raise exception 'Stok berubah atau hitung tidak valid'; end if;
   if quantity<>expected and length(trim(coalesce(payload->>'note','')))=0 then raise exception 'Catat alasan selisih stok'; end if;
   snapshot:=snapshot||jsonb_build_array(jsonb_build_object('stock_id',rec.id,'batch_id',rec.batch_id,'price',rec.price,'expected',expected,'counted',quantity,'difference',quantity-expected));
  end loop;
  if action='day_open' then insert into public.work_days(actor_id,work_date,opening,note) values(uid,(payload->>'date')::date,snapshot,coalesce(payload->>'note',''));
  else update public.work_days set closing=snapshot,closed_at=now(),note=note||E'\n'||coalesce(payload->>'note','') where id=rid;end if;
 else raise exception 'Aksi tidak dikenal';end if;
 insert into public.audit_log(actor_id,action,payload) values(uid,action,payload);
 insert into public.mutation_requests values(uid,request_id,result);
 return result;
end $$;
revoke execute on function public.operations(text,jsonb,uuid) from public,anon;grant execute on function public.operations(text,jsonb,uuid) to authenticated;
commit;
