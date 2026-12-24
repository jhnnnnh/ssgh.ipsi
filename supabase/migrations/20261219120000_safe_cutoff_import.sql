-- 데이터 관리(과거 입결·모집요강·우리 학교 합불)의 안전 등록. 업로드 묶음을 임시로 모은 뒤 한 번에
-- 교체하고, 교체 직전 자료를 이력에 남겨 되돌릴 수 있게 한다. 이 SQL을 먼저 반영하고 앱을 배포해야 한다.

alter table public.admission_cutoffs
  add column source text,
  add column original_university text,
  add column original_department text,
  add column original_admission_type text,
  add column recruitment_group text;

create table public.data_import_chunks (
  dataset text not null,
  batch_id uuid not null,
  actor uuid not null,
  part integer not null check (part >= 0),
  rows jsonb not null,
  created_at timestamptz not null default now(),
  primary key (batch_id, actor, part)
);

create table public.data_import_history (
  id uuid primary key,
  dataset text not null,
  actor uuid not null,
  year smallint not null,
  period text not null check (period in ('수시', '정시')),
  filename text not null,
  added_count integer not null,
  previous_count integer not null,
  previous_rows jsonb not null,
  -- 일부만 추가·수정한 등록이면 새로 넣은 행의 id. 전체 교체면 null.
  added_ids uuid[],
  merged boolean not null generated always as (added_ids is not null) stored,
  previous_model jsonb,
  applied_at timestamptz not null default clock_timestamp(),
  restored_at timestamptz
);
create index data_import_history_dataset_idx on public.data_import_history (dataset, applied_at desc);

-- 자료별 잠금과 버전. 미리보기 뒤에 다른 등록·복원이 있었으면 revision이 달라져 반영을 거절한다.
create table public.data_import_state (
  dataset text primary key,
  revision uuid not null default gen_random_uuid()
);
insert into public.data_import_state (dataset) values ('cutoffs'), ('offerings'), ('schoolResults');

alter table public.data_import_chunks enable row level security;
alter table public.data_import_history enable row level security;
alter table public.data_import_state enable row level security;
revoke all on public.data_import_chunks, public.data_import_history, public.data_import_state from public, anon, authenticated;
grant select, insert, delete on public.data_import_chunks to service_role;
grant select, insert, update on public.data_import_history to service_role;
grant select, update on public.data_import_state to service_role;

-- 자료 종류 → 대상 테이블과 "이 학년도·모집시기" 조건($1 = 학년도, $2 = 모집시기).
-- match_key: 일부만 추가·수정할 때 같은 전형으로 보는 열. 합불은 같은 행이 여러 개여도 정상이라 없다.
create function public.data_import_target(p_dataset text, out target text, out scope text, out match_key text[])
language plpgsql immutable set search_path = '' as $$
begin
  case p_dataset
    when 'cutoffs' then target := 'admission_cutoffs'; scope := 'year = $1 and admission_period = $2';
      match_key := array['university', 'department', 'track', 'admission_type', 'recruitment_group'];
    -- 선발모형은 넣지 않는다. 일괄합산이 1·2단계로 바뀌면 예전 일괄합산 행도 함께 빠져야 한다.
    when 'offerings' then target := 'admission_offerings'; scope := 'year = $1 and admission_period = $2';
      match_key := array['university', 'department', 'track', 'admission_type', 'recruitment_group', 'plan_kind'];
    -- 합불 자료는 수시만 있고, 학년도가 아니라 원서를 접수한 해 단위다.
    when 'schoolResults' then target := 'school_admission_results'; scope := 'result_year = $1 and $2 = ''수시''';
    else raise exception '알 수 없는 자료 종류입니다.';
  end case;
end;
$$;

-- 같은 전형인지 비교하는 SQL 식. p_alias가 있으면 그 테이블의 열, 없으면 업로드 행(entry)의 값.
create function public.data_import_key(p_alias text, p_columns text[]) returns text
language sql immutable set search_path = '' as $$
  select 'jsonb_build_array(' || string_agg(
    case when p_alias is null then format('entry ->> %L', c) else format('%I.%I', p_alias, c) end, ', ' order by i) || ')'
  from unnest(p_columns) with ordinality as u(c, i);
