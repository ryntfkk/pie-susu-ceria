begin;
-- Retain old dates as historical data; new inventory no longer requires expiry.
alter table public.batches alter column expires_on drop not null;
do $migration$ declare definition text; begin
 select pg_get_functiondef('private.command(text,jsonb,uuid)'::regprocedure) into definition;
 if position($old$if exists(select 1 from public.batches where id=line.batch_id and expires_on<current_date) then raise exception 'Batch kedaluwarsa'; end if;$old$ in definition)=0 then raise exception 'Unexpected function definition: private.command(text,jsonb,uuid)'; end if;
 definition:=replace(definition,$old$if exists(select 1 from public.batches where id=line.batch_id and expires_on<current_date) then raise exception 'Batch kedaluwarsa'; end if;$old$,$new$$new$);
 execute definition;
end $migration$;
do $migration$ declare definition text; begin
 select pg_get_functiondef('public.command(text,jsonb,uuid)'::regprocedure) into definition;
 if position($old$if action='visit' and exists(select 1 from jsonb_array_elements(coalesce(payload->'deliveries','[]')) x join public.stock st on st.id=(x.value->>'stock_id')::uuid join public.batches b on b.id=st.batch_id where b.expires_on<(now() at time zone 'Asia/Jakarta')::date) then raise exception 'Barang kedaluwarsa tidak boleh dititipkan';end if;$old$ in definition)=0 then raise exception 'Unexpected function definition: public.command(text,jsonb,uuid)'; end if;
 definition:=replace(definition,$old$if action='visit' and exists(select 1 from jsonb_array_elements(coalesce(payload->'deliveries','[]')) x join public.stock st on st.id=(x.value->>'stock_id')::uuid join public.batches b on b.id=st.batch_id where b.expires_on<(now() at time zone 'Asia/Jakarta')::date) then raise exception 'Barang kedaluwarsa tidak boleh dititipkan';end if;$old$,$new$$new$);
 execute definition;
end $migration$;
do $migration$ declare definition text; begin
 select pg_get_functiondef('private.operations(text,jsonb,uuid)'::regprocedure) into definition;
 if position($old$and b.expires_on >= (now() at time zone 'Asia/Jakarta')::date$old$ in definition)=0 then raise exception 'Unexpected function definition: private.operations(text,jsonb,uuid)'; end if;
 definition:=replace(definition,$old$and b.expires_on >= (now() at time zone 'Asia/Jakarta')::date$old$,$new$$new$);
 execute definition;
end $migration$;
do $migration$ declare definition text; begin
 select pg_get_functiondef('public.stock_workflow(text,jsonb,uuid)'::regprocedure) into definition;
 if position($old$if exists(select 1 from public.batches where id=s.batch_id and expires_on<(now() at time zone 'Asia/Jakarta')::date) then raise exception 'Barang kedaluwarsa tidak boleh dikirim';end if;$old$ in definition)=0 then raise exception 'Unexpected function definition: public.stock_workflow(text,jsonb,uuid)'; end if;
 definition:=replace(definition,$old$if exists(select 1 from public.batches where id=s.batch_id and expires_on<(now() at time zone 'Asia/Jakarta')::date) then raise exception 'Barang kedaluwarsa tidak boleh dikirim';end if;$old$,$new$$new$);
 if position($old$ or exists(select 1 from public.batches where id=s.batch_id and expires_on<(now() at time zone 'Asia/Jakarta')::date)$old$ in definition)=0 then raise exception 'Unexpected function definition: public.stock_workflow(text,jsonb,uuid)'; end if;
 definition:=replace(definition,$old$ or exists(select 1 from public.batches where id=s.batch_id and expires_on<(now() at time zone 'Asia/Jakarta')::date)$old$,$new$$new$);
 if position($old$if restock>0 and exists(select 1 from public.batches where id=s.batch_id and expires_on<(now() at time zone 'Asia/Jakarta')::date) then raise exception 'Barang kedaluwarsa tidak boleh masuk stok jual';end if;$old$ in definition)=0 then raise exception 'Unexpected function definition: public.stock_workflow(text,jsonb,uuid)'; end if;
 definition:=replace(definition,$old$if restock>0 and exists(select 1 from public.batches where id=s.batch_id and expires_on<(now() at time zone 'Asia/Jakarta')::date) then raise exception 'Barang kedaluwarsa tidak boleh masuk stok jual';end if;$old$,$new$$new$);
 if position($old$Retur toko atau barang kedaluwarsa tidak boleh langsung masuk stok jual$old$ in definition)=0 then raise exception 'Unexpected function definition: public.stock_workflow(text,jsonb,uuid)'; end if;
 definition:=replace(definition,$old$Retur toko atau barang kedaluwarsa tidak boleh langsung masuk stok jual$old$,$new$Retur toko harus diperiksa sebelum masuk stok jual$new$);
 execute definition;
end $migration$;
do $migration$ declare definition text; begin
 select pg_get_functiondef('public.inventory_manage(text,jsonb,uuid)'::regprocedure) into definition;
 if position($old$expiry:=(payload->>'expires_on')::date;$old$ in definition)=0 then raise exception 'Unexpected function definition: public.inventory_manage(text,jsonb,uuid)'; end if;
 definition:=replace(definition,$old$expiry:=(payload->>'expires_on')::date;$old$,$new$expiry:=null;$new$);
 if position($old$ or expiry is null or expiry<received$old$ in definition)=0 then raise exception 'Unexpected function definition: public.inventory_manage(text,jsonb,uuid)'; end if;
 definition:=replace(definition,$old$ or expiry is null or expiry<received$old$,$new$$new$);
 execute definition;
end $migration$;
commit;
