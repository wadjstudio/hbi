create table public.practice_sessions (
 id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations on delete cascade,
 team_id uuid not null, title text not null check(length(trim(title)) between 1 and 180), starts_at timestamptz not null,
 revision bigint not null default 1, unique(organization_id,id), unique(organization_id,id,team_id),
 foreign key(organization_id,team_id) references public.teams(organization_id,id)
);
create table public.practice_blocks (
 id uuid primary key default gen_random_uuid(), organization_id uuid not null, session_id uuid not null,
 title text not null check(length(trim(title)) between 1 and 180), minutes int not null check(minutes between 1 and 300),
 cue text not null default '', position int not null check(position >= 0), clip_id uuid, tactic_id uuid,
 revision bigint not null default 1, foreign key(organization_id,session_id) references public.practice_sessions(organization_id,id) on delete cascade,
 foreign key(organization_id,clip_id) references public.clips(organization_id,id),
 foreign key(organization_id,tactic_id) references public.tactic_documents(organization_id,id)
);
create table public.practice_attendance (
 id uuid primary key default gen_random_uuid(), organization_id uuid not null, session_id uuid not null, player_id uuid not null,
 availability text not null default 'unknown' check(availability in ('unknown','available','declined')),
 attendance text not null default 'unmarked' check(attendance in ('unmarked','present','absent')),
 revision bigint not null default 1, unique(session_id,player_id),
 foreign key(organization_id,session_id) references public.practice_sessions(organization_id,id) on delete cascade,
 foreign key(organization_id,player_id) references public.players(organization_id,id)
);
create table public.development_goals (
 id uuid primary key default gen_random_uuid(), organization_id uuid not null, team_id uuid not null,
 title text not null check(length(trim(title)) between 1 and 180), player_id uuid, clip_id uuid, review_clip_id uuid,
 status text not null default 'open' check(status in ('open','improved','working','insufficient')), revision bigint not null default 1,
 foreign key(organization_id,team_id) references public.teams(organization_id,id),
 foreign key(organization_id,player_id) references public.players(organization_id,id),
 foreign key(organization_id,clip_id) references public.clips(organization_id,id),
 foreign key(organization_id,review_clip_id) references public.clips(organization_id,id)
);
create table public.bench_marks (
 id uuid primary key default gen_random_uuid(), organization_id uuid not null, match_id uuid not null,
 period int not null check(period between 1 and 6), clock_ms int not null check(clock_ms>=0), kind text not null
 check(kind in ('mark','goal','shot','save','loss','substitution','suspension')), side text not null check(side in ('home','away')),
 created_at timestamptz not null default now(), revision bigint not null default 1,
 foreign key(organization_id,match_id) references public.matches(organization_id,id)
);
create index practice_schedule on public.practice_sessions(organization_id,starts_at);
create index practice_sequence on public.practice_blocks(session_id,position);
create index team_goals on public.development_goals(organization_id,team_id);
create index bench_timeline on public.bench_marks(match_id,period,clock_ms);
do $policies$
declare t text; staff text := 'public.has_org_role(organization_id,array[''owner'',''technical_director'',''head_coach'',''assistant_coach'',''analyst'']::public.org_role[])';
begin
 foreach t in array array['practice_sessions','practice_blocks','practice_attendance','development_goals','bench_marks'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon',t);
 execute format('grant select,insert,update,delete on public.%I to authenticated',t);
 execute format('create policy members on public.%I for select to authenticated using(public.is_org_member(organization_id))',t);
 execute format('create policy staff_insert on public.%I for insert to authenticated with check(%s)',t,staff);
 execute format('create policy staff_update on public.%I for update to authenticated using(%s) with check(%s)',t,staff,staff);
 execute format('create policy staff_delete on public.%I for delete to authenticated using(%s)',t,staff);
 execute format('create trigger freeze_scope before update on public.%I for each row execute function public.freeze_scope()',t);
 execute format('create trigger revision_increment before update on public.%I for each row execute function public.increment_revision()',t);
 end loop;
end $policies$;

create or replace function public.apply_workspace_change(p_table text,p_row jsonb,p_expected_revision bigint,p_operation_id uuid,p_delete boolean default false)
returns jsonb language plpgsql security invoker set search_path=public as $$
declare v_current jsonb; v_result jsonb; cols text; vals text; assignments text; key text; v_org uuid:=(p_row->>'organization_id')::uuid; v_id uuid:=(p_row->>'id')::uuid;
begin
 if p_table<>all(array['practice_sessions','practice_blocks','practice_attendance','development_goals','bench_marks','event_participants','team_players','video_clock_segments','teams','seasons','competitions','players','matches','videos','analysis_sessions','possessions','events','shot_attempts','possession_tactics','on_court_intervals','tactic_documents','tactic_frames','tactic_objects','tactic_frame_objects','tactic_animations','video_annotations','evidence_links','insights','clips','playlists','playlist_items','presentations','presentation_items','reports','tagging_templates','legacy_shot_reviews']) then raise exception 'Unsupported sync table'; end if;
 if not public.is_org_member(v_org) then raise exception 'Not a member'; end if;
 select result into v_result from public.sync_receipts where operation_id=p_operation_id and user_id=auth.uid() and organization_id=v_org;
 if found then return v_result; end if;
 -- Serialize retries per operation and concurrent writes per record (transaction locks).
 perform pg_advisory_xact_lock(hashtextextended(p_operation_id::text,0));
 select result into v_result from public.sync_receipts where operation_id=p_operation_id and user_id=auth.uid();
 if found then return v_result; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_table||v_id::text,0));
 execute format('select to_jsonb(t) from public.%I t where id=$1 and organization_id=$2 for update',p_table) into v_current using v_id,v_org;
 if (v_current is null and p_expected_revision<>0) or (v_current is not null and (v_current->>'revision')::bigint<>p_expected_revision) then
 return jsonb_build_object('status','conflict','server',v_current,'local',p_row);
 end if;
 if p_delete then
 if v_current is null then raise exception 'Cannot delete absent row'; end if;
 execute format('delete from public.%I where id=$1 and organization_id=$2 returning jsonb_build_object(''id'',id,''deleted'',true)',p_table) into v_result using v_id,v_org;
 if v_result is null then raise exception 'Delete denied'; end if;
 else
 p_row:=p_row-'revision'-'display_name'-'created_at'-'updated_at';
 if v_current is null and exists(select 1 from information_schema.columns where table_schema='public' and table_name=p_table and column_name='created_by') then p_row:=p_row||jsonb_build_object('created_by',auth.uid()); end if;
 if v_current is not null then p_row:=p_row-'created_by'-'organization_id'-'id'; end if;
 for key in select jsonb_object_keys(p_row) loop
 if not exists(select 1 from information_schema.columns where table_schema='public' and table_name=p_table and column_name=key and is_generated='NEVER') then raise exception 'Invalid column %',key; end if;
 end loop;
 select string_agg(format('%I',k),','),string_agg(format('(jsonb_populate_record(null::public.%I,$1)).%I',p_table,k),','),string_agg(format('%I=(jsonb_populate_record(null::public.%I,$1)).%I',k,p_table,k),',') into cols,vals,assignments from jsonb_object_keys(p_row) k;
 if v_current is null then execute format('insert into public.%I(%s) select %s returning to_jsonb(%I.*)',p_table,cols,vals,p_table) into v_result using p_row;
 else execute format('update public.%I set %s where id=$2 and organization_id=$3 returning to_jsonb(%I.*)',p_table,assignments,p_table) into v_result using p_row,v_id,v_org; end if;
 if v_result is null then raise exception 'Write denied'; end if;
 end if;
 v_result:=jsonb_build_object('status','applied','row',v_result);
 insert into public.sync_receipts(operation_id,user_id,organization_id,result) values(p_operation_id,auth.uid(),v_org,v_result);
 return v_result;
end $$;
revoke all on function public.apply_workspace_change(text,jsonb,bigint,uuid,boolean) from public;
grant execute on function public.apply_workspace_change(text,jsonb,bigint,uuid,boolean) to authenticated;

