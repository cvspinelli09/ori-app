BEGIN;

CREATE TABLE ori_analytics.catalog_snapshots (
    property_id text NOT NULL
        CHECK (property_id = '567368701'),

    scope text NOT NULL
        CHECK (scope = 'catalog_host_path_filtered'),

    report text NOT NULL CHECK (report IN (
        'catalog_audience',
        'catalog_daily',
        'catalog_regions',
        'catalog_cities',
        'catalog_countries',
        'catalog_acquisition',
        'catalog_devices',
        'catalog_recurrence',
        'catalog_products',
        'catalog_events',
        'catalog_events_daily',
        'catalog_pages',
        'catalog_hours'
    )),

    period_days integer NOT NULL
        CHECK (period_days IN (7,15,30,90,180,365)),

    window_from date NOT NULL,
    window_to date NOT NULL,

    extracted_at timestamptz NOT NULL,

    state text NOT NULL
        CHECK (state IN ('ok','no_data')),

    complete boolean NOT NULL
        CHECK (complete IS TRUE),

    scope_filter jsonb NOT NULL
        CHECK (jsonb_typeof(scope_filter) = 'object'),

    coverage jsonb NOT NULL
        CHECK (jsonb_typeof(coverage) = 'object'),

    rows jsonb NOT NULL
        CHECK (jsonb_typeof(rows) = 'array'),

    source_file text NOT NULL,

    source_sha256 text NOT NULL
        CHECK (source_sha256 ~ '^[a-f0-9]{64}$'),

    imported_at timestamptz NOT NULL
        DEFAULT clock_timestamp(),

    PRIMARY KEY (
        property_id,
        scope,
        report,
        period_days,
        window_from,
        window_to
    ),

    CHECK (
        window_to - window_from + 1 = period_days
    ),

    CHECK (
        jsonb_array_length(rows) <= 10000
    ),

    CHECK (
        octet_length(rows::text) <= 8388608
    ),

    CHECK (
        (state = 'ok' AND jsonb_array_length(rows) > 0)
        OR
        (state = 'no_data' AND jsonb_array_length(rows) = 0)
    )
);

ALTER TABLE ori_analytics.catalog_snapshots
    ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE ori_analytics.catalog_snapshots
    FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.analytics_catalog_read(
    p_report text,
    p_period_days integer,
    p_window_from date,
    p_window_to date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_result jsonb;
BEGIN
    IF auth.uid() IS NULL
       OR public.is_admin() IS DISTINCT FROM TRUE
    THEN
        RAISE EXCEPTION 'access_denied'
            USING ERRCODE = '42501';
    END IF;

    IF p_report IS NULL
       OR p_report NOT IN (
            'catalog_audience',
            'catalog_daily',
            'catalog_regions',
            'catalog_cities',
            'catalog_countries',
            'catalog_acquisition',
            'catalog_devices',
            'catalog_recurrence',
            'catalog_products',
            'catalog_events',
            'catalog_events_daily',
            'catalog_pages',
            'catalog_hours'
       )
       OR p_period_days IS NULL
       OR p_period_days NOT IN (7,15,30,90,180,365)
       OR p_window_from IS NULL
       OR p_window_to IS NULL
       OR NOT isfinite(p_window_from)
       OR NOT isfinite(p_window_to)
       OR p_window_to - p_window_from + 1
            <> p_period_days
    THEN
        RAISE EXCEPTION 'invalid_parameters'
            USING ERRCODE = '22023';
    END IF;

    SELECT jsonb_build_object(
        'propertyId', s.property_id,
        'scope', s.scope,
        'report', s.report,
        'periodDays', s.period_days,
        'windowFrom', s.window_from,
        'windowTo', s.window_to,
        'extractedAt', s.extracted_at,
        'state', s.state,
        'complete', s.complete,
        'coverage', s.coverage,
        'rows', s.rows
    )
    INTO v_result
    FROM ori_analytics.catalog_snapshots s
    WHERE s.property_id = '567368701'
      AND s.scope = 'catalog_host_path_filtered'
      AND s.report = p_report
      AND s.period_days = p_period_days
      AND s.window_from = p_window_from
      AND s.window_to = p_window_to;

    RETURN COALESCE(
        v_result,
        jsonb_build_object(
            'state', 'unavailable',
            'complete', false,
            'rows', '[]'::jsonb
        )
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.analytics_catalog_read(
    text, integer, date, date
) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.analytics_catalog_read(
    text, integer, date, date
) TO authenticated;

COMMIT;