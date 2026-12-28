-- 빈 로컬 테스트 DB 전용. 마이그레이션 적용 후 관리자 연결에서 실행한다.
begin;
set local plpgsql.check_asserts = on;
do $$ begin
  if exists (select 1 from public.roster) or exists (select 1 from public.counseling_slots) then
    raise exception '빈 테스트 DB가 필요합니다.';
  end if;
end $$;

insert into auth.users(id) select ('10000000-0000-4000-8000-00000000000' || n)::uuid from generate_series(1,6) n;
insert into public.roster(student_id, name) values ('30101','학생A'),('30102','학생B'),('30201','학생C');
insert into public.profiles(id, role, student_id, name)
  select ('10000000-0000-4000-8000-00000000000' || row_number() over (order by student_id))::uuid,
    'student',student_id,name from public.roster;
insert into public.profiles(id,role,name,teacher_role,grade,class_no,dual_admin,admin_mode_enabled) values
 ('10000000-0000-4000-8000-000000000004','teacher','담임','homeroom',3,1,false,false),
 ('10000000-0000-4000-8000-000000000005','teacher','겸임','homeroom',3,1,true,true),
 ('10000000-0000-4000-8000-000000000006','teacher','관리자','admin',null,null,false,false);

insert into public.counseling_slots(id,date,grade,class_no,label,memo) values
 ('20000000-0000-4000-8000-000000000001',(now() at time zone 'Asia/Seoul')::date + 1,3,1,'예비 1','교사 기록'),
 ('20000000-0000-4000-8000-000000000002',(now() at time zone 'Asia/Seoul')::date + 1,3,2,'예비 2','다른 반 기록');
insert into public.counseling_slots(id,date,grade,class_no,start_time,end_time)
  values ('20000000-0000-4000-8000-000000000003',(now() at time zone 'Asia/Seoul')::date + 1,3,1,'10:00','10:30');
insert into public.wonseo_cards(student_id, university, first_result) select student_id,'가상대','합격' from public.roster;
insert into public.wonseo_images(card_id,student_id,storage_path) select id,student_id,student_id||'/test.png' from public.wonseo_cards;
insert into storage.objects(bucket_id,name) select 'wonseo-attachments',storage_path from public.wonseo_images;
insert into public.student_csat_scores(student_id) select student_id from public.roster;
insert into public.student_mock_grades(student_id) select student_id from public.roster;
insert into public.admission_probability_saves(student_id,university,input,prob,prob_low,prob_high,p50_predicted,p70_predicted,created_by)
  select student_id,'가상대','{}',50,40,60,2,3,id from public.profiles where role='student';
insert into public.admission_competition_saves(student_id,university,created_by)
  select student_id,'가상대',id from public.profiles where role='student';
insert into public.calendar_events(type,student_id,title,date,color,created_by)
  select 'personal',student_id,'개인',current_date,'blue',id from public.profiles where role='student';
insert into public.calendar_events(type,student_id,title,date,color,created_by,kind,wonseo_card_id)
  select 'wonseo_schedule',p.student_id,'면접',current_date,'blue',p.id,'면접',c.id
  from public.profiles p join public.wonseo_cards c on p.student_id=c.student_id;

set local role anon;
do $$ begin
  assert not has_function_privilege(current_user,'public.student_counseling_slots()', 'execute');
  assert not has_function_privilege(current_user,'public.book_slot(uuid)', 'execute');
  assert not has_function_privilege(current_user,'public.cancel_slot(uuid)', 'execute');
end $$;

set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
do $$ declare item jsonb;
begin
  assert (select count(*)=0 from public.counseling_slots);
  assert (select count(*)=2 from public.student_counseling_slots());
  assert (select count(*)=1 from public.counseling_changes);
  assert (select count(*)=0 from public.student_mock_grades);
  assert (select count(*)=2 and bool_and(created_by=auth.uid()) from public.calendar_events);
  perform public.book_slot('20000000-0000-4000-8000-000000000001');
  select to_jsonb(s) into strict item from public.student_counseling_slots() s where is_mine;
  assert item->>'label' = '예비 1' and item->>'is_booked' = 'true';
  assert item - array['id','label','date','start_time','end_time','is_booked','is_mine'] = '{}'::jsonb;
  assert pg_get_function_result('public.book_slot(uuid)'::regprocedure) = 'void';
  assert pg_get_function_result('public.cancel_slot(uuid)'::regprocedure) = 'void';
  begin
    perform public.book_slot('20000000-0000-4000-8000-000000000003');
    assert false, '같은 날 중복 예약';
  exception when raise_exception then assert sqlerrm like '%하루 최대%'; end;
  begin
    perform public.book_slot('20000000-0000-4000-8000-000000000002');
    assert false, '타 반 예약';
  exception when raise_exception then assert sqlerrm like '%변경할 수 없습니다%'; end;
