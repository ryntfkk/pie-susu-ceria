begin;
-- Legacy area/maps_url columns retained only for historical compatibility; new UI never reads/writes them.
alter table public.stores add column latitude double precision;
alter table public.stores add column longitude double precision;
alter table public.stores add column photo_path text;
alter table public.stores add column details_version integer not null default 0;
alter table public.stores add constraint store_coordinate_pair check ((latitude is null and longitude is null) or (latitude is not null and longitude is not null and latitude between -90 and 90 and longitude between -180 and 180));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('store-photos','store-photos',false,1048576,array['image/jpeg']);
create function private.photo_store_id(path text) returns uuid language sql immutable set search_path='' as $$
 select case when path ~ '^[0-9a-f-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f-]{36}\.jpg$' then split_part(path,'/',2)::uuid else null end
$$;
revoke all on function private.photo_store_id(text) from public,anon;
grant execute on function private.photo_store_id(text) to authenticated;
create policy store_photos_read on storage.objects for select to authenticated using(bucket_id='store-photos' and private.can_store(private.photo_store_id(name)));
create policy store_photos_insert on storage.objects for insert to authenticated with check(bucket_id='store-photos' and split_part(name,'/',1)=auth.uid()::text and private.photo_store_id(name) is not null and private.can_store(private.photo_store_id(name)));
create policy store_photos_delete on storage.objects for delete to authenticated using(bucket_id='store-photos' and private.can_store(private.photo_store_id(name)) and not exists(select 1 from public.stores s where s.photo_path=storage.objects.name));
create function public.save_retail(payload jsonb,request_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); sid uuid; lat double precision; lng double precision; result jsonb; v integer;
begin
 if uid is null or not private.is_active() then raise exception 'Akun tidak aktif'; end if;
 if request_id is null or payload is null then raise exception 'Request tidak valid'; end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 select m.result into result from public.mutation_requests m where m.actor_id=uid and m.request_id=save_retail.request_id;
 if found then return result; end if;
 lat:=(payload->>'latitude')::double precision;lng:=(payload->>'longitude')::double precision;
 if lat is null or lng is null or not (lat between -90 and 90 and lng between -180 and 180) then raise exception 'Titik koordinat tidak valid'; end if;
 if length(trim(coalesce(payload->>'name','')))=0 or length(trim(coalesce(payload->>'address','')))=0 then raise exception 'Nama dan alamat wajib diisi'; end if;
 sid:=(payload->>'id')::uuid;
 if sid is null then
  insert into public.stores(name,address,phone,note,created_by,latitude,longitude) values(trim(payload->>'name'),trim(payload->>'address'),coalesce(payload->>'phone',''),coalesce(payload->>'note',''),uid,lat,lng) returning id,details_version into sid,v;
  if not private.is_owner() then insert into public.store_assignments values(sid,uid,uid); end if;
 else
  perform 1 from public.stores where id=sid for update;
  if not found or not private.can_store(sid) then raise exception 'Toko tidak dapat diakses'; end if;
  select details_version into v from public.stores where id=sid;
  if v is distinct from (payload->>'details_version')::int then raise exception 'Data toko berubah. Muat ulang sebelum menyimpan'; end if;
  update public.stores set name=trim(payload->>'name'),address=trim(payload->>'address'),phone=coalesce(payload->>'phone',''),note=coalesce(payload->>'note',''),latitude=lat,longitude=lng,details_version=details_version+1 where id=sid returning details_version into v;
 end if;
 result:=jsonb_build_object('id',sid,'details_version',v);
 insert into public.audit_log(actor_id,action,payload) values(uid,'store_details_saved',jsonb_build_object('store_id',sid));
 insert into public.mutation_requests values(uid,request_id,result);
 return result;
end $$;
create function public.attach_store_photo(store_id uuid,path text,details_version integer,request_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); result jsonb; v integer;
begin
 if uid is null or not private.is_active() then raise exception 'Akun tidak aktif'; end if;
 if request_id is null then raise exception 'Request tidak valid'; end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 select m.result into result from public.mutation_requests m where m.actor_id=uid and m.request_id=attach_store_photo.request_id;
 if found then return result; end if;
 select s.details_version into v from public.stores s where s.id=store_id for update;
 if not found or not private.can_store(store_id) then raise exception 'Toko tidak dapat diakses'; end if;
 if v is distinct from attach_store_photo.details_version then raise exception 'Data foto berubah. Muat ulang sebelum menyimpan'; end if;
 if private.photo_store_id(path) is distinct from store_id or split_part(path,'/',1)<>uid::text or not exists(select 1 from storage.objects o where o.bucket_id='store-photos' and o.name=path) then raise exception 'Foto belum diunggah atau tidak sesuai toko'; end if;
 update public.stores s set photo_path=path,details_version=s.details_version+1 where s.id=store_id returning s.details_version into v;
 result:=jsonb_build_object('id',store_id,'details_version',v);
 insert into public.audit_log(actor_id,action,payload) values(uid,'store_photo_saved',jsonb_build_object('store_id',store_id));
 insert into public.mutation_requests values(uid,request_id,result);
 return result;
end $$;
revoke execute on function public.save_retail(jsonb,uuid),public.attach_store_photo(uuid,text,integer,uuid) from public,anon;
grant execute on function public.save_retail(jsonb,uuid),public.attach_store_photo(uuid,text,integer,uuid) to authenticated;
commit;
