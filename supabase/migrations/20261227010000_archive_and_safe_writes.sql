alter table public.roster add column archived_at timestamptz;
alter table public.wonseo_cards add column archived_at timestamptz;
alter table public.counseling_slots add column revision integer not null default 0;

create function public.bump_slot_revision() returns trigger language plpgsql set search_path='' as $$
begin new.revision := old.revision + 1; return new; end $$;
create trigger bump_slot_revision before update on public.counseling_slots
for each row execute function public.bump_slot_revision();

create function public.bump_card_timestamp() returns trigger language plpgsql set search_path='' as $$
begin new.updated_at := greatest(clock_timestamp(),old.updated_at + interval '1 microsecond'); return new; end $$;
create trigger zz_card_timestamp before update on public.wonseo_cards
for each row execute function public.bump_card_timestamp();

create or replace function public.current_student_id() returns text language sql stable security definer set search_path='' as $$
 select p.student_id from public.profiles p join public.roster r using(student_id)
 where p.id=auth.uid() and p.role='student' and r.archived_at is null
$$;
create function public.active_roster_entry(sid text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.roster r where r.student_id=sid and r.archived_at is null
 and (public.is_admin() or public.is_homeroom_for(r.grade,r.class_no) or sid=public.current_student_id()))
$$;
revoke all on function public.active_roster_entry(text) from public,anon;
grant execute on function public.active_roster_entry(text) to authenticated;
create policy active_roster on public.roster as restrictive for all to authenticated
 using(archived_at is null) with check(archived_at is null);
create policy active_cards on public.wonseo_cards as restrictive for all to authenticated
 using(archived_at is null and public.active_roster_entry(student_id))
 with check(archived_at is null and public.active_roster_entry(student_id));
create policy active_profile on public.profiles as restrictive for select to authenticated
 using(role <> 'student' or public.active_roster_entry(student_id));
create policy visible_card_images on public.wonseo_images as restrictive for select to authenticated
 using(exists(select from public.wonseo_cards c where c.id=card_id));
-- 원서가 사라진 뒤 같은 학번이 재사용되어도 이전 첨부의 주소를 재발급하지 않는다.
create policy active_attachment on storage.objects as restrictive for select to authenticated
 using(bucket_id <> 'wonseo-attachments' or
   (public.active_roster_entry(split_part(name,'/',1)) and
    (split_part(name,'/',3)='' or exists(select from public.wonseo_cards c
      where c.id::text=split_part(name,'/',2) and c.student_id=split_part(name,'/',1)))));
create policy active_calendar on public.calendar_events as restrictive for select to authenticated
 using((public.is_teacher() or public.current_student_id() is not null)
 and (wonseo_card_id is null or exists(select from public.wonseo_cards c where c.id=wonseo_card_id)));
revoke delete on public.roster,public.wonseo_cards from authenticated,anon;

-- 보관함에는 복원에 필요한 표시 정보만 반환한다.
create function public.archive_list(sid text,period text,gr int,cl int)
returns table(item_id text,label text,stamp timestamptz) language sql stable security definer set search_path='' as $$
 select r.student_id,r.student_id||' '||r.name,r.archived_at from public.roster r
 where sid is null and r.archived_at is not null and r.grade=gr and r.class_no=cl
 and (public.is_admin() or public.is_homeroom_for(r.grade,r.class_no))
 union all
 select c.id::text,concat_ws(' · ',c.university,c.department,c.sub_category),c.archived_at
 from public.wonseo_cards c where c.student_id=sid and c.admission_period=period and c.archived_at is not null
 and public.active_roster_entry(sid) order by 3 desc
$$;

create function public.archive_change(sid text,cid uuid,operation text,expected timestamptz)
returns void language plpgsql security definer set search_path='' as $$
declare r public.roster; c public.wonseo_cards; stamp timestamptz;
begin
 select * into strict r from public.roster where student_id=sid for update;
 if (public.is_admin() or public.is_homeroom_for(r.grade,r.class_no)
    or (cid is not null and sid=public.current_student_id())) is not true then
   raise exception 'not allowed' using errcode='42501';
 end if;
 stamp:=r.archived_at;
 if cid is not null then
   if r.archived_at is not null then raise exception 'inactive'; end if;
   select * into strict c from public.wonseo_cards where id=cid and student_id=sid for update;
   stamp:=c.archived_at;
   if operation='archive' and c.updated_at is distinct from expected then raise exception 'changed'; end if;
 end if;
 if operation='archive' and stamp is null then stamp:=clock_timestamp();
 elsif stamp is not null and stamp=expected and operation in ('restore','purge') then stamp:=null;
 else raise exception 'changed'; end if;
 if cid is not null then
   if operation='purge' then delete from public.wonseo_cards where id=cid;
   else update public.wonseo_cards set archived_at=stamp where id=cid; end if;
 elsif operation='purge' then
   update public.counseling_slots set student_id=null,student_name=null,is_booked=false,booked_at=null,memo=null
     where student_id=sid and grade=r.grade and class_no=r.class_no;
   delete from auth.users where id in (select id from public.profiles where student_id=sid and role='student');
   delete from public.roster where student_id=sid;
 else update public.roster set archived_at=stamp where student_id=sid;
 end if;
end $$;
revoke all on function public.archive_change(text,uuid,text,timestamptz),public.archive_list(text,text,int,int) from public,anon;
grant execute on function public.archive_change(text,uuid,text,timestamptz),public.archive_list(text,text,int,int) to authenticated;

-- 호출자 권한으로 처리하며 한 건이라도 충돌하면 전체 순서를 되돌린다.
create function public.save_card_order(kind text,items jsonb) returns void language plpgsql security invoker set search_path='' as $$
declare x record;
begin
 for x in select * from jsonb_to_recordset(items) as t(id uuid,pos int,previous int,gid uuid,stamp timestamptz) order by id loop
   if kind='group' then
     update public.wonseo_card_groups set sort_order=x.pos where id=x.id and sort_order=x.previous;
   elsif kind='submitted' then
     update public.wonseo_cards set submitted_sort_order=x.pos where id=x.id and is_submitted and updated_at=x.stamp;
   elsif kind='card' then
     update public.wonseo_cards c set sort_order=x.pos,group_id=x.gid where c.id=x.id and c.updated_at=x.stamp
       and (x.gid is null or exists(select from public.wonseo_card_groups g where g.id=x.gid and g.student_id=c.student_id));
   else raise exception 'invalid order'; end if;
   if not found then raise exception 'changed' using errcode='40001'; end if;
 end loop;
end $$;

create function public.delete_checked_slots(items jsonb) returns void language plpgsql security invoker set search_path='' as $$
declare n int;
begin
 delete from public.counseling_slots s using jsonb_to_recordset(items) as x(id uuid,revision int,day date)
 where s.id=x.id and s.revision=x.revision and s.date=x.day;
 get diagnostics n=row_count;
 if n<>jsonb_array_length(items) then raise exception 'changed' using errcode='40001'; end if;
end $$;