$$;

-- 관리자 화면의 "현재 등록 상태": 학년도·모집시기별 건수.
create function public.data_import_scopes(p_dataset text)
returns table (year smallint, period text, row_count bigint)
language plpgsql stable set search_path = '' as $$
declare
  t record;
begin
  select * into t from public.data_import_target(p_dataset);
  if p_dataset = 'schoolResults' then
    return query select r.result_year, '수시'::text, count(*) from public.school_admission_results r group by 1 order by 1 desc;
  else
    return query execute format(
      'select r.year, r.admission_period, count(*) from public.%I r group by 1, 2 order by 1 desc, 2', t.target);
  end if;
end;
$$;

-- 임시로 올린 묶음을 현재 자료와 비교한다: 대학별로 새로 생기는 행, 바뀌는 기존 행, 그 자리에 들어갈 행,
-- 기존에는 값이 있는데 파일에서 빈칸이라 지워지는 행의 수.
create function public.compare_data_import(p_dataset text, p_batch uuid, p_actor uuid, p_year smallint, p_period text)
returns table (university text, added bigint, replaced bigint, replacing bigint, cleared bigint)
language plpgsql security invoker set search_path = '' set statement_timeout = '60s' as $$
declare
  t record;
  incoming jsonb;
  ambiguous text;
begin
  select * into t from public.data_import_target(p_dataset);
  if t.match_key is null then raise exception '이 자료는 전체 교체로만 등록할 수 있습니다.'; end if;
  select jsonb_agg(entry) into incoming
    from public.data_import_chunks c cross join lateral jsonb_array_elements(c.rows) as items(entry)
    where c.batch_id = p_batch and c.actor = p_actor and c.dataset = p_dataset;

  if p_dataset = 'cutoffs' then
    execute format($q$
      select string_agg(name, ', ') from (
        select concat_ws(' ', r.university, r.department, r.admission_type) as name
        from public.%1$I r where %2$s and %3$s in (select %4$s from jsonb_array_elements($3) as n(entry))
        group by %3$s, 1 having count(*) > 1 order by 1 limit 3) q $q$,
      t.target, t.scope, public.data_import_key('r', t.match_key), public.data_import_key(null, t.match_key))
      into ambiguous using p_year, p_period, incoming;
    if ambiguous is not null then
      raise exception '기존 자료에 이름이 같은 행이 2건 이상이라 어느 것을 바꿀지 알 수 없습니다: %', ambiguous;
    end if;
  end if;

  return query execute format($q$
    with n as (select %4$s as k, entry from jsonb_array_elements($3) as items(entry)),
    -- 빈칸은 null이라 jsonb_strip_nulls 뒤에는 키가 없다.
    n_filled as (select k, array_agg(distinct field) as fields from n, jsonb_object_keys(jsonb_strip_nulls(n.entry)) as f(field) group by k),
    n_keys as (select k, max(entry ->> 'university') as uni, count(*) as cnt from n group by k),
    o as (
      select %3$s as k, r.university as uni,
        jsonb_strip_nulls(to_jsonb(r)) - array['id', 'created_at', 'uploaded_at', 'raw', 'offering_code'] - n_filled.fields <> '{}' as cleared
      from public.%1$I r join n_filled on n_filled.k = %3$s where %2$s
    )
    select u.uni,
      sum(u.added)::bigint, sum(u.replaced)::bigint, sum(u.replacing)::bigint, sum(u.cleared)::bigint
    from (
      select n_keys.uni, case when hit then 0 else cnt end as added, 0 as replaced, case when hit then cnt else 0 end as replacing, 0 as cleared
        from n_keys cross join lateral (select n_keys.k in (select o.k from o)) as h(hit)
      union all
      select o.uni, 0, 1, 0, o.cleared::int from o
    ) u group by u.uni order by u.uni $q$,
    t.target, t.scope, public.data_import_key('r', t.match_key), public.data_import_key(null, t.match_key))
    using p_year, p_period, incoming;
end;
$$;

