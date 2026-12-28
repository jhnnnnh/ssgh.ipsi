set search_path = public, extensions;

-- 합격한 원서 중 실제로 등록한 곳. 학생당 1장만 가능하다.
alter table public.wonseo_cards
  add column enrolled boolean not null default false,
  add constraint wonseo_cards_enrolled_only_when_passed check (
    not enrolled or coalesce(first_result = '합격', false) or coalesce(waitlist_final = '합격', false)
  );

create unique index wonseo_cards_one_enrolled_per_student on public.wonseo_cards (student_id) where enrolled;

-- 다른 원서를 등록으로 고르면 기존 등록 표시는 자동으로 푼다. 이 행을 고칠 권한이 확인된 뒤에만 실행된다.
create function public.wonseo_unset_other_enrolled() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.wonseo_cards set enrolled = false
   where student_id = new.student_id and id <> new.id and enrolled;
  return new;
end $$;
revoke execute on function public.wonseo_unset_other_enrolled() from public, anon, authenticated;

create trigger wonseo_one_enrolled before insert or update of enrolled on public.wonseo_cards
  for each row when (new.enrolled) execute function public.wonseo_unset_other_enrolled();
