-- Run once in Supabase SQL Editor. Application mutations only through command().
create table public.profiles (id uuid primary key references auth.users(id), name text not null, role text not null check(role in ('owner','salesman')), active boolean not null default true);
create table public.stores (id uuid primary key default gen_random_uuid(), name text not null check(length(trim(name))>0), address text not null, phone text not null default '', area text not null default '', maps_url text not null default '', note text not null default '', created_by uuid not null references profiles, active boolean not null default true, version int not null default 0, created_at timestamptz default now());
create table public.store_assignments (store_id uuid references stores, salesman_id uuid references profiles, assigned_by uuid references profiles, primary key(store_id,salesman_id));
create table public.products (id uuid primary key default gen_random_uuid(), name text not null unique, price bigint not null check(price>=0), active boolean not null default true);
create table public.batches (id uuid primary key default gen_random_uuid(), product_id uuid not null references products, code text not null unique, produced_on date not null, expires_on date not null, check(expires_on>=produced_on));
create table public.batch_costs (batch_id uuid primary key references batches, cost bigint not null check(cost>=0));
-- locations: warehouse, user:<uuid>, store:<uuid>, quarantine. Prices persist on stock lots.
create table public.stock (id uuid primary key default gen_random_uuid(), batch_id uuid not null references batches, location text not null, qty int not null default 0 check(qty>=0), price bigint not null default 0 check(price>=0), unique(batch_id,location,price));
create table public.visits (id uuid primary key default gen_random_uuid(), store_id uuid not null references stores, actor_id uuid not null references profiles, created_at timestamptz not null default now(), lines jsonb not null, note text not null default '', total bigint not null default 0);
create table public.invoices (id uuid primary key default gen_random_uuid(), store_id uuid not null references stores, visit_id uuid references visits, total bigint not null check(total>0), paid bigint not null default 0 check(paid>=0 and paid<=total), opening boolean not null default false, created_at timestamptz default now());
create table public.payments (id uuid primary key default gen_random_uuid(), store_id uuid not null references stores, actor_id uuid not null references profiles, amount bigint not null check(amount>0), method text not null check(method in ('cash','transfer')), confirmed boolean not null, reference text not null default '', handed bigint not null default 0 check(handed>=0 and handed<=amount), created_at timestamptz default now());
create unique index payment_bank_reference on payments(reference) where method='transfer' and reference<>'';
create table public.payment_allocations (payment_id uuid references payments, invoice_id uuid references invoices, amount bigint not null check(amount>0), primary key(payment_id,invoice_id));
create table public.handovers (id uuid primary key default gen_random_uuid(), actor_id uuid not null references profiles, amount bigint not null check(amount>0), received bigint not null default 0 check(received>=0 and received<=amount), status text not null default 'pending' check(status in ('pending','accepted','rejected')), note text not null default '', created_at timestamptz default now());
create unique index one_pending_handover on handovers(actor_id) where status='pending';
create table public.routes (id uuid primary key default gen_random_uuid(), actor_id uuid not null references profiles, date date not null, name text not null, created_by uuid references profiles);
create table public.route_stops (id uuid primary key default gen_random_uuid(), route_id uuid not null references routes on delete cascade, store_id uuid not null references stores, position int not null, status text not null default 'pending' check(status in ('pending','done','skipped','failed')), note text not null default '');
create table public.stock_events (id uuid primary key default gen_random_uuid(), actor_id uuid not null references profiles, batch_id uuid not null references batches, source text, destination text, qty int not null check(qty>0), kind text not null, created_at timestamptz default now());
create table public.audit_log (id uuid primary key default gen_random_uuid(), actor_id uuid not null, action text not null, payload jsonb not null, created_at timestamptz default now());
create table public.mutation_requests (actor_id uuid not null, request_id uuid not null, result jsonb not null, primary key(actor_id,request_id));
create index assignments_salesman on store_assignments(salesman_id);
create index stock_location on stock(location);
create index invoice_store on invoices(store_id,created_at);
create index visit_store on visits(store_id,created_at);
create index payments_actor on payments(actor_id);
create schema if not exists private;
revoke all on schema private from public;
create function private.is_owner() returns boolean language sql stable security definer set search_path='' as $$ select exists(select 1 from public.profiles where id=auth.uid() and role='owner' and active) $$;
create function private.is_active() returns boolean language sql stable security definer set search_path='' as $$ select exists(select 1 from public.profiles where id=auth.uid() and active) $$;
create function private.can_store(s uuid) returns boolean language sql stable security definer set search_path='' as $$ select private.is_owner() or (private.is_active() and exists(select 1 from public.store_assignments where store_id=s and salesman_id=auth.uid())) $$;
create function private.can_location(l text) returns boolean language plpgsql stable security definer set search_path='' as $$ begin
 if private.is_owner() then return true; end if;
 if not private.is_active() then return false; end if;
 if l='user:'||auth.uid()::text then return true; end if;
 if l like 'store:%' then return private.can_store(substring(l from 7)::uuid); end if;
 return false; end $$;
grant usage on schema private to authenticated;
grant execute on function private.is_owner(),private.is_active(),private.can_store(uuid),private.can_location(text) to authenticated;
alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
alter table public.stores enable row level security;
revoke all on public.stores from anon, authenticated;
grant select on public.stores to authenticated;
alter table public.store_assignments enable row level security;
revoke all on public.store_assignments from anon, authenticated;
grant select on public.store_assignments to authenticated;
alter table public.products enable row level security;
revoke all on public.products from anon, authenticated;
grant select on public.products to authenticated;
alter table public.batches enable row level security;
revoke all on public.batches from anon, authenticated;
grant select on public.batches to authenticated;
alter table public.batch_costs enable row level security;
revoke all on public.batch_costs from anon, authenticated;
grant select on public.batch_costs to authenticated;
alter table public.stock enable row level security;
revoke all on public.stock from anon, authenticated;
grant select on public.stock to authenticated;
alter table public.visits enable row level security;
revoke all on public.visits from anon, authenticated;
grant select on public.visits to authenticated;
alter table public.invoices enable row level security;
revoke all on public.invoices from anon, authenticated;
grant select on public.invoices to authenticated;
alter table public.payments enable row level security;
revoke all on public.payments from anon, authenticated;
grant select on public.payments to authenticated;
alter table public.payment_allocations enable row level security;
revoke all on public.payment_allocations from anon, authenticated;
grant select on public.payment_allocations to authenticated;
alter table public.handovers enable row level security;
revoke all on public.handovers from anon, authenticated;
grant select on public.handovers to authenticated;
alter table public.routes enable row level security;
revoke all on public.routes from anon, authenticated;
grant select on public.routes to authenticated;
alter table public.route_stops enable row level security;
revoke all on public.route_stops from anon, authenticated;
grant select on public.route_stops to authenticated;
alter table public.stock_events enable row level security;
revoke all on public.stock_events from anon, authenticated;
grant select on public.stock_events to authenticated;
alter table public.audit_log enable row level security;
revoke all on public.audit_log from anon, authenticated;
grant select on public.audit_log to authenticated;
alter table public.mutation_requests enable row level security;
revoke all on public.mutation_requests from anon, authenticated;
grant select on public.mutation_requests to authenticated;
create policy read_profiles on profiles for select to authenticated using(private.is_owner() or (id=auth.uid() and active));
create policy read_stores on stores for select to authenticated using(private.can_store(id));
create policy read_assignments on store_assignments for select to authenticated using(private.is_owner() or (salesman_id=auth.uid() and private.is_active()));
create policy read_products on products for select to authenticated using(private.is_active());
create policy read_batches on batches for select to authenticated using(private.is_active());
create policy read_costs on batch_costs for select to authenticated using(private.is_owner());
create policy read_stock on stock for select to authenticated using(private.can_location(location));
create policy read_visits on visits for select to authenticated using(private.can_store(store_id));
create policy read_invoices on invoices for select to authenticated using(private.can_store(store_id));
create policy read_payments on payments for select to authenticated using(private.can_store(store_id) or (actor_id=auth.uid() and private.is_active()));
create policy read_allocations on payment_allocations for select to authenticated using(exists(select 1 from payments where id=payment_id));
create policy read_handovers on handovers for select to authenticated using(private.is_owner() or (actor_id=auth.uid() and private.is_active()));
create policy read_routes on routes for select to authenticated using(private.is_owner() or (actor_id=auth.uid() and private.is_active()));
create policy read_stops on route_stops for select to authenticated using(private.can_store(store_id) and exists(select 1 from routes where id=route_id));
create policy read_events on stock_events for select to authenticated using(private.is_owner() or (actor_id=auth.uid() and private.is_active()));
create policy read_audit on audit_log for select to authenticated using(private.is_owner());
-- Internal payment allocation, only invoked by verified command.
create function private.allocate(pid uuid) returns void language plpgsql security definer set search_path='' as $$
declare p public.payments; i public.invoices; remaining bigint; n bigint;
begin
 select * into strict p from public.payments where id=pid for update;
 if exists(select 1 from public.payment_allocations where payment_id=pid) then raise exception 'Pembayaran sudah dialokasikan'; end if;
 remaining:=p.amount;
 for i in select * from public.invoices where store_id=p.store_id and paid<total order by created_at,id for update loop
  n:=least(remaining,i.total-i.paid);
  if n>0 then insert into public.payment_allocations values(pid,i.id,n); update public.invoices set paid=paid+n where id=i.id; remaining:=remaining-n; end if;
  exit when remaining=0;
 end loop;
 if remaining>0 then raise exception 'Pembayaran melebihi piutang'; end if;
