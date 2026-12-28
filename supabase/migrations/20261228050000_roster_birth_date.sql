-- 합격자 조회용 생년월일(YYMMDD). roster는 관리자·담임만 읽을 수 있어 학생에게는 보이지 않는다.
alter table public.roster
  add column birth_date text constraint roster_birth_date_six_digits check (birth_date ~ '^[0-9]{6}$');
