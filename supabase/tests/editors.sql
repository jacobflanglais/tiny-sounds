-- All fixtures roll back. Validate authorisation using the app role.
begin;
do $$
declare
  a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); c uuid:=gen_random_uuid();
  invite uuid;
  file text:=a::text||'/'||repeat('a',64)||'.bin';
  items jsonb:=jsonb_build_array(jsonb_build_object('kind','custom','id',gen_random_uuid(),'name','Test','color','#ffbb00','audio',jsonb_build_object('path',file,'type','audio/wav')));
begin
  insert into auth.users(id,email,email_confirmed_at) select x,x::text||'@example.invalid',now() from unnest(array[a,b,c]) x;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform public.tiny_sounds_save_board(0,'[]');
  invite:=(public.tiny_editors('invite',b::text||'@example.invalid')#>>'{0,id}')::uuid;
  perform set_config('request.jwt.claim.sub',c::text,true);
  begin
    perform public.tiny_editors('accept',null,invite);
    raise exception 'Wrong user accepted';
  exception when others then if sqlerrm not like 'Invitation unavailable%' then raise; end if; end;
  perform set_config('request.jwt.claim.sub',b::text,true);
  if exists(select 1 from public.tiny_sound_boards where user_id=a) then raise exception 'Premature read'; end if;
  perform public.tiny_editors('accept',null,invite);
  if not exists(select 1 from public.tiny_sound_boards where user_id=a) then raise exception 'Missing read'; end if;
  insert into storage.objects(bucket_id,name,metadata) values('tiny-sounds-media',file,'{"size":10}');
  if exists(select 1 from storage.objects where name=file) then raise exception 'Unreferenced access'; end if;
  perform public.tiny_save_shared(a,1,items);
  if not exists(select 1 from storage.objects where name=file) then raise exception 'Missing file'; end if;
  begin
    perform public.tiny_save_shared(a,1,items); raise exception 'Stale write';
  exception when sqlstate 'PT409' then null;end;
  perform set_config('request.jwt.claim.sub',a::text,true);
  perform public.tiny_editors('remove',null,invite);
  perform set_config('request.jwt.claim.sub',b::text,true);
  if exists(select 1 from public.tiny_sound_boards where user_id=a) or exists(select 1 from storage.objects where name=file) then raise exception 'Revoked read'; end if;
  begin
    perform public.tiny_save_shared(a,2,items); raise exception 'Revoked write';
  exception when insufficient_privilege then null; end;
  reset role;
end;
$$;
select 'editor checks passed' result;
rollback;