end $$;
create function private.move(b uuid, src text, dst text, n int, pr bigint, k text) returns void language plpgsql security definer set search_path='' as $$
begin
 if n is null or n<=0 or pr is null then raise exception 'Jumlah harus positif'; end if;
 if src is not null then
  update public.stock set qty=qty-n where batch_id=b and location=src and price=pr and qty>=n;
  if not found then raise exception 'Stok tidak mencukupi atau sudah berubah'; end if;
 end if;
 if dst is not null then insert into public.stock(batch_id,location,qty,price) values(b,dst,n,pr) on conflict(batch_id,location,price) do update set qty=public.stock.qty+n; end if;
 insert into public.stock_events(actor_id,batch_id,source,destination,qty,kind) values(auth.uid(),b,src,dst,n,k);
end $$;
create function public.command(action text, payload jsonb, request_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
<<locals>>
declare uid uuid:=auth.uid(); owner boolean; result jsonb; sid uuid; bid uuid; vid uuid; pid uuid; target uuid; rowdata record; item jsonb; line public.stock; book int; physical int; damaged int; returned int; sold int; loss int; delivered int; amount bigint; total bigint:=0; outstanding bigint; received bigint; remaining bigint; n bigint; pr bigint; src text; dst text;
begin
 if request_id is null or jsonb_typeof(payload)<>'object' then raise exception 'Request tidak valid'; end if;
 if uid is null or not private.is_active() then raise exception 'Akun tidak aktif'; end if;
 owner:=private.is_owner();
 -- Per-user lock makes retries safe; store locks below protect shared retail balances.
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 select m.result into result from public.mutation_requests m where actor_id=uid and m.request_id=command.request_id;
 if found then return result; end if;
 result:='{}'::jsonb;
 if action='create_store' then
  if length(trim(payload->>'name'))=0 or length(trim(payload->>'address'))=0 then raise exception 'Nama dan alamat wajib diisi'; end if;
  insert into public.stores(name,address,phone,area,maps_url,note,created_by) values(trim(payload->>'name'),trim(payload->>'address'),coalesce(payload->>'phone',''),coalesce(payload->>'area',''),coalesce(payload->>'maps_url',''),coalesce(payload->>'note',''),uid) returning id into sid;
  if not owner then insert into public.store_assignments values(sid,uid,uid); end if;
  result:=jsonb_build_object('id',sid);
 elsif action='assign' then
  if not owner then raise exception 'Hanya owner'; end if;
  sid:=(payload->>'store_id')::uuid; target:=(payload->>'salesman_id')::uuid;
  perform 1 from public.stores where id=sid for update;
  if not exists(select 1 from public.profiles where id=target and role='salesman' and active) then raise exception 'Salesman tidak aktif'; end if;
  if (payload->>'enabled')::boolean then insert into public.store_assignments values(sid,target,uid) on conflict do nothing;
  else delete from public.store_assignments where store_id=sid and salesman_id=target; end if;
 elsif action='product' then
  if not owner then raise exception 'Hanya owner'; end if;
  insert into public.products(name,price) values(payload->>'name',(payload->>'price')::bigint);
 elsif action='batch' then
  if not owner then raise exception 'Hanya owner'; end if;
  insert into public.batches(product_id,code,produced_on,expires_on) values((payload->>'product_id')::uuid,payload->>'code',(payload->>'produced_on')::date,(payload->>'expires_on')::date) returning id into bid;
  insert into public.batch_costs values(bid,(payload->>'cost')::bigint);
  select price into pr from public.products where id=(payload->>'product_id')::uuid;
  perform private.move(bid,null,'warehouse',(payload->>'qty')::int,pr,'production');
 elsif action='transfer' then
  if not owner then raise exception 'Hanya owner'; end if;
  target:=(payload->>'salesman_id')::uuid;
  if not exists(select 1 from public.profiles where id=target and active and role='salesman') then raise exception 'Salesman tidak aktif'; end if;
  select * into strict line from public.stock where id=(payload->>'stock_id')::uuid and location='warehouse' for update;
  if exists(select 1 from public.batches where id=line.batch_id and expires_on<current_date) then raise exception 'Batch kedaluwarsa'; end if;
  perform private.move(line.batch_id,'warehouse','transit:'||target::text,(payload->>'qty')::int,line.price,'dispatch');
 elsif action='receive' then
  select * into strict line from public.stock where id=(payload->>'stock_id')::uuid and location='transit:'||uid::text for update;
  perform private.move(line.batch_id,line.location,'user:'||uid::text,line.qty,line.price,'receive');
 elsif action='opening' then
  if not owner then raise exception 'Hanya owner'; end if;
  sid:=(payload->>'store_id')::uuid;
  perform 1 from public.stores where id=sid for update;
  if exists(select 1 from public.visits where store_id=sid) or exists(select 1 from public.invoices where store_id=sid) or exists(select 1 from public.stock where location='store:'||sid::text and qty>0) then raise exception 'Saldo awal hanya untuk toko tanpa transaksi'; end if;
  for item in select * from jsonb_array_elements(coalesce(payload->'lines','[]')) loop
   perform private.move((item->>'batch_id')::uuid,null,'store:'||sid::text,(item->>'qty')::int,(item->>'price')::bigint,'opening');
  end loop;
  if (payload->>'debt')::bigint>0 then insert into public.invoices(store_id,total,opening) values(sid,(payload->>'debt')::bigint,true); end if;
  update public.stores set version=version+1 where id=sid;
 elsif action='visit' then
  sid:=(payload->>'store_id')::uuid;
  perform 1 from public.stores where id=sid and active for update;
  if not found or not private.can_store(sid) then raise exception 'Toko tidak dapat diakses'; end if;
  if (payload->>'version') is null or (select version from public.stores where id=sid)<>(payload->>'version')::int then raise exception 'Saldo toko berubah. Muat ulang sebelum finalisasi.'; end if;
  if jsonb_typeof(payload->'counts') is distinct from 'array' then raise exception 'Hitung semua batch toko'; end if;
  if jsonb_array_length(payload->'counts')<>(select count(*) from public.stock where location='store:'||sid::text and qty>0) then raise exception 'Hitung semua batch toko'; end if;
  if (select count(distinct x->>'stock_id') from jsonb_array_elements(payload->'counts') x)<>jsonb_array_length(payload->'counts') then raise exception 'Baris hitung duplikat'; end if;
  insert into public.visits(store_id,actor_id,lines,note) values(sid,uid,payload,coalesce(payload->>'note','')) returning id into vid;
  for item in select * from jsonb_array_elements(payload->'counts') loop
   select * into strict line from public.stock where id=(item->>'stock_id')::uuid and location='store:'||sid::text and qty>0 for update;
   physical:=(item->>'physical')::int; damaged:=(item->>'damaged')::int; returned:=(item->>'returned')::int; loss:=coalesce((item->>'loss')::int,0);
   if physical is null or damaged is null or returned is null or physical<0 or physical>line.qty or damaged<0 or returned<0 or damaged+returned>physical or loss<0 or loss>line.qty-physical then raise exception 'Hitung fisik/retur tidak valid'; end if;
   if loss>0 and not owner then raise exception 'Kehilangan perlu dicatat owner'; end if;
   sold:=line.qty-physical-loss;
   if sold>0 then perform private.move(line.batch_id,line.location,null,sold,line.price,'sale'); total:=total+sold*line.price; end if;
   if loss>0 then perform private.move(line.batch_id,line.location,null,loss,line.price,'loss'); end if;
   if damaged>0 then perform private.move(line.batch_id,line.location,'quarantine',damaged,line.price,'damaged_return'); end if;
   if returned>0 then perform private.move(line.batch_id,line.location,'quarantine',returned,line.price,'return_review'); end if;
  end loop;
  for item in select * from jsonb_array_elements(coalesce(payload->'deliveries','[]')) loop
   src:=case when owner then 'warehouse' else 'user:'||uid::text end;
   select * into strict line from public.stock where id=(item->>'stock_id')::uuid and location=src for update;
   if exists(select 1 from public.batches where id=line.batch_id and expires_on<current_date) then raise exception 'Batch kedaluwarsa'; end if;
   delivered:=(item->>'qty')::int;
   perform private.move(line.batch_id,src,'store:'||sid::text,delivered,line.price,'consignment');
  end loop;
  update public.visits set total=locals.total where id=vid;
  if total>0 then insert into public.invoices(store_id,visit_id,total) values(sid,vid,total); end if;
  amount:=coalesce((payload->>'payment')::bigint,0);
  if amount<0 then raise exception 'Pembayaran tidak valid'; end if;
  if amount>0 then
   select coalesce(sum(i.total-i.paid),0) into outstanding from public.invoices i where store_id=sid;
   if amount>outstanding then raise exception 'Pembayaran melebihi piutang'; end if;
   if payload->>'method'='transfer' and length(trim(coalesce(payload->>'reference','')))=0 then raise exception 'Referensi transfer wajib diisi'; end if;
   insert into public.payments(store_id,actor_id,amount,method,confirmed,reference) values(sid,uid,amount,payload->>'method',payload->>'method'='cash',coalesce(payload->>'reference','')) returning id into pid;
   if payload->>'method'='cash' then perform private.allocate(pid); end if;
  end if;
  update public.stores set version=version+1 where id=sid;
  result:=jsonb_build_object('id',vid,'total',total);
 elsif action='confirm_transfer' then
  if not owner then raise exception 'Hanya owner'; end if;
  select store_id into strict sid from public.payments where id=(payload->>'id')::uuid;
  perform 1 from public.stores where id=sid for update;
  select * into strict rowdata from public.payments where id=(payload->>'id')::uuid and method='transfer' and not confirmed for update;
  perform private.allocate(rowdata.id);
  update public.payments set confirmed=true where id=rowdata.id;
  update public.stores set version=version+1 where id=sid;
 elsif action='handover' then
  select coalesce(sum(p.amount-p.handed),0) into outstanding from public.payments p where p.actor_id=uid and p.method='cash' and p.confirmed;
  amount:=(payload->>'amount')::bigint;
  if amount is null or amount<=0 or amount>outstanding then raise exception 'Nominal melebihi uang yang belum disetor'; end if;
  insert into public.handovers(actor_id,amount,note) values(uid,amount,coalesce(payload->>'note',''));
 elsif action='accept_handover' then
  if not owner then raise exception 'Hanya owner'; end if;
  select * into strict rowdata from public.handovers where id=(payload->>'id')::uuid and status='pending' for update;
  received:=(payload->>'received')::bigint;
  if received is null or received<0 or received>rowdata.amount then raise exception 'Nominal diterima tidak valid'; end if;
  remaining:=received;
  for item in select to_jsonb(p) from public.payments p where p.actor_id=rowdata.actor_id and p.method='cash' and p.confirmed and p.handed<p.amount order by p.created_at,p.id for update loop
   n:=least(remaining,(item->>'amount')::bigint-(item->>'handed')::bigint);
   update public.payments set handed=handed+n where id=(item->>'id')::uuid; remaining:=remaining-n; exit when remaining=0;
  end loop;
  if remaining>0 then raise exception 'Kas tidak mencukupi'; end if;
  update public.handovers set received=locals.received,status=case when locals.received=0 then 'rejected' else 'accepted' end where id=rowdata.id;
 elsif action='route' then
  target:=coalesce((payload->>'actor_id')::uuid,uid);
  if target<>uid and not owner then raise exception 'Hanya rute sendiri'; end if;
  insert into public.routes(actor_id,date,name,created_by) values(target,(payload->>'date')::date,payload->>'name',uid) returning id into pid;
  n:=0;
  for item in select * from jsonb_array_elements(payload->'stores') loop
   sid:=(item#>>'{}')::uuid;
   if not exists(select 1 from public.stores where id=sid and active) or not exists(select 1 from public.store_assignments where store_id=sid and salesman_id=target) then
    if not (owner and target=uid and exists(select 1 from public.stores where id=sid and active)) then raise exception 'Toko bukan penugasan salesman'; end if;
   end if;
   insert into public.route_stops(route_id,store_id,position) values(pid,sid,n); n:=n+1;
  end loop;
 elsif action='stop' then
  select s.*,r.actor_id into strict rowdata from public.route_stops s join public.routes r on r.id=s.route_id where s.id=(payload->>'id')::uuid;
  if not private.can_store(rowdata.store_id) or (not owner and rowdata.actor_id<>uid) then raise exception 'Tidak diizinkan'; end if;
  update public.route_stops set status=payload->>'status',note=coalesce(payload->>'note','') where id=rowdata.id;
 else raise exception 'Aksi tidak dikenal'; end if;
 insert into public.audit_log(actor_id,action,payload) values(uid,action,payload);
 insert into public.mutation_requests values(uid,request_id,result);
 return result;
end $$;
revoke execute on all functions in schema private from public,anon,authenticated;
grant execute on function private.is_owner(),private.is_active(),private.can_store(uuid),private.can_location(text) to authenticated;
revoke execute on function public.command(text,jsonb,uuid) from public,anon;
grant execute on function public.command(text,jsonb,uuid) to authenticated;
-- Receiving stock requires visibility of own in-transit inventory as well.
create policy read_transit on stock for select to authenticated using(private.is_active() and location='transit:'||auth.uid()::text);
