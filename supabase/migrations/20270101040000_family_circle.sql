-- Separate from legacy full-board editors. Membership grants no board or storage access.
create table tiny_sounds_private.circle_members (
 id uuid primary key default gen_random_uuid(),
 host uuid not null references auth.users(id) on delete cascade,
 address text not null,
 member uuid references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 unique(host,address), unique(host,member), check(host<>member)
);
create index circle_address on tiny_sounds_private.circle_members(address) where member is null;
create index circle_member on tiny_sounds_private.circle_members(member);
create table tiny_sounds_private.circle_messages (
 id uuid primary key default gen_random_uuid(),
 host uuid not null references auth.users(id) on delete cascade,
 author uuid not null references auth.users(id) on delete cascade,
 title text not null check (length(title) between 1 and 38),
 -- Mono signed 16-bit PCM at 16 kHz, 8 seconds max. No arbitrary file types.
 samples bytea not null check(octet_length(samples) between 8000 and 256000 and octet_length(samples)%2=0),
 created_at timestamptz not null default now()
);
create index circle_author on tiny_sounds_private.circle_messages(host,author);
alter table tiny_sounds_private.circle_members enable row level security;
alter table tiny_sounds_private.circle_messages enable row level security;
revoke all on tiny_sounds_private.circle_members,tiny_sounds_private.circle_messages from public,anon,authenticated;

create function public.tiny_family_circle(
 action text default 'list', family uuid default null, entry uuid default null,
 address_input text default null, caption text default null, recording text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid();
 home uuid:=coalesce(family,actor);
 mail text;
 target text:=lower(trim(address_input));
 link tiny_sounds_private.circle_members;
 result jsonb;
begin
 select lower(email) into mail from auth.users where id=actor and email_confirmed_at is not null;
 if mail is null then raise exception 'Verify your account email first.'; end if;
 if action in ('accept','remove') then
   select * into link from tiny_sounds_private.circle_members m where m.id=entry and
      (m.host=actor or m.member=actor or (m.member is null and m.address=mail)) for update;
   if not found then raise exception 'Invitation or membership unavailable.'; end if;
   if action='accept' then
     if link.member is not null or link.address<>mail or link.host=actor or link.created_at<=now()-interval '7 days'
       then raise exception 'Invitation unavailable or expired.'; end if;
     update tiny_sounds_private.circle_members set member=actor where id=entry;
     home:=link.host;
   else
     delete from tiny_sounds_private.circle_members where id=entry;
     home:=actor;
   end if;
 end if;
 if home<>actor then
   perform 1 from tiny_sounds_private.circle_members m where m.host=home and m.member=actor for share;
   if not found then raise insufficient_privilege using message='Family access unavailable.'; end if;
 end if;
 if action='invite' then
   if home<>actor or target is null or length(target)>254 or target=mail
      or target !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
      then raise exception 'Enter another adult’s account email for your own family.'; end if;
   perform pg_advisory_xact_lock(hashtextextended('circle:'||actor::text,0));
   delete from tiny_sounds_private.circle_members where host=actor and member is null and created_at<=now()-interval '7 days';
   if (select count(*) from tiny_sounds_private.circle_members where host=actor)>=10 then raise exception 'Your family has reached the limit of 10 invitations and members.'; end if;
   if exists(select 1 from tiny_sounds_private.circle_members m left join auth.users u on m.member=u.id
      where m.host=actor and (m.address=target or lower(u.email)=target)) then raise exception 'Already invited or a member.'; end if;
   insert into tiny_sounds_private.circle_members(host,address) values(actor,target);
 elsif action='share' then
   perform pg_advisory_xact_lock(hashtextextended('takes:'||actor::text,0));
   if recording is null or length(recording)>341336 or (select count(*) from tiny_sounds_private.circle_messages where author=actor)>=24
     then raise exception 'Use a shorter message or remove an earlier take.'; end if;
   insert into tiny_sounds_private.circle_messages(host,author,title,samples)
     values(home,actor,trim(caption),decode(recording,'base64'));
 elsif action='delete' then
   delete from tiny_sounds_private.circle_messages m where m.id=entry and m.author=actor;
   if not found then raise insufficient_privilege using message='Only the contributor can delete this message.'; end if;
 elsif action='listen' then
   select to_jsonb(encode(m.samples,'base64')) into result from tiny_sounds_private.circle_messages m
    where m.host=home and m.id=entry and (m.author=home or exists(
      select 1 from tiny_sounds_private.circle_members l where l.host=home and l.member=m.author));
   if result is null then raise insufficient_privilege using message='Message unavailable.'; end if;
   return result;
 elsif action is null or action not in ('accept','remove','list') then raise exception 'Unknown action.'; end if;

 -- Other contributors see handles only. Pending invitations are never members.
 return jsonb_build_object('home',home,
 'links',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'home',m.host,'accepted',m.member is not null,
 'email',case when m.host=actor then coalesce(u.email,m.address) else h.email end) order by m.created_at)
 from tiny_sounds_private.circle_members m join auth.users h on h.id=m.host left join auth.users u on u.id=m.member
 where (m.host=actor or m.member=actor or (m.member is null and m.address=mail))
 and (m.member is not null or m.created_at>now()-interval '7 days')),'[]'::jsonb),
 'members',(select jsonb_agg(jsonb_build_object('id',u.id,'name',split_part(u.email,'@',1)))
 from auth.users u where u.id=home or u.id in (select member from tiny_sounds_private.circle_members where host=home)),
 'messages',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'author',m.author,'title',m.title) order by m.created_at desc)
 from tiny_sounds_private.circle_messages m where m.host=home and
 (m.author=home or exists(select 1 from tiny_sounds_private.circle_members l where l.host=home and l.member=m.author))),'[]'::jsonb),
 'retired',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'title',m.title))
 from tiny_sounds_private.circle_messages m where m.author=actor and m.host<>actor and not exists(
 select 1 from tiny_sounds_private.circle_members l where l.host=m.host and l.member=actor)),'[]'::jsonb));
end;
$$;
revoke all on function public.tiny_family_circle(text,uuid,uuid,text,text,text) from public,anon;
grant execute on function public.tiny_family_circle(text,uuid,uuid,text,text,text) to authenticated;
