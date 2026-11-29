begin;
-- HPP belongs to the product; separate owner-only table keeps costs private.
create table public.product_costs(product_id uuid primary key references public.products(id),cost bigint not null check(cost>=0));
alter table public.product_costs enable row level security;
grant select on public.product_costs to authenticated;
create policy owner_product_costs on public.product_costs for select to authenticated using(private.is_owner());
create function public.inventory_manage(action text,payload jsonb,request_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); result jsonb; pid uuid; bid uuid; c bigint; v_price bigint; received date; expiry date; quantity int;
begin
 if not private.is_owner() then raise exception 'Hanya owner aktif';end if;
 if request_id is null then raise exception 'Request tidak valid';end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 select m.result into result from public.mutation_requests m where m.actor_id=uid and m.request_id=inventory_manage.request_id;
 if found then return result;end if;
 if action in ('product','product_update') then
  if length(trim(coalesce(payload->>'name','')))=0 then raise exception 'Nama produk wajib diisi';end if;
  c:=(payload->>'cost')::bigint;v_price:=(payload->>'price')::bigint;
  if c is null or c<0 or v_price is null or v_price<0 then raise exception 'Harga dan HPP wajib diisi, minimal nol';end if;
  if action='product' then
   insert into public.products(name,price) values(trim(payload->>'name'),v_price) returning id into pid;
  else
   pid:=(payload->>'id')::uuid;
   update public.products set name=trim(payload->>'name'),price=v_price,active=(payload->>'active')::boolean where id=pid;
   if not found then raise exception 'Produk tidak ditemukan';end if;
  end if;
  insert into public.product_costs values(pid,c) on conflict(product_id) do update set cost=excluded.cost;
 elsif action='stock_in' then
  pid:=(payload->>'product_id')::uuid;
  select p.price,pc.cost into v_price,c from public.products p join public.product_costs pc on pc.product_id=p.id where p.id=pid and p.active for share of p,pc;
  if not found then raise exception 'Isi HPP produk terlebih dahulu atau aktifkan produk';end if;
  received:=(payload->>'received_on')::date;expiry:=(payload->>'expires_on')::date;quantity:=(payload->>'qty')::int;
  if received is null or expiry is null or expiry<received or quantity is null or quantity<=0 then raise exception 'Tanggal atau jumlah stok tidak valid';end if;
  insert into public.batches(product_id,code,produced_on,expires_on) values(pid,'IN-'||gen_random_uuid()::text,received,expiry) returning id into bid;
  insert into public.batch_costs values(bid,c);
  perform private.move(bid,null,'warehouse',quantity,v_price,'stock_in');
 else raise exception 'Aksi tidak dikenal';end if;
 result:=jsonb_build_object('id',coalesce(bid,pid));
 insert into public.audit_log(actor_id,action,payload) values(uid,action,payload);
 insert into public.mutation_requests values(uid,request_id,result);
 return result;
end $$;
revoke all on function public.inventory_manage(text,jsonb,uuid) from public,anon;
grant execute on function public.inventory_manage(text,jsonb,uuid) to authenticated;
-- Recipe data, if previously installed, is retained but the editing API is retired.
do $$ begin if to_regprocedure('public.save_recipe(uuid,jsonb,integer)') is not null then execute 'revoke execute on function public.save_recipe(uuid,jsonb,integer) from authenticated'; end if;end $$;
commit;
