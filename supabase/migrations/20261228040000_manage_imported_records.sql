-- 엑셀 등록과 같은 잠금·복원 이력을 사용한다. 전체 삭제는 해당 학년도·시기만 대상으로 한다.
create function public.manage_imported_records(
  p_dataset text, p_actor uuid, p_year smallint, p_period text, p_revision uuid,
  p_id uuid, p_patch jsonb, p_model jsonb, p_count integer
) returns void language plpgsql security invoker set search_path='' set statement_timeout='60s' as $$
declare
  t record;
  before_rows jsonb;
  prev_model jsonb;
  changes text;
  label text;
begin
  select * into t from public.data_import_target(p_dataset);
  perform 1 from public.data_import_state where dataset=p_dataset and revision=p_revision for update;
  if not found then raise exception '자료가 변경되었습니다. 닫고 다시 열어 주세요.'; end if;
  if p_id is null and p_patch is not null then raise exception '수정할 행이 필요합니다.'; end if;
  if p_id is not null then t.scope := t.scope || ' and id=$3'; end if;
  execute format('select jsonb_agg(to_jsonb(r)) from public.%I r where %s',t.target,t.scope)
    into before_rows using p_year,p_period,p_id;
  if before_rows is null or jsonb_array_length(before_rows) is distinct from p_count then
    raise exception '대상 건수가 바뀌었습니다. 다시 조회해 주세요.';
  end if;
  if p_dataset='cutoffs' and p_period='수시' then
    select to_jsonb(m) into prev_model from public.admission_cut_models m where id='current';
    if p_model is null then raise exception '계산 자료를 먼저 확인해 주세요.'; end if;
    delete from public.admission_cut_models where id='current';
    insert into public.admission_cut_models select * from jsonb_populate_record(null::public.admission_cut_models,p_model);
  end if;
  if p_patch is null then
    execute format('delete from public.%I where %s',t.target,t.scope) using p_year,p_period,p_id;
    label := case when p_id is null then '전체 삭제' else '개별 삭제' end;
  else
    select string_agg(format('%I = v.%I',k,k),',') into changes from jsonb_object_keys(p_patch) k
      where k not in ('id','year','admission_period','result_year','confirmed','created_at','uploaded_at','raw');
    if changes is null then raise exception '변경할 항목이 없습니다.'; end if;
    execute format('update public.%1$I r set %2$s from jsonb_populate_record(null::public.%1$I,$1) v where r.id=$2',t.target,changes)
      using p_patch,p_id;
    label := '개별 수정';
  end if;
  insert into public.data_import_history(id,dataset,actor,year,period,filename,added_count,previous_count,previous_rows,added_ids,previous_model)
    values(gen_random_uuid(),p_dataset,p_actor,p_year,p_period,
      label || case when p_id is null then '' else ' · ' || (before_rows->0->>'university') || ' ' || (before_rows->0->>'department') end,
      case when p_patch is null then 0 else 1 end,p_count,before_rows,
      case when p_id is null then null when p_patch is null then array[]::uuid[] else array[p_id] end,prev_model);
  update public.data_import_state set revision=gen_random_uuid() where dataset=p_dataset;
end $$;
revoke all on function public.manage_imported_records(text,uuid,smallint,text,uuid,uuid,jsonb,jsonb,integer) from public,anon,authenticated;
grant execute on function public.manage_imported_records(text,uuid,smallint,text,uuid,uuid,jsonb,jsonb,integer) to service_role;
