-- 겸임 관리자가 관리자 모드를 켰을 때 학교 합불 자료만 전교 범위로 제공한다.
-- 원서·상담·학생명단의 담당 반 제한은 그대로 유지한다.
create or replace function public.analysis_results(support_year integer)
returns setof public.school_admission_results
language sql stable security definer set search_path='' as $$
  select r.* from public.school_admission_results r
  where r.result_year = support_year and (select public.has_admin_capabilities())
  order by r.id
$$;

alter policy own_forecasts on public.forecast_2027
  using (owner_id = (select auth.uid()) and (select public.has_admin_capabilities()));