create function public.apply_data_import(
  p_dataset text, p_batch uuid, p_actor uuid, p_year smallint, p_period text, p_filename text,
  p_count integer, p_revision uuid, p_model jsonb, p_merge boolean
) returns integer
language plpgsql security invoker set search_path = '' set statement_timeout = '60s' as $$
declare
  t record;
  current_revision uuid;
  incoming jsonb;
  previous_rows jsonb;
  previous_model jsonb;
  saved_count integer;
  out_of_scope boolean;
  added_ids uuid[];
begin
  select * into t from public.data_import_target(p_dataset);
  select revision into current_revision from public.data_import_state where dataset = p_dataset for update;
  select added_count into saved_count from public.data_import_history
    where id = p_batch and dataset = p_dataset and actor = p_actor and restored_at is null;
  if found then return saved_count; end if;
  if current_revision is distinct from p_revision then
    raise exception '등록된 자료가 변경되었습니다. 파일을 다시 선택해 주세요.';
  end if;
  if p_year is null or p_period is null or p_period not in ('수시', '정시') or p_count is null or p_count < 1 then
    raise exception '올바른 학년도별 자료가 필요합니다.';
  end if;
  if p_dataset = 'cutoffs' and p_period = '수시' and p_model is null then
    raise exception '수시 계산 자료가 필요합니다.';
  end if;

  select jsonb_agg(entry order by c.part, position) into incoming
    from public.data_import_chunks c
    cross join lateral jsonb_array_elements(c.rows) with ordinality as items(entry, position)
    where c.batch_id = p_batch and c.actor = p_actor and c.dataset = p_dataset;
  if coalesce(jsonb_array_length(incoming), 0) <> p_count then
    raise exception '업로드 건수가 일치하지 않습니다.';
  end if;
  execute format('select exists (select 1 from jsonb_populate_recordset(null::public.%I, $3) where (%s) is not true)', t.target, t.scope)
    into out_of_scope using p_year, p_period, incoming;
  if out_of_scope then raise exception '학년도나 모집시기가 일치하지 않는 행이 있습니다.'; end if;

  if p_merge then
    -- 바꿀 수 없는 경우(같은 이름이 여러 건 등)는 여기서 거절된다.
    perform public.compare_data_import(p_dataset, p_batch, p_actor, p_year, p_period);
    -- 이제부터 "이 범위"는 파일에 있는 전형뿐이다. 나머지 행은 읽지도 지우지도 않는다.
    t.scope := t.scope || format(' and %s in (select %s from jsonb_array_elements($3) as n(entry))',
      public.data_import_key('r', t.match_key), public.data_import_key(null, t.match_key));
  end if;
  -- 대상 테이블에 없는 키(uploaded_at 등)는 jsonb_populate_recordset이 무시한다.
  select jsonb_agg(entry || jsonb_build_object('id', gen_random_uuid(), 'created_at', now(), 'uploaded_at', now()))
    into incoming from jsonb_array_elements(incoming) as items(entry);
  if p_merge then
    select array_agg((entry ->> 'id')::uuid) into added_ids from jsonb_array_elements(incoming) as items(entry);
  end if;

  execute format('select coalesce(jsonb_agg(to_jsonb(r)), ''[]''::jsonb) from public.%I r where %s', t.target, t.scope)
    into previous_rows using p_year, p_period, incoming;
  if p_dataset = 'cutoffs' and p_period = '수시' then
    select to_jsonb(m) into previous_model from public.admission_cut_models m where id = 'current';
  end if;

  insert into public.data_import_history (
    id, dataset, actor, year, period, filename, added_count, previous_count, previous_rows, previous_model, added_ids
  ) values (p_batch, p_dataset, p_actor, p_year, p_period, p_filename, p_count,
    jsonb_array_length(previous_rows), previous_rows, previous_model, added_ids);

  execute format('delete from public.%I r where %s', t.target, t.scope) using p_year, p_period, incoming;
  execute format('insert into public.%1$I select * from jsonb_populate_recordset(null::public.%1$I, $1)', t.target)
    using incoming;

  if p_dataset = 'cutoffs' and p_period = '수시' then
    delete from public.admission_cut_models where id = 'current';
    insert into public.admission_cut_models
      select * from jsonb_populate_record(null::public.admission_cut_models, p_model);
  end if;

  update public.data_import_state set revision = gen_random_uuid() where dataset = p_dataset;
  delete from public.data_import_chunks
    where (batch_id = p_batch and actor = p_actor) or created_at < now() - interval '1 day';
  return p_count;
