-- Pre-release proposal. Do not apply to the v33 full-editor client.
-- INSERTs on existing boards are assigned from auth.uid(), never from client metadata.
-- Previously untracked entries belong to the board owner unless verified separately.
create table tiny_sounds_private.contributions (
  board_id uuid not null references public.tiny_sound_boards(user_id) on delete cascade,
  item_id text not null,
  author_id uuid references auth.users(id) on delete set null,
  primary key(board_id,item_id)
);
alter table tiny_sounds_private.contributions enable row level security;
revoke all on tiny_sounds_private.contributions from public, anon, authenticated;

create function tiny_sounds_private.protect_contributions()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  before_items jsonb;
  after_items jsonb;
begin
  if new.user_id is distinct from old.user_id then
    raise insufficient_privilege using message='The board owner cannot change.';
  end if;
  if actor is distinct from old.user_id then
    perform 1 from tiny_sounds_private.editors
      where owner_id=old.user_id and editor_id=actor for share;
    if not found then raise insufficient_privilege using message='This membership has ended.'; end if;
  end if;
  if jsonb_typeof(new.items) is distinct from 'array' or
    exists (select 1 from jsonb_array_elements(new.items) i
      where coalesce(i->>'id','')='' or jsonb_typeof(i->'id') is distinct from 'string') or
    (select count(distinct i->>'id') from jsonb_array_elements(new.items) i) <> jsonb_array_length(new.items) then
    raise invalid_parameter_value using message='Invalid sound IDs.';
  end if;
  if actor is distinct from old.user_id then
    -- Board settings travel on the first entry, even if a contributor removes it.
    if old.items->0->'settings' is distinct from new.items->0->'settings' or
      exists(select 1 from jsonb_array_elements(new.items) with ordinality x(i,n)
             where n>1 and i ? 'settings') then
      raise insufficient_privilege using message='Only the owner can change board settings.';
    end if;
    -- Compare the ordered subsequence of all protected items, including every media field.
    select jsonb_agg(i-'settings' order by n) into before_items
      from jsonb_array_elements(old.items) with ordinality x(i,n)
      where not exists(select 1 from tiny_sounds_private.contributions a
        where a.board_id=old.user_id and a.item_id=i->>'id' and a.author_id=actor);
    select jsonb_agg(i-'settings' order by n) into after_items
      from jsonb_array_elements(new.items) with ordinality x(i,n)
      where exists(select 1 from jsonb_array_elements(old.items) o where o->>'id'=i->>'id')
      and not exists(select 1 from tiny_sounds_private.contributions a
        where a.board_id=old.user_id and a.item_id=i->>'id' and a.author_id=actor);
    if before_items is distinct from after_items or
      exists(select 1 from jsonb_array_elements(new.items) i
        where not exists(select 1 from jsonb_array_elements(old.items) o where o->>'id'=i->>'id')
        and (i->>'kind' is distinct from 'custom' or i->'audio' ? 'builtin')) then
      raise insufficient_privilege using message='You can only change your own contributions.';
    end if;
  end if;
  delete from tiny_sounds_private.contributions a where a.board_id=old.user_id and
    not exists(select 1 from jsonb_array_elements(new.items) i where i->>'id'=a.item_id);
  -- No stale attribution when an owner reuses a deleted ID.
  if actor is distinct from old.user_id then
    insert into tiny_sounds_private.contributions(board_id,item_id,author_id)
      select old.user_id,i->>'id',actor from jsonb_array_elements(new.items) i
      where not exists(select 1 from jsonb_array_elements(old.items) o where o->>'id'=i->>'id');
  end if;
  return new;
end;
$$;
revoke all on function tiny_sounds_private.protect_contributions() from public, anon, authenticated;
create trigger protect_contributions before update of items,user_id on public.tiny_sound_boards
for each row execute function tiny_sounds_private.protect_contributions();

-- A contributor sees only their own editable IDs. No other member identities are disclosed.
create function public.tiny_my_contributions(board uuid)
returns setof text language sql stable security definer set search_path='' as $$
  select c.item_id from tiny_sounds_private.contributions c
  join tiny_sounds_private.editors e on e.owner_id=c.board_id and e.editor_id=c.author_id
  where c.board_id=board and c.author_id=auth.uid()
$$;
revoke all on function public.tiny_my_contributions(uuid) from public, anon;
grant execute on function public.tiny_my_contributions(uuid) to authenticated;
