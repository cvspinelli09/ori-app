-- DIG-04/E.03-B
-- Candidate contracts only.
-- No new ingestion or reader grants.

begin;

set local lock_timeout = '5s';

create table ori_analytics.contract_registry (
    source text not null
        check (source in ('ga4','clarity','cloudflare')),
    report text not null
        check (report ~ '^[a-z][a-z_]{0,39}$'),
    classification text not null
        check (classification in ('S0','S1','S2','S3')),
    contract jsonb not null
        check (jsonb_typeof(contract) = 'object'),
    primary key(source,report),
    check ((contract->>'source') is not distinct from source),
    check ((contract->>'report') is not distinct from report),
    check (
        (contract->>'classification')
        is not distinct from classification
    )
);

alter table ori_analytics.contract_registry
    enable row level security;

revoke all on table ori_analytics.contract_registry
from public,anon,authenticated,service_role,
     ori_analytics_collector,supabase_auth_admin;

insert into ori_analytics.contract_registry(
    source,report,classification,contract
) values
('clarity','catalog_engagement','S1','{"classification":"S1","conditions":["Validate provider metric units","Validate normalized response shape","No additive inference across overlapping windows","Reject residual canonical URL collisions","Reuse provider response where equivalent","No additional quota reservation for derived reports"],"contractVersion":1,"dimensions":["Host","Path"],"ingestAuthorized":false,"legacy":false,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"activeTime":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"pending"},"totalTime":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"pending"}},"readAuthorized":false,"report":"catalog_engagement","scopeAttested":false,"scopeContract":"catalog_host_and_public_path","source":"clarity","temporalContract":"provider_rolling_window","validationMode":"candidate_shape_only"}'::jsonb),
('clarity','catalog_errors','S1','{"classification":"S1","conditions":["Validate provider metric units","Validate normalized response shape","No additive inference across overlapping windows","Reject residual canonical URL collisions","Reuse provider response where equivalent","No additional quota reservation for derived reports"],"contractVersion":1,"dimensions":["Host","Path"],"ingestAuthorized":false,"legacy":false,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"errorClicks":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"pending"},"scriptErrors":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"pending"}},"readAuthorized":false,"report":"catalog_errors","scopeAttested":false,"scopeContract":"catalog_host_and_public_path","source":"clarity","temporalContract":"provider_rolling_window","validationMode":"candidate_shape_only"}'::jsonb),
('clarity','catalog_experience','S1','{"classification":"S1","conditions":["Validate provider metric units","Validate normalized response shape","No additive inference across overlapping windows","Reject residual canonical URL collisions","Reuse provider response where equivalent","No additional quota reservation for derived reports"],"contractVersion":1,"dimensions":["Host","Path"],"ingestAuthorized":false,"legacy":false,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"averageScrollDepth":{"aggregation":"non_additive","integerRequired":false,"maximum":100,"minimum":0,"semanticStatus":"defined","unit":"percent"},"deadClicks":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"pending"},"quickbacks":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"pending"},"rageClicks":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"pending"},"scriptErrors":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"pending"},"sessions":{"aggregation":"non_additive","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"sessions"}},"readAuthorized":false,"report":"catalog_experience","scopeAttested":false,"scopeContract":"catalog_host_and_public_path","source":"clarity","temporalContract":"provider_rolling_window","validationMode":"candidate_shape_only"}'::jsonb),
('clarity','catalog_friction','S1','{"classification":"S1","conditions":["Validate provider metric units","Validate normalized response shape","No additive inference across overlapping windows","Reject residual canonical URL collisions","Reuse provider response where equivalent","No additional quota reservation for derived reports"],"contractVersion":1,"dimensions":["Host","Path"],"ingestAuthorized":false,"legacy":false,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"deadClicks":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"pending"},"excessiveScroll":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"pending"},"quickbacks":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"pending"},"rageClicks":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"pending"}},"readAuthorized":false,"report":"catalog_friction","scopeAttested":false,"scopeContract":"catalog_host_and_public_path","source":"clarity","temporalContract":"provider_rolling_window","validationMode":"candidate_shape_only"}'::jsonb),
('clarity','devices','S2','{"classification":"S2","conditions":[],"contractVersion":1,"dimensions":["Device"],"ingestAuthorized":false,"legacy":true,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"averageScrollDepth":{"aggregation":"non_additive","integerRequired":false,"maximum":100,"minimum":0,"semanticStatus":"defined","unit":"percent"},"botSessions":{"aggregation":"non_additive","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"sessions"},"deadClicks":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"pending"},"quickbacks":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"pending"},"rageClicks":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"pending"},"scriptErrors":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"pending"},"sessions":{"aggregation":"non_additive","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"sessions"}},"readAuthorized":false,"report":"devices","scopeAttested":false,"scopeContract":"legacy_project_scope","source":"clarity","temporalContract":"legacy_rolling_window","validationMode":"legacy_passthrough"}'::jsonb),
('clarity','overview','S2','{"classification":"S2","conditions":[],"contractVersion":1,"dimensions":[],"ingestAuthorized":false,"legacy":true,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"averageScrollDepth":{"aggregation":"non_additive","integerRequired":false,"maximum":100,"minimum":0,"semanticStatus":"defined","unit":"percent"},"botSessions":{"aggregation":"non_additive","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"sessions"},"deadClicks":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"pending"},"quickbacks":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"pending"},"rageClicks":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"pending"},"scriptErrors":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"pending"},"sessions":{"aggregation":"non_additive","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"sessions"}},"readAuthorized":false,"report":"overview","scopeAttested":false,"scopeContract":"legacy_project_scope","source":"clarity","temporalContract":"legacy_rolling_window","validationMode":"legacy_passthrough"}'::jsonb),
('clarity','pages','S2','{"classification":"S2","conditions":[],"contractVersion":1,"dimensions":["URL"],"ingestAuthorized":false,"legacy":true,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"averageScrollDepth":{"aggregation":"non_additive","integerRequired":false,"maximum":100,"minimum":0,"semanticStatus":"defined","unit":"percent"},"botSessions":{"aggregation":"non_additive","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"sessions"},"deadClicks":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"pending"},"quickbacks":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"pending"},"rageClicks":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"pending"},"scriptErrors":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"pending"},"sessions":{"aggregation":"non_additive","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"sessions"}},"readAuthorized":false,"report":"pages","scopeAttested":false,"scopeContract":"legacy_project_scope","source":"clarity","temporalContract":"legacy_rolling_window","validationMode":"legacy_passthrough"}'::jsonb),
('clarity','project_engagement','S2','{"classification":"S2","conditions":["Validate provider metric units","Validate normalized response shape","No additive inference across overlapping windows","Reject residual canonical URL collisions","Reuse provider response where equivalent","No additional quota reservation for derived reports"],"contractVersion":1,"dimensions":[],"ingestAuthorized":false,"legacy":false,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"activeTime":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"pending"},"sessions":{"aggregation":"non_additive","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"sessions"},"totalTime":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"pending"}},"readAuthorized":false,"report":"project_engagement","scopeAttested":false,"scopeContract":"mixed_project_scope","source":"clarity","temporalContract":"provider_rolling_window","validationMode":"candidate_shape_only"}'::jsonb),
('clarity','project_geography','S2','{"classification":"S2","conditions":["Validate provider metric units","Validate normalized response shape","No additive inference across overlapping windows","Reject residual canonical URL collisions","Reuse provider response where equivalent","No additional quota reservation for derived reports"],"contractVersion":1,"dimensions":["Country"],"ingestAuthorized":false,"legacy":false,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"sessions":{"aggregation":"non_additive","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"sessions"}},"readAuthorized":false,"report":"project_geography","scopeAttested":false,"scopeContract":"mixed_project_scope","source":"clarity","temporalContract":"provider_rolling_window","validationMode":"candidate_shape_only"}'::jsonb),
('clarity','project_technology','S2','{"classification":"S2","conditions":["Validate provider metric units","Validate normalized response shape","No additive inference across overlapping windows","Reject residual canonical URL collisions","Reuse provider response where equivalent","No additional quota reservation for derived reports"],"contractVersion":1,"dimensions":["Device"],"ingestAuthorized":false,"legacy":false,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"averageScrollDepth":{"aggregation":"non_additive","integerRequired":false,"maximum":100,"minimum":0,"semanticStatus":"defined","unit":"percent"},"sessions":{"aggregation":"non_additive","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"sessions"}},"readAuthorized":false,"report":"project_technology","scopeAttested":false,"scopeContract":"mixed_project_scope","source":"clarity","temporalContract":"provider_rolling_window","validationMode":"candidate_shape_only"}'::jsonb),
('cloudflare','cache','S2','{"classification":"S2","conditions":[],"contractVersion":1,"dimensions":["cacheStatus"],"ingestAuthorized":false,"legacy":true,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"requests":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"requests"}},"readAuthorized":false,"report":"cache","scopeAttested":false,"scopeContract":"legacy_zone_scope","source":"cloudflare","temporalContract":"legacy_utc_window","validationMode":"legacy_passthrough"}'::jsonb),
('cloudflare','catalog_edge_cache','S1','{"classification":"S1","conditions":["Validate actual GraphQL field mappings","Exact host filter at provider","Separate external and internal request sources","External requests do not imply human visits","Preserve adaptive sampling metadata","No percentile averaging"],"contractVersion":1,"dimensions":["cacheStatus"],"ingestAuthorized":false,"legacy":false,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"requests":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"requests"},"responseBytes":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"bytes"}},"readAuthorized":false,"report":"catalog_edge_cache","scopeAttested":false,"scopeContract":"catalog_host_external_request_source","source":"cloudflare","temporalContract":"utc_closed_day","validationMode":"candidate_shape_only"}'::jsonb),
('cloudflare','catalog_edge_hourly','S1','{"classification":"S1","conditions":["Validate actual GraphQL field mappings","Exact host filter at provider","Separate external and internal request sources","External requests do not imply human visits","Preserve adaptive sampling metadata","No percentile averaging"],"contractVersion":1,"dimensions":["datetimeHour"],"ingestAuthorized":false,"legacy":false,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"requests":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"requests"}},"readAuthorized":false,"report":"catalog_edge_hourly","scopeAttested":false,"scopeContract":"catalog_host_external_request_source","source":"cloudflare","temporalContract":"utc_closed_day","validationMode":"candidate_shape_only"}'::jsonb),
('cloudflare','catalog_edge_performance','S1','{"classification":"S1","conditions":["Validate actual GraphQL field mappings","Exact host filter at provider","Separate external and internal request sources","External requests do not imply human visits","Preserve adaptive sampling metadata","No percentile averaging"],"contractVersion":1,"dimensions":[],"ingestAuthorized":false,"legacy":false,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"originResponseDurationMsP50":{"aggregation":"non_additive","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"milliseconds"},"originResponseDurationMsP95":{"aggregation":"non_additive","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"milliseconds"}},"readAuthorized":false,"report":"catalog_edge_performance","scopeAttested":false,"scopeContract":"catalog_host_external_request_source","source":"cloudflare","temporalContract":"utc_closed_day","validationMode":"candidate_shape_only"}'::jsonb),
('cloudflare','catalog_edge_technology','S1','{"classification":"S1","conditions":["Validate actual GraphQL field mappings","Exact host filter at provider","Separate external and internal request sources","External requests do not imply human visits","Preserve adaptive sampling metadata","No percentile averaging"],"contractVersion":1,"dimensions":["clientDeviceType","clientRequestHTTPProtocol"],"ingestAuthorized":false,"legacy":false,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"requests":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"requests"}},"readAuthorized":false,"report":"catalog_edge_technology","scopeAttested":false,"scopeContract":"catalog_host_external_request_source","source":"cloudflare","temporalContract":"utc_closed_day","validationMode":"candidate_shape_only"}'::jsonb),
('cloudflare','catalog_edge_territory','S1','{"classification":"S1","conditions":["Validate actual GraphQL field mappings","Exact host filter at provider","Separate external and internal request sources","External requests do not imply human visits","Preserve adaptive sampling metadata","No percentile averaging"],"contractVersion":1,"dimensions":["clientCountryName"],"ingestAuthorized":false,"legacy":false,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"requests":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"requests"}},"readAuthorized":false,"report":"catalog_edge_territory","scopeAttested":false,"scopeContract":"catalog_host_external_request_source","source":"cloudflare","temporalContract":"utc_closed_day","validationMode":"candidate_shape_only"}'::jsonb),
('cloudflare','catalog_edge_volume','S1','{"classification":"S1","conditions":["Validate actual GraphQL field mappings","Exact host filter at provider","Separate external and internal request sources","External requests do not imply human visits","Preserve adaptive sampling metadata","No percentile averaging"],"contractVersion":1,"dimensions":[],"ingestAuthorized":false,"legacy":false,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"requests":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"requests"},"responseBytes":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"bytes"}},"readAuthorized":false,"report":"catalog_edge_volume","scopeAttested":false,"scopeContract":"catalog_host_external_request_source","source":"cloudflare","temporalContract":"utc_closed_day","validationMode":"candidate_shape_only"}'::jsonb),
('cloudflare','countries','S2','{"classification":"S2","conditions":[],"contractVersion":1,"dimensions":["clientCountryName"],"ingestAuthorized":false,"legacy":true,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"requests":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"requests"}},"readAuthorized":false,"report":"countries","scopeAttested":false,"scopeContract":"legacy_zone_scope","source":"cloudflare","temporalContract":"legacy_utc_window","validationMode":"legacy_passthrough"}'::jsonb),
('cloudflare','hosts','S2','{"classification":"S2","conditions":[],"contractVersion":1,"dimensions":["clientRequestHTTPHost"],"ingestAuthorized":false,"legacy":true,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"requests":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"requests"}},"readAuthorized":false,"report":"hosts","scopeAttested":false,"scopeContract":"legacy_zone_scope","source":"cloudflare","temporalContract":"legacy_utc_window","validationMode":"legacy_passthrough"}'::jsonb),
('cloudflare','hourly','S2','{"classification":"S2","conditions":[],"contractVersion":1,"dimensions":["datetimeHour"],"ingestAuthorized":false,"legacy":true,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"requests":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"requests"}},"readAuthorized":false,"report":"hourly","scopeAttested":false,"scopeContract":"legacy_zone_scope","source":"cloudflare","temporalContract":"legacy_utc_window","validationMode":"legacy_passthrough"}'::jsonb),
('cloudflare','paths','S2','{"classification":"S2","conditions":[],"contractVersion":1,"dimensions":["clientRequestPath"],"ingestAuthorized":false,"legacy":true,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"requests":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"requests"}},"readAuthorized":false,"report":"paths","scopeAttested":false,"scopeContract":"legacy_zone_scope","source":"cloudflare","temporalContract":"legacy_utc_window","validationMode":"legacy_passthrough"}'::jsonb),
('cloudflare','requests','S2','{"classification":"S2","conditions":[],"contractVersion":1,"dimensions":[],"ingestAuthorized":false,"legacy":true,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"requests":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"requests"}},"readAuthorized":false,"report":"requests","scopeAttested":false,"scopeContract":"legacy_zone_scope","source":"cloudflare","temporalContract":"legacy_utc_window","validationMode":"legacy_passthrough"}'::jsonb),
('cloudflare','security','S2','{"classification":"S2","conditions":[],"contractVersion":1,"dimensions":["action"],"ingestAuthorized":false,"legacy":true,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"returnedEvents":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"returned_events"}},"readAuthorized":false,"report":"security","scopeAttested":false,"scopeContract":"legacy_zone_scope","source":"cloudflare","temporalContract":"legacy_utc_window","validationMode":"legacy_passthrough"}'::jsonb),
('cloudflare','status','S2','{"classification":"S2","conditions":[],"contractVersion":1,"dimensions":["edgeResponseStatus"],"ingestAuthorized":false,"legacy":true,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"requests":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"requests"}},"readAuthorized":false,"report":"status","scopeAttested":false,"scopeContract":"legacy_zone_scope","source":"cloudflare","temporalContract":"legacy_utc_window","validationMode":"legacy_passthrough"}'::jsonb),
('ga4','catalog_acquisition','S1','{"classification":"S1","conditions":["Exact catalog host filter","Provider checkCompatibility","Privacy-safe dimensions","No historical scope reinterpretation"],"contractVersion":1,"dimensions":["sessionDefaultChannelGroup"],"ingestAuthorized":false,"legacy":false,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"engagedSessions":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"},"sessions":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"}},"readAuthorized":false,"report":"catalog_acquisition","scopeAttested":false,"scopeContract":"catalog_host_verified_at_provider","source":"ga4","temporalContract":"property_calendar_closed_day","validationMode":"candidate_shape_only"}'::jsonb),
('ga4','catalog_audience','S1','{"classification":"S1","conditions":["Exact catalog host filter","Provider checkCompatibility","Privacy-safe dimensions","No historical scope reinterpretation"],"contractVersion":1,"dimensions":[],"ingestAuthorized":false,"legacy":false,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"activeUsers":{"aggregation":"non_additive","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"users"},"engagedSessions":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"},"engagementRate":{"aggregation":"recompute_from_components","integerRequired":false,"maximum":1,"minimum":0,"semanticStatus":"defined","unit":"ratio"},"eventCount":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"},"newUsers":{"aggregation":"non_additive","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"users"},"screenPageViews":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"},"sessions":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"},"totalUsers":{"aggregation":"non_additive","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"users"},"userEngagementDuration":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"seconds"}},"readAuthorized":false,"report":"catalog_audience","scopeAttested":false,"scopeContract":"catalog_host_verified_at_provider","source":"ga4","temporalContract":"property_calendar_closed_day","validationMode":"candidate_shape_only"}'::jsonb),
('ga4','catalog_contacts','S1','{"classification":"S1","conditions":["Exact catalog host filter","Provider checkCompatibility","Privacy-safe dimensions","No historical scope reinterpretation"],"contractVersion":1,"dimensions":["eventName"],"ingestAuthorized":false,"legacy":false,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"eventCount":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"}},"readAuthorized":false,"report":"catalog_contacts","scopeAttested":false,"scopeContract":"catalog_host_verified_at_provider","source":"ga4","temporalContract":"property_calendar_closed_day","validationMode":"candidate_shape_only"}'::jsonb),
('ga4','catalog_engagement','S1','{"classification":"S1","conditions":["Exact catalog host filter","Provider checkCompatibility","Privacy-safe dimensions","No historical scope reinterpretation"],"contractVersion":1,"dimensions":[],"ingestAuthorized":false,"legacy":false,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"averageSessionDuration":{"aggregation":"recompute_from_components","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"seconds"},"bounceRate":{"aggregation":"recompute_from_components","integerRequired":false,"maximum":1,"minimum":0,"semanticStatus":"defined","unit":"ratio"},"eventsPerSession":{"aggregation":"recompute_from_components","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count_per_session"},"screenPageViewsPerSession":{"aggregation":"recompute_from_components","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count_per_session"},"userEngagementDuration":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"seconds"}},"readAuthorized":false,"report":"catalog_engagement","scopeAttested":false,"scopeContract":"catalog_host_verified_at_provider","source":"ga4","temporalContract":"property_calendar_closed_day","validationMode":"candidate_shape_only"}'::jsonb),
('ga4','catalog_events','S2','{"classification":"S2","conditions":[],"contractVersion":1,"dimensions":["eventName"],"ingestAuthorized":false,"legacy":true,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"eventCount":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"}},"readAuthorized":false,"report":"catalog_events","scopeAttested":false,"scopeContract":"legacy_property_scope","source":"ga4","temporalContract":"legacy_provider_calendar","validationMode":"legacy_passthrough"}'::jsonb),
('ga4','catalog_events_daily','S1','{"classification":"S1","conditions":["Exact catalog host filter","Provider checkCompatibility","Privacy-safe dimensions","No historical scope reinterpretation"],"contractVersion":1,"dimensions":["eventName"],"ingestAuthorized":false,"legacy":false,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"eventCount":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"}},"readAuthorized":false,"report":"catalog_events_daily","scopeAttested":false,"scopeContract":"catalog_host_verified_at_provider","source":"ga4","temporalContract":"property_calendar_closed_day","validationMode":"candidate_shape_only"}'::jsonb),
('ga4','catalog_filters','S1','{"classification":"S1","conditions":["Exact catalog host filter","Provider checkCompatibility","Privacy-safe dimensions","No historical scope reinterpretation","Custom metric metadata confirmation","Observed post-registration values","Event-specific filter and metric applicability"],"contractVersion":1,"dimensions":["eventName"],"ingestAuthorized":false,"legacy":false,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"customEvent:brand_count":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"count"},"customEvent:category_count":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"count"},"customEvent:line_count":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"count"},"customEvent:result_count":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"count"},"eventCount":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"}},"readAuthorized":false,"report":"catalog_filters","scopeAttested":false,"scopeContract":"catalog_host_verified_at_provider","source":"ga4","temporalContract":"property_calendar_closed_day","validationMode":"candidate_shape_only"}'::jsonb),
('ga4','catalog_hourly','S1','{"classification":"S1","conditions":["Exact catalog host filter","Provider checkCompatibility","Privacy-safe dimensions","No historical scope reinterpretation"],"contractVersion":1,"dimensions":["hour"],"ingestAuthorized":false,"legacy":false,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"eventCount":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"},"sessions":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"}},"readAuthorized":false,"report":"catalog_hourly","scopeAttested":false,"scopeContract":"catalog_host_verified_at_provider","source":"ga4","temporalContract":"property_calendar_closed_day","validationMode":"candidate_shape_only"}'::jsonb),
('ga4','catalog_pages','S1','{"classification":"S1","conditions":["Exact catalog host filter","Provider checkCompatibility","Privacy-safe dimensions","No historical scope reinterpretation"],"contractVersion":1,"dimensions":["pagePath"],"ingestAuthorized":false,"legacy":false,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"screenPageViews":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"}},"readAuthorized":false,"report":"catalog_pages","scopeAttested":false,"scopeContract":"catalog_host_verified_at_provider","source":"ga4","temporalContract":"property_calendar_closed_day","validationMode":"candidate_shape_only"}'::jsonb),
('ga4','catalog_pdf','S1','{"classification":"S1","conditions":["Exact catalog host filter","Provider checkCompatibility","Privacy-safe dimensions","No historical scope reinterpretation","Custom metric metadata confirmation","Observed post-registration values","Event-specific filter and metric applicability"],"contractVersion":1,"dimensions":["eventName"],"ingestAuthorized":false,"legacy":false,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"customEvent:family_count":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"count"},"customEvent:page_count":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"count"},"customEvent:product_count":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"count"},"eventCount":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"}},"readAuthorized":false,"report":"catalog_pdf","scopeAttested":false,"scopeContract":"catalog_host_verified_at_provider","source":"ga4","temporalContract":"property_calendar_closed_day","validationMode":"candidate_shape_only"}'::jsonb),
('ga4','catalog_product_daily','S1','{"classification":"S1","conditions":["Exact catalog host filter","Provider checkCompatibility","Privacy-safe dimensions","No historical scope reinterpretation","Validated product code","Pagination and row coverage","Enrichment after aggregation","Resolve cadence and overlapping report identity before activation"],"contractVersion":1,"dimensions":["itemId"],"ingestAuthorized":false,"legacy":false,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"itemsViewed":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"},"itemsViewedInList":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"}},"readAuthorized":false,"report":"catalog_product_daily","scopeAttested":false,"scopeContract":"catalog_host_verified_at_provider","source":"ga4","temporalContract":"property_calendar_closed_day","validationMode":"candidate_shape_only"}'::jsonb),
('ga4','catalog_product_territory','S1','{"classification":"S1","conditions":["Exact catalog host filter","Provider checkCompatibility","Privacy-safe dimensions","No historical scope reinterpretation","Validated product code","Pagination and row coverage","Enrichment after aggregation"],"contractVersion":1,"dimensions":["itemId","countryId"],"ingestAuthorized":false,"legacy":false,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"itemsViewed":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"},"itemsViewedInList":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"}},"readAuthorized":false,"report":"catalog_product_territory","scopeAttested":false,"scopeContract":"catalog_host_verified_at_provider","source":"ga4","temporalContract":"property_calendar_closed_day","validationMode":"candidate_shape_only"}'::jsonb),
('ga4','catalog_products','S1','{"classification":"S1","conditions":["Exact catalog host filter","Provider checkCompatibility","Privacy-safe dimensions","No historical scope reinterpretation","Validated product code","Pagination and row coverage","Enrichment after aggregation","Resolve cadence and overlapping report identity before activation"],"contractVersion":1,"dimensions":["itemId"],"ingestAuthorized":false,"legacy":false,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"itemsViewed":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"},"itemsViewedInList":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"}},"readAuthorized":false,"report":"catalog_products","scopeAttested":false,"scopeContract":"catalog_host_verified_at_provider","source":"ga4","temporalContract":"property_calendar_closed_day","validationMode":"candidate_shape_only"}'::jsonb),
('ga4','catalog_search','S1','{"classification":"S1","conditions":["Exact catalog host filter","Provider checkCompatibility","Privacy-safe dimensions","No historical scope reinterpretation","Custom metric metadata confirmation","Observed post-registration values","Event-specific filter and metric applicability"],"contractVersion":1,"dimensions":["eventName"],"ingestAuthorized":false,"legacy":false,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"customEvent:field_count":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"count"},"customEvent:result_count":{"aggregation":"pending_provider_semantics","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"pending_validation","unit":"count"},"eventCount":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"}},"readAuthorized":false,"report":"catalog_search","scopeAttested":false,"scopeContract":"catalog_host_verified_at_provider","source":"ga4","temporalContract":"property_calendar_closed_day","validationMode":"candidate_shape_only"}'::jsonb),
('ga4','catalog_technology','S1','{"classification":"S1","conditions":["Exact catalog host filter","Provider checkCompatibility","Privacy-safe dimensions","No historical scope reinterpretation"],"contractVersion":1,"dimensions":["deviceCategory","browser","operatingSystem"],"ingestAuthorized":false,"legacy":false,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"activeUsers":{"aggregation":"non_additive","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"users"},"sessions":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"}},"readAuthorized":false,"report":"catalog_technology","scopeAttested":false,"scopeContract":"catalog_host_verified_at_provider","source":"ga4","temporalContract":"property_calendar_closed_day","validationMode":"candidate_shape_only"}'::jsonb),
('ga4','catalog_territory','S1','{"classification":"S1","conditions":["Exact catalog host filter","Provider checkCompatibility","Privacy-safe dimensions","No historical scope reinterpretation","Review geographic granularity and small-cell privacy"],"contractVersion":1,"dimensions":["countryId","region","city"],"ingestAuthorized":false,"legacy":false,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"activeUsers":{"aggregation":"non_additive","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"users"},"sessions":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"}},"readAuthorized":false,"report":"catalog_territory","scopeAttested":false,"scopeContract":"catalog_host_verified_at_provider","source":"ga4","temporalContract":"property_calendar_closed_day","validationMode":"candidate_shape_only"}'::jsonb),
('ga4','channels','S2','{"classification":"S2","conditions":[],"contractVersion":1,"dimensions":["sessionDefaultChannelGroup"],"ingestAuthorized":false,"legacy":true,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"engagedSessions":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"},"sessions":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"}},"readAuthorized":false,"report":"channels","scopeAttested":false,"scopeContract":"legacy_property_scope","source":"ga4","temporalContract":"legacy_provider_calendar","validationMode":"legacy_passthrough"}'::jsonb),
('ga4','countries','S2','{"classification":"S2","conditions":[],"contractVersion":1,"dimensions":["countryId"],"ingestAuthorized":false,"legacy":true,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"activeUsers":{"aggregation":"non_additive","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"users"},"sessions":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"}},"readAuthorized":false,"report":"countries","scopeAttested":false,"scopeContract":"legacy_property_scope","source":"ga4","temporalContract":"legacy_provider_calendar","validationMode":"legacy_passthrough"}'::jsonb),
('ga4','daily','S2','{"classification":"S2","conditions":[],"contractVersion":1,"dimensions":[],"ingestAuthorized":false,"legacy":true,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"activeUsers":{"aggregation":"non_additive","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"users"},"engagedSessions":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"},"engagementRate":{"aggregation":"recompute_from_components","integerRequired":false,"maximum":1,"minimum":0,"semanticStatus":"defined","unit":"ratio"},"newUsers":{"aggregation":"non_additive","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"users"},"screenPageViews":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"},"sessions":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"},"totalUsers":{"aggregation":"non_additive","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"users"},"userEngagementDuration":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"seconds"}},"readAuthorized":false,"report":"daily","scopeAttested":false,"scopeContract":"legacy_property_scope","source":"ga4","temporalContract":"legacy_provider_calendar","validationMode":"legacy_passthrough"}'::jsonb),
('ga4','devices','S2','{"classification":"S2","conditions":[],"contractVersion":1,"dimensions":["deviceCategory"],"ingestAuthorized":false,"legacy":true,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"activeUsers":{"aggregation":"non_additive","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"users"},"sessions":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"}},"readAuthorized":false,"report":"devices","scopeAttested":false,"scopeContract":"legacy_property_scope","source":"ga4","temporalContract":"legacy_provider_calendar","validationMode":"legacy_passthrough"}'::jsonb),
('ga4','monthly','S2','{"classification":"S2","conditions":[],"contractVersion":1,"dimensions":[],"ingestAuthorized":false,"legacy":true,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"activeUsers":{"aggregation":"non_additive","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"users"},"engagedSessions":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"},"engagementRate":{"aggregation":"recompute_from_components","integerRequired":false,"maximum":1,"minimum":0,"semanticStatus":"defined","unit":"ratio"},"newUsers":{"aggregation":"non_additive","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"users"},"screenPageViews":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"},"sessions":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"},"totalUsers":{"aggregation":"non_additive","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"users"},"userEngagementDuration":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"seconds"}},"readAuthorized":false,"report":"monthly","scopeAttested":false,"scopeContract":"legacy_property_scope","source":"ga4","temporalContract":"legacy_provider_calendar","validationMode":"legacy_passthrough"}'::jsonb),
('ga4','pages','S2','{"classification":"S2","conditions":[],"contractVersion":1,"dimensions":["pagePath"],"ingestAuthorized":false,"legacy":true,"maxDimensionLength":128,"maxPayloadBytes":2000000,"maxRows":1000,"metrics":{"screenPageViews":{"aggregation":"conditional_sum","integerRequired":false,"maximum":1000000000000000,"minimum":0,"semanticStatus":"defined","unit":"count"}},"readAuthorized":false,"report":"pages","scopeAttested":false,"scopeContract":"legacy_property_scope","source":"ga4","temporalContract":"legacy_provider_calendar","validationMode":"legacy_passthrough"}'::jsonb);

