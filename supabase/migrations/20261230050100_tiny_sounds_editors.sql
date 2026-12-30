-- Pending invitations carry no access. Acceptance binds a verified address to a user ID.
create table tiny_sounds_private.editors (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.tiny_sound_boards(user_id) on delete cascade,
  recipient text not null,
  editor_id uuid references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique(owner_id,recipient), unique(owner_id,editor_id),
  check(owner_id <> editor_id)
);
alter table tiny_sounds_private.editors enable row level security;
revoke all on tiny_sounds_private.editors from public, anon, authenticated;
create index editors_recipient on tiny_sounds_private.editors(recipient);
create index editors_user on tiny_sounds_private.editors(editor_id);

create function public.tiny_editors(action text default 'list', address text default null, invitation uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  mail text;
  target text := lower(trim(address));
begin
  select lower(email) into mail from auth.users where id=actor and email_confirmed_at is not null;
  if mail is null then raise exception 'Please verify your email first.'; end if;
  if action='invite' then
    if target is null or length(target)>254 or target !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' or target=mail then
      raise exception 'Enter another adult’s sign-in email.';
    end if;
    perform 1 from public.tiny_sound_boards where user_id=actor for update;
    if not found then raise exception 'Sync your own board before inviting an editor.'; end if;
    delete from tiny_sounds_private.editors where owner_id=actor and editor_id is null and created_at<=now()-interval '7 days';
    if (select count(*) from tiny_sounds_private.editors where owner_id=actor)>=10 then raise exception 'Remove an invitation or editor first.'; end if;
    insert into tiny_sounds_private.editors(owner_id,recipient) values(actor,target) on conflict do nothing;
  elsif action='accept' then
    update tiny_sounds_private.editors set editor_id=actor where id=invitation and recipient=mail
      and editor_id is null and created_at>now()-interval '7 days' and owner_id<>actor;
    if not found then raise exception 'Invitation unavailable or expired.'; end if;
  elsif action='remove' then
    delete from tiny_sounds_private.editors where id=invitation and (owner_id=actor or editor_id=actor or (editor_id is null and recipient=mail));
    if not found then raise exception 'Membership unavailable.'; end if;
  elsif action is distinct from 'list' then raise exception 'Unknown membership action.';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'owner',e.owner_id,
    'email',case when e.owner_id=actor then coalesce(member.email,e.recipient) else parent.email end,
    'accepted',e.editor_id is not null) order by e.created_at)
    from tiny_sounds_private.editors e join auth.users parent on parent.id=e.owner_id
    left join auth.users member on member.id=e.editor_id
    where (e.owner_id=actor or e.editor_id=actor or (e.editor_id is null and e.recipient=mail))
      and (e.editor_id is not null or e.created_at>now()-interval '7 days')), '[]'::jsonb);
end;
$$;

create function tiny_sounds_private.is_editor(folder text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from tiny_sounds_private.editors where editor_id=auth.uid() and owner_id::text=folder)
$$;
create policy "Tiny Sounds editors read shared board" on public.tiny_sound_boards
for select to authenticated using(tiny_sounds_private.is_editor(user_id::text));