end $$;

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
do $$ begin
  assert (select count(*)=1 from public.student_counseling_slots() where is_booked and not is_mine);
  begin
    perform public.cancel_slot('20000000-0000-4000-8000-000000000001');
    assert false, '다른 학생 예약 취소';
  exception when raise_exception then assert sqlerrm like '%취소할 수 없습니다%'; end;
end $$;

do $$
declare
  who integer;
  expected text[];
  read_ids text[];
  t text;
begin
  for who in 1..6 loop
    perform set_config('request.jwt.claim.sub','10000000-0000-4000-8000-00000000000' || who,true);
    expected := case who when 1 then array['30101'] when 2 then array['30102'] when 3 then array['30201']
      when 6 then array['30101','30102','30201'] else array['30101','30102'] end;
    foreach t in array array['wonseo_cards','student_csat_scores','wonseo_images','admission_probability_saves','admission_competition_saves'] loop
      execute format('select array_agg(student_id order by student_id) from public.%I', t) into read_ids;
      assert read_ids is not distinct from expected, t || ' role ' || who;
    end loop;
    assert (select array_agg(split_part(name,'/',1) order by name) from storage.objects where bucket_id='wonseo-attachments') = expected;
    if who >= 4 then
      assert (select count(*)=0 from public.calendar_events);
      assert (select count(*)=0 from public.student_counseling_slots());
      assert (select count(*) from public.counseling_slots) = case when who=6 then 3 else 2 end;
      assert (select count(*)=1 from public.counseling_slots where student_id='30101' and memo='교사 기록');
    else
      assert (select count(*)=0 from public.counseling_slots);
      assert (select count(*)=2 and bool_and(created_by=auth.uid()) from public.calendar_events);
    end if;
    if who >= 5 then
      assert (select array_agg(student_id order by student_id) from public.admin_wonseo_overview()) = expected;
      assert (select array_agg(student_id order by student_id) from public.student_mock_grades) = expected;
    else
      assert (select count(*)=0 from public.student_mock_grades);
      begin
        perform public.admin_wonseo_overview();
        assert false, '관리자 외 학년 현황 조회';
      exception when raise_exception then assert sqlerrm = 'forbidden'; end;
    end if;
  end loop;
end $$;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
select public.cancel_slot('20000000-0000-4000-8000-000000000001');
select public.book_slot('20000000-0000-4000-8000-000000000003');
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000004';
do $$ begin
  assert (select count(*)=1 from public.canceled_counseling_notes where memo='교사 기록' and student_id='30101');
  assert not exists(select from public.counseling_slots where memo='교사 기록');
  perform public.cancel_slot('20000000-0000-4000-8000-000000000003');
  delete from public.counseling_slots where class_no=2;
  assert not found;
  begin
    perform public.delete_checked_slots((select jsonb_agg(jsonb_build_object('id',id,'day',date,
      'revision',revision+case when label='예비 1' then 1 else 0 end)) from public.counseling_slots));
    assert false;
  exception when serialization_failure then null; end;
  assert (select count(*)=2 from public.counseling_slots);
  delete from public.counseling_slots where class_no=1;
  assert found;
end $$;
-- 당일 시작한 시간대와 지난 문구형 슬롯은 학생이 변경할 수 없다.
reset role;
insert into public.counseling_slots(id,date,grade,class_no,start_time,end_time)
 values ('20000000-0000-4000-8000-000000000011',(now() at time zone 'Asia/Seoul')::date,3,1,'00:00','00:30');
insert into public.counseling_slots(id,date,grade,class_no,label,is_booked,student_id,student_name,booked_at)
 values ('20000000-0000-4000-8000-000000000012',(now() at time zone 'Asia/Seoul')::date-1,3,1,'지난 상담',true,'30101','학생A',now());
insert into public.counseling_slots(id,date,grade,class_no,label)
 values ('20000000-0000-4000-8000-000000000013',(now() at time zone 'Asia/Seoul')::date,3,1,'오늘 예비');
