-- Day-specific route exceptions. Weekly stop order and the financial ledger are untouched.
begin;

create table if not exists public.route_skips (
 id uuid primary key default gen_random_uuid(),
 actor_id uuid not null references public.profiles(id),
 store_id uuid not null references public.stores(id) on delete cascade,
 run_id uuid not null references public.stock_runs(id),
 business_date date not null,
 reason text not null check(reason in ('Toko tutup','Pemilik tidak ada','Tidak sempat','Lainnya')),
 created_at timestamptz not null default now(),
 unique (business_date,actor_id,store_id)
);

alter table public.route_skips enable row level security;
revoke all on public.route_skips from public,anon,authenticated;
grant select on public.route_skips to authenticated;
drop policy if exists read_route_skips on public.route_skips;
create policy read_route_skips on public.route_skips for select to authenticated
 using (private.is_owner() or (actor_id=auth.uid() and private.can_store(store_id)));

create or replace function public.route_skip(action text,payload jsonb,request_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid();
 sid uuid;
 rid uuid;
 today_wib date:=(now() at time zone 'Asia/Jakarta')::date;
 day_no int:=extract(isodow from today_wib);
 skipped public.route_skips;
 result jsonb;
begin
 if not exists(select 1 from public.profiles where id=uid and active and role='salesman') then
  raise exception 'Hanya salesman aktif yang dapat melewati toko';
 end if;
 if request_id is null or jsonb_typeof(payload) is distinct from 'object'
    or action is null or action not in ('skip_store','undo_skip') then
  raise exception 'Permintaan tidak valid';
 end if;
 if payload ? 'actor_id' and payload->>'actor_id' is distinct from uid::text then
  raise exception 'Hanya rute sendiri';
 end if;

 -- Share the lock order used by command, stock_workflow and operations.
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 select m.result into result from public.mutation_requests m
  where m.actor_id=uid and m.request_id=route_skip.request_id;
 if found then return result; end if;

 if payload->>'business_date' is distinct from to_char(today_wib,'YYYY-MM-DD') then
  raise exception 'Tanggal rute berubah. Muat ulang rute hari ini (WIB).';
 end if;
 sid:=(payload->>'store_id')::uuid;
 perform pg_advisory_xact_lock(hashtextextended('stock_actor:'||uid::text,0));
 select id into rid from public.stock_runs where actor_id=uid and status='working' for update;
 if not found then raise exception 'Mulai kerja dahulu'; end if;
 perform pg_advisory_xact_lock(hashtextextended('weekly:'||uid::text||':'||day_no::text,0));
 perform 1 from public.weekly_routes r
  join public.weekly_stops t on t.route_id=r.id
  join public.stores s on s.id=t.store_id
  join public.store_assignments a on a.store_id=s.id and a.salesman_id=r.actor_id
  where r.actor_id=uid and r.weekday=day_no and s.id=sid and s.active
  for share of s,a;
 if not found then raise exception 'Toko tidak tersedia pada rute Anda hari ini'; end if;
 if exists(select 1 from public.visits v
   where v.actor_id=uid and v.store_id=sid
    and v.created_at >= (today_wib::timestamp at time zone 'Asia/Jakarta')
    and v.created_at < ((today_wib+1)::timestamp at time zone 'Asia/Jakarta')) then
  raise exception 'Toko sudah dikunjungi hari ini';
 end if;

 if action='skip_store' then
  if coalesce(payload->>'reason','') not in ('Toko tutup','Pemilik tidak ada','Tidak sempat','Lainnya') then
   raise exception 'Pilih alasan melewati toko';
  end if;
  insert into public.route_skips(actor_id,store_id,run_id,business_date,reason)
   values(uid,sid,rid,today_wib,payload->>'reason')
   on conflict (business_date,actor_id,store_id) do nothing
   returning * into skipped;
  if not found then raise exception 'Toko sudah dilewati. Muat ulang rute.'; end if;
 else
  delete from public.route_skips where actor_id=uid and store_id=sid and business_date=today_wib
   returning * into skipped;
  if not found then raise exception 'Toko tidak sedang dilewati. Muat ulang rute.'; end if;
 end if;
 result:=to_jsonb(skipped)||jsonb_build_object('skipped',action='skip_store');
 insert into public.audit_log(actor_id,action,payload) values(uid,action,result);
 insert into public.mutation_requests(actor_id,request_id,result) values(uid,request_id,result);
 return result;
end $$;

revoke execute on function public.route_skip(text,jsonb,uuid) from public,anon;
grant execute on function public.route_skip(text,jsonb,uuid) to authenticated;
commit;
