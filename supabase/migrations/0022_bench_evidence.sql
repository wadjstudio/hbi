-- Bench observations retain their original game time; canonical events are
-- linked only after a coach reviews the video. Existing marks remain valid.
alter table public.bench_marks
 add column player_id uuid references public.players(id),
 add column goalkeeper_id uuid references public.players(id),
 add column shot_result text check(shot_result in ('goal','save','miss','blocked','unknown')),
 add column shot_zone public.court_zone,
 add column event_id uuid references public.events(id) on delete set null,
 add column clip_id uuid references public.clips(id) on delete set null,
 add constraint bench_result_kind check(shot_result is null or kind in ('goal','save','shot')),
 add constraint bench_player_scope foreign key(organization_id,player_id) references public.players(organization_id,id),
 add constraint bench_keeper_scope foreign key(organization_id,goalkeeper_id) references public.players(organization_id,id);
create unique index bench_event_once on public.bench_marks(event_id) where event_id is not null;
create unique index bench_clip_once on public.bench_marks(clip_id) where clip_id is not null;
create index bench_player_lookup on public.bench_marks(organization_id,player_id);

create function public.validate_bench_evidence() returns trigger language plpgsql set search_path=public as $$
declare selected_team uuid; opposing_team uuid; shooting_team uuid;
begin
 if tg_op='UPDATE' and new.match_id is distinct from old.match_id then raise exception 'Bench match is immutable'; end if;
 select case new.side when 'home' then home_team_id else away_team_id end,
        case new.side when 'home' then away_team_id else home_team_id end
 into selected_team, opposing_team from public.matches where id=new.match_id and organization_id=new.organization_id;
 if selected_team is null then raise exception 'Invalid bench match'; end if;
 shooting_team:=case when new.kind='save' then opposing_team else selected_team end;
 if new.player_id is not null and not exists(select 1 from public.match_roster where match_id=new.match_id and team_id=selected_team and player_id=new.player_id) then
   raise exception 'Bench player must be in selected match roster';
 end if;
 if new.goalkeeper_id is not null and not exists(select 1 from public.match_roster where match_id=new.match_id and team_id=case when new.kind='save' then selected_team else opposing_team end and player_id=new.goalkeeper_id) then
   raise exception 'Bench goalkeeper must be in defending roster';
 end if;
 if new.event_id is not null and not exists(select 1 from public.events e join public.analysis_sessions a on a.id=e.analysis_session_id
   where e.id=new.event_id and e.organization_id=new.organization_id and e.match_id=new.match_id and a.is_primary
     and e.period=new.period and e.team_id=shooting_team
     and ((new.kind in ('goal','save','shot') and e.event_type in ('shot','goal','save','miss','blocked_shot','seven_meter_shot'))
       or (new.kind='loss' and e.event_type='turnover')
       or (new.kind='suspension' and e.event_type='two_minute_penalty'))) then raise exception 'Invalid canonical bench event'; end if;
 if new.clip_id is not null and not exists(select 1 from public.clips c join public.analysis_sessions a on a.video_id=c.video_id
   where c.id=new.clip_id and c.organization_id=new.organization_id and c.match_id=new.match_id and a.match_id=new.match_id and a.is_primary) then
   raise exception 'Bench clip must use the primary match video';
 end if;
 return new;
end $$;
create trigger bench_evidence_scope before insert or update on public.bench_marks
 for each row execute function public.validate_bench_evidence();
revoke all on function public.validate_bench_evidence() from public,anon,authenticated;

-- A substitution made in the hall can have a game clock without a video.
alter table public.substitutions alter column video_ms drop not null;

-- Permit the first source attachment to a session prepared on the bench.
-- Once assigned, the source remains immutable.
create function public.validate_session_source() returns trigger language plpgsql set search_path=public as $$
declare duration bigint;
begin
 if tg_op='UPDATE' then
   if new.match_id is distinct from old.match_id or (old.video_id is not null and new.video_id is distinct from old.video_id) then
     raise exception 'Session match and assigned source are immutable';
   end if;
 end if;
 if new.video_id is not null then
   select duration_ms into duration from public.videos where id=new.video_id and organization_id=new.organization_id and match_id=new.match_id;
   if not found then raise exception 'Session source must belong to the match'; end if;
   if duration is not null and (
     exists(select 1 from public.events where analysis_session_id=new.id and greatest(timestamp_ms,coalesce(end_ms,timestamp_ms))>duration) or
     exists(select 1 from public.possessions where analysis_session_id=new.id and greatest(start_ms,coalesce(end_ms,start_ms))>duration) or
     exists(select 1 from public.video_clock_segments where analysis_session_id=new.id and video_end_ms>duration)) then
     raise exception 'Existing analysis exceeds the source duration';
   end if;
 end if;
 return new;
end $$;
drop trigger validate_scope on public.analysis_sessions;
create trigger validate_scope before insert or update on public.analysis_sessions
 for each row execute function public.validate_session_source();
revoke all on function public.validate_session_source() from public,anon,authenticated;

-- Roster preparation uses the same revision and receipt protocol as other
-- offline writes. Extend the allowlist without changing the sync contract.
create or replace function public.apply_workspace_change(p_table text,p_row jsonb,p_expected_revision bigint,p_operation_id uuid,p_delete boolean default false)
returns jsonb language plpgsql security invoker set search_path=public as $$
declare v_current jsonb; v_result jsonb; cols text; vals text; assignments text; key text; v_org uuid:=(p_row->>'organization_id')::uuid; v_id uuid:=(p_row->>'id')::uuid;
begin
 if p_table<>all(array['match_roster','practice_sessions','practice_blocks','practice_attendance','development_goals','bench_marks','event_participants','team_players','video_clock_segments','teams','seasons','competitions','players','matches','videos','analysis_sessions','possessions','events','shot_attempts','possession_tactics','on_court_intervals','tactic_documents','tactic_frames','tactic_objects','tactic_frame_objects','tactic_animations','video_annotations','evidence_links','insights','clips','playlists','playlist_items','presentations','presentation_items','reports','tagging_templates','legacy_shot_reviews']) then raise exception 'Unsupported sync table'; end if;
 if not public.is_org_member(v_org) then raise exception 'Not a member'; end if;
 select result into v_result from public.sync_receipts where operation_id=p_operation_id and user_id=auth.uid() and organization_id=v_org;
 if found then return v_result; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_operation_id::text,0));
 select result into v_result from public.sync_receipts where operation_id=p_operation_id and user_id=auth.uid() and organization_id=v_org;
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
