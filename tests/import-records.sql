-- 빈 로컬 DB에서만 실행. 실제로 서비스 역할에 허용된 함수와 같은 경로를 검사한다.
begin;
set local plpgsql.check_asserts=on;
do $$ begin
 assert not has_function_privilege('authenticated','public.manage_imported_records(text,uuid,smallint,text,uuid,uuid,jsonb,jsonb,integer)','execute');
 assert not exists(select from public.school_admission_results);
end $$;
insert into public.school_admission_results(result_year,university,department,confirmed,uploaded_at)
values(2026,'가상대','수학과',true,now()),(2026,'가상대','국어과',true,now()),(2025,'이전대','의예과',false,now());
grant select,update,insert,delete on public.school_admission_results,public.admission_cut_models to service_role;
set local role service_role;
do $$
declare
  ref uuid;
  rev uuid;
  actor_id uuid:=gen_random_uuid();
  batch uuid;
begin
  select id into ref from public.school_admission_results where department='수학과';
  select revision into rev from public.data_import_state where dataset='schoolResults';
  perform public.manage_imported_records('schoolResults',actor_id,2026::smallint,'수시',rev,ref,'{"department":"물리학과"}',null,1);
  assert exists(select from public.school_admission_results where id=ref and department='물리학과' and confirmed);
  begin
    perform public.manage_imported_records('schoolResults',actor_id,2026::smallint,'수시',rev,ref,null,null,1);
    assert false;
  exception when raise_exception then assert sqlerrm like '자료가 변경%'; end;
  select revision into rev from public.data_import_state where dataset='schoolResults';
  perform public.manage_imported_records('schoolResults',actor_id,2026::smallint,'수시',rev,ref,null,null,1);
  assert not exists(select from public.school_admission_results where id=ref);
  for i in 1..2 loop
    select id into batch from public.data_import_history where dataset='schoolResults' and restored_at is null order by applied_at desc limit 1;
    perform public.restore_data_import('schoolResults',batch);
  end loop;
  assert exists(select from public.school_admission_results where id=ref and department='수학과');
  select revision into rev from public.data_import_state where dataset='schoolResults';
  perform public.manage_imported_records('schoolResults',actor_id,2026::smallint,'수시',rev,null,null,null,2);
  assert (select count(*) from public.school_admission_results)=1;
  select id into batch from public.data_import_history where dataset='schoolResults' and restored_at is null;
  perform public.restore_data_import('schoolResults',batch);
  assert (select count(*) from public.school_admission_results)=3;
end $$;
reset role;
insert into public.admission_cutoffs(university,department,year,admission_period,grade_50)
 values('가상대','국어과',2026,'수시','2.2');
insert into public.admission_cut_models(id,database,bins,source_row_count,source_years) values('current','[]','[]',10,'{2026}');
insert into public.admission_offerings(university,department,year,admission_period,offering_code,admission_type,track,selection_model,uploaded_at)
 values('가상대','영어과',2027,'수시','example','일반','학생부교과','일괄합산',now());
grant select,insert,update,delete on public.admission_cutoffs,public.admission_offerings to service_role;
set local role service_role;
do $$
declare
  ref uuid;
  rev uuid;
  batch uuid;
begin
  select id into ref from public.admission_cutoffs limit 1;
  select revision into rev from public.data_import_state where dataset='cutoffs';
  perform public.manage_imported_records('cutoffs',gen_random_uuid(),2026::smallint,'수시',rev,ref,'{"grade_50":"2.1"}',
    (select to_jsonb(m)||'{"source_row_count":11}'::jsonb from public.admission_cut_models m),1);
  assert (select source_row_count from public.admission_cut_models)=11;
  assert (select grade_50 from public.admission_cutoffs where id=ref)='2.1';
  select id into batch from public.data_import_history where dataset='cutoffs';
  perform public.restore_data_import('cutoffs',batch);
  assert (select source_row_count from public.admission_cut_models)=10;
  assert (select grade_50 from public.admission_cutoffs where id=ref)='2.2';
  select id into ref from public.admission_offerings limit 1;
  select revision into rev from public.data_import_state where dataset='offerings';
  perform public.manage_imported_records('offerings',gen_random_uuid(),2027::smallint,'수시',rev,ref,'{"enrollment":14}',null,1);
  assert (select enrollment from public.admission_offerings where id=ref)=14;
end $$;
rollback;
