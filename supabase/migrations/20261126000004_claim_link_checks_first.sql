-- A link check is a few seconds of metadata: let it jump ahead of long clipping jobs so the Clipper's
-- "Validate source" card doesn't spin for the length of a livestream. Everything else stays first-in, first-out.
create or replace function public.claim_job(p_worker_id text) returns public.jobs
language plpgsql security definer set search_path = '' as $$
declare j public.jobs;
begin
  select * into j from public.jobs
   where status = 'queued'
   order by (type = 'check_link') desc, created_at
   for update skip locked
   limit 1;
  if not found then
    return null;
  end if;
  update public.jobs
     set status = 'running', attempts = attempts + 1, worker_id = p_worker_id,
         locked_at = now(), heartbeat_at = now(), started_at = coalesce(started_at, now()),
         error = null
   where id = j.id
   returning * into j;
  return j;
end $$;

revoke all on function public.claim_job(text) from public, anon, authenticated;
grant execute on function public.claim_job(text) to service_role;