set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
do $$ begin
 begin
   perform public.book_slot('20000000-0000-4000-8000-000000000011');
   assert false;
 exception when raise_exception then assert sqlerrm like '%이미 시작%'; end;
 begin
   perform public.cancel_slot('20000000-0000-4000-8000-000000000012');
   assert false;
 exception when raise_exception then assert sqlerrm like '%이미 시작%'; end;
 perform public.book_slot('20000000-0000-4000-8000-000000000013');
 perform public.cancel_slot('20000000-0000-4000-8000-000000000013');
end $$;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000004';
select public.cancel_slot('20000000-0000-4000-8000-000000000012');

-- 시간표 전체 복사 실패 시 이전 날짜도 원복, 예약 정보는 복사하지 않는다.
do $$ begin
 begin
  insert into public.counseling_slots(date,grade,class_no,start_time,end_time) values
   ('2099-01-01',3,1,'13:00','13:30'),('2099-01-02',3,1,'13:00','13:30'),('2099-01-02',3,1,'13:15','14:00');
  assert false;
 exception when exclusion_violation then null; end;
 assert not exists(select from public.counseling_slots where date='2099-01-01');
 insert into public.counseling_slots(date,grade,class_no,start_time,end_time) values
   ('2099-01-01',3,1,'13:00','13:30'),('2099-01-02',3,1,'13:00','13:30');
 assert (select count(*)=2 from public.counseling_slots where date>='2099-01-01' and not is_booked and memo is null and outcome is null);
 update public.counseling_slots set is_booked=true,student_id='30102',student_name='학생B',booked_at=now(),outcome='completed'
   where id='20000000-0000-4000-8000-000000000012';
 assert (select outcome='completed' and memo is null from public.counseling_slots where id='20000000-0000-4000-8000-000000000012');
end $$;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
do $$ begin
 assert not exists(select from public.canceled_counseling_notes);
 assert not exists(select from public.counseling_slots);
end $$;

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
select public.book_slot('20000000-0000-4000-8000-000000000013');
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000004';
update public.counseling_slots set outcome='absent' where id='20000000-0000-4000-8000-000000000013';
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
do $$ begin
 begin
   perform public.cancel_slot('20000000-0000-4000-8000-000000000013');
   assert false;
 exception when raise_exception then assert sqlerrm like '%결과가 기록된%'; end;
end $$;

-- 같은 원서를 담아도 달력 작성자별로 변경 반영 여부를 독립적으로 결정한다.
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000004';
update public.wonseo_cards set is_submitted=true,
 schedule_events='[{"id":"면접","label":"면접","date":"20271010"}]' where student_id='30101';
insert into public.calendar_events(type,student_id,title,date,color,created_by,kind,wonseo_card_id,grade,class_no)
 select 'wonseo_schedule','30101','교사 면접','2027-10-01','green',auth.uid(),'면접',id,3,1
 from public.wonseo_cards where student_id='30101';
do $$ declare e public.calendar_events; begin
 select * into strict e from public.calendar_events where type='wonseo_schedule' and student_id='30101';
 perform public.review_calendar_change(e.id,e.updated_at,'2027-10-10','가상대 면접',false);
 assert (select date='2027-10-01' and kept_source_date='2027-10-10' from public.calendar_events where id=e.id);
 begin
   perform public.review_calendar_change(e.id,e.updated_at,'2027-10-10','가상대 면접',true);
   assert false;
 exception when serialization_failure then null; end;
end $$;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
do $$ declare e public.calendar_events; begin
 select * into strict e from public.calendar_events where type='wonseo_schedule';
 begin
   perform public.review_calendar_change(e.id,e.updated_at,'2027-10-11','가상대 면접',true);
   assert false;
 exception when serialization_failure then null; end;
 perform public.review_calendar_change(e.id,e.updated_at,'2027-10-10','가상대 면접',true);
 assert (select date='2027-10-10' and title='가상대 면접' and color='blue' and kept_source_date is null from public.calendar_events where id=e.id);
end $$;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000004';
do $$ declare e public.calendar_events; begin
 select * into strict e from public.calendar_events where type='wonseo_schedule' and student_id='30101';
 assert e.date='2027-10-01' and e.color='green';
 perform public.review_calendar_change(e.id,e.updated_at,'2027-10-10','가상대 면접',true);
 assert (select date='2027-10-10' and color='green' and kept_source_date is null from public.calendar_events where id=e.id);
end $$;

