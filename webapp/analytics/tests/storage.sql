-- Execute only in a disposable, empty local PostgreSQL database as its owner.
\set ON_ERROR_STOP on
create role anon;
create role authenticated;
create role service_role;
create role authenticator noinherit;
create role supabase_auth_admin noinherit;
create schema auth;
revoke usage, create on schema public from public;
grant usage on schema public to anon, authenticated, service_role, supabase_auth_admin;
create function auth.uid() returns uuid language sql stable
  as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table public.profiles(id uuid primary key, role text not null, ativo boolean not null);
create table public.leads (id bigint primary key, nome text);
create schema financeiro_teste;
create table financeiro_teste.lancamentos (id bigint primary key, valor numeric);
grant select on public.leads to authenticated;
grant select on public.profiles to authenticated;
grant select on financeiro_teste.lancamentos to public;
create function public.operacao_fixture() returns boolean language sql as $$ select true $$;
create function public.is_admin() returns boolean language sql stable security definer set search_path = ''
  as $$ select exists(select 1 from public.profiles where id = auth.uid() and role = 'admin' and ativo = true) $$;
insert into public.profiles values
  ('10000000-0000-4000-8000-000000000001', 'admin', true),
  ('10000000-0000-4000-8000-000000000002', 'admin', false),
  ('10000000-0000-4000-8000-000000000003', 'cliente', true),
  ('10000000-0000-4000-8000-000000000004', 'vendedor', true);

\ir ../migrations/0014_analytics_history.sql

insert into ori_analytics.collector_policy(subject, enabled, ga4_scope, clarity_scope, cloudflare_scope)
values ('10000000-0000-4000-8000-000000000099', true, '123', 'test-project', repeat('a',32));

set role supabase_auth_admin;
do $$
declare
  uid text := '10000000-0000-4000-8000-000000000099';
  event jsonb := jsonb_build_object('user_id', uid, 'authentication_method', 'password',
    'claims', jsonb_build_object('sub', uid, 'role', 'authenticated', 'exp',
      floor(extract(epoch from now()))::bigint + 3600));
  issued jsonb;
