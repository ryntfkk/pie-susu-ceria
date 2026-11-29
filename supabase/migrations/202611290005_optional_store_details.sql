begin;
-- Only the store name and coordinates are required. Keep access/version checks.
create or replace function public.save_retail(payload jsonb,request_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); sid uuid; lat double precision; lng double precision; result jsonb; v integer;
begin
 if uid is null or not private.is_active() then raise exception 'Akun tidak aktif'; end if;
 if request_id is null or payload is null then raise exception 'Request tidak valid'; end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 select m.result into result from public.mutation_requests m where m.actor_id=uid and m.request_id=save_retail.request_id;
 if found then return result; end if;
 lat:=(payload->>'latitude')::double precision;lng:=(payload->>'longitude')::double precision;
 if lat is null or lng is null or not (lat between -90 and 90 and lng between -180 and 180) then raise exception 'Titik koordinat tidak valid'; end if;
 if length(trim(coalesce(payload->>'name','')))=0 then raise exception 'Nama toko wajib diisi'; end if;
 sid:=(payload->>'id')::uuid;
 if sid is null then
  insert into public.stores(name,address,phone,note,created_by,latitude,longitude) values(trim(payload->>'name'),trim(coalesce(payload->>'address','')),coalesce(payload->>'phone',''),coalesce(payload->>'note',''),uid,lat,lng) returning id,details_version into sid,v;
  if not private.is_owner() then insert into public.store_assignments values(sid,uid,uid); end if;
 else
  perform 1 from public.stores where id=sid for update;
  if not found or not private.can_store(sid) then raise exception 'Toko tidak dapat diakses'; end if;
  select details_version into v from public.stores where id=sid;
  if v is distinct from (payload->>'details_version')::int then raise exception 'Data toko berubah. Muat ulang sebelum menyimpan'; end if;
  update public.stores set name=trim(payload->>'name'),address=trim(coalesce(payload->>'address','')),phone=coalesce(payload->>'phone',''),note=coalesce(payload->>'note',''),latitude=lat,longitude=lng,details_version=details_version+1 where id=sid returning details_version into v;
 end if;
 result:=jsonb_build_object('id',sid,'details_version',v);
 insert into public.audit_log(actor_id,action,payload) values(uid,'store_details_saved',jsonb_build_object('store_id',sid));
 insert into public.mutation_requests values(uid,request_id,result);
 return result;
end $$;
revoke execute on function public.save_retail(jsonb,uuid) from public,anon;
grant execute on function public.save_retail(jsonb,uuid) to authenticated;
commit;
