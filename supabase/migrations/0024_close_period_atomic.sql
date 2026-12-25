-- Close all open on-court intervals for a period atomically so a mid-loop
-- failure or offline retry can never leave half of the lineup open.
create or replace function public.close_period_intervals(p_row jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_org uuid := (p_row->>'organization_id')::uuid;
  v_session uuid := (p_row->>'analysis_session_id')::uuid;
  v_op uuid := (p_row->>'operation_id')::uuid;
  v_period integer := (p_row->>'period')::integer;
  v_end_clock_ms bigint := (p_row->>'end_clock_ms')::bigint;
  v_result jsonb;
  v_closed integer;
begin
  if v_org is null or v_session is null or v_op is null then
    raise exception 'Missing period close identifiers';
  end if;
  if v_period is null or v_period < 1 or v_period > 4 then
    raise exception 'Invalid period';
  end if;
  if v_end_clock_ms is null or v_end_clock_ms <= 0 then
    raise exception 'End clock must be positive';
  end if;
  if not public.is_org_member(v_org) then
    raise exception 'Not a member';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_op::text, 0));
  select result into v_result
  from public.sync_receipts
  where operation_id = v_op
    and user_id = auth.uid()
    and organization_id = v_org;
  if found then
    return v_result;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_session::text || ':' || v_period::text, 0));

  if exists (
    select 1
    from public.on_court_intervals
    where organization_id = v_org
      and analysis_session_id = v_session
      and period = v_period
      and end_clock_ms is null
      and start_clock_ms >= v_end_clock_ms
  ) then
    raise exception 'Interval start must precede period end';
  end if;

  update public.on_court_intervals
  set end_clock_ms = v_end_clock_ms
  where organization_id = v_org
    and analysis_session_id = v_session
    and period = v_period
    and end_clock_ms is null;
  get diagnostics v_closed = row_count;

  v_result := jsonb_build_object(
    'status', 'applied',
    'closed', v_closed
  );
  insert into public.sync_receipts(operation_id, user_id, organization_id, result)
  values (v_op, auth.uid(), v_org, v_result);

  return v_result;
end;
$$;

revoke all on function public.close_period_intervals(jsonb) from public;
grant execute on function public.close_period_intervals(jsonb) to authenticated;
