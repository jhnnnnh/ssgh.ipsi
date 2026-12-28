-- 보관하기로 한 원서 일정의 날짜와 제목. 캘린더 작성자별로 따로 저장한다.
alter table public.calendar_events
  add column kept_source_date date,
  add column kept_source_title text;

create function public.review_calendar_change(
  event_id uuid, expected_stamp timestamptz, source_date date, source_title text, apply_change boolean
) returns void language plpgsql security invoker set search_path = '' as $$
begin
  update public.calendar_events e
    set date = case when apply_change then source_date else e.date end,
        title = case when apply_change then source_title else e.title end,
        kept_source_date = case when not apply_change then source_date end,
        kept_source_title = case when not apply_change then source_title end,
        updated_at = clock_timestamp()
  from public.wonseo_cards c
  where e.id = event_id and e.created_by = auth.uid() and e.type = 'wonseo_schedule'
    and e.updated_at = expected_stamp and apply_change is not null
    and e.wonseo_card_id = c.id and e.student_id = c.student_id and c.is_submitted
    and exists (
      select 1 from jsonb_array_elements(c.schedule_events) s
      where s->>'id' = e.kind
        and regexp_replace(s->>'date','[^0-9]','','g') = to_char(source_date,'YYYYMMDD')
        and c.university || ' ' || coalesce(nullif(s->>'label',''),'일정') = source_title
    );
  if not found then raise exception '원서나 달력 일정이 변경되었습니다.' using errcode='40001'; end if;
end $$;
revoke execute on function public.review_calendar_change(uuid,timestamptz,date,text,boolean) from public,anon;
grant execute on function public.review_calendar_change(uuid,timestamptz,date,text,boolean) to authenticated;
