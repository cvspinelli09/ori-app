-- DIG-04/E.02-B.05
-- Candidate migration: private classification foundation.
-- No new application read permissions.
-- Existing collection remains grandfathered.
-- Production activation requires separate authorization.

begin;

set local lock_timeout = '5s';

create table ori_analytics.report_classification (
    source text not null
        check (source in ('ga4', 'clarity', 'cloudflare')),
    report text not null
        check (report ~ '^[a-z][a-z_]{0,39}$'),
    classification text not null
        check (classification in ('S0', 'S1', 'S2', 'S3')),
    legacy_ingest boolean not null default false,
    catalog_read boolean not null default false,
    hub_read boolean not null default false,
    primary key (source, report),
    check (not catalog_read or classification = 'S1')
);

alter table ori_analytics.report_classification
    enable row level security;

revoke all on table ori_analytics.report_classification
    from public, anon, authenticated, service_role,
         ori_analytics_collector, supabase_auth_admin;

insert into ori_analytics.report_classification
    (source, report, classification, legacy_ingest)
values
    ('ga4', 'daily', 'S2', true),
    ('ga4', 'monthly', 'S2', true),
    ('ga4', 'countries', 'S2', true),
    ('ga4', 'devices', 'S2', true),
    ('ga4', 'channels', 'S2', true),
    ('ga4', 'pages', 'S2', true),
    ('ga4', 'catalog_events', 'S2', true),

    ('clarity', 'overview', 'S2', true),
    ('clarity', 'devices', 'S2', true),
    ('clarity', 'pages', 'S2', true),

    ('cloudflare', 'requests', 'S2', true),
    ('cloudflare', 'hourly', 'S2', true),
    ('cloudflare', 'hosts', 'S2', true),
    ('cloudflare', 'paths', 'S2', true),
    ('cloudflare', 'countries', 'S2', true),
    ('cloudflare', 'status', 'S2', true),
    ('cloudflare', 'cache', 'S2', true),
    ('cloudflare', 'security', 'S2', true);

-- Existing report identities remain unchanged.
-- Registering a classification alone cannot enable new ingestion.

create or replace function ori_analytics.valid_report(
    source text,
    report text
)
returns boolean
language sql
stable
set search_path = ''
as $$
    select exists (
        select 1
        from ori_analytics.report_classification as c
        where c.source = $1
          and c.report = $2
          and c.legacy_ingest = true
    );
$$;

revoke execute on function
    ori_analytics.valid_report(text, text)
    from public, anon, authenticated, service_role,
         ori_analytics_collector, supabase_auth_admin;

-- Preserve the existing sealed reader.
revoke execute on function public.analytics_read(
    text, text, text, timestamptz, timestamptz,
    integer, integer
)
from public, anon, authenticated, service_role,
     ori_analytics_collector;

do $$
declare
    who text;
begin
    if (
        select count(*)
        from ori_analytics.report_classification
    ) <> 18 then
        raise exception 'Invalid legacy report inventory';
    end if;

    if exists (
        select 1
        from ori_analytics.report_classification
        where catalog_read or hub_read
    ) then
        raise exception 'Unexpected consumer authorization';
    end if;

    foreach who in array array[
        'anon',
        'authenticated',
        'service_role',
        'ori_analytics_collector',
        'supabase_auth_admin'
    ] loop
        if has_table_privilege(
            who,
            'ori_analytics.report_classification',
            'SELECT'
        ) then
            raise exception 'Classification table exposed';
        end if;

        if has_function_privilege(
            who,
            'public.analytics_read(text,text,text,timestamptz,timestamptz,integer,integer)',
            'EXECUTE'
        ) then
            raise exception 'Analytics reader unexpectedly exposed';
        end if;
    end loop;
end;
$$;

commit;