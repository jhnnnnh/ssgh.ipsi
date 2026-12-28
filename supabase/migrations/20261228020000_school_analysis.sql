-- result_year는 기존 지원 연도(대입 학년도 - 1). 원본 이름은 저장하지 않는다.
alter table public.school_admission_results
  add column school_id text check (school_id ~ '^[1-3]0[1-9][0-9]{2}$'),
  add column category text,
  add column main_type text,
  add column converted_grade numeric check (converted_grade between 1 and 9),
  add column registration text,
  add column confirmed boolean;

-- 기존 선배 합격 지도에는 개인을 식별할 수 없는 기존 열만 제공한다.
revoke all on public.school_admission_results from public, authenticated, anon;
grant select(id,result_year,region,university,admission_type,track,department,enrollment,
  final_stage,fail_reason,waitlist_rank,gpa,uploaded_at,created_at)
  on public.school_admission_results to authenticated;

create function public.analysis_results(support_year integer)
returns setof public.school_admission_results
language sql stable security definer set search_path='' as $$
  select r.* from public.school_admission_results r
  where r.result_year=support_year and public.has_admin_capabilities() and
    (public.is_admin() or public.is_homeroom_for(substr(r.school_id,1,1)::smallint,substr(r.school_id,3,1)::smallint))
  order by r.id
$$;
revoke all on function public.analysis_results(integer) from public, anon;
grant execute on function public.analysis_results(integer) to authenticated;

-- 최초 예측값은 계정별로 한 번만 저장. 결과 연결은 별도 테이블에서만 변경한다.
create table public.forecast_2027 (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  source_id uuid not null,
  student_id text not null,
  university text not null, department text not null, admission_type text not null,
  probability double precision not null check(probability between 0 and 100),
  inputs jsonb not null,
  grade_source text not null,
  retrospective boolean not null,
  model_date timestamptz not null,
  saved_at timestamptz not null default now(),
  primary key(owner_id,source_id), unique(owner_id,student_id,university,department,admission_type)
);
alter table public.forecast_2027 enable row level security;
revoke all on public.forecast_2027 from public,anon,authenticated;
grant select,insert(source_id,student_id,university,department,admission_type,probability,inputs,model_date,grade_source,retrospective) on public.forecast_2027 to authenticated;
create policy own_forecasts on public.forecast_2027 for select to authenticated
 using (owner_id=auth.uid() and public.has_admin_capabilities() and (public.is_admin() or public.is_homeroom_for(substr(student_id,1,1)::smallint,substr(student_id,3,1)::smallint)));
create policy save_forecasts on public.forecast_2027 for insert to authenticated
 with check (owner_id=auth.uid() and public.has_admin_capabilities()
   -- 확정본을 올리기 전 열어 둔 화면에서는 사전 예측을 저장할 수 없다.
   and retrospective = (select exists(select from public.analysis_results(2026) a where a.confirmed))
   and exists(
   select from public.analysis_results(2026) r where r.id=forecast_2027.source_id
     and r.school_id=forecast_2027.student_id and r.category like '%교과%'
     and r.university=forecast_2027.university and r.department=forecast_2027.department
     and coalesce(r.admission_type,r.main_type)=forecast_2027.admission_type
     and r.converted_grade=(forecast_2027.inputs->>'userScore')::numeric
 ));

create table public.forecast_links (
  owner_id uuid not null default auth.uid(),
  source_id uuid not null,
  result_id uuid not null references public.school_admission_results(id) on delete cascade,
  primary key(owner_id,source_id), unique(owner_id,result_id),
  foreign key(owner_id,source_id) references public.forecast_2027(owner_id,source_id) on delete cascade
);
alter table public.forecast_links enable row level security;
revoke all on public.forecast_links from public,anon,authenticated;
grant select,insert,delete on public.forecast_links to authenticated;
create policy own_links on public.forecast_links for all to authenticated
 using (owner_id=auth.uid() and exists(select from public.forecast_2027 f where f.source_id=forecast_links.source_id))
 with check (owner_id=auth.uid() and exists(
   select from public.forecast_2027 f join public.analysis_results(2026) r on f.student_id=r.school_id
   where f.source_id=forecast_links.source_id and r.id=result_id and r.category like '%교과%' and r.confirmed
 ));
