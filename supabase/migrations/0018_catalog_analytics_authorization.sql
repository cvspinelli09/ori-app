-- DIG-04/E.02-B.07
-- Catalog analytics authorization.
-- No HUB implementation or application grants.
-- No production activation authorized.

begin;

set local lock_timeout = '5s';

create table ori_analytics.catalog_authorizations (
    subject uuid not null,
    source text not null,
    report text not null,
    scope text not null
        check (scope ~ '^[A-Za-z0-9_-]{1,64}$'),
    enabled boolean not null default false,
    created_at timestamptz not null default clock_timestamp(),
    revoked_at timestamptz,
    primary key (subject, source, report, scope),
    foreign key (source, report)
        references ori_analytics.report_classification
            (source, report)
        on delete restrict,
    check (not enabled or revoked_at is null)
);

alter table ori_analytics.catalog_authorizations
    enable row level security;

revoke all on table ori_analytics.catalog_authorizations
    from public, anon, authenticated, service_role,
         ori_analytics_collector, supabase_auth_admin;

-- No consumer identities are provisioned by this migration.

create function ori_analytics.catalog_can_read(
    p_source text,
    p_report text,
    p_scope text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select
        auth.uid() is not null
        and coalesce(public.is_admin(), false)
        and exists (
            select 1
            from ori_analytics.catalog_authorizations as a
            join ori_analytics.report_classification as c
                on c.source = a.source
               and c.report = a.report
            where a.subject = auth.uid()
              and a.source = p_source
              and a.report = p_report
              and a.scope = p_scope
              and a.enabled = true
              and a.revoked_at is null
              and c.classification = 'S1'
              and c.catalog_read = true
        );
$$;

revoke execute on function
    ori_analytics.catalog_can_read(text, text, text)
    from public, anon, authenticated, service_role,
         ori_analytics_collector, supabase_auth_admin;

-- Replace the sealed reader with a catalog-only contract.
-- The authorization gate precedes argument and data inspection.
-- Forbidden and unknown reports return the same access error.
-- Never expose shared provider-run status or outcomes.

create or replace function public.analytics_read(
    p_source text,
    p_scope text,
    p_report text,
    p_from timestamptz,
    p_to timestamptz,
    p_limit integer default 15,
    p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    latest jsonb;
    history jsonb;
    stale boolean;
begin
    if not coalesce(
        ori_analytics.catalog_can_read(
            p_source, p_report, p_scope
        ), false
    ) then
        raise exception using
            errcode = '42501',
            message = 'Analytics access denied';
    end if;

    if p_source is null
        or p_source not in ('ga4', 'clarity', 'cloudflare')
        or p_scope is null
        or p_scope !~ '^[A-Za-z0-9_-]{1,64}$'
        or p_from is null
        or p_to is null
        or not isfinite(p_from)
        or not isfinite(p_to)
        or p_to <= p_from
        or p_to - p_from > interval '1095 days'
        or p_limit is null
        or p_limit not between 1 and 30
        or p_offset is null
        or p_offset not between 0 and 1095
    then
        raise exception using
            errcode = '22023',
            message = 'Invalid analytics read';
    end if;

    -- A shared run may contain confidential reports.
    -- Return only the authorized report's own outcome.
    -- Explicit projection avoids returning additional metadata.

    select jsonb_build_object(
        'report', p_report,
        'state', entry->>'state',
        'window', entry->'window',
        'error', entry->'error',
        'coverage', entry->'coverage',
        'collected_at', r.finished_at
    )
    into latest
    from ori_analytics.runs as r
    cross join lateral jsonb_array_elements(
        r.outcomes
    ) as items(entry)
    where r.source = p_source
      and r.scope = p_scope
      and r.finished_at >= p_from
      and entry->>'report' = p_report
      and (
          entry->>'window' is null
          or (
              (entry->'window'->>'from')::timestamptz >= p_from
              and
              (entry->'window'->>'to')::timestamptz <= p_to
          )
      )
    order by r.finished_at desc,
             r.slot desc,
             (entry->'window'->>'to')::timestamptz desc nulls last
    limit 1;

    select coalesce(
        jsonb_agg(
            jsonb_build_object(
                'source', s.source,
                'scope', s.scope,
                'report', s.report,
                'window_from', s.window_from,
                'window_to', s.window_to,
                'window_kind', s.window_kind,
                'time_zone', s.time_zone,
                'updated_at', s.updated_at,
                'state', s.state,
                'coverage', s.coverage,
                'rows', s.rows
            )
            order by s.window_to desc,
                     s.window_from desc,
                     s.window_kind,
                     s.time_zone
        ),
        '[]'::jsonb
    )
    into history
    from (
        select *
        from ori_analytics.snapshots as snapshot
        where snapshot.source = p_source
          and snapshot.scope = p_scope
          and snapshot.report = p_report
          and snapshot.window_from >= p_from
          and snapshot.window_to <= p_to
        order by snapshot.window_to desc,
                 snapshot.window_from desc,
                 snapshot.window_kind,
                 snapshot.time_zone
        limit p_limit offset p_offset
    ) as s;

    -- Freshness must depend on the authorized report,
    -- not on the status of a mixed provider run.
    stale := coalesce(
        latest is not null
        and p_to >= statement_timestamp() - interval '36 hours'
        and (latest->>'collected_at')::timestamptz
            <= statement_timestamp() - interval '36 hours',
        false
    );

    return jsonb_build_object(
        'source', p_source,
        'scope', p_scope,
        'report', p_report,
        'snapshots', history,
        'latest_attempt', latest,
        'last_run', null,
        'late', stale
    );
end;
$$;

-- Keep the application reader sealed until final homologation.

revoke execute on function public.analytics_read(
    text, text, text, timestamptz, timestamptz,
    integer, integer
)
from public, anon, authenticated, service_role,
     ori_analytics_collector, supabase_auth_admin;

do $$
declare
    who text;
begin
    if exists (
        select 1
        from ori_analytics.catalog_authorizations
    ) then
        raise exception 'Unexpected consumer provisioning';
    end if;

    foreach who in array array[
        'anon',
        'authenticated',
        'service_role',
        'ori_analytics_collector',
        'supabase_auth_admin'
    ] loop

        if has_function_privilege(
            who,
            'public.analytics_read(text,text,text,timestamptz,timestamptz,integer,integer)',
            'EXECUTE'
        ) then
            raise exception 'Reader unexpectedly exposed';
        end if;

        if has_function_privilege(
            who,
            'ori_analytics.catalog_can_read(text,text,text)',
            'EXECUTE'
        ) then
            raise exception 'Authorization predicate exposed';
        end if;

        if has_table_privilege(
            who,
            'ori_analytics.catalog_authorizations',
            'SELECT'
        ) or has_table_privilege(
            who,
            'ori_analytics.catalog_authorizations',
            'INSERT'
        ) or has_table_privilege(
            who,
            'ori_analytics.catalog_authorizations',
            'UPDATE'
        ) or has_table_privilege(
            who,
            'ori_analytics.catalog_authorizations',
            'DELETE'
        ) then
            raise exception 'Authorization table exposed';
        end if;

    end loop;

    if not ori_analytics.collector_isolated() then
        raise exception 'Collector isolation regression';
    end if;
end;
$$;

commit;