begin
  issued := ori_analytics.collector_access_token(event);
  assert issued#>>'{claims,role}' = 'ori_analytics_collector';
  assert (issued#>>'{claims,exp}')::bigint <= floor(extract(epoch from now()))::bigint + 900;
  assert ori_analytics.collector_access_token(event || '{"user_id":"outra-conta"}'::jsonb)
    = (event || '{"user_id":"outra-conta"}'::jsonb);
  begin
    perform ori_analytics.collector_access_token(event || '{"authentication_method":"token_refresh"}'::jsonb);
    raise exception 'collector could refresh';
  exception when insufficient_privilege then null; end;
end;
$$;
reset role;

set role ori_analytics_collector;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000099', false);
do $$
declare
  base timestamptz := date_trunc('day', now());
  first_run uuid := '20000000-0000-4000-8000-000000000001';
  second_run uuid := '20000000-0000-4000-8000-000000000002';
  third_run uuid := '20000000-0000-4000-8000-000000000003';
  control uuid := '20000000-0000-4000-8000-000000000004';
  item jsonb := jsonb_build_object('report', 'daily', 'state', 'ok', 'coverage', '{}'::jsonb,
    'window', jsonb_build_object('from', to_char((base - interval '1 day') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'to', to_char(base at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'kind', 'day', 'timeZone', 'UTC'),
    'rows', '[{"dimensions":{},"metrics":{"activeUsers":0}}]'::jsonb);
begin
  assert ori_analytics_ingest.analytics_claim(first_run, 'ga4', '123', base);
  assert ori_analytics_ingest.analytics_claim(first_run, 'ga4', '123', base);
  assert not ori_analytics_ingest.analytics_claim(control, 'ga4', '123', base);
  assert not ori_analytics_ingest.analytics_claim(control, 'ga4', '123', base + interval '1 minute');
  begin
    perform ori_analytics_ingest.analytics_claim(control, 'ga4', '987', base);
    raise exception 'collector could write another property';
  exception when invalid_parameter_value then null; end;
  begin
    perform ori_analytics_ingest.analytics_finish(first_run, 'success', jsonb_build_array(
      item || '{"rows":[{"dimensions":{"URL":"https://fixture.invalid/?private=1"},"metrics":{"activeUsers":1}}]}'::jsonb));
    raise exception 'URL carrying unreviewed content was accepted';
  exception when invalid_parameter_value then null; end;
  assert ori_analytics_ingest.analytics_finish(first_run, 'success', jsonb_build_array(item));
  assert ori_analytics_ingest.analytics_finish(first_run, 'success', jsonb_build_array(item));
  assert not ori_analytics_ingest.analytics_claim(control, 'ga4', '123', base);
  assert ori_analytics_ingest.analytics_claim(second_run, 'ga4', '123', base + interval '1 minute');
  assert ori_analytics_ingest.analytics_finish(second_run, 'partial', jsonb_build_array(
    item || '{"state":"partial","rows":[{"dimensions":{},"metrics":{"activeUsers":99}}]}'::jsonb));
  assert ori_analytics_ingest.analytics_claim(third_run, 'ga4', '123', base + interval '2 minutes');
  assert ori_analytics_ingest.analytics_finish(third_run, 'failed', jsonb_build_array(
    (item - array['rows','coverage']) || '{"state":"failed","error":"provider_unavailable"}'::jsonb));

  assert ori_analytics_ingest.analytics_claim(control, 'clarity', 'test-project', base);
  for attempt_index in 1..10 loop assert ori_analytics_ingest.analytics_reserve_clarity(control); end loop;
  assert not ori_analytics_ingest.analytics_reserve_clarity(control);
  assert ori_analytics_ingest.analytics_prune(400);
  begin
    perform ori_analytics_ingest.analytics_prune(30);
    raise exception 'collector could shorten retention';
  exception when invalid_parameter_value then null; end;
  begin
    perform * from ori_analytics.snapshots;
    raise exception 'collector could read the base table';
  exception when insufficient_privilege then null; end;
  begin perform * from public.profiles; raise exception 'profile access';
  exception when insufficient_privilege then null; end;
  begin perform * from public.leads; raise exception 'operational access';
  exception when insufficient_privilege then null; end;
  begin perform public.operacao_fixture(); raise exception 'PUBLIC routine access';
  exception when insufficient_privilege then null; end;
  begin perform * from financeiro_teste.lancamentos; raise exception 'finance access';
  exception when insufficient_privilege then null; end;
end;
$$;
reset role;

update ori_analytics.runs set lease_until = clock_timestamp() - interval '1 second'
where source = 'clarity' and scope = 'test-project';

set role ori_analytics_collector;
do $$ begin
  assert not ori_analytics_ingest.analytics_finish('20000000-0000-4000-8000-000000000004', 'failed', '[{}]');
  assert ori_analytics_ingest.analytics_claim('20000000-0000-4000-8000-000000000005', 'clarity', 'test-project', now());
  assert not ori_analytics_ingest.analytics_reserve_clarity('20000000-0000-4000-8000-000000000005');
end $$;
reset role;

set role anon;
do $$ begin
  begin
    perform public.analytics_read('ga4','123','daily', now() - interval '2 days', now());
    raise exception 'anon could read analytics';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

set role authenticated;
do $$
declare result jsonb;
begin
  for person in 2..4 loop
    perform set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-00000000000' || person, true);
    begin
      perform public.analytics_read('ga4','123','daily', now() - interval '2 days', now());
      raise exception 'non-active-admin could read analytics';
    exception when insufficient_privilege then null; end;
  end loop;
  perform set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
  result := public.analytics_read('ga4','123','daily', now() - interval '2 days', now());
  assert jsonb_array_length(result->'snapshots') = 1;
  assert result #>> '{snapshots,0,rows,0,metrics,activeUsers}' = '0';
  assert result #>> '{latest_attempt,state}' = 'failed';
  begin
    perform ori_analytics_ingest.analytics_prune(30);
    raise exception 'admin could modify analytics';
  exception when insufficient_privilege then null; end;
  begin
    perform public.analytics_read('ga4','123','profiles',now() - interval '2 days',now());
    raise exception 'admin could parameterize the RPC with an operational report';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.analytics_read('ga4','123','daily',now() - interval '2 days','infinity');
    raise exception 'unbounded read accepted';
  exception when invalid_parameter_value then null; end;
end;
$$;
reset role;

grant usage on schema financeiro_teste to public;
set role ori_analytics_collector;
do $$ begin
  begin perform ori_analytics_ingest.analytics_prune(400); raise exception 'unsafe ACL drift was accepted';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
revoke usage on schema financeiro_teste from public;
update ori_analytics.collector_policy set enabled = false;
set role ori_analytics_collector;
do $$ begin
  begin perform ori_analytics_ingest.analytics_prune(400); raise exception 'disabled collector was accepted';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
