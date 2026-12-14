-- Keep the existing ISO weekday numbers and allow Sunday (7).
begin;
alter table public.weekly_routes
  drop constraint if exists weekly_routes_weekday_check,
  add constraint weekly_routes_weekday_check check (weekday between 1 and 7);
commit;
