BEGIN;

CREATE FUNCTION public.analytics_catalog_windows()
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

    WITH complete_windows AS (
        SELECT
            period_days,
            window_from,
            window_to,
            min(extracted_at) AS extracted_at
        FROM ori_analytics.catalog_snapshots
        WHERE property_id = '567368701'
          AND scope = 'catalog_host_path_filtered'
          AND complete IS TRUE
          AND state IN ('ok', 'no_data')
          AND window_to <
              (now() AT TIME ZONE 'America/Sao_Paulo')::date
        GROUP BY
            period_days,
            window_from,
            window_to
        HAVING count(DISTINCT report) = 13
    ),
    paired AS (
        SELECT
            c.period_days,
            c.window_from,
            c.window_to,
            c.extracted_at,
            p.window_from AS previous_from,
            p.window_to AS previous_to
        FROM complete_windows c
        JOIN complete_windows p
          ON p.period_days = c.period_days
         AND p.window_to = c.window_from - 1
         AND p.window_from =
             c.window_from - c.period_days
    ),
    latest AS (
        SELECT DISTINCT ON (period_days)
            period_days,
            window_from,
            window_to,
            previous_from,
            previous_to,
            extracted_at
        FROM paired
        ORDER BY
            period_days,
            window_to DESC,
            extracted_at DESC
    )
    SELECT COALESCE(
        jsonb_agg(
            jsonb_build_object(
                'periodDays', period_days,
                'windowFrom', window_from,
                'windowTo', window_to,
                'previousFrom', previous_from,
                'previousTo', previous_to,
                'extractedAt', extracted_at
            )
            ORDER BY period_days
        ),
        '[]'::jsonb
    )
    INTO v_result
    FROM latest;

    RETURN jsonb_build_object(
        'propertyId', '567368701',
        'scope', 'catalog_host_path_filtered',
        'timeZone', 'America/Sao_Paulo',
        'windows', v_result
    );

END;
$function$;

REVOKE ALL
ON FUNCTION public.analytics_catalog_windows()
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE
ON FUNCTION public.analytics_catalog_windows()
TO authenticated;

COMMIT;