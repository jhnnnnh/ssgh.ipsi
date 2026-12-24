-- 모집요강을 학년도·모집시기별로 보관한다. 20261219120000 다음에, 앱 배포 전에 반영한다.
alter table public.admission_offerings
  add column year smallint,
  add column admission_period text,
  add column recruitment_group text,
  add column final_enrollment integer,
  add column method_csat numeric,
  add column csat_text text,
  add column eligibility text,
  add column source text,
  add column source_date date,
  add column original_university text,
  add column original_department text,
  add column original_admission_type text;

comment on column public.admission_offerings.enrollment is '모집요강에 공고된 모집인원';
comment on column public.admission_offerings.final_enrollment is '수시 이월을 반영한 최종 모집인원(정시). 공고 전이면 null';
comment on column public.admission_offerings.source_date is '자료 기준일(공고·정정일)';

-- 기존 행은 모두 인터넷 원서접수가 2026년 9월인 2027학년도 수시 자료다. 아니면 추정하지 않고 멈춘다.
do $$
begin
  if exists (
    select 1 from public.admission_offerings
    where coalesce(raw->>'인터넷원서접수_시작', '') not like '2026-09-%'
  ) then
    raise exception '원서접수일이 2026년 9월이 아닌 모집요강이 있어 학년도를 부여할 수 없습니다.';
  end if;
end;
$$;
update public.admission_offerings set year = 2027, admission_period = '수시' where year is null;

alter table public.admission_offerings
  alter column year set not null,
  alter column admission_period set not null,
  alter column raw set default '{}'::jsonb,
  add constraint admission_offerings_period_check check (admission_period in ('수시', '정시'));

drop index public.admission_offerings_code_idx;
create unique index admission_offerings_code_idx on public.admission_offerings (year, admission_period, offering_code);

-- 원서 카드의 이름 목록은 "가장 최근 학년도의 수시"만 본다(지난 학년도·정시 자료가 섞이지 않게).
create or replace function public.autocomplete_offering_universities(p_query text, p_limit int default 6)
returns table(university text)
language sql stable set search_path = public, extensions as $$
  select distinct university from public.admission_offerings
  where admission_period = '수시'
    and year = (select max(year) from public.admission_offerings where admission_period = '수시')
    and university ilike '%' || p_query || '%'
  order by university limit p_limit;
$$;

create or replace function public.autocomplete_offering_departments(
  p_query text, p_university text default null, p_limit int default 6
)
returns table(university text, department text)
language sql stable set search_path = public, extensions as $$
  select distinct university, department from public.admission_offerings
  where admission_period = '수시'
    and year = (select max(year) from public.admission_offerings where admission_period = '수시')
    and department ilike '%' || p_query || '%'
    and (p_university is null or university = p_university)
  order by university, department limit p_limit;
$$;

create or replace function public.autocomplete_offering_admission_types(
  p_query text, p_university text default null, p_department text default null,
  p_track text default null, p_limit int default 6
)
returns table(admission_type text, department text, track text)
language sql stable set search_path = public, extensions as $$
  select distinct admission_type, department, track from public.admission_offerings
  where admission_period = '수시'
    and year = (select max(year) from public.admission_offerings where admission_period = '수시')
    and admission_type ilike '%' || p_query || '%'
    and (p_university is null or university = p_university)
    and (p_department is null or department = p_department)
    and (p_track is null or track = p_track)
  order by admission_type limit p_limit;
$$;