create function ori_analytics.candidate_rows_valid(
    p_source text,
    p_report text,
    p_rows jsonb
)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
declare
    spec jsonb;
    item jsonb;
    dims jsonb;
    mets jsonb;
    field text;
    definition jsonb;
    n numeric;
begin
    select contract into spec
    from ori_analytics.contract_registry
    where source=p_source and report=p_report;

    if spec is null
       or spec->>'validationMode' <> 'candidate_shape_only'
       or p_rows is null
       or jsonb_typeof(p_rows) <> 'array'
    then
        return false;
    end if;

    if jsonb_array_length(p_rows) > 1000
       or octet_length(p_rows::text) > 2000000
    then
        return false;
    end if;

    for item in
        select x from jsonb_array_elements(p_rows) as t(x)
    loop
        if jsonb_typeof(item) <> 'object' then
            return false;
        end if;

        if not (item ?& array['dimensions','metrics'])
           or (
               select count(*) from jsonb_object_keys(item)
           ) <> 2
        then
            return false;
        end if;

        dims := item->'dimensions';
        mets := item->'metrics';

        if jsonb_typeof(dims) <> 'object'
           or jsonb_typeof(mets) <> 'object'
        then
            return false;
        end if;

        if (
            select count(*) from jsonb_object_keys(dims)
        ) <> jsonb_array_length(spec->'dimensions')
        then
            return false;
        end if;

        if (
            select count(*) from jsonb_object_keys(mets)
        ) <> (
            select count(*)
            from jsonb_object_keys(spec->'metrics')
        )
        then
            return false;
        end if;

        for field in
            select x
            from jsonb_array_elements_text(
                spec->'dimensions'
            ) as t(x)
        loop
            if not (dims ? field)
               or jsonb_typeof(dims->field) <> 'string'
               or length(dims->>field) not between 1 and 128
            then
                return false;
            end if;
        end loop;

        for field, definition in
            select key,val
            from jsonb_each(
                spec->'metrics'
            ) as t(key,val)
        loop
            if not (mets ? field)
               or jsonb_typeof(mets->field) <> 'number'
            then
                return false;
            end if;

            n := (mets->>field)::numeric;

            if n < (definition->>'minimum')::numeric
               or n > (definition->>'maximum')::numeric
            then
                return false;
            end if;

            if (definition->>'integerRequired')::boolean
               and n <> trunc(n)
            then
                return false;
            end if;
        end loop;
    end loop;

    return true;