-- 보관, 권한 및 원자적 저장 검증
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
do $$
declare c public.wonseo_cards; t timestamptz;
begin
 select * into strict c from public.wonseo_cards where student_id='30101';
 begin
   perform public.save_card_order('card',jsonb_build_array(
    jsonb_build_object('id',c.id,'pos',77,'stamp',c.updated_at),
    jsonb_build_object('id','ffffffff-ffff-ffff-ffff-ffffffffffff','pos',33,'stamp',c.updated_at)));
   assert false;
 exception when serialization_failure then null;
 end;
 assert (select sort_order=c.sort_order from public.wonseo_cards where id=c.id);
 perform public.archive_change('30101',c.id,'archive',c.updated_at);
 assert not exists(select from public.wonseo_cards where id=c.id);
 assert not exists(select from public.calendar_events where wonseo_card_id=c.id);
 select stamp into strict t from public.archive_list('30101','수시',null,null);
 perform public.archive_change('30101',c.id,'restore',t);
 assert exists(select from public.wonseo_cards where id=c.id and updated_at<>c.updated_at);
 begin
   perform public.archive_change('30101',null,'archive',null);
   assert false;
 exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000004';
do $$ begin
 begin
   perform public.archive_change('30201',null,'archive',null); assert false;
 exception when insufficient_privilege then null; end;
 perform public.archive_change('30101',null,'archive',null);
 assert not exists(select from public.roster where student_id='30101');
end $$;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
do $$ begin
 assert public.current_student_id() is null;
 assert not exists(select from public.wonseo_cards);
 assert not exists(select from public.profiles where id=auth.uid());
end $$;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000004';
select public.archive_change(item_id,null,'restore',stamp) from public.archive_list(null,null,3,1);
do $$ begin
 assert exists(select from public.wonseo_cards where student_id='30101');
end $$;
select public.archive_change('30101',null,'archive',null);
select public.archive_change(item_id,null,'purge',stamp) from public.archive_list(null,null,3,1);
reset role;
do $$ begin
 assert not exists(select from public.roster where student_id='30101');
 assert not exists(select from auth.users where id='10000000-0000-4000-8000-000000000001');
end $$;
reset role;
insert into public.school_admission_results(result_year,school_id,category,university,department,admission_type,converted_grade,confirmed,final_stage,uploaded_at)
select 2026,student_id,'학생부교과','가상대','수학과','일반',2.1,true,'합격',now() from public.roster;
set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000004';
do $$ begin
 assert not exists(select from public.analysis_results(2026));
 assert not has_column_privilege('public.school_admission_results','school_id','select');
end $$;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000005';
do $$ begin
 assert (select count(*) from public.analysis_results(2026))=2;
 assert not exists(select from public.wonseo_cards where student_id='30201');
end $$;
insert into public.forecast_2027(source_id,student_id,university,department,admission_type,probability,inputs,model_date,grade_source,retrospective)
select id,school_id,university,department,admission_type,70,'{"userScore":2.1}',now(),'대교협 환산',true from public.analysis_results(2026) where school_id='30201';
do $$ begin
 assert (select count(*) from public.forecast_2027)=1;
end $$;
reset role;
update public.profiles set admin_mode_enabled=false where dual_admin;
set local role authenticated;
do $$ begin
 assert not exists(select from public.analysis_results(2026));
 assert not exists(select from public.forecast_2027);
end $$;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000006';
do $$ begin
 assert (select count(*) from public.analysis_results(2026))=2;
end $$;
do $$ begin
 begin
  insert into public.forecast_2027(source_id,student_id,university,department,admission_type,probability,inputs,model_date,grade_source,retrospective)
  select id,school_id,university,department,admission_type,70,'{"userScore":2.1}',now(),'대교협 환산',false from public.analysis_results(2026) where school_id='30102';
  raise exception '확정 이후 사전 예측 저장 허용';
 exception when insufficient_privilege then null;
 end;
end $$;
insert into public.forecast_2027(source_id,student_id,university,department,admission_type,probability,inputs,model_date,grade_source,retrospective)
select id,school_id,university,department,admission_type,70,'{"userScore":2.1}',now(),'대교협 환산',true from public.analysis_results(2026) where school_id='30102';
insert into public.forecast_links(source_id,result_id)
select source_id,id from public.forecast_2027 join public.analysis_results(2026) on student_id=school_id;
do $$ begin
 assert (select count(*) from public.forecast_links)=1;
 assert (select count(*) from public.forecast_2027)=1;
end $$;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
do $$ begin
 assert not exists(select from public.analysis_results(2026));
 assert not exists(select from public.forecast_2027);
 assert not exists(select from public.forecast_links);
end $$;
rollback;