-- Editors can download referenced files only. Owners retain cleanup and deletion.
create function tiny_sounds_private.shared_file(path text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from tiny_sounds_private.editors e
 join public.tiny_sound_boards b on b.user_id=e.owner_id
 cross join lateral jsonb_array_elements(b.items) item
 where e.editor_id=auth.uid() and e.owner_id::text=split_part(path,'/',1)
 and path in (item #>> '{audio,path}',item #>> '{photo,path}',item #>> '{extras,spokenLabel,path}',
 item #>> '{extras,extraClips,0,audio,path}',item #>> '{extras,extraClips,1,audio,path}'))
$$;
create policy "Tiny Sounds editors read current media" on storage.objects for select to authenticated
using(bucket_id='tiny-sounds-media' and tiny_sounds_private.shared_file(name));
CREATE OR REPLACE FUNCTION tiny_sounds_private.editor_budget(folder text, p_size bigint)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare total_bytes bigint; own_bytes bigint; next_bytes bigint := greatest(1,least(coalesce(p_size,5242880),5242880));
begin
  if not tiny_sounds_private.is_editor(folder) then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('tiny-sounds-media')::bigint);
  select coalesce(sum(coalesce((metadata->>'size')::bigint,5242880)),0),
    coalesce(sum(coalesce((metadata->>'size')::bigint,5242880)) filter(where (storage.foldername(name))[1]=folder),0)
    into total_bytes,own_bytes from storage.objects where bucket_id='tiny-sounds-media';
  return total_bytes+next_bytes<=104857600 and own_bytes+next_bytes<=26214400;
end;
$function$
;
create policy "Tiny Sounds editors add new media" on storage.objects for insert to authenticated
with check(bucket_id='tiny-sounds-media' and name ~ '^[0-9a-f-]{36}/[0-9a-f]{64}\.bin$'
and tiny_sounds_private.editor_budget(split_part(name,'/',1),(metadata->>'size')::bigint));

-- Same validation as the personal save RPC, with a locked membership and update only.
create function public.tiny_save_shared(v_user uuid,p_expected_revision bigint,p_items jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_result jsonb;
  v_item jsonb;
  v_media jsonb;
begin
  perform 1 from tiny_sounds_private.editors where editor_id=auth.uid() and owner_id=v_user for share;
  if not found then raise insufficient_privilege using message='You no longer have access to this board.'; end if;
  if p_expected_revision is null or p_expected_revision < 0 or p_items is null or jsonb_typeof(p_items) <> 'array' or not public.tiny_sounds_valid_collection(p_items) then
    raise invalid_parameter_value using message = 'Invalid Tiny Sounds board.';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('tiny-sounds-media')::bigint);
  for v_item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(v_item) <> 'object' or coalesce(length(trim(v_item->>'name')),0) not between 1 and 32 or coalesce(v_item->>'id','') !~ '^[0-9a-f-]{36}$' or coalesce(v_item->>'color','') !~ '^#[0-9a-fA-F]{6}$' or jsonb_typeof(v_item->'audio') is distinct from 'object' then
      raise invalid_parameter_value using message = 'Invalid Tiny Sounds button.';
    end if;
    if v_item->'audio' ? 'builtin' then
      if v_item->>'kind' is distinct from 'library' or v_item->>'catalogKey' is distinct from v_item->'audio'->>'builtin' or not (coalesce(v_item->>'catalogKey','')=any(array['puppy','kitty','duck','car','cow','horse','sheep','pig','rooster','elephant','frog','owl','monkey','bee','bird','bell','train','racecar','drum','guitar','piano','rain','water','thunder','applause'])) or coalesce(v_item->'photo','null'::jsonb)<>'null'::jsonb then
        raise invalid_parameter_value using message='Invalid bundled library sound.';
      end if;
      continue;
    end if;
    for v_media in select value from jsonb_array_elements(jsonb_build_array(v_item->'audio',v_item->'photo')) where value <> 'null'::jsonb loop
      if coalesce(v_media->>'path','') !~ ('^' || v_user::text || '/[0-9a-f]{64}\.bin$') or coalesce(v_media->>'type','') !~ '^(audio/|image/jpeg)' then
        raise insufficient_privilege using message = 'Media must belong to the signed-in account.';
      end if;
      if not exists(select 1 from storage.objects where bucket_id='tiny-sounds-media' and name=v_media->>'path') then
        raise invalid_parameter_value using message='A recording or photo has not finished uploading. Please sync again.';
      end if;
    end loop;
  end loop;

  update public.tiny_sound_boards b set items=p_items,revision=b.revision+1,updated_at=now()
    where user_id=v_user and revision=p_expected_revision
    returning jsonb_build_object('revision',b.revision) into v_result;
  if v_result is null then raise sqlstate 'PT409' using message='The shared board changed. Sync again.'; end if;
  return v_result;
end;
$$;
create or replace function tiny_sounds_private.check_board_clips()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  extra jsonb;
  media jsonb;
begin
  if tg_op='UPDATE' and old.items->0 ? 'settings' and not coalesce(new.items->0 ? 'settings',false) then
    raise exception 'Update Tiny Sounds before syncing this board.';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('tiny-sounds-media')::bigint);
  for extra in select item->'extras' from jsonb_array_elements(new.items) item where item ? 'extras' loop
    if jsonb_typeof(extra) is distinct from 'object' or
       jsonb_typeof(extra->'extraClips') is distinct from 'array' or
       jsonb_array_length(extra->'extraClips') > 2 then
      raise exception 'Invalid extra clips.';
    end if;
    for media in
      select clip->'audio' from jsonb_array_elements(extra->'extraClips') clip
      union all select extra->'spokenLabel' where extra->'spokenLabel' <> 'null'::jsonb
    loop
      if (new.user_id is distinct from auth.uid() and not tiny_sounds_private.is_editor(new.user_id::text)) or
         coalesce(media->>'type','') !~ '^audio/' or
         coalesce(media->>'path','') !~ ('^' || new.user_id::text || '/[0-9a-f]{64}\.bin$') or
         not exists (select 1 from storage.objects where bucket_id='tiny-sounds-media' and name=media->>'path') then
        raise exception 'An extra recording is missing or unavailable.';
      end if;
    end loop;
  end loop;
  return new;
end;
$$;
revoke all on function public.tiny_editors(text,text,uuid),public.tiny_save_shared(uuid,bigint,jsonb),
  tiny_sounds_private.is_editor(text),tiny_sounds_private.editor_budget(text,bigint),tiny_sounds_private.shared_file(text) from public,anon,authenticated;
grant execute on function public.tiny_editors(text,text,uuid),public.tiny_save_shared(uuid,bigint,jsonb),
  tiny_sounds_private.is_editor(text),tiny_sounds_private.editor_budget(text,bigint),tiny_sounds_private.shared_file(text) to authenticated;
