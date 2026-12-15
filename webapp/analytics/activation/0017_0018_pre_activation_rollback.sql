-- DIG-04/E.02-C
-- Structural rollback restricted to PRE-ACTIVATION.
-- Never use this script after provisioning consumers
-- or admitting new report identities.
-- Preserve snapshots, runs, collector policy and quotas.

begin;

set local lock_timeout = '5s';

lock table
    ori_analytics.report_classification,
    ori_analytics.catalog_authorizations
in access exclusive mode;

do $$
begin
    if exists (
        select 1 from ori_analytics.catalog_authorizations
    ) then
        raise exception
            'Rollback denied: consumer authorizations exist';
    end if;

    if (
        select count(*)
        from ori_analytics.report_classification
    ) <> 18 then
        raise exception
            'Rollback denied: report inventory changed';
    end if;

    if exists (
        select 1
        from ori_analytics.report_classification
        where classification <> 'S2'
           or not legacy_ingest
           or catalog_read
           or hub_read
           or not (
               case source
                   when 'ga4' then report in (
                       'daily','monthly','countries',
                       'devices','channels','pages',
                       'catalog_events'
                   )
                   when 'clarity' then report in (
                       'overview','devices','pages'
                   )
                   when 'cloudflare' then report in (
                       'requests','hourly','hosts','paths',
                       'countries','status','cache','security'
                   )
                   else false
               end
           )
    ) then
        raise exception
            'Rollback denied: classification changed';
    end if;

    if exists (
        select 1
        from ori_analytics.snapshots as s
        where not ori_analytics.valid_report(
            s.source, s.report
        )
    ) then
        raise exception
            'Rollback denied: non-legacy snapshots exist';
    end if;

    if exists (
        select 1
        from ori_analytics.runs as r
        cross join lateral
            jsonb_array_elements(r.outcomes) as o(item)
        where not ori_analytics.valid_report(
            r.source, o.item->>'report'
        )
    ) then
        raise exception
            'Rollback denied: non-legacy outcomes exist';
    end if;
end;
$$;

revoke execute on function public.analytics_read(
    text,text,text,timestamptz,timestamptz,integer,integer
)
from public, anon, authenticated, service_role,
     ori_analytics_collector, supabase_auth_admin;

create or replace function public.analytics_read(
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

create or replace function ori_analytics.valid_report(source text, report text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(report = any(case source
    when 'ga4' then array['daily','monthly','countries','devices','channels','pages','catalog_events']
    when 'clarity' then array['overview','devices','pages']
    when 'cloudflare' then array['requests','hourly','hosts','paths','countries','status','cache','security']
  end), false);
$$;


drop function ori_analytics.catalog_can_read(
    text,text,text
);

drop table ori_analytics.catalog_authorizations;
drop table ori_analytics.report_classification;

revoke execute on function
    ori_analytics.valid_report(text,text)
from public, anon, authenticated, service_role,
     ori_analytics_collector, supabase_auth_admin;

revoke execute on function public.analytics_read(
    text,text,text,timestamptz,timestamptz,integer,integer
)
from public, anon, authenticated, service_role,
     ori_analytics_collector, supabase_auth_admin;

do $$
declare who text;
begin
    foreach who in array array[
        'anon','authenticated','service_role',
        'ori_analytics_collector','supabase_auth_admin'
    ] loop
        if has_function_privilege(
            who,
            'public.analytics_read(text,text,text,timestamptz,timestamptz,integer,integer)',
            'EXECUTE'
        ) then
            raise exception
                'Rollback denied: reader exposed';
        end if;
    end loop;

    if not ori_analytics.collector_isolated() then
        raise exception
            'Rollback denied: collector isolation regression';
    end if;
end;
$$;

commit;
