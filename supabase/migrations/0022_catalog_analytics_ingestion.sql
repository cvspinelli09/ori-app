BEGIN;

-- Dedicated closed-window catalog ingestion. Does not alter legacy storage,
-- frontend read RPCs, or the offline candidate registry.
CREATE FUNCTION ori_analytics_ingest.analytics_catalog_finish(
    p_period_days integer, p_window_to date, p_reports jsonb
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_policy ori_analytics.collector_policy := ori_analytics.active_collector();
    v_today date := (clock_timestamp() AT TIME ZONE 'America/Sao_Paulo')::date;
    v_now timestamptz := clock_timestamp();
    v_from date;
    v_to date;
    v_item jsonb;
    v_report text;
    v_dims text[];
    v_metrics text[];
    v_filter jsonb;
    v_cov jsonb;
    v_rows jsonb;
    v_row jsonb;
    v_name text;
    v_value text;
    v_number numeric;
    v_count integer;
    v_state text;
    v_seen text[] := ARRAY[]::text[];
    v_identity text;
BEGIN
    IF auth.uid() IS NULL OR auth.jwt()->>'role' IS DISTINCT FROM 'ori_analytics_collector'
       OR v_policy.ga4_scope IS DISTINCT FROM '567368701'
       OR NOT COALESCE(v_policy.public_hosts @> ARRAY['ori.com.br','catalogo.ori.com.br']::text[],false)
    THEN
        RAISE EXCEPTION 'Catalog collector access denied' USING ERRCODE='42501';
    END IF;

    IF p_period_days IS NULL OR p_period_days NOT IN (7,15,30,90,180,365)
       OR p_window_to IS NULL OR NOT isfinite(p_window_to)
       OR p_window_to NOT BETWEEN v_today - 2 AND v_today - 1
       OR jsonb_typeof(p_reports) IS DISTINCT FROM 'array'
       OR octet_length(p_reports::text) > 4194304
    THEN RAISE EXCEPTION 'Invalid catalog pair' USING ERRCODE='22023'; END IF;

    IF jsonb_array_length(p_reports) <> 26 THEN
        RAISE EXCEPTION 'Incomplete catalog pair' USING ERRCODE='22023';
    END IF;
    -- Serialize repeated invocations; each complete pair is one transaction.
    PERFORM pg_advisory_xact_lock(hashtextextended(
        'ori-catalog:' || p_period_days::text || ':' || p_window_to::text,0));

    FOR v_item IN SELECT value FROM jsonb_array_elements(p_reports) LOOP
      IF jsonb_typeof(v_item) IS DISTINCT FROM 'object'
         OR (v_item - ARRAY['report','windowFrom','windowTo','state','complete','scopeFilter','coverage','rows']) <> '{}'::jsonb
         OR v_item->'complete' IS DISTINCT FROM 'true'::jsonb
         OR COALESCE(v_item->>'windowFrom','') !~ '^\d{4}-\d{2}-\d{2}$'
         OR COALESCE(v_item->>'windowTo','') !~ '^\d{4}-\d{2}-\d{2}$'
      THEN RAISE EXCEPTION 'Invalid catalog report' USING ERRCODE='22023'; END IF;
      v_report := v_item->>'report';
      v_from := (v_item->>'windowFrom')::date;
      v_to := (v_item->>'windowTo')::date;
      IF v_to NOT IN (p_window_to, p_window_to - p_period_days)
         OR v_from IS DISTINCT FROM v_to - p_period_days + 1
      THEN RAISE EXCEPTION 'Invalid catalog window' USING ERRCODE='22023'; END IF;
      CASE v_report
    WHEN 'catalog_audience' THEN
      v_dims := ARRAY[]::text[];
      v_metrics := ARRAY['totalUsers','activeUsers','newUsers','sessions','engagedSessions','engagementRate','screenPageViews','userEngagementDuration']::text[];
      v_filter := '{"orGroup":{"expressions":[{"andGroup":{"expressions":[{"filter":{"fieldName":"hostName","stringFilter":{"matchType":"EXACT","value":"catalogo.ori.com.br","caseSensitive":true}}},{"filter":{"fieldName":"pagePath","inListFilter":{"values":["/","/catalogo","/catalogo/pdf"],"caseSensitive":true}}}]}},{"andGroup":{"expressions":[{"filter":{"fieldName":"hostName","stringFilter":{"matchType":"EXACT","value":"ori.com.br","caseSensitive":true}}},{"filter":{"fieldName":"pagePath","inListFilter":{"values":["/catalogo","/catalogo/pdf"],"caseSensitive":true}}}]}}]}}'::jsonb;
    WHEN 'catalog_daily' THEN
      v_dims := ARRAY['date']::text[];
      v_metrics := ARRAY['totalUsers','activeUsers','newUsers','sessions','engagedSessions','engagementRate','screenPageViews','userEngagementDuration']::text[];
      v_filter := '{"orGroup":{"expressions":[{"andGroup":{"expressions":[{"filter":{"fieldName":"hostName","stringFilter":{"matchType":"EXACT","value":"catalogo.ori.com.br","caseSensitive":true}}},{"filter":{"fieldName":"pagePath","inListFilter":{"values":["/","/catalogo","/catalogo/pdf"],"caseSensitive":true}}}]}},{"andGroup":{"expressions":[{"filter":{"fieldName":"hostName","stringFilter":{"matchType":"EXACT","value":"ori.com.br","caseSensitive":true}}},{"filter":{"fieldName":"pagePath","inListFilter":{"values":["/catalogo","/catalogo/pdf"],"caseSensitive":true}}}]}}]}}'::jsonb;
    WHEN 'catalog_regions' THEN
      v_dims := ARRAY['region']::text[];
      v_metrics := ARRAY['activeUsers','sessions']::text[];
      v_filter := '{"andGroup":{"expressions":[{"orGroup":{"expressions":[{"andGroup":{"expressions":[{"filter":{"fieldName":"hostName","stringFilter":{"matchType":"EXACT","value":"catalogo.ori.com.br","caseSensitive":true}}},{"filter":{"fieldName":"pagePath","inListFilter":{"values":["/","/catalogo","/catalogo/pdf"],"caseSensitive":true}}}]}},{"andGroup":{"expressions":[{"filter":{"fieldName":"hostName","stringFilter":{"matchType":"EXACT","value":"ori.com.br","caseSensitive":true}}},{"filter":{"fieldName":"pagePath","inListFilter":{"values":["/catalogo","/catalogo/pdf"],"caseSensitive":true}}}]}}]}},{"filter":{"fieldName":"countryId","stringFilter":{"matchType":"EXACT","value":"BR","caseSensitive":true}}}]}}'::jsonb;
    WHEN 'catalog_cities' THEN
      v_dims := ARRAY['region','cityId','city']::text[];
      v_metrics := ARRAY['activeUsers','sessions']::text[];
      v_filter := '{"andGroup":{"expressions":[{"orGroup":{"expressions":[{"andGroup":{"expressions":[{"filter":{"fieldName":"hostName","stringFilter":{"matchType":"EXACT","value":"catalogo.ori.com.br","caseSensitive":true}}},{"filter":{"fieldName":"pagePath","inListFilter":{"values":["/","/catalogo","/catalogo/pdf"],"caseSensitive":true}}}]}},{"andGroup":{"expressions":[{"filter":{"fieldName":"hostName","stringFilter":{"matchType":"EXACT","value":"ori.com.br","caseSensitive":true}}},{"filter":{"fieldName":"pagePath","inListFilter":{"values":["/catalogo","/catalogo/pdf"],"caseSensitive":true}}}]}}]}},{"filter":{"fieldName":"countryId","stringFilter":{"matchType":"EXACT","value":"BR","caseSensitive":true}}}]}}'::jsonb;
    WHEN 'catalog_countries' THEN
      v_dims := ARRAY['countryId','country']::text[];
      v_metrics := ARRAY['activeUsers','sessions']::text[];
      v_filter := '{"orGroup":{"expressions":[{"andGroup":{"expressions":[{"filter":{"fieldName":"hostName","stringFilter":{"matchType":"EXACT","value":"catalogo.ori.com.br","caseSensitive":true}}},{"filter":{"fieldName":"pagePath","inListFilter":{"values":["/","/catalogo","/catalogo/pdf"],"caseSensitive":true}}}]}},{"andGroup":{"expressions":[{"filter":{"fieldName":"hostName","stringFilter":{"matchType":"EXACT","value":"ori.com.br","caseSensitive":true}}},{"filter":{"fieldName":"pagePath","inListFilter":{"values":["/catalogo","/catalogo/pdf"],"caseSensitive":true}}}]}}]}}'::jsonb;
    WHEN 'catalog_acquisition' THEN
      v_dims := ARRAY['sessionDefaultChannelGroup']::text[];
      v_metrics := ARRAY['sessions','engagedSessions']::text[];
      v_filter := '{"orGroup":{"expressions":[{"andGroup":{"expressions":[{"filter":{"fieldName":"hostName","stringFilter":{"matchType":"EXACT","value":"catalogo.ori.com.br","caseSensitive":true}}},{"filter":{"fieldName":"pagePath","inListFilter":{"values":["/","/catalogo","/catalogo/pdf"],"caseSensitive":true}}}]}},{"andGroup":{"expressions":[{"filter":{"fieldName":"hostName","stringFilter":{"matchType":"EXACT","value":"ori.com.br","caseSensitive":true}}},{"filter":{"fieldName":"pagePath","inListFilter":{"values":["/catalogo","/catalogo/pdf"],"caseSensitive":true}}}]}}]}}'::jsonb;
    WHEN 'catalog_devices' THEN
      v_dims := ARRAY['deviceCategory']::text[];
      v_metrics := ARRAY['activeUsers','sessions']::text[];
      v_filter := '{"orGroup":{"expressions":[{"andGroup":{"expressions":[{"filter":{"fieldName":"hostName","stringFilter":{"matchType":"EXACT","value":"catalogo.ori.com.br","caseSensitive":true}}},{"filter":{"fieldName":"pagePath","inListFilter":{"values":["/","/catalogo","/catalogo/pdf"],"caseSensitive":true}}}]}},{"andGroup":{"expressions":[{"filter":{"fieldName":"hostName","stringFilter":{"matchType":"EXACT","value":"ori.com.br","caseSensitive":true}}},{"filter":{"fieldName":"pagePath","inListFilter":{"values":["/catalogo","/catalogo/pdf"],"caseSensitive":true}}}]}}]}}'::jsonb;
    WHEN 'catalog_recurrence' THEN
      v_dims := ARRAY['newVsReturning']::text[];
      v_metrics := ARRAY['activeUsers','sessions']::text[];
      v_filter := '{"orGroup":{"expressions":[{"andGroup":{"expressions":[{"filter":{"fieldName":"hostName","stringFilter":{"matchType":"EXACT","value":"catalogo.ori.com.br","caseSensitive":true}}},{"filter":{"fieldName":"pagePath","inListFilter":{"values":["/","/catalogo","/catalogo/pdf"],"caseSensitive":true}}}]}},{"andGroup":{"expressions":[{"filter":{"fieldName":"hostName","stringFilter":{"matchType":"EXACT","value":"ori.com.br","caseSensitive":true}}},{"filter":{"fieldName":"pagePath","inListFilter":{"values":["/catalogo","/catalogo/pdf"],"caseSensitive":true}}}]}}]}}'::jsonb;
    WHEN 'catalog_products' THEN
      v_dims := ARRAY['itemId']::text[];
      v_metrics := ARRAY['itemsViewed','itemsViewedInList']::text[];
      v_filter := '{"orGroup":{"expressions":[{"andGroup":{"expressions":[{"filter":{"fieldName":"hostName","stringFilter":{"matchType":"EXACT","value":"catalogo.ori.com.br","caseSensitive":true}}},{"filter":{"fieldName":"pagePath","inListFilter":{"values":["/","/catalogo","/catalogo/pdf"],"caseSensitive":true}}}]}},{"andGroup":{"expressions":[{"filter":{"fieldName":"hostName","stringFilter":{"matchType":"EXACT","value":"ori.com.br","caseSensitive":true}}},{"filter":{"fieldName":"pagePath","inListFilter":{"values":["/catalogo","/catalogo/pdf"],"caseSensitive":true}}}]}}]}}'::jsonb;
    WHEN 'catalog_events' THEN
      v_dims := ARRAY['eventName']::text[];
      v_metrics := ARRAY['eventCount']::text[];
      v_filter := '{"andGroup":{"expressions":[{"orGroup":{"expressions":[{"andGroup":{"expressions":[{"filter":{"fieldName":"hostName","stringFilter":{"matchType":"EXACT","value":"catalogo.ori.com.br","caseSensitive":true}}},{"filter":{"fieldName":"pagePath","inListFilter":{"values":["/","/catalogo","/catalogo/pdf"],"caseSensitive":true}}}]}},{"andGroup":{"expressions":[{"filter":{"fieldName":"hostName","stringFilter":{"matchType":"EXACT","value":"ori.com.br","caseSensitive":true}}},{"filter":{"fieldName":"pagePath","inListFilter":{"values":["/catalogo","/catalogo/pdf"],"caseSensitive":true}}}]}}]}},{"filter":{"fieldName":"eventName","inListFilter":{"values":["view_item","view_item_list","search","catalog_filter_applied","family_viewed","selection_saved","pdf_requested","pdf_ready","pdf_print_requested","contact_clicked","contact_submitted","lead_registered"],"caseSensitive":true}}}]}}'::jsonb;
    WHEN 'catalog_events_daily' THEN
      v_dims := ARRAY['date','eventName']::text[];
      v_metrics := ARRAY['eventCount']::text[];
      v_filter := '{"andGroup":{"expressions":[{"orGroup":{"expressions":[{"andGroup":{"expressions":[{"filter":{"fieldName":"hostName","stringFilter":{"matchType":"EXACT","value":"catalogo.ori.com.br","caseSensitive":true}}},{"filter":{"fieldName":"pagePath","inListFilter":{"values":["/","/catalogo","/catalogo/pdf"],"caseSensitive":true}}}]}},{"andGroup":{"expressions":[{"filter":{"fieldName":"hostName","stringFilter":{"matchType":"EXACT","value":"ori.com.br","caseSensitive":true}}},{"filter":{"fieldName":"pagePath","inListFilter":{"values":["/catalogo","/catalogo/pdf"],"caseSensitive":true}}}]}}]}},{"filter":{"fieldName":"eventName","inListFilter":{"values":["view_item","view_item_list","search","catalog_filter_applied","family_viewed","selection_saved","pdf_requested","pdf_ready","pdf_print_requested","contact_clicked","contact_submitted","lead_registered"],"caseSensitive":true}}}]}}'::jsonb;
    WHEN 'catalog_pages' THEN
      v_dims := ARRAY['pagePath']::text[];
      v_metrics := ARRAY['screenPageViews','eventCount']::text[];
      v_filter := '{"orGroup":{"expressions":[{"andGroup":{"expressions":[{"filter":{"fieldName":"hostName","stringFilter":{"matchType":"EXACT","value":"catalogo.ori.com.br","caseSensitive":true}}},{"filter":{"fieldName":"pagePath","inListFilter":{"values":["/","/catalogo","/catalogo/pdf"],"caseSensitive":true}}}]}},{"andGroup":{"expressions":[{"filter":{"fieldName":"hostName","stringFilter":{"matchType":"EXACT","value":"ori.com.br","caseSensitive":true}}},{"filter":{"fieldName":"pagePath","inListFilter":{"values":["/catalogo","/catalogo/pdf"],"caseSensitive":true}}}]}}]}}'::jsonb;
    WHEN 'catalog_hours' THEN
      v_dims := ARRAY['hour']::text[];
      v_metrics := ARRAY['eventCount']::text[];
      v_filter := '{"orGroup":{"expressions":[{"andGroup":{"expressions":[{"filter":{"fieldName":"hostName","stringFilter":{"matchType":"EXACT","value":"catalogo.ori.com.br","caseSensitive":true}}},{"filter":{"fieldName":"pagePath","inListFilter":{"values":["/","/catalogo","/catalogo/pdf"],"caseSensitive":true}}}]}},{"andGroup":{"expressions":[{"filter":{"fieldName":"hostName","stringFilter":{"matchType":"EXACT","value":"ori.com.br","caseSensitive":true}}},{"filter":{"fieldName":"pagePath","inListFilter":{"values":["/catalogo","/catalogo/pdf"],"caseSensitive":true}}}]}}]}}'::jsonb;
      ELSE RAISE EXCEPTION 'Unknown catalog report' USING ERRCODE='22023';
      END CASE;
      v_identity := v_report || ':' || v_to::text;
      IF v_identity = ANY(v_seen) THEN
        RAISE EXCEPTION 'Duplicate catalog report' USING ERRCODE='22023';
      END IF;
      v_seen := array_append(v_seen,v_identity);
      IF v_item->'scopeFilter' IS DISTINCT FROM v_filter THEN
        RAISE EXCEPTION 'Invalid catalog scope' USING ERRCODE='22023';
      END IF;
      v_rows := v_item->'rows'; v_cov := v_item->'coverage'; v_state := v_item->>'state';
      IF jsonb_typeof(v_rows) IS DISTINCT FROM 'array'
         OR jsonb_typeof(v_cov) IS DISTINCT FROM 'object'
         OR (v_cov - ARRAY['reportedRows','receivedRows','sampled','thresholded','otherRow','schemaRestricted',
              'stableRowCount','duplicateRows','invalidRows','timeZone','timeZoneVerified','tokensRemaining']) <> '{}'::jsonb
      THEN RAISE EXCEPTION 'Invalid catalog payload' USING ERRCODE='22023'; END IF;
      v_count := jsonb_array_length(v_rows);
      IF v_count > 10000
         OR v_state IS DISTINCT FROM (CASE WHEN v_count = 0 THEN 'no_data' ELSE 'ok' END)
         OR v_cov->'reportedRows' IS DISTINCT FROM to_jsonb(v_count)
         OR v_cov->'receivedRows' IS DISTINCT FROM to_jsonb(v_count)
         OR v_cov->'stableRowCount' IS DISTINCT FROM 'true'::jsonb
         OR v_cov->'timeZoneVerified' IS DISTINCT FROM 'true'::jsonb
         OR v_cov->>'timeZone' IS DISTINCT FROM 'America/Sao_Paulo'
         OR v_cov->'sampled' IS DISTINCT FROM 'false'::jsonb
         OR v_cov->'thresholded' IS DISTINCT FROM 'false'::jsonb
         OR v_cov->'otherRow' IS DISTINCT FROM 'false'::jsonb
         OR v_cov->'schemaRestricted' IS DISTINCT FROM 'false'::jsonb
         OR v_cov->'duplicateRows' IS DISTINCT FROM '0'::jsonb
         OR v_cov->'invalidRows' IS DISTINCT FROM '0'::jsonb
         OR NOT (v_cov ? 'tokensRemaining')
         OR (v_cov->'tokensRemaining' <> 'null'::jsonb AND
             (jsonb_typeof(v_cov->'tokensRemaining') IS DISTINCT FROM 'number'
              OR COALESCE(v_cov->>'tokensRemaining','') !~ '^\d+$'))
      THEN RAISE EXCEPTION 'Catalog coverage not complete' USING ERRCODE='22023'; END IF;

      FOR v_row IN SELECT value FROM jsonb_array_elements(v_rows) LOOP
        IF jsonb_typeof(v_row) IS DISTINCT FROM 'object'
           OR (v_row - ARRAY['dimensions','metrics']) <> '{}'::jsonb
           OR jsonb_typeof(v_row->'dimensions') IS DISTINCT FROM 'object'
           OR jsonb_typeof(v_row->'metrics') IS DISTINCT FROM 'object'
        THEN RAISE EXCEPTION 'Invalid catalog row' USING ERRCODE='22023'; END IF;
        IF ((v_row->'dimensions') - v_dims) <> '{}'::jsonb OR NOT ((v_row->'dimensions') ?& v_dims)
           OR ((v_row->'metrics') - v_metrics) <> '{}'::jsonb OR NOT ((v_row->'metrics') ?& v_metrics)
        THEN RAISE EXCEPTION 'Invalid catalog row fields' USING ERRCODE='22023'; END IF;
        FOREACH v_name IN ARRAY v_dims LOOP
          v_value := v_row->'dimensions'->>v_name;
          IF jsonb_typeof(v_row->'dimensions'->v_name) IS DISTINCT FROM 'string'
             OR COALESCE(length(v_value),0) NOT BETWEEN 1 AND 128
             OR v_value ~ '[[:cntrl:]@<>]' OR v_value ~* '://|www\.'
          THEN RAISE EXCEPTION 'Invalid catalog dimension' USING ERRCODE='22023'; END IF;
          IF v_name = 'date' THEN
            IF v_value !~ '^\d{8}$' OR v_value NOT BETWEEN to_char(v_from,'YYYYMMDD') AND to_char(v_to,'YYYYMMDD')
               OR to_char(to_date(v_value,'YYYYMMDD'),'YYYYMMDD') <> v_value
            THEN RAISE EXCEPTION 'Invalid catalog date' USING ERRCODE='22023'; END IF;
          ELSIF v_name = 'eventName' AND v_value NOT IN ('view_item','view_item_list','search','catalog_filter_applied','family_viewed','selection_saved','pdf_requested','pdf_ready','pdf_print_requested','contact_clicked','contact_submitted','lead_registered') THEN
            RAISE EXCEPTION 'Invalid catalog event' USING ERRCODE='22023';
          ELSIF v_name = 'pagePath' AND v_value NOT IN ('/','/catalogo','/catalogo/pdf') THEN
            RAISE EXCEPTION 'Invalid catalog path' USING ERRCODE='22023';
          ELSIF v_name = 'hour' AND v_value !~ '^([0-9]|[01][0-9]|2[0-3])$' THEN
            RAISE EXCEPTION 'Invalid catalog hour' USING ERRCODE='22023';
          ELSIF v_name = 'itemId' AND v_value !~ '^([A-Za-z0-9_-]{1,64}|\(not set\))$' THEN
            RAISE EXCEPTION 'Invalid catalog item' USING ERRCODE='22023';
          ELSIF v_name = 'countryId' AND v_value !~ '^([A-Z]{2}|\(not set\))$' THEN
            RAISE EXCEPTION 'Invalid catalog country' USING ERRCODE='22023';
          ELSIF v_name = 'cityId' AND v_value !~ '^([0-9]{1,20}|\(not set\))$' THEN
            RAISE EXCEPTION 'Invalid catalog city' USING ERRCODE='22023';
          END IF;
        END LOOP;
        FOREACH v_name IN ARRAY v_metrics LOOP
          IF jsonb_typeof(v_row->'metrics'->v_name) IS DISTINCT FROM 'number'
          THEN RAISE EXCEPTION 'Invalid catalog metric' USING ERRCODE='22023'; END IF;
          v_number := (v_row->'metrics'->>v_name)::numeric;
          IF v_number < 0 OR v_number > 9007199254740991
             OR (v_name='engagementRate' AND v_number > 1)
             OR (v_name NOT IN ('engagementRate','userEngagementDuration') AND trunc(v_number) <> v_number)
          THEN RAISE EXCEPTION 'Invalid catalog metric value' USING ERRCODE='22023'; END IF;
        END LOOP;
      END LOOP;
      IF EXISTS (
        SELECT 1 FROM jsonb_array_elements(v_rows) AS r(x)
        GROUP BY CASE WHEN v_report = 'catalog_hours'
          THEN to_jsonb((r.x->'dimensions'->>'hour')::integer)
          ELSE r.x->'dimensions' END HAVING count(*) > 1
      ) THEN RAISE EXCEPTION 'Duplicate catalog dimensions' USING ERRCODE='22023'; END IF;
      -- Server-side provenance: hash the actual normalized payload. No provider tokens or PII logged.
      INSERT INTO ori_analytics.catalog_snapshots AS prior (
        property_id, scope, report, period_days, window_from, window_to, extracted_at,
        state, complete, scope_filter, coverage, rows, source_file, source_sha256
      ) VALUES (
        '567368701','catalog_host_path_filtered',v_report,p_period_days,v_from,v_to,v_now,
        v_state,true,v_filter,v_cov,v_rows,
        'worker:catalog:' || p_period_days::text || ':' || v_to::text || ':' || v_report,
        encode(sha256(convert_to(v_item::text,'UTF8')),'hex')
      )
      ON CONFLICT (property_id,scope,report,period_days,window_from,window_to)
      DO UPDATE SET extracted_at=excluded.extracted_at,state=excluded.state,complete=true,
        scope_filter=excluded.scope_filter,coverage=excluded.coverage,rows=excluded.rows,
        source_file=excluded.source_file,source_sha256=excluded.source_sha256,imported_at=clock_timestamp()
      WHERE excluded.extracted_at >= prior.extracted_at;
    END LOOP;
    RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION ori_analytics_ingest.analytics_catalog_finish(integer,date,jsonb)
FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION ori_analytics_ingest.analytics_catalog_finish(integer,date,jsonb)
TO ori_analytics_collector;

-- Assert least privilege and existing isolation before promotion.
DO $$
BEGIN
  IF NOT ori_analytics.collector_isolated()
     OR NOT has_function_privilege('ori_analytics_collector','ori_analytics_ingest.analytics_catalog_finish(integer,date,jsonb)','EXECUTE')
     OR has_function_privilege('anon','ori_analytics_ingest.analytics_catalog_finish(integer,date,jsonb)','EXECUTE')
     OR has_function_privilege('authenticated','ori_analytics_ingest.analytics_catalog_finish(integer,date,jsonb)','EXECUTE')
     OR has_table_privilege('ori_analytics_collector','ori_analytics.catalog_snapshots','SELECT,INSERT,UPDATE,DELETE')
  THEN RAISE EXCEPTION 'Catalog ingestion ACL prerequisite failed'; END IF;
END $$;

COMMIT;
