-- 기존 예약은 참석 여부가 확인될 때까지 결과를 비워 둔다.
alter table public.counseling_slots add column outcome text
  check (outcome in ('completed','absent') and is_booked or outcome is null);

-- 취소 이후 같은 슬롯을 다른 학생이 예약해도 학생 메모가 따라가지 않도록 분리한다.
create table public.canceled_counseling_notes (
 id uuid primary key default gen_random_uuid(),
 student_id text not null references public.roster(student_id) on delete cascade,
 grade smallint not null, class_no smallint not null,
 date date not null, memo text not null
);
alter table public.canceled_counseling_notes enable row level security;
revoke all on public.canceled_counseling_notes from public, anon, authenticated;
grant select on public.canceled_counseling_notes to authenticated;
create policy teacher_notes on public.canceled_counseling_notes for select to authenticated
 using ((public.is_admin() or public.is_homeroom_for(grade,class_no)) and public.active_roster_entry(student_id));

create function counseling_private.keep_canceled_note() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if old.student_id is not null and new.student_id is null and new.memo is not null then
    insert into public.canceled_counseling_notes(student_id,grade,class_no,date,memo)
      select r.student_id,r.grade,r.class_no,old.date,new.memo from public.roster r
      where r.student_id=old.student_id and r.grade=old.grade and r.class_no=old.class_no;
    if not found then raise exception '명단에서 학생을 확인해 주세요.'; end if;
    new.memo:=null;
  end if;
  return new;
end $$;
create trigger keep_canceled_note before update on public.counseling_slots
for each row execute function counseling_private.keep_canceled_note();

create function counseling_private.validate_slot() returns trigger
language plpgsql set search_path='' as $$
begin
  if tg_op='UPDATE' and old.student_id is distinct from new.student_id then
    if old.outcome is not null and public.current_student_id() is not null then
      raise exception '결과가 기록된 상담입니다. 취소는 담당 선생님에게 문의해 주세요.';
    end if;
    if new.student_id is null then new.outcome := null;
    elsif old.student_id is not null then
      raise exception '학생을 변경하려면 먼저 기존 예약을 취소해 주세요.';
    end if;
  end if;
  if new.outcome is not null and (not new.is_booked or new.student_id is null or
      new.date + coalesce(new.start_time,time '00:00') > (clock_timestamp() at time zone 'Asia/Seoul')) then
    raise exception '시작 전에는 상담 결과를 등록할 수 없습니다.';
  end if;

  -- 같은 반의 같은 날 시간표를 동시에 등록할 때도 겹치는 시간은 허용하지 않는다.
  if tg_op='INSERT' or (old.date,old.grade,old.class_no,old.start_time,old.end_time,old.label)
    is distinct from (new.date,new.grade,new.class_no,new.start_time,new.end_time,new.label) then
    perform pg_advisory_xact_lock(new.grade::int * 1000 + new.class_no::int,new.date - date '2000-01-01');
    if exists(select 1 from public.counseling_slots s
      where s.grade=new.grade and s.class_no=new.class_no and s.date=new.date and s.id<>new.id
        and (s.label=new.label or (s.start_time<new.end_time and s.end_time>new.start_time))) then
      raise exception '%에 중복된 상담 시간 또는 이름이 있습니다.',new.date using errcode='23P01';
    end if;
  end if;
  return new;
end $$;

create trigger validate_slot before insert or update on public.counseling_slots
for each row execute function counseling_private.validate_slot();
