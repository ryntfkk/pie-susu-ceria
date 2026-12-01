begin;
create table public.retail_goals (
 id text primary key check(id ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
 target integer not null check(target>0 and target<=1000000),
 deadline date not null,
 version integer not null default 1,
 updated_at timestamptz not null default now(),
 updated_by uuid not null references public.profiles(id),
 check(to_char(deadline,'YYYY-MM')=id)
);
alter table public.retail_goals enable row level security;
revoke all on public.retail_goals from anon,authenticated;
grant select on public.retail_goals to authenticated;
create policy owner_read_goals on public.retail_goals for select to authenticated using(private.is_owner());
create function public.save_retail_goal(payload jsonb,request_id uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); result jsonb; period text:=payload->>'month'; current_version integer; goal public.retail_goals;
begin
 if not private.is_owner() then raise exception 'Hanya owner aktif';end if;
 if request_id is null then raise exception 'Request wajib diisi';end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 select m.result into result from public.mutation_requests m where m.actor_id=uid and m.request_id=save_retail_goal.request_id;
 if found then return result;end if;
 perform pg_advisory_xact_lock(hashtextextended('retail_goal:'||coalesce(period,''),0));
 select version into current_version from public.retail_goals where id=period;
 if coalesce(current_version,0) is distinct from (payload->>'version')::integer then raise exception 'Target berubah. Muat ulang pengaturan terlebih dahulu.';end if;
 insert into public.retail_goals(id,target,deadline,updated_by) values(period,(payload->>'target')::integer,(payload->>'deadline')::date,uid)
 on conflict(id) do update set target=excluded.target,deadline=excluded.deadline,version=public.retail_goals.version+1,updated_at=now(),updated_by=uid returning * into goal;
 result:=to_jsonb(goal);
 insert into public.mutation_requests values(uid,request_id,result);
 insert into public.audit_log(actor_id,action,payload) values(uid,'retail_goal_saved',payload);
 return result;
end $$;
revoke all on function public.save_retail_goal(jsonb,uuid) from public,anon;
grant execute on function public.save_retail_goal(jsonb,uuid) to authenticated;
commit;
