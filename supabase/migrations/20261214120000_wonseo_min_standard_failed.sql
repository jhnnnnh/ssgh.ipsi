set search_path = public, extensions;

-- 최초 발표에서 불합격한 원서가 수능최저 미충족 때문인지 표시한다.
-- 최저는 최종 단계에서만 적용되므로, 최초 발표가 불합격일 때만 true가 될 수 있다.
alter table public.wonseo_cards
  add column min_standard_failed boolean not null default false,
  add constraint wonseo_cards_min_standard_failed_only_on_fail check (
    not min_standard_failed or first_result = '불합격'
  );
