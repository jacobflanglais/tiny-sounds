-- A revocable bearer invitation gives access to a snapshot or one contribution slot.
-- No grants on family data or on the existing account board.
create schema tiny_family;
revoke all on schema tiny_family from public;
grant usage on schema tiny_family to anon, authenticated;
create table tiny_family.invites (
  token uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  expires timestamptz not null default now()+interval '7 days',
  snapshot jsonb,
  clip text,
  constraint bounded_clip check (octet_length(clip)<=970000),
  constraint bounded_board check (octet_length(snapshot::text)<=6000000)
);
create index family_by_owner on tiny_family.invites(owner_id);
alter table tiny_family.invites enable row level security;
revoke all on tiny_family.invites from public, anon, authenticated;

create function tiny_family.exchange(action text, link uuid, payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller uuid := auth.uid();
  result jsonb;
  item jsonb;
  audio text;
begin
  if action='open' then
    select jsonb_build_object('board',snapshot,'received',clip is not null)
    into result from tiny_family.invites where token=link and expires>now();
  elsif action='send' then
    audio:=payload->>'audio';
    if audio is null or octet_length(audio) not between 100 and 970000 or
       left(audio, 27) <> 'data:audio/wav;base64,UklGR' then
      raise exception 'Choose a short audio recording.';
    end if;
    update tiny_family.invites set clip=audio
      where token=link and expires>now() and clip is null and snapshot is null
      returning 'true'::jsonb into result;
  elsif caller is null then
    raise insufficient_privilege using message='Sign in to manage invitations.';
  elsif action='create' then
    if payload is not null then
      if jsonb_typeof(payload)<>'array' or jsonb_array_length(payload) not between 1 and 12
        or octet_length(payload::text)>6000000 then raise exception 'Choose a smaller board.'; end if;
      for item in select value from jsonb_array_elements(payload) loop
        if coalesce(length(item->>'name'),0) not between 1 and 32 or
           coalesce(item->>'audio','') not like 'data:audio/wav;base64,UklGR%' then
          raise exception 'Unsupported shared sound.';
        end if;
      end loop;
    end if;
    perform pg_advisory_xact_lock(hashtext('tiny-family-create'));
    delete from tiny_family.invites where expires<=now();
    if (select count(*) from tiny_family.invites where owner_id=caller)>=4 then
      raise exception 'Revoke a link before creating another.';
    end if;
    if (select coalesce(sum(pg_column_size(snapshot)),0)+coalesce(octet_length(payload::text),0)+count(*)*970000 from tiny_family.invites)>50000000 then
      raise exception 'Family sharing storage is full.';
    end if;
    insert into tiny_family.invites(owner_id,snapshot) values(caller,payload)
      returning to_jsonb(token) into result;
  elsif action='list' then
    delete from tiny_family.invites where owner_id=caller and expires<=now();
    select coalesce(jsonb_agg(jsonb_build_object('token',token,'expires',expires,'shared',snapshot is not null,
      'received',clip is not null) order by expires desc),'[]'::jsonb)
      into result from tiny_family.invites where owner_id=caller;
  elsif action='review' then
    select to_jsonb(clip) into result from tiny_family.invites
      where owner_id=caller and token=link and expires>now();
  elsif action='revoke' then
    delete from tiny_family.invites where owner_id=caller and token=link returning 'true'::jsonb into result;
  end if;
  if result is null then raise exception 'This invitation has expired, was used or was revoked.'; end if;
  return result;
end;
$$;
revoke all on function tiny_family.exchange(text,uuid,jsonb) from public;
grant execute on function tiny_family.exchange(text,uuid,jsonb) to anon, authenticated;
create function public.tiny_family_exchange(action text, link uuid default null, payload jsonb default null)
returns jsonb language sql security invoker set search_path = '' as $$
  select tiny_family.exchange(action,link,payload);
$$;
revoke all on function public.tiny_family_exchange(text,uuid,jsonb) from public;
grant execute on function public.tiny_family_exchange(text,uuid,jsonb) to anon, authenticated;
