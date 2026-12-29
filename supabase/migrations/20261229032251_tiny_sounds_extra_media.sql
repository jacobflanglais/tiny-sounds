-- Keep secondary clips under the same owner, transaction lock and file policies as main audio.
create or replace function tiny_sounds_private.media_is_unreferenced(p_path text)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('tiny-sounds-media')::bigint);
  return not exists (
    select 1 from public.tiny_sound_boards b cross join lateral jsonb_array_elements(b.items) item
    where b.user_id = auth.uid() and (
      item #>> '{audio,path}' = p_path or item #>> '{photo,path}' = p_path or
      item #>> '{extras,spokenLabel,path}' = p_path or
      item #>> '{extras,extraClips,0,audio,path}' = p_path or
      item #>> '{extras,extraClips,1,audio,path}' = p_path
    )
  );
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
      if new.user_id is distinct from auth.uid() or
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
revoke all on function tiny_sounds_private.check_board_clips() from public, anon, authenticated;
create trigger check_tiny_sounds_clips after insert or update of items on public.tiny_sound_boards
for each row execute function tiny_sounds_private.check_board_clips();
