-- Raise default shared org R2 quota from 1 GiB to 5 GiB (within existing 10 GiB
-- check constraint and Cloudflare R2 free tier) so multiple full match videos fit.
update public.storage_limits
set max_shared_bytes = 5368709120
where singleton and max_shared_bytes = 1073741824;

-- Allow authenticated org members to inspect their own used R2 bytes.
create or replace function public.r2_org_usage_bytes(p_org uuid)
returns bigint
language sql
stable
security invoker
set search_path = public
as $$
  select case
    when public.is_org_member(p_org) then (
      select coalesce(sum(file_size_bytes), 0)::bigint
      from public.videos
      where organization_id = p_org
        and r2_object_key is not null
    )
    else null::bigint
  end
$$;
revoke all on function public.r2_org_usage_bytes(uuid) from public, anon;
grant execute on function public.r2_org_usage_bytes(uuid) to authenticated;

-- Include clear used/quota byte counts when reserve_video_upload rejects.
create or replace function public.reserve_video_upload(p_video uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v public.videos;
  used bigint;
  quota bigint;
begin
  select * into v from public.videos where id = p_video for update;
  if not found then raise exception 'Video inaccessible'; end if;
  if not public.has_org_role(
    v.organization_id,
    array['owner','technical_director','head_coach','assistant_coach','analyst']::public.org_role[]
  ) then
    raise exception 'Forbidden';
  end if;
  quota := public.r2_shared_quota_bytes();
  if quota is null or v.file_size_bytes is null or v.file_size_bytes <= 0 then
    raise exception 'Invalid quota or size';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v.organization_id::text, 0));
  select coalesce(sum(file_size_bytes), 0)
    into used
  from public.videos
  where organization_id = v.organization_id
    and r2_object_key is not null
    and id <> v.id;
  if used + v.file_size_bytes > quota then
    raise exception 'Shared video quota exceeded: % of % bytes used', used, quota;
  end if;
  perform set_config('hbi.r2_write', 'on', true);
  update public.videos
  set r2_object_key = v.organization_id::text || '/' || v.id::text || '/source',
      status = 'uploading'
  where id = v.id;
  perform set_config('hbi.r2_write', '', true);
end
$$;
revoke all on function public.reserve_video_upload(uuid) from public;
grant execute on function public.reserve_video_upload(uuid) to authenticated;

-- Release a failed or stuck 'uploading' reservation so it does not lock org quota forever.
create or replace function public.release_video_upload(p_video uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v public.videos;
begin
  select * into v from public.videos where id = p_video for update;
  if not found then raise exception 'Video inaccessible'; end if;
  if not public.has_org_role(
    v.organization_id,
    array['owner','technical_director','head_coach','assistant_coach','analyst']::public.org_role[]
  ) then
    raise exception 'Forbidden';
  end if;
  if v.status <> 'uploading' then
    raise exception 'No active upload reservation';
  end if;
  perform set_config('hbi.r2_write', 'on', true);
  if v.storage_mode = 'local' and v.local_fingerprint is not null then
    update public.videos
    set r2_object_key = null,
        status = 'ready'
    where id = v.id;
  else
    update public.videos
    set status = 'error'
    where id = v.id;
  end if;
  perform set_config('hbi.r2_write', '', true);
end
$$;
revoke all on function public.release_video_upload(uuid) from public;
grant execute on function public.release_video_upload(uuid) to authenticated;
