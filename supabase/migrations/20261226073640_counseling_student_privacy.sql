-- 교사용 원본은 기존 "slots teacher write" 정책(FOR ALL)으로만 조회한다.
drop policy "slots select" on public.counseling_slots;
revoke all on public.counseling_slots from anon;

-- 학생은 로그인 계정에서 반과 본인 예약 여부를 결정한다.
-- 권한이 필요한 함수는 Data API에 노출되지 않는 스키마에 둔다.
create schema counseling_private;
revoke all on schema counseling_private from public, anon;
grant usage on schema counseling_private to authenticated;

create function counseling_private.student_slots()
returns table (
  id uuid, date date, start_time time, end_time time, label text,
  is_booked boolean, is_mine boolean
)
language sql stable security definer set search_path = '' as $$
  select s.id, s.date, s.start_time, s.end_time, s.label, s.is_booked,
         s.is_booked and s.student_id is not distinct from p.student_id
  from public.profiles p
  join public.roster r on r.student_id = p.student_id
  join public.counseling_slots s on (s.grade, s.class_no) = (r.grade, r.class_no)
  where p.id = (select auth.uid()) and p.role = 'student' and public.current_student_id() is not null
  order by s.date, s.start_time, s.id;
$$;

create function public.student_counseling_slots()
returns table (
  id uuid, date date, start_time time, end_time time, label text,
  is_booked boolean, is_mine boolean
)
language sql stable security invoker set search_path = '' as $$
  select * from counseling_private.student_slots();
$$;

-- 같은 학생의 동시 신청은 명단 행에서 직렬화한다. 취소 시에는 본인 또는 담당 교사인지 명시적으로 검사한다.
create function counseling_private.change_booking(p_slot_id uuid, p_book boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  student record;
  slot public.counseling_slots%rowtype;
begin
  if auth.uid() is null or p_book is null then
    raise exception '로그인이 필요합니다.';
  end if;

  select r.student_id, p.name, r.grade, r.class_no into student
    from public.profiles p join public.roster r on r.student_id = p.student_id
    where p.id = auth.uid() and p.role = 'student' and public.current_student_id() is not null
    for update of r;

  select s.* into slot from public.counseling_slots s
    where s.id = p_slot_id and (
      (s.grade, s.class_no) = (student.grade, student.class_no)
      or (not p_book and (public.is_admin() or public.is_homeroom_for(s.grade, s.class_no)))
    ) for update;
  if not found then
    raise exception '이 상담을 변경할 수 없습니다.';
  end if;

  -- 잠금을 기다리는 동안 시작한 상담도 학생은 변경할 수 없다.
  -- 시간 없는 문구형 슬롯은 해당 날짜가 끝날 때 마감한다.
  if student.student_id is not null and
     coalesce(slot.date + slot.start_time, (slot.date + 1)::timestamp)
       <= (clock_timestamp() at time zone 'Asia/Seoul') then
    raise exception '이미 시작했거나 지난 상담은 신청·취소할 수 없습니다.';
  end if;

  if p_book then
    if slot.is_booked then
      raise exception '이미 다른 학생이 신청한 슬롯입니다.';
    end if;
    if exists (
      select 1 from public.counseling_slots s
      where s.date = slot.date and s.student_id = student.student_id and s.is_booked
    ) then
      raise exception '해당 날짜에는 이미 신청한 상담이 있습니다. (하루 최대 1개)';
    end if;
    update public.counseling_slots
      set is_booked = true, student_id = student.student_id, student_name = student.name, booked_at = now()
      where id = p_slot_id;
  else
    if not slot.is_booked or (
      public.is_admin() or public.is_homeroom_for(slot.grade, slot.class_no)
      or (student.student_id is not null and slot.student_id = student.student_id)
    ) is not true then
      raise exception '이 상담을 취소할 수 없습니다.';
    end if;
    update public.counseling_slots
      set is_booked = false, student_id = null, student_name = null, booked_at = null
      where id = p_slot_id;
  end if;
end;
$$;

-- 기존 두 RPC는 처리한 상담 행 전체(메모 포함)를 반환했으므로 반환 형식을 바꾼다.
drop function public.book_slot(uuid);
drop function public.cancel_slot(uuid);
create function public.book_slot(p_slot_id uuid) returns void
language sql security invoker set search_path = '' as $$
  select counseling_private.change_booking(p_slot_id, true);
$$;
create function public.cancel_slot(p_slot_id uuid) returns void
language sql security invoker set search_path = '' as $$
  select counseling_private.change_booking(p_slot_id, false);
$$;

revoke execute on function counseling_private.student_slots(), counseling_private.change_booking(uuid, boolean),
  public.student_counseling_slots(), public.book_slot(uuid), public.cancel_slot(uuid) from public, anon;
grant execute on function counseling_private.student_slots(), counseling_private.change_booking(uuid, boolean),
  public.student_counseling_slots(), public.book_slot(uuid), public.cancel_slot(uuid) to authenticated;

-- 실시간 알림에는 반과 갱신 식별자만 담는다. 실제 정보는 각 사용자 권한으로 다시 읽는다.
create table public.counseling_changes (
  grade smallint not null,
  class_no smallint not null,
  revision uuid not null default gen_random_uuid(),
  primary key (grade, class_no)
);
alter table public.counseling_changes enable row level security;
revoke all on public.counseling_changes from public, anon, authenticated;
grant select on public.counseling_changes to authenticated;
create policy "class counseling changes" on public.counseling_changes for select to authenticated
using (
  public.is_admin() or public.is_homeroom_for(grade, class_no)
  or (grade = public.current_student_grade() and class_no = public.current_student_class_no())
);

create function counseling_private.notify_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' or (tg_op = 'UPDATE' and (old.grade, old.class_no) is distinct from (new.grade, new.class_no)) then
    insert into public.counseling_changes (grade, class_no) values (old.grade, old.class_no)
      on conflict (grade, class_no) do update set revision = excluded.revision;
  end if;
  if tg_op <> 'DELETE' then
    insert into public.counseling_changes (grade, class_no) values (new.grade, new.class_no)
      on conflict (grade, class_no) do update set revision = excluded.revision;
  end if;
  return null;
end;
$$;
revoke execute on function counseling_private.notify_change() from public, anon, authenticated;
create trigger counseling_notify_change after insert or update or delete on public.counseling_slots
  for each row execute function counseling_private.notify_change();
alter publication supabase_realtime add table public.counseling_changes;
alter publication supabase_realtime drop table public.counseling_slots;

-- 겸임 관리자는 관리자 기능 사용 중에도 담당 반 범위(0016)를 지킨다.
-- 학년 현황의 기존 관리자 검사에 더해 원서와 명단의 행 접근 정책을 적용한다.
alter function public.admin_wonseo_overview() security invoker;
create policy "mock grades class scope" on public.student_mock_grades as restrictive
  for all to authenticated
  using (exists (select 1 from public.roster r where r.student_id = student_mock_grades.student_id))
  with check (exists (select 1 from public.roster r where r.student_id = student_mock_grades.student_id));
