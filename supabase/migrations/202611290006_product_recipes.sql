begin;
create table public.product_recipes(product_id uuid primary key references public.products(id),recipe jsonb not null,version int not null default 1);
alter table public.product_recipes enable row level security;
grant select on public.product_recipes to authenticated;
create policy owner_recipe_read on public.product_recipes for select to authenticated using(private.is_owner());
create function public.save_recipe(pid uuid,recipe jsonb,expected_version int) returns int language plpgsql security definer set search_path='' as $$
declare v int;
begin
 if not private.is_owner() then raise exception 'Hanya owner aktif';end if;
 perform 1 from public.products where id=pid for update;
 if not found then raise exception 'Produk tidak ditemukan';end if;
 select version into v from public.product_recipes where product_id=pid;
 if coalesce(v,0) is distinct from expected_version then raise exception 'Resep berubah. Muat ulang';end if;
 if recipe is null or jsonb_typeof(recipe->'items') is distinct from 'array' or coalesce((recipe->>'yield')::numeric,0)<=0 then raise exception 'Resep tidak valid';end if;
 insert into public.product_recipes values(pid,recipe,1) on conflict(product_id) do update set recipe=excluded.recipe,version=product_recipes.version+1 returning version into v;
 insert into public.audit_log(actor_id,action,payload) values(auth.uid(),'recipe_saved',jsonb_build_object('product_id',pid,'version',v));return v;
end $$;
revoke all on function public.save_recipe(uuid,jsonb,int) from public,anon;
grant execute on function public.save_recipe(uuid,jsonb,int) to authenticated;
commit;
