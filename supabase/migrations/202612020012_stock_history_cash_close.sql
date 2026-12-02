begin;
alter table public.stock_events add column price bigint, add column source_before integer, add column source_after integer, add column destination_before integer, add column destination_after integer, add column note text;
alter table public.stock_runs add column cash_due bigint, add column cash_declared bigint, add column cash_received bigint;
alter table public.handovers add column run_id uuid unique references public.stock_runs(id);

create or replace function private.move(b uuid,src text,dst text,n int,pr bigint,k text) returns void language plpgsql security definer set search_path='' as $$
declare rid uuid:=nullif(current_setting('ceria.stock_run',true),'')::uuid;dest text:=dst;sa integer;da integer;
begin
 if n is null or n<=0 or pr is null then raise exception 'Jumlah harus positif';end if;
 if k in ('damaged_return','return_review') and not private.is_owner() then
  if rid is null or not exists(select 1 from public.stock_runs where id=rid and actor_id=auth.uid() and status='working') then raise exception 'Mulai kerja sebelum mencatat retur';end if;
  dest:=case when k='damaged_return' then 'return_bad:' else 'return_good:' end||auth.uid()::text;
 end if;
 if k='damaged_return' and private.is_owner() then dest:='quarantine_bad';end if;
 if src is not null then update public.stock set qty=qty-n where batch_id=b and location=src and price=pr and qty>=n returning qty into sa;if not found then raise exception 'Stok tidak mencukupi atau sudah berubah';end if;end if;
 if dest is not null then insert into public.stock(batch_id,location,qty,price) values(b,dest,n,pr) on conflict(batch_id,location,price) do update set qty=public.stock.qty+n returning qty into da;end if;
 insert into public.stock_events(actor_id,batch_id,source,destination,qty,kind,run_id,price,source_before,source_after,destination_before,destination_after,note)
 values(auth.uid(),b,src,dest,n,k,rid,pr,sa+n,sa,da-n,da,coalesce(current_setting('ceria.stock_note',true),''));
end $$;

-- Every public mutation establishes its own note; never inherit another action's reason.
do $$ declare sig text;definition text;begin
 foreach sig in array array['public.command(text,jsonb,uuid)','public.operations(text,jsonb,uuid)','public.owner_manage(text,jsonb,uuid)','public.inventory_manage(text,jsonb,uuid)','public.stock_workflow(text,jsonb,uuid)'] loop
  definition:=pg_get_functiondef(sig::regprocedure);
  if position('begin' in definition)=0 then raise exception 'Function body unavailable: %',sig;end if;
  definition:=overlay(definition placing E'begin\n perform set_config(''ceria.stock_note'',coalesce(payload->>''reason'',payload->>''note'',''''),true);' from position('begin' in definition) for 5);
  execute definition;
 end loop;
 definition:=pg_get_functiondef('public.command(text,jsonb,uuid)'::regprocedure);
 definition:=replace(definition,'result:=private.command(action,payload,request_id);',E'if action=''handover'' then\n perform pg_advisory_xact_lock(hashtextextended(''stock_actor:''||auth.uid()::text,0));\n elsif action=''accept_handover'' then\n perform pg_advisory_xact_lock(hashtextextended(''stock_actor:''||(select actor_id::text from public.handovers where id=(payload->>''id'')::uuid),0));\n if exists(select 1 from public.handovers where id=(payload->>''id'')::uuid and run_id is not null) then raise exception ''Terima setoran ini bersama laporan pulang'';end if;\n end if;\n result:=private.command(action,payload,request_id);');
 execute definition;
 definition:=pg_get_functiondef('public.stock_workflow(text,jsonb,uuid)'::regprocedure);
 definition:=replace(definition,'elsif action=''accept_return'' then',E'elsif action=''accept_return'' then\n if exists(select 1 from public.stock_runs where id=(payload->>''run_id'')::uuid and cash_due is not null) and coalesce(current_setting(''ceria.combined_close'',true),'''')<>''yes'' then raise exception ''Terima barang dan uang melalui laporan gabungan'';end if;');
 execute definition;
end $$;

