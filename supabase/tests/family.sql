begin;
do $$ declare
  u uuid:=gen_random_uuid(); t uuid; b uuid;
  clip text:='data:audio/wav;base64,UklGR'||repeat('A',150);
begin
 insert into auth.users(id) values(u);
 perform set_config('request.jwt.claim.sub',u::text,true);
 t:=(public.tiny_family_exchange('create')#>>'{}')::uuid;
 b:=(public.tiny_family_exchange('create',null,jsonb_build_array(jsonb_build_object('name','Test','audio',clip)))#>>'{}')::uuid;
 if jsonb_array_length(public.tiny_family_exchange('list'))<>2 then raise exception 'list'; end if;
 perform set_config('request.jwt.claim.sub','',true);
 if public.tiny_family_exchange('open',b)#>>'{board,0,name}'<>'Test' then raise exception 'board'; end if;
 perform public.tiny_family_exchange('send',t,jsonb_build_object('audio',clip));
 begin
 perform public.tiny_family_exchange('send',t,jsonb_build_object('audio',clip));
 raise exception 'duplicate';
 exception when others then if sqlerrm not like 'This invitation%' then raise; end if;end;
 begin
 perform public.tiny_family_exchange('review',t);raise exception 'anon';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 begin
 perform public.tiny_family_exchange('revoke',t);raise exception 'owner';
 exception when others then if sqlerrm not like 'This invitation%' then raise; end if;end;
 perform set_config('request.jwt.claim.sub',u::text,true);
 if public.tiny_family_exchange('review',t)#>>'{}'<>clip then raise exception 'review'; end if;
 perform public.tiny_family_exchange('revoke',t);
 update tiny_family.invites set expires=now()-interval '1 hour' where token=b;
 begin
 perform public.tiny_family_exchange('open',b);raise exception 'expiry';
 exception when others then if sqlerrm not like 'This invitation%' then raise; end if;end;
end$$;
select 'invitation checks passed' status;
rollback;
