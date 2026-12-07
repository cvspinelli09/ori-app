import { metricDefinition, reportDefinition } from './analyticsHistoryReports.js';

export const analyticsViewReports = Object.freeze({
  executive: [['ga4', 'daily'], ['ga4', 'monthly'], ['cloudflare', 'requests']],
  digital: [['ga4', 'countries'], ['ga4', 'devices'], ['ga4', 'channels'], ['ga4', 'pages'],
    ['clarity', 'overview'], ['clarity', 'devices'], ['clarity', 'pages']],
  catalog: [['ga4', 'catalog_events'], ['ga4', 'pages'], ['clarity', 'pages']],
  infrastructure: [['cloudflare', 'hourly'], ['cloudflare', 'hosts'], ['cloudflare', 'paths'],
    ['cloudflare', 'countries'], ['cloudflare', 'status'], ['cloudflare', 'cache'], ['cloudflare', 'security']],
});

export function clarityDashboardLink(projectId) {
  return typeof projectId === 'string' && /^[a-z0-9]{4,32}$/i.test(projectId)
    ? `https://clarity.microsoft.com/projects/view/${projectId}/dashboard` : null;
}

const statusMap = {
  not_configured: 'not_configured', no_data: 'no_data', partial: 'partial',
  unavailable: 'unavailable', failed: 'integration_error',
};

export function analyticsHistoryStatus(result) {
  const state = result.latest_attempt?.state;
  if (state && Object.hasOwn(statusMap, state) && state !== 'no_data') return statusMap[state];
  if (result.last_run?.status === 'failed' &&
      (result.late || !result.latest_attempt ||
       Date.parse(result.last_run.slot) > Date.parse(result.latest_attempt.collected_at))) {
    return 'integration_error';
  }
  if (state === 'no_data') return result.late ? 'late' : 'no_data';
  if (result.late) return 'late';
  return result.snapshots?.length ? 'measured' : 'no_data';
}

/**
 * Use the application's Supabase client with the current user's session.
 * The RPC checks active admin authorization regardless of the calling screen.
 */
export async function readAnalyticsHistory(client, { source, scope, report, from, to, limit = 15, offset = 0 }) {
  if (!reportDefinition(source, report) || typeof scope !== 'string' ||
      !/^[A-Za-z0-9_-]{1,64}$/.test(scope) || !Number.isFinite(Date.parse(from)) ||
      !Number.isFinite(Date.parse(to)) || Date.parse(from) >= Date.parse(to) ||
      !Number.isInteger(limit) || limit < 1 || limit > 30 ||
      !Number.isInteger(offset) || offset < 0 || offset > 1095) throw new TypeError('Invalid analytics query');
  let response;
  try {
    response = await client.rpc('analytics_read', {
      p_source: source, p_scope: scope, p_report: report, p_from: from, p_to: to, p_limit: limit, p_offset: offset,
    });
  } catch { return { source, scope, report, status: 'integration_error', snapshots: [] }; }
  const { data, error } = response ?? {};
  if (error?.code === '42501' || error?.code === 'PGRST301' || error?.code === 'PGRST303') {
    return { source, scope, report, status: 'access_denied', snapshots: [] };
  }
  if (error || !Array.isArray(data?.snapshots) || data?.source !== source || data?.scope !== scope || data?.report !== report) {
    return { source, scope, report, status: 'integration_error', snapshots: [] };
  }
  return { ...data, status: analyticsHistoryStatus(data) };
}

export function readAnalyticsMetric(history, metric) {
  const spec = reportDefinition(history.source, history.report);
  if (!spec?.metrics.includes(metric)) return { metric, status: 'unavailable', observations: [] };
  const { unit, aggregation } = metricDefinition(history.source, metric);
  const observations = history.snapshots.flatMap((snapshot) => snapshot.rows.flatMap((row) => {
    const value = row.metrics[metric];
    if (!Number.isFinite(value)) return [];
    return [{
      source: history.source, metric, unit, value, dimensions: row.dimensions,
      period: { from: snapshot.window_from, to: snapshot.window_to, kind: snapshot.window_kind,
        timeZone: snapshot.time_zone },
      updatedAt: snapshot.updated_at, coverage: snapshot.coverage,
      status: snapshot.state === 'partial' ? 'partial' : value === 0 ? 'measured_zero' : 'measured',
    }];
  }));
  let status = history.status;
  if ((status === 'measured' || status === 'partial') && !observations.length) {
    if (history.snapshots.some((snapshot) => snapshot.rows.length > 0)) status = 'unavailable';
    else if (status === 'measured') status = 'no_data';
  } else if (status === 'measured' && observations.every((item) => item.status === 'measured_zero')) {
    status = 'measured_zero';
  }
  return { source: history.source, metric, unit, aggregation, status, observations };
}