create function public.close_work(action text,payload jsonb,request_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();r public.stock_runs;h public.handovers;result jsonb;due bigint;declared bigint;received bigint;hid uuid;actor uuid;s public.stock;
begin
 if not private.is_active() or request_id is null then raise exception 'Akses tidak valid';end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 select m.result into result from public.mutation_requests m where m.actor_id=uid and m.request_id=close_work.request_id;if found then return result;end if;
 if action='discard_stock' then
  if not private.is_owner() then raise exception 'Hanya owner';end if;
  if length(trim(coalesce(payload->>'note','')))=0 then raise exception 'Alasan pemusnahan wajib diisi';end if;
  select * into strict s from public.stock where id=(payload->>'stock_id')::uuid and location in ('warehouse','quarantine','quarantine_bad') for update;
  if s.qty is distinct from (payload->>'expected')::integer then raise exception 'Saldo berubah. Muat ulang stok.';end if;
  perform set_config('ceria.stock_run','',true);perform set_config('ceria.stock_note',payload->>'note',true);
  perform private.move(s.batch_id,s.location,null,(payload->>'qty')::integer,s.price,'disposal');result:=jsonb_build_object('id',s.id);
  insert into public.mutation_requests values(uid,request_id,result);
 elsif action in ('submit_close','accept_close') then
  select actor_id into actor from public.stock_runs where id=(payload->>'run_id')::uuid;
  if actor is null or (action='submit_close' and (actor<>uid or private.is_owner())) or (action='accept_close' and not private.is_owner()) then raise exception 'Akses laporan tidak valid';end if;
  perform pg_advisory_xact_lock(hashtextextended('stock_actor:'||actor::text,0));
  select * into strict r from public.stock_runs where id=(payload->>'run_id')::uuid for update;
  if action='submit_close' then
   select coalesce(sum(amount-handed),0) into due from public.payments where actor_id=actor and method='cash' and confirmed;
   if due is distinct from (payload->>'cash_expected')::bigint then raise exception 'Saldo uang berubah. Muat ulang laporan.';end if;
   declared:=(payload->>'cash_declared')::bigint;
   if declared is null or declared<0 or declared>due then raise exception 'Jumlah setoran tidak valid';end if;
   if declared<>due and length(trim(coalesce(payload->>'note','')))=0 then raise exception 'Alasan kekurangan setoran wajib diisi';end if;
   result:=public.stock_workflow('submit',payload,request_id);
   select * into h from public.handovers where actor_id=actor and status='pending' for update;
   if h.id is not null and h.run_id is not null then raise exception 'Setoran laporan sebelumnya belum selesai';end if;
   if h.id is not null then update public.handovers set amount=declared,run_id=r.id,note=coalesce(payload->>'note','') where id=h.id;hid:=h.id;
   elsif due>0 then insert into public.handovers(actor_id,amount,note,run_id) values(actor,declared,coalesce(payload->>'note',''),r.id) returning id into hid;end if;
   update public.stock_runs set cash_due=due,cash_declared=declared where id=r.id;
  else
   if r.cash_due is null then raise exception 'Gunakan penerimaan barang untuk laporan lama';end if;
   received:=(payload->>'cash_received')::bigint;
   if received is null or received<0 or received>r.cash_declared then raise exception 'Uang diterima melebihi setoran yang dilaporkan';end if;
   if received<>r.cash_declared and length(trim(coalesce(payload->>'note','')))=0 then raise exception 'Alasan selisih uang wajib diisi';end if;
   perform set_config('ceria.combined_close','yes',true);
   result:=public.stock_workflow('accept_return',payload,request_id);
   select * into h from public.handovers where run_id=r.id for update;
   if h.id is not null then
    if h.status<>'pending' then raise exception 'Setoran sudah diproses';end if;
    perform private.command('accept_handover',jsonb_build_object('id',h.id,'received',received),gen_random_uuid());
   elsif received<>0 then raise exception 'Tidak ada setoran untuk laporan ini';end if;
   update public.stock_runs set cash_received=received where id=r.id;
   perform set_config('ceria.combined_close','',true);
  end if;
 else raise exception 'Aksi tidak dikenal';end if;
 insert into public.audit_log(actor_id,action,payload) values(uid,action,payload);
 return result;
end $$;
revoke all on function public.close_work(text,jsonb,uuid) from public,anon;
grant execute on function public.close_work(text,jsonb,uuid) to authenticated;
commit;
