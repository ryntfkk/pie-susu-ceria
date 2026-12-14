-- A combined closing report may declare zero with an explanation. The
-- unpaid balance must remain outstanding until a later cash handover.
begin;
alter table public.handovers
  drop constraint if exists handovers_amount_check,
  add constraint handovers_amount_check
  check (amount > 0 or (amount = 0 and run_id is not null));

-- The existing handover and shift RPCs hold the same stock_actor lock.
-- Guard a stale standalone deposit form if the salesman has since started.
create or replace function private.guard_standalone_handover()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.run_id is null and exists (
    select 1 from public.stock_runs
    where actor_id=new.actor_id and status in ('working','submitted')
  ) then
    raise exception 'Setorkan uang bersama laporan pulang. Muat ulang data.';
  end if;
  return new;
end $$;
revoke all on function private.guard_standalone_handover() from public, anon, authenticated;
drop trigger if exists guard_standalone_handover on public.handovers;
create trigger guard_standalone_handover
  before insert on public.handovers
  for each row execute function private.guard_standalone_handover();
commit;
