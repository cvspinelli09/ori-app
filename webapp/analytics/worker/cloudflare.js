import { analyticsReports } from '../../src/lib/analyticsHistoryReports.js';
import { CollectionError, DAY_MS, jsonPost, normalizedRows, number, publicPath, reportFailure, reportResult,
  utcDay, utcWindow } from './core.js';

const endpoint = 'https://api.cloudflare.com/client/v4/graphql';
const httpDataset = 'httpRequestsAdaptiveGroups';
const securityDataset = 'firewallEventsAdaptive';
const fields = 'enabled availableFields maxPageSize notOlderThan maxDuration';
const capabilityQuery = `query Capabilities($zone: string) {
  viewer { zones(filter: {zoneTag: $zone}) { settings {
    ${httpDataset} { ${fields} }
    ${securityDataset} { ${fields} }
  } } }
}`;
const actionNames = new Set(['allow', 'block', 'challenge', 'jschallenge', 'managed_challenge',
  'log', 'skip', 'bypass', 'challenge_solved', 'managed_challenge_solved']);
const cacheNames = new Set(['hit', 'miss', 'expired', 'stale', 'bypass', 'revalidated', 'updating',
  'dynamic', 'none', 'unknown']);

function zoneData(response) {
  if (response?.errors?.length) {
    const codes = response.errors.map((error) => error?.extensions?.code);
    if (codes.includes('RATE_LIMITED')) throw new CollectionError('rate_limit');
    if (codes.includes('FORBIDDEN')) throw new CollectionError('access_denied');
    throw new CollectionError('request_rejected');
  }
  if (response?.data?.viewer?.zones?.length !== 1) throw new CollectionError('capability_unavailable');
  return response.data.viewer.zones[0];
}

function available(settings, field) {
  return Array.isArray(settings?.availableFields) && settings.availableFields.includes(field);
}

function graphQuery(dataset, dimension, withSampling, cap) {
  const rawSecurity = dataset === securityDataset;
  const order = dimension === 'datetimeHour' ? ', orderBy: [datetimeHour_ASC]' :
    dimension ? ', orderBy: [count_DESC]' : '';
  const output = rawSecurity ? 'action' : `count ${dimension ? `dimensions { ${dimension} }` : ''}
    ${withSampling ? 'avg { sampleInterval }' : ''}`;
  return `query Report($zone: string, $from: Time, $to: Time) {
    viewer { zones(filter: {zoneTag: $zone}) {
      rows: ${dataset}(limit: ${cap}${order}, filter: {datetime_geq: $from, datetime_lt: $to}) { ${output} }
    } }
  }`;
}

function dimensionValue(key, value, hosts, window) {
  if (key === 'clientRequestPath') return publicPath(value);
  if (key === 'clientRequestHTTPHost') return hosts.includes(value) ? value : null;
  if (key === 'clientCountryName') return typeof value === 'string' && /^[A-Z]{2}$/.test(value) ? value : null;
  if (key === 'edgeResponseStatus') {
    const code = number(value, 599);
    return Number.isInteger(code) && code >= 100 ? code : null;
  }
  if (key === 'cacheStatus') return cacheNames.has(value) ? value : null;
  const time = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(time) && time % 3_600_000 === 0 && time >= Date.parse(window.from) && time < Date.parse(window.to)
    ? new Date(time).toISOString() : null;
}

async function collectReport(api, settings, report, window, hosts, now) {
  const rawSecurity = report === 'security';
  const dimension = rawSecurity ? null : analyticsReports.cloudflare[report].dimensions[0];
  const dataset = rawSecurity ? securityDataset : httpDataset;
  const capability = settings[dataset];
  const pageSize = number(capability?.maxPageSize);
  const maxDuration = number(capability?.maxDuration);
  const retention = number(capability?.notOlderThan);
  if (!capability?.enabled || !pageSize || !maxDuration || !retention ||
      !available(capability, rawSecurity ? 'action' : 'count') ||
      (dimension && !available(capability, `dimensions_${dimension}`))) {
    throw new CollectionError('capability_unavailable');
  }
  const from = Date.parse(window.from);
  const to = Date.parse(window.to);
  if (from < now() - retention * 1000 || to - from > maxDuration * 1000) {
    throw new CollectionError('outside_retention');
  }
  const cap = Math.floor(Math.min(pageSize, dimension || rawSecurity ? 200 : 1));
  if (!cap) throw new CollectionError('capability_unavailable');
  const withSampling = !rawSecurity && available(capability, 'avg_sampleInterval');
  const response = await api(graphQuery(dataset, dimension, withSampling, cap), { from: window.from, to: window.to });
  const rows = response.rows;
  if (!Array.isArray(rows) || rows.length > cap) throw new CollectionError('invalid_response');
  const truncated = (rawSecurity || Boolean(dimension)) && rows.length === cap;
  const coverage = { dataset, retainedSeconds: retention, maxDurationSeconds: maxDuration, cap, truncated,
    sampling: 'adaptive', sampleIntervalMax: null, receivedRows: rows.length };
  if (rawSecurity) {
    const counts = new Map();
    for (const row of rows) {
      const action = typeof row?.action === 'string' && actionNames.has(row.action.toLowerCase())
        ? row.action.toLowerCase() : 'other';
      counts.set(action, (counts.get(action) ?? 0) + 1);
    }
    coverage.observedEventsOnly = true;
    return reportResult(report, window, [...counts].map(([action, returnedEvents]) => ({
      dimensions: { action }, metrics: { returnedEvents },
    })), coverage, truncated);
  }
  const result = normalizedRows(rows, (row) => {
    const value = dimension ? dimensionValue(dimension, row?.dimensions?.[dimension], hosts, window) : null;
    const requests = number(row?.count);
    const sample = number(row?.avg?.sampleInterval);
    if (sample !== null) coverage.sampleIntervalMax = Math.max(coverage.sampleIntervalMax ?? 0, sample);
    if ((dimension && value === null) || requests === null) return null;
    return { dimensions: dimension ? { [dimension]: value } : {}, metrics: { requests } };
  });
  coverage.discardedRows = result.discarded;
  return reportResult(report, window, result.rows, coverage, truncated || result.discarded > 0);
}

export async function collectCloudflare({ env, request, scheduledTime, now, emit, hosts }) {
  if (!/^[a-f0-9]{32}$/i.test(env.CLOUDFLARE_ZONE_ID)) throw new CollectionError('configuration');
  const days = Number(env.CLOUDFLARE_REVISION_DAYS ?? 2);
  if (![1, 2, 3].includes(days)) throw new CollectionError('configuration');
  const api = async (query, variables) => zoneData(await request(endpoint, jsonPost({
    query, variables: { zone: env.CLOUDFLARE_ZONE_ID, ...variables },
  }, env.CLOUDFLARE_ANALYTICS_API_TOKEN)));
  const { settings } = await api(capabilityQuery);
  if (!settings) throw new CollectionError('capability_unavailable');
  const today = utcDay(scheduledTime);
  for (let offset = 0; offset < days; offset++) {
    const window = utcWindow(today - (offset + 1) * DAY_MS, today - offset * DAY_MS);
    for (const report of Object.keys(analyticsReports.cloudflare)) {
      try { emit(await collectReport(api, settings, report, window, hosts, now)); }
      catch (error) { emit(reportFailure(report, window, error)); }
    }
  }
}
