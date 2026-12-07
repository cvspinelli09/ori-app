begin;

create role ori_analytics_collector nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
grant ori_analytics_collector to authenticator;
create schema ori_analytics;
create schema ori_analytics_ingest;
revoke all on schema ori_analytics from public, anon, authenticated, service_role, ori_analytics_collector;
revoke all on schema ori_analytics_ingest from public, anon, authenticated, service_role;
grant usage on schema ori_analytics_ingest to ori_analytics_collector;

create function ori_analytics.collector_isolated()
returns boolean language sql stable set search_path = '' as $$
  select not exists (
    select 1 from pg_namespace as s
    where s.nspname not in ('pg_catalog', 'information_schema', 'ori_analytics_ingest')
      and s.nspname !~ '^pg_'
      and (has_schema_privilege('ori_analytics_collector', s.oid, 'USAGE')
        or has_schema_privilege('ori_analytics_collector', s.oid, 'CREATE'))
  ) and not has_schema_privilege('ori_analytics_collector', 'ori_analytics_ingest', 'CREATE');
$$;
revoke execute on function ori_analytics.collector_isolated() from public, anon, authenticated, service_role;

do $$ begin
  if not ori_analytics.collector_isolated() then
    raise exception 'Collector isolation prerequisite failed';
  end if;
end $$;

create table ori_analytics.collector_policy (
  singleton boolean primary key default true check (singleton),
  subject uuid not null,
  enabled boolean not null default false,
  ga4_scope text not null check (ga4_scope ~ '^[0-9]{1,32}$'),
  clarity_scope text not null check (clarity_scope ~ '^[A-Za-z0-9_-]{1,64}$'),
  cloudflare_scope text not null check (cloudflare_scope ~ '^[0-9a-f]{32}$'),
  public_hosts text[] not null default array['ori.com.br','www.ori.com.br'] check (cardinality(public_hosts) between 1 and 20),
  retention_days integer not null default 400 check (retention_days between 30 and 1095)
);
alter table ori_analytics.collector_policy enable row level security;