end;
$$;

create function public.restore_data_import(p_dataset text, p_batch uuid) returns void
language plpgsql security invoker set search_path = '' set statement_timeout = '60s' as $$
declare
  t record;
  latest public.data_import_history;
begin
  select * into t from public.data_import_target(p_dataset);
  perform 1 from public.data_import_state where dataset = p_dataset for update;
  select * into latest from public.data_import_history
    where dataset = p_dataset and restored_at is null order by applied_at desc limit 1;
  if latest.id is distinct from p_batch then
    raise exception '가장 최근에 반영한 작업부터 복원할 수 있습니다.';
  end if;

  if latest.added_ids is not null then
    execute format('delete from public.%I where id = any($1)', t.target) using latest.added_ids;
  else
    execute format('delete from public.%I where %s', t.target, t.scope) using latest.year, latest.period;
  end if;
  execute format('insert into public.%1$I select * from jsonb_populate_recordset(null::public.%1$I, $1)', t.target)
    using latest.previous_rows;
  if p_dataset = 'cutoffs' and latest.period = '수시' then
    delete from public.admission_cut_models where id = 'current';
    if latest.previous_model is not null then
      insert into public.admission_cut_models
        select * from jsonb_populate_record(null::public.admission_cut_models, latest.previous_model);
    end if;
  end if;
  update public.data_import_history set restored_at = clock_timestamp() where id = p_batch;
  update public.data_import_state set revision = gen_random_uuid() where dataset = p_dataset;
end;
$$;

revoke execute on function public.data_import_target(text) from public, anon, authenticated;
revoke execute on function public.data_import_scopes(text) from public, anon, authenticated;
revoke execute on function public.apply_data_import(text, uuid, uuid, smallint, text, text, integer, uuid, jsonb, boolean) from public, anon, authenticated;
revoke execute on function public.data_import_key(text, text[]) from public, anon, authenticated;
revoke execute on function public.compare_data_import(text, uuid, uuid, smallint, text) from public, anon, authenticated;
revoke execute on function public.restore_data_import(text, uuid) from public, anon, authenticated;
grant execute on function public.data_import_target(text) to service_role;
grant execute on function public.data_import_scopes(text) to service_role;
grant execute on function public.apply_data_import(text, uuid, uuid, smallint, text, text, integer, uuid, jsonb, boolean) to service_role;
grant execute on function public.data_import_key(text, text[]) to service_role;
grant execute on function public.compare_data_import(text, uuid, uuid, smallint, text) to service_role;
grant execute on function public.restore_data_import(text, uuid) to service_role;

-- 수시 화면(대입정보·합격률계산기)이 쓰는 이름 목록에 정시 입결이 섞이지 않게 한다.
create or replace function public.autocomplete_cutoff_universities(p_query text, p_limit int default 20)
returns table(university text)
language sql stable set search_path = public, extensions as $$
  select distinct university from public.admission_cutoffs
  where admission_period = '수시' and university ilike '%' || p_query || '%'
  order by university limit p_limit;
$$;

create or replace function public.autocomplete_cutoff_departments(
  p_query text, p_university text default null, p_limit int default 20
)
returns table(university text, department text)
language sql stable set search_path = public, extensions as $$
  select distinct university, department from public.admission_cutoffs
  where admission_period = '수시' and department ilike '%' || p_query || '%'
    and (p_university is null or university = p_university)
  order by university, department limit p_limit;
$$;

create or replace function public.autocomplete_cutoff_admission_types(
  p_query text, p_university text default null, p_department text default null, p_limit int default 20
)
returns table(admission_type text, department text, track text)
language sql stable set search_path = public, extensions as $$
  select distinct admission_type, department, track from public.admission_cutoffs
  where admission_period = '수시' and admission_type ilike '%' || p_query || '%'
    and (p_university is null or university = p_university)
    and (p_department is null or department = p_department)
  order by admission_type limit p_limit;
$$;
