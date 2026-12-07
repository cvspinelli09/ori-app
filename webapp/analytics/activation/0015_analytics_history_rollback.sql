-- DIG-03/B2.01 / GATE 3 non-destructive rollback candidate for canonical 0015.
-- Stop capability first; do not DROP analytics schemas, tables or accumulated data.
begin;
set local lock_timeout = '5s';

update ori_analytics.collector_policy set enabled=false where singleton=true;
revoke execute on function ori_analytics_ingest.analytics_claim(uuid,text,text,timestamptz),
  ori_analytics_ingest.analytics_reserve_clarity(uuid), ori_analytics_ingest.analytics_finish(uuid,text,jsonb),
  ori_analytics_ingest.analytics_prune(integer) from ori_analytics_collector;
revoke execute on function public.analytics_read(text,text,text,timestamptz,timestamptz,integer,integer)
  from public, anon, authenticated, service_role, ori_analytics_collector;
revoke usage on schema ori_analytics_ingest from ori_analytics_collector;
revoke ori_analytics_collector from authenticator;

-- Preserve ori_analytics history for investigation/recovery. Auth Hook removal,
-- token/session revocation and Worker disablement are control-plane actions and
-- require their own authorized procedures; do not try to alter them from SQL.
commit;