create function ori_analytics.collector_access_token(event jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare policy ori_analytics.collector_policy%rowtype;
begin
  select * into policy from ori_analytics.collector_policy where subject::text = event->>'user_id';
  if not found then return event; end if;
  if not policy.enabled or not ori_analytics.collector_isolated()
    or event->>'authentication_method' is distinct from 'password'
    or event#>>'{claims,sub}' is distinct from policy.subject::text
    or event#>>'{claims,role}' is distinct from 'authenticated'
    or jsonb_typeof(event#>'{claims,exp}') is distinct from 'number' then
    raise exception using errcode = '42501', message = 'Collector token denied';
  end if;
  event := jsonb_set(event, '{claims,role}', '"ori_analytics_collector"'::jsonb);
  return jsonb_set(event, '{claims,exp}', to_jsonb(least((event#>>'{claims,exp}')::bigint,
    floor(extract(epoch from statement_timestamp()))::bigint + 900)));
end;
$$;
revoke execute on function ori_analytics.collector_access_token(jsonb)
  from public, anon, authenticated, service_role, ori_analytics_collector;
grant usage on schema ori_analytics to supabase_auth_admin;
grant execute on function ori_analytics.collector_access_token(jsonb) to supabase_auth_admin;

create function ori_analytics.active_collector()
returns ori_analytics.collector_policy language plpgsql stable set search_path = '' as $$
declare policy ori_analytics.collector_policy%rowtype;
begin
  select * into policy from ori_analytics.collector_policy where subject = auth.uid() and enabled;
  if not found or not ori_analytics.collector_isolated() then
    raise exception using errcode = '42501', message = 'Collector access denied';
  end if;
  return policy;
end;
$$;
revoke execute on function ori_analytics.active_collector() from public, anon, authenticated, service_role;

create function ori_analytics.valid_report(source text, report text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(report = any(case source
    when 'ga4' then array['daily','monthly','countries','devices','channels','pages','catalog_events']
    when 'clarity' then array['overview','devices','pages']
    when 'cloudflare' then array['requests','hourly','hosts','paths','countries','status','cache','security']
  end), false);
$$;

create function ori_analytics.valid_payload(source text, result jsonb, hosts text[])
returns boolean language plpgsql stable set search_path = '' as $$
declare
  win jsonb := result->'window';
  state text := result->>'state';
  entry record;
begin
  if jsonb_typeof(result) is distinct from 'object'
    or not ori_analytics.valid_report(source, result->>'report')
    or not coalesce(state in ('ok','partial','no_data','failed','unavailable','not_configured'), false)
    or (result - array['report','state','window','error','coverage','rows']) <> '{}'::jsonb
    or (result ? 'error' and not coalesce(result->>'error' in (
      'timeout','network','rate_limit','provider_unavailable','request_rejected','access_denied',
      'invalid_response','incompatible_report','capability_unavailable','outside_retention','configuration',
      'budget_exhausted','oauth_signing','collector_failure'), false)) then return false; end if;
  if win is not null and win <> 'null'::jsonb then
    if jsonb_typeof(win) is distinct from 'object'
      or (win - array['from','to','kind','timeZone','startDate','endDate']) <> '{}'::jsonb
      or not coalesce(win->>'from' ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$', false)
      or not coalesce(win->>'to' ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$', false)
      or not coalesce(win->>'kind' in ('day','month','rolling_24h','rolling_48h','rolling_72h'), false)
      or (win ? 'startDate' and not coalesce(win->>'startDate' ~ '^\d{4}-\d{2}-\d{2}$', false))
      or (win ? 'endDate' and not coalesce(win->>'endDate' ~ '^\d{4}-\d{2}-\d{2}$', false))
      or not exists (select 1 from pg_timezone_names where name = win->>'timeZone')
      or (win->>'from')::timestamptz >= (win->>'to')::timestamptz
      or (win->>'to')::timestamptz - (win->>'from')::timestamptz > interval '32 days'
      or (win->>'to')::timestamptz > statement_timestamp() + interval '5 minutes' then return false; end if;
  end if;
  if state in ('failed','unavailable','not_configured') then
    return not (result ? 'rows' or result ? 'coverage');
  end if;
  if win is null or win = 'null'::jsonb or jsonb_typeof(result->'coverage') is distinct from 'object'
    or jsonb_typeof(result->'rows') is distinct from 'array'
    or jsonb_array_length(result->'rows') > 1000
    or (state = 'ok' and jsonb_array_length(result->'rows') = 0)
    or (state = 'no_data' and jsonb_array_length(result->'rows') <> 0) then return false; end if;
  for entry in select * from jsonb_each(result->'coverage') loop
    if not coalesce(case entry.key
      when 'provider' then entry.value #>> '{}' = source
      when 'timeZone' then entry.value #>> '{}' = win->>'timeZone'
      when 'dataset' then entry.value #>> '{}' in ('httpRequestsAdaptiveGroups','firewallEventsAdaptive')
      when 'sampling' then entry.value = '"adaptive"'::jsonb
      when 'windowBasis' then entry.value = '"request_start"'::jsonb
      when 'fieldContract' then entry.value = '"requires_project_validation"'::jsonb
      when 'missingSections' then jsonb_typeof(entry.value) = 'array' and
        entry.value <@ '["Traffic","ScrollDepth","DeadClickCount","RageClickCount","QuickbackClick","ScriptErrorCount"]'::jsonb
      else entry.key in ('sampled','thresholded','otherRow','schemaRestricted','reportedRows','receivedRows',
        'discardedRows','truncated','invalidMetric','tokensRemaining','invalidFields','mayOverlap',
        'retainedSeconds','maxDurationSeconds','cap','sampleIntervalMax','observedEventsOnly')
        and jsonb_typeof(entry.value) in ('number','boolean','null')
    end, false) then return false; end if;
  end loop;
  if exists (select 1 from jsonb_array_elements(result->'rows') as items(row)
    where jsonb_typeof(row) is distinct from 'object'
      or (row - array['dimensions','metrics']) <> '{}'::jsonb
      or jsonb_typeof(row->'dimensions') is distinct from 'object'
      or jsonb_typeof(row->'metrics') is distinct from 'object') then return false; end if;
  if exists (select 1 from jsonb_array_elements(result->'rows') as items(row)
    cross join lateral jsonb_each(row->'metrics') as metric(key, value)
    where jsonb_typeof(metric.value) <> 'number'
      or metric.key not in ('activeUsers','totalUsers','newUsers','sessions','engagedSessions','engagementRate',
        'screenPageViews','userEngagementDuration','eventCount','botSessions','averageScrollDepth','deadClicks',
        'rageClicks','quickbacks','scriptErrors','requests','returnedEvents')) then return false; end if;
  for entry in select dimension.* from jsonb_array_elements(result->'rows') as items(row)
    cross join lateral jsonb_each(row->'dimensions') as dimension(key, value) loop
    if not coalesce(case
      when entry.key in ('pagePath','URL','clientRequestPath') then entry.value #>> '{}' in (
        '/','/catalogo','/catalogo/pdf','/politica-de-privacidade','/login','/conta','/admin','/vendedor','/api/contact','/api/upload')
      when entry.key = 'clientRequestHTTPHost' then (entry.value #>> '{}') = any(hosts)
      when entry.key in ('countryId','clientCountryName') then entry.value #>> '{}' ~ '^[A-Z]{2}$'
      when entry.key = 'edgeResponseStatus' then entry.value #>> '{}' ~ '^[1-5][0-9]{2}$'
      when entry.key = 'datetimeHour' then entry.value #>> '{}' ~ '^\d{4}-\d{2}-\d{2}T\d{2}:00:00\.000Z$'
      when entry.key = 'eventName' then entry.value #>> '{}' in ('login','view_item','view_item_list','search',
        'catalog_filter_applied','family_viewed','selection_saved','pdf_requested','pdf_ready','pdf_print_requested',
        'contact_clicked','contact_submitted','lead_registered')
      when entry.key in ('Device','deviceCategory') then entry.value #>> '{}' in ('desktop','mobile','tablet','smart tv','other')
      when entry.key = 'sessionDefaultChannelGroup' then entry.value #>> '{}' in ('Direct','Organic Search',
        'Paid Search','Organic Social','Paid Social','Referral','Email','Display','Cross-network','Organic Shopping',
        'Paid Shopping','Organic Video','Paid Video','Paid Other','Audio','SMS','Mobile Push Notifications','Affiliates','Unassigned')
      when entry.key = 'cacheStatus' then entry.value #>> '{}' in ('hit','miss','expired','stale','bypass','revalidated',
        'updating','dynamic','none','unknown')
      when entry.key = 'action' then entry.value #>> '{}' in ('allow','block','challenge','jschallenge','managed_challenge',
        'log','skip','bypass','challenge_solved','managed_challenge_solved','other')
      else false end, false) then return false; end if;
  end loop;
  return true;
end;
$$;
revoke execute on function ori_analytics.valid_report(text,text), ori_analytics.valid_payload(text,jsonb,text[])
  from public, anon, authenticated, service_role;

create table ori_analytics.runs (
  id uuid primary key,
  source text not null check (source in ('ga4', 'clarity', 'cloudflare')),
  scope text not null check (scope ~ '^[A-Za-z0-9_-]{1,64}$'),
  slot timestamptz not null,
  started_at timestamptz not null default clock_timestamp(),
  lease_until timestamptz not null default clock_timestamp() + interval '20 minutes',
  finished_at timestamptz,
  status text not null default 'running'
    check (status in ('running', 'success', 'failed', 'partial', 'not_configured')),
  outcomes jsonb not null default '[]' check (jsonb_typeof(outcomes) = 'array'),
  unique (source, scope, slot)
);
create unique index analytics_single_active_run on ori_analytics.runs(source, scope) where status = 'running';
create index analytics_runs_recent on ori_analytics.runs(source, scope, finished_at desc)
  where finished_at is not null;
create index analytics_runs_retention on ori_analytics.runs(slot);

create table ori_analytics.clarity_calls (
  id bigint generated always as identity primary key,
  scope text not null,
  requested_at timestamptz not null default clock_timestamp()
);
create index analytics_clarity_call_budget on ori_analytics.clarity_calls(scope, requested_at);
create index analytics_clarity_call_retention on ori_analytics.clarity_calls(requested_at);

create table ori_analytics.snapshots (
  source text not null check (source in ('ga4', 'clarity', 'cloudflare')),
  scope text not null,
  report text not null check (report ~ '^[a-z][a-z_]{0,39}$'),
  window_from timestamptz not null,
  window_to timestamptz not null check (window_to > window_from),
  window_kind text not null check (window_kind in ('day', 'month', 'rolling_24h', 'rolling_48h', 'rolling_72h')),
  time_zone text not null,
  updated_at timestamptz not null,
  run_id uuid not null references ori_analytics.runs(id) on delete restrict,
  state text not null check (state in ('ok', 'partial', 'no_data')),
  coverage jsonb not null check (jsonb_typeof(coverage) = 'object'),
  rows jsonb not null check (jsonb_typeof(rows) = 'array'),
  quality smallint generated always as (
    case when state = 'ok' and jsonb_array_length(rows) > 0 then 2
      when jsonb_array_length(rows) > 0 then 1 else 0 end
  ) stored,
  primary key (source, scope, report, window_from, window_to, window_kind, time_zone)
);
create index analytics_snapshots_history on ori_analytics.snapshots(source, scope, report, window_to desc, window_from desc);
create index analytics_snapshots_retention on ori_analytics.snapshots(window_to);
create index analytics_snapshots_run on ori_analytics.snapshots(run_id);

alter table ori_analytics.runs enable row level security;
alter table ori_analytics.snapshots enable row level security;
alter table ori_analytics.clarity_calls enable row level security;
revoke all on all tables in schema ori_analytics from public, anon, authenticated, service_role, supabase_auth_admin;
revoke all on all sequences in schema ori_analytics from public, anon, authenticated, service_role, supabase_auth_admin;

create function ori_analytics_ingest.analytics_claim(p_id uuid, p_source text, p_scope text, p_slot timestamptz)
returns boolean language plpgsql security definer set search_path = '' as $$
declare policy ori_analytics.collector_policy := ori_analytics.active_collector();
begin
  if p_id is null or p_source is null or p_source not in ('ga4', 'clarity', 'cloudflare')
    or p_scope is distinct from (case p_source when 'ga4' then policy.ga4_scope
      when 'clarity' then policy.clarity_scope else policy.cloudflare_scope end)
    or p_slot is null or not isfinite(p_slot)
    or p_slot < statement_timestamp() - interval '1 day' or p_slot > statement_timestamp() + interval '5 minutes' then
    raise exception using errcode = '22023', message = 'Invalid analytics claim';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('ori-analytics:' || p_source || ':' || p_scope, 0));
  update ori_analytics.runs
    set status = 'failed', finished_at = clock_timestamp()
    where source = p_source and scope = p_scope and status = 'running' and lease_until <= clock_timestamp();
  if exists (select 1 from ori_analytics.runs where id = p_id and source = p_source and scope = p_scope
      and slot = p_slot and status = 'running') then return true; end if;
  insert into ori_analytics.runs(id, source, scope, slot) values (p_id, p_source, p_scope, p_slot)
    on conflict do nothing;
  return found;
end;
$$;

create function ori_analytics_ingest.analytics_reserve_clarity(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare project text := (ori_analytics.active_collector()).clarity_scope;
begin
  perform pg_advisory_xact_lock(hashtextextended('ori-analytics:clarity:' || project, 0));
  if not exists (select 1 from ori_analytics.runs where id = p_id and source = 'clarity' and scope = project and status = 'running'
    and lease_until > clock_timestamp()) then return false; end if;
  if (select count(*) from ori_analytics.clarity_calls where scope = project
    and requested_at > clock_timestamp() - interval '24 hours') >= 10 then return false; end if;
  insert into ori_analytics.clarity_calls(scope) values (project);
  return true;
end;
$$;

create function ori_analytics_ingest.analytics_finish(p_id uuid, p_status text, p_outcomes jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  run ori_analytics.runs%rowtype;
  completed timestamptz;
  policy ori_analytics.collector_policy := ori_analytics.active_collector();
begin
  select * into run from ori_analytics.runs where id = p_id;
  if not found then return false; end if;
  if run.scope is distinct from (case run.source when 'ga4' then policy.ga4_scope
    when 'clarity' then policy.clarity_scope else policy.cloudflare_scope end) then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended('ori-analytics:' || run.source || ':' || run.scope, 0));
  select * into run from ori_analytics.runs where id = p_id for update;
  if not found then return false; end if;
  if run.status <> 'running' then
    return run.status = p_status and run.outcomes <> '[]'::jsonb;
  end if;
  if run.lease_until <= clock_timestamp() then return false; end if;
  if p_status is null or p_status not in ('success', 'partial', 'failed', 'not_configured')
    or coalesce(jsonb_typeof(p_outcomes), '') <> 'array'
    or octet_length(p_outcomes::text) > 2000000
    or jsonb_array_length(p_outcomes) not between 1 and 40 then
    raise exception using errcode = '22023', message = 'Invalid analytics run';
  end if;
  if exists (select 1 from jsonb_array_elements(p_outcomes) as items(item)
    where not ori_analytics.valid_payload(run.source, item, policy.public_hosts)) then
    raise exception using errcode = '22023', message = 'Invalid analytics outcome';
  end if;
  completed := clock_timestamp();
  insert into ori_analytics.snapshots as prior (
    source, scope, report, window_from, window_to, window_kind, time_zone, updated_at, run_id, state, coverage, rows
  )
  select run.source, run.scope, item->>'report', (item->'window'->>'from')::timestamptz,
    (item->'window'->>'to')::timestamptz, item->'window'->>'kind', item->'window'->>'timeZone',
    completed, p_id, item->>'state', item->'coverage', item->'rows'
  from jsonb_array_elements(p_outcomes) as items(item)
  where item->>'state' in ('ok', 'partial', 'no_data')
  on conflict (source, scope, report, window_from, window_to, window_kind, time_zone)
  do update set updated_at = excluded.updated_at, run_id = excluded.run_id, state = excluded.state,
    coverage = excluded.coverage, rows = excluded.rows
  where excluded.quality >= prior.quality and excluded.updated_at >= prior.updated_at;

  update ori_analytics.runs set status = p_status, finished_at = completed,
    outcomes = (select jsonb_agg(item - 'rows') from jsonb_array_elements(p_outcomes) as items(item))
  where id = p_id;
  return true;
end;
$$;

create function ori_analytics_ingest.analytics_prune(p_days integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare cutoff timestamptz;
begin
  if p_days is distinct from (ori_analytics.active_collector()).retention_days then
    raise exception using errcode = '22023', message = 'Invalid analytics retention';
  end if;
  cutoff := clock_timestamp() - make_interval(days => p_days);
  delete from ori_analytics.snapshots where window_to < cutoff;
  delete from ori_analytics.runs as r where r.slot < cutoff
    and r.lease_until <= clock_timestamp()
    and not exists (select 1 from ori_analytics.snapshots as s where s.run_id = r.id);
  delete from ori_analytics.clarity_calls where requested_at < clock_timestamp() - interval '7 days';
  return true;
end;
$$;

create function public.analytics_read(
  p_source text, p_scope text, p_report text, p_from timestamptz, p_to timestamptz,
  p_limit integer default 15, p_offset integer default 0
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  latest jsonb;
  last_run jsonb;
  history jsonb;
  stale boolean;
begin
  if auth.uid() is null or not coalesce(public.is_admin(), false) then
    raise exception using errcode = '42501', message = 'Analytics access denied';
  end if;
  if p_source is null or p_source not in ('ga4', 'clarity', 'cloudflare')
    or p_scope is null or p_scope !~ '^[A-Za-z0-9_-]{1,64}$'
    or not ori_analytics.valid_report(p_source, p_report)
    or p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to)
    or p_to <= p_from or p_to - p_from > interval '1095 days'
    or p_limit is null or p_limit not between 1 and 30 or p_offset is null or p_offset not between 0 and 1095 then
    raise exception using errcode = '22023', message = 'Invalid analytics read';
  end if;

  select jsonb_build_object('slot', r.slot, 'finished_at', r.finished_at,
    'status', case when r.status = 'running' and r.lease_until <= statement_timestamp() then 'failed' else r.status end)
  into last_run from ori_analytics.runs as r where r.source = p_source and r.scope = p_scope
  order by r.slot desc limit 1;

  select entry || jsonb_build_object('collected_at', r.finished_at)
  into latest
  from ori_analytics.runs as r cross join lateral jsonb_array_elements(r.outcomes) as items(entry)
  where r.source = p_source and r.scope = p_scope and r.finished_at >= p_from
    and entry->>'report' = p_report
    and (entry->>'window' is null or ((entry->'window'->>'from')::timestamptz >= p_from
      and (entry->'window'->>'to')::timestamptz <= p_to))
  order by r.finished_at desc, r.slot desc, (entry->'window'->>'to')::timestamptz desc nulls last
  limit 1;

  select coalesce(jsonb_agg(to_jsonb(s) - 'quality' - 'run_id' order by s.window_to desc, s.window_from desc,
    s.window_kind, s.time_zone), '[]'::jsonb)
  into history from (
    select * from ori_analytics.snapshots as s
    where s.source = p_source and s.scope = p_scope and s.report = p_report
      and s.window_from >= p_from and s.window_to <= p_to
    order by s.window_to desc, s.window_from desc, s.window_kind, s.time_zone limit p_limit offset p_offset
  ) as s;

  stale := last_run is not null and p_to >= statement_timestamp() - interval '36 hours'
    and (last_run->>'slot')::timestamptz <= statement_timestamp() - interval '36 hours';
  return jsonb_build_object('source', p_source, 'scope', p_scope, 'report', p_report, 'snapshots', history,
    'latest_attempt', latest, 'last_run', last_run, 'late', stale);
end;
$$;

revoke execute on all functions in schema ori_analytics_ingest from public, anon, authenticated, service_role;
revoke execute on function public.analytics_read(text, text, text, timestamptz, timestamptz, integer, integer)
  from public, anon, authenticated, service_role, ori_analytics_collector;
grant execute on function ori_analytics_ingest.analytics_claim(uuid, text, text, timestamptz),
  ori_analytics_ingest.analytics_reserve_clarity(uuid), ori_analytics_ingest.analytics_finish(uuid, text, jsonb),
  ori_analytics_ingest.analytics_prune(integer) to ori_analytics_collector;

-- SEC-04 / ORI HUB will introduce the strategic reader separately. Until then
-- this function exists only as a sealed implementation detail: no application
-- role, including an active operational administrator, may execute it.

commit;