end;
$$;

revoke execute on function
    ori_analytics.candidate_rows_valid(text,text,jsonb)
from public,anon,authenticated,service_role,
     ori_analytics_collector,supabase_auth_admin;

do $$
declare who text;
begin
    if (
        select count(*)
        from ori_analytics.contract_registry
    ) <> 46 then
        raise exception 'Unexpected contract inventory';
    end if;

    if (
        select count(*)
        from ori_analytics.report_classification
    ) <> 18 then
        raise exception 'Operational inventory changed';
    end if;

    if exists (
        select 1
        from ori_analytics.contract_registry
        where contract->'ingestAuthorized'
              is distinct from 'false'::jsonb
           or contract->'readAuthorized'
              is distinct from 'false'::jsonb
           or contract->'scopeAttested'
              is distinct from 'false'::jsonb
    ) then
        raise exception 'Unexpected activation';
    end if;

    foreach who in array array[
        'anon','authenticated','service_role',
        'ori_analytics_collector','supabase_auth_admin'
    ] loop
        if has_table_privilege(
            who,
            'ori_analytics.contract_registry',
            'SELECT,INSERT,UPDATE,DELETE'
        ) then
            raise exception 'Contract registry exposed';
        end if;

        if has_function_privilege(
            who,
            'ori_analytics.candidate_rows_valid(text,text,jsonb)',
            'EXECUTE'
        ) then
            raise exception 'Validator exposed';
        end if;

        if has_function_privilege(
            who,
            'public.analytics_read(text,text,text,timestamptz,timestamptz,integer,integer)',
            'EXECUTE'
        ) then
            raise exception 'Reader exposed';
        end if;
    end loop;

    if not ori_analytics.collector_isolated() then
        raise exception 'Collector isolation regression';
    end if;
end;
$$;

commit;
