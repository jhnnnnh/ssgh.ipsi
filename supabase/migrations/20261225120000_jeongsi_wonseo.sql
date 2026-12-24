set search_path = public, extensions;

-- 정시 원서와 수능 성적. 기존 원서 카드는 모두 수시로 남는다. 앱 배포 전에 반영한다.
alter table public.wonseo_cards
  add column admission_period text not null default '수시' check (admission_period in ('수시', '정시')),
  -- 정시 카드의 모집군. 학생이 만드는 그룹(group_id)은 수시 전용이다.
  add column recruitment_group text check (recruitment_group in ('가군', '나군', '다군', '군 구분 없음')),
  add constraint wonseo_cards_period_group_check check (
    (admission_period = '수시' and recruitment_group is null)
    or (admission_period = '정시' and recruitment_group is not null and group_id is null)
  );

-- 학년 현황은 수시 원서만 센다(정시 카드가 섞이면 수시 6장·수능최저 집계가 틀어진다).
create or replace function public.admin_wonseo_overview()
returns table (
  student_id text,
  student_name text,
  grade smallint,
  class_no smallint,
  card_id uuid,
  university text,
  department text,
  category text,
  level text,
  status text,
  is_submitted boolean,
  calculated_grade text,
  recent_results jsonb,
  min_standard text
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.has_admin_capabilities() then
    raise exception 'forbidden';
  end if;
  return query
    select r.student_id, r.name, r.grade::smallint, r.class_no::smallint,
           c.id, c.university, c.department, c.category, c.level, c.status,
           c.is_submitted, c.calculated_grade, c.recent_results, c.min_standard
    from public.roster r
    left join public.wonseo_cards c on c.student_id = r.student_id and c.admission_period = '수시'
    order by r.student_id, c.sort_order;
end;
$$;

-- 학생 한 명의 수능 성적표. 범위는 성적표가 쓰는 값 그대로다(표준점수 국어·수학 0~200, 탐구 0~100).
create table public.student_csat_scores (
  student_id text primary key references public.roster(student_id) on delete cascade,
  korean_subject text,
  korean_standard smallint check (korean_standard between 0 and 200),
  korean_percentile smallint check (korean_percentile between 0 and 100),
  korean_grade smallint check (korean_grade between 1 and 9),
  math_subject text,
  math_standard smallint check (math_standard between 0 and 200),
  math_percentile smallint check (math_percentile between 0 and 100),
  math_grade smallint check (math_grade between 1 and 9),
  english_grade smallint check (english_grade between 1 and 9),
  history_grade smallint check (history_grade between 1 and 9),
  inquiry1_subject text,
  inquiry1_standard smallint check (inquiry1_standard between 0 and 100),
  inquiry1_percentile smallint check (inquiry1_percentile between 0 and 100),
  inquiry1_grade smallint check (inquiry1_grade between 1 and 9),
  inquiry2_subject text,
  inquiry2_standard smallint check (inquiry2_standard between 0 and 100),
  inquiry2_percentile smallint check (inquiry2_percentile between 0 and 100),
  inquiry2_grade smallint check (inquiry2_grade between 1 and 9),
  second_language_subject text,
  second_language_grade smallint check (second_language_grade between 1 and 9),
  updated_at timestamptz not null default now()
);

alter table public.student_csat_scores enable row level security;

-- 원서 카드와 같은 규칙: 전체관리자 · 그 반 담임 · 학생 본인만 보고 고친다.
create policy "csat scores access" on public.student_csat_scores
  for all to authenticated using (
    public.is_admin()
    or public.is_homeroom_for(substring(student_id from 1 for 1)::smallint, substring(student_id from 3 for 1)::smallint)
    or student_id = public.current_student_id()
  )
  with check (
    public.is_admin()
    or public.is_homeroom_for(substring(student_id from 1 for 1)::smallint, substring(student_id from 3 for 1)::smallint)
    or student_id = public.current_student_id()
  );
revoke all on public.student_csat_scores from anon;

-- 정시 이름 목록: 모집요강(가장 최근 학년도)과 과거 입결에 있는 이름을 함께 준다.
create function public.jeongsi_universities()
returns table(university text)
language sql stable set search_path = public as $$
  select o.university from public.admission_offerings o
  where admission_period = '정시'
    and year = (select max(year) from public.admission_offerings where admission_period = '정시')
  union
  select c.university from public.admission_cutoffs c where c.admission_period = '정시'
  order by 1;
$$;

create function public.jeongsi_departments(p_universities text[])
returns table(department text)
language sql stable set search_path = public as $$
  select o.department from public.admission_offerings o
  where admission_period = '정시' and o.university = any(p_universities)
    and year = (select max(year) from public.admission_offerings where admission_period = '정시')
  union
  select c.department from public.admission_cutoffs c
  where c.admission_period = '정시' and c.university = any(p_universities)
  order by 1;
$$;
