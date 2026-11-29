begin;
create or replace function public.owner_manage(action text,payload jsonb,request_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); result jsonb; sid uuid; rec record; n int;
begin
 if not private.is_owner() then raise exception 'Hanya owner aktif'; end if;
 if request_id is null then raise exception 'Request tidak valid'; end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 select m.result into result from public.mutation_requests m where m.actor_id=uid and m.request_id=owner_manage.request_id;
 if found then return result; end if;result:='{}';sid:=(payload->>'id')::uuid;
 if action='product_update' then
  if length(trim(coalesce(payload->>'name','')))=0 then raise exception 'Nama wajib diisi'; end if;
  update public.products set name=trim(payload->>'name'),price=(payload->>'price')::bigint,active=(payload->>'active')::boolean where id=sid;
 elsif action='profile_update' then
  if sid=uid and (payload->>'active')::boolean=false then raise exception 'Tidak dapat menonaktifkan akun sendiri'; end if;
  if length(trim(coalesce(payload->>'name','')))=0 then raise exception 'Nama wajib diisi'; end if;
  update public.profiles set name=trim(payload->>'name'),active=(payload->>'active')::boolean where id=sid;
 elsif action='store_active' then update public.stores set active=(payload->>'active')::boolean,details_version=details_version+1 where id=sid;
 elsif action='delete_product' then
  if exists(select 1 from public.batches where product_id=sid) or exists(select 1 from public.store_targets where product_id=sid) then raise exception 'Produk sudah dipakai. Nonaktifkan untuk mempertahankan riwayat'; end if;
  delete from public.product_costs where product_id=sid;
  if to_regclass('public.product_recipes') is not null then execute 'delete from public.product_recipes where product_id=$1' using sid;end if;
  delete from public.products where id=sid;
 elsif action='delete_store' then
  perform 1 from public.stores where id=sid for update;
  if exists(select 1 from public.visits where store_id=sid) or exists(select 1 from public.invoices where store_id=sid) or exists(select 1 from public.stock where location='store:'||sid::text) or exists(select 1 from public.route_stops where store_id=sid) or exists(select 1 from public.weekly_stops where store_id=sid) then raise exception 'Toko memiliki riwayat atau rute. Nonaktifkan untuk mempertahankan data'; end if;
  delete from public.store_targets where store_id=sid;delete from public.store_assignments where store_id=sid;delete from public.stores where id=sid;
 elsif action='adjust_stock' then
  if length(trim(coalesce(payload->>'reason','')))=0 then raise exception 'Alasan koreksi wajib diisi'; end if;
  select * into strict rec from public.stock where id=sid for update;n:=(payload->>'qty')::int;
  if n is null or n<0 or rec.qty is distinct from (payload->>'expected')::int then raise exception 'Saldo berubah atau jumlah tidak valid'; end if;
  if rec.location like 'store:%' then perform 1 from public.stores where id=substring(rec.location from 7)::uuid for update;end if;
  if n>rec.qty then perform private.move(rec.batch_id,null,rec.location,n-rec.qty,rec.price,'owner_adjustment');elsif n<rec.qty then perform private.move(rec.batch_id,rec.location,null,rec.qty-n,rec.price,'owner_adjustment');end if;
  if rec.location like 'store:%' then update public.stores set version=version+1 where id=substring(rec.location from 7)::uuid;end if;
 else raise exception 'Aksi tidak dikenal';end if;
 insert into public.audit_log(actor_id,action,payload) values(uid,action,payload);insert into public.mutation_requests values(uid,request_id,result);return result;
end $$;
revoke execute on function public.owner_manage(text,jsonb,uuid) from public,anon;grant execute on function public.owner_manage(text,jsonb,uuid) to authenticated;
commit;
