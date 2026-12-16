import { events } from '../../src/lib/analytics/contract.js';
import { analyticsReports } from '../../src/lib/analyticsHistoryReports.js';
import { CollectionError, DAY_MS, jsonPost, normalizedRows, number, propertyCalendar, publicPath,
  reportFailure, reportResult } from './core.js';

const audienceScope = 'https://www.googleapis.com/auth/analytics.readonly';
const tokenUrl = 'https://oauth2.googleapis.com/token';
const eventNames = Object.keys(events).filter((name) => name !== 'page_view');
const devices = new Set(['desktop', 'mobile', 'tablet', 'smart tv', 'other']);
const channels = new Set(['Direct', 'Organic Search', 'Paid Search', 'Organic Social', 'Paid Social', 'Referral',
  'Email', 'Display', 'Cross-network', 'Organic Shopping', 'Paid Shopping', 'Organic Video', 'Paid Video',
  'Paid Other', 'Audio', 'SMS', 'Mobile Push Notifications', 'Affiliates', 'Unassigned']);

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export async function serviceAccountToken(env, request, now = Date.now()) {
  const issuedAt = Math.floor(now / 1000);
  let assertion;
  try {
    const encoder = new TextEncoder();
    const encode = (value) => base64url(encoder.encode(JSON.stringify(value)));
    const unsigned = encode({ alg: 'RS256', typ: 'JWT' }) + '.' + encode({
      iss: env.GOOGLE_SERVICE_ACCOUNT_EMAIL, scope: audienceScope, aud: tokenUrl, iat: issuedAt, exp: issuedAt + 900,
    });
    const pem = env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY.replaceAll('\\n', '\n')
      .replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g, '');
    const key = await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(pem), (char) => char.charCodeAt(0)),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
    const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, encoder.encode(unsigned));
    assertion = unsigned + '.' + base64url(new Uint8Array(signature));
  } catch { throw new CollectionError('oauth_signing'); }
  const body = new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion });
  const response = await request(tokenUrl, { method: 'POST', body }, 0);
  if (typeof response?.access_token !== 'string' || !/^[A-Za-z0-9._~+\/-]+=*$/.test(response.access_token)) {
    throw new CollectionError('invalid_response');
  }
  return response.access_token;
}

function selection(report) {
  const spec = analyticsReports.ga4[report];
  const dimensions = spec.dimensions.map((name) => ({ name }));
  const metrics = spec.metrics.map((name) => ({ name }));
  return report === 'catalog_events' ? { dimensions, metrics, dimensionFilter: { filter: {
    fieldName: 'eventName', inListFilter: { values: eventNames, caseSensitive: true },
  } } } : { dimensions, metrics };
}

function checkNames(expected, entries, key) {
  return expected.every(({ name }) => entries?.some((entry) => entry[key]?.apiName === name &&
    entry.compatibility === 'COMPATIBLE'));
}

function dimension(name, value) {
  if (name === 'pagePath') return publicPath(value);
  if (name === 'countryId') return typeof value === 'string' && /^[A-Z]{2}$/.test(value) ? value : null;
  if (name === 'eventName') return eventNames.includes(value) ? value : null;
  if (name === 'deviceCategory') return devices.has(value) ? value : null;
  return channels.has(value) ? value : null;
}

async function collectReport(api, report, window, body) {
  const spec = analyticsReports.ga4[report];
  const pageSize = 250;
  const raw = [];
  let total;
  let inconsistent = false;
  const coverage = { provider: 'ga4', timeZone: window.timeZone, sampled: false, thresholded: false,
    otherRow: false, schemaRestricted: false };
  for (let page = 0; page < 3; page++) {
    const response = await api('runReport', {
      ...body, dateRanges: [{ startDate: window.startDate, endDate: window.endDate }],
      limit: String(pageSize), offset: String(raw.length), keepEmptyRows: true, returnPropertyQuota: true,
      orderBys: spec.dimensions.map((dimensionName) => ({ dimension: { dimensionName } })),
    });
    if (!response || typeof response !== 'object' || Array.isArray(response)) {
      throw new CollectionError('invalid_response');
    }
    const metadata = response?.metadata;
    const rows = response?.rows ?? [];
    if (response.rowCount == null && !rows.length && !Array.isArray(response.metricHeaders) &&
        !metadata?.emptyReason && response.kind !== 'analyticsData#runReport') {
      throw new CollectionError('invalid_response');
    }
    const rowCount = response?.rowCount ?? (rows.length === 0 ? 0 : null);
    if (!Array.isArray(rows) || rows.length > pageSize || !Number.isSafeInteger(rowCount) ||
        rowCount < 0 || (metadata?.timeZone && metadata.timeZone !== window.timeZone) ||
        (rows.length && (JSON.stringify(response.dimensionHeaders?.map((item) => item.name) ?? []) !==
          JSON.stringify(spec.dimensions) || JSON.stringify(response.metricHeaders?.map((item) => item.name)) !==
          JSON.stringify(spec.metrics)))) throw new CollectionError('invalid_response');
    total ??= rowCount;
    inconsistent ||= total !== rowCount;
    raw.push(...rows);
    coverage.sampled ||= Boolean(metadata?.samplingMetadatas?.length);
    coverage.thresholded ||= metadata?.subjectToThresholding === true;
    coverage.otherRow ||= metadata?.dataLossFromOtherRow === true;
    coverage.schemaRestricted ||= Boolean(metadata?.schemaRestrictionResponse?.activeMetricRestrictions?.length);
    coverage.tokensRemaining = number(response.propertyQuota?.tokensPerHour?.remaining);
    if (!rows.length || raw.length >= total || coverage.tokensRemaining === 0) break;
  }
  let invalidMetric = false;
  const projected = normalizedRows(raw, (row) => {
    const dimensions = Object.fromEntries(spec.dimensions.map((name, index) =>
      [name, dimension(name, row?.dimensionValues?.[index]?.value)]));
    if (Object.values(dimensions).includes(null)) return null;
    const metrics = {};
    spec.metrics.forEach((name, index) => {
      const value = number(row?.metricValues?.[index]?.value, name === 'engagementRate' ? 1 : undefined);
      if (value === null) invalidMetric = true;
      else metrics[name] = value;
    });
    return { dimensions, metrics };
  });
  Object.assign(coverage, { reportedRows: total, receivedRows: raw.length, discardedRows: projected.discarded,
    truncated: raw.length !== total || inconsistent, invalidMetric });
  const partial = coverage.truncated || coverage.sampled || coverage.thresholded || coverage.otherRow ||
    coverage.schemaRestricted || invalidMetric || projected.discarded > 0;
  return reportResult(report, window, projected.rows, coverage, partial);
}

export async function collectGa4({ env, request, scheduledTime, now, emit }) {
  const days = Number(env.GA4_REVISION_DAYS ?? 3);
  if (!/^\d+$/.test(env.GA4_PROPERTY_ID) || !env.GA4_PROPERTY_TIME_ZONE ||
      !Number.isInteger(days) || days < 1 || days > 3) throw new CollectionError('configuration');
  const calendar = propertyCalendar(env.GA4_PROPERTY_TIME_ZONE);
  const today = calendar.date(scheduledTime);
  const period = new Date(today);
  const month = Date.UTC(period.getUTCFullYear(), period.getUTCMonth(), 1);
  const previousMonth = Date.UTC(period.getUTCFullYear(), period.getUTCMonth() - 1, 1);
  const token = await serviceAccountToken(env, request, now());
  const endpoint = `https://analyticsdata.googleapis.com/v1beta/properties/${env.GA4_PROPERTY_ID}`;
  let quotaExhausted = false;
  async function api(method, body) {
    if (quotaExhausted) throw new CollectionError('rate_limit');
    try {
      const response = await request(`${endpoint}:${method}`, jsonPost(body, token));
      quotaExhausted = ['tokensPerHour', 'tokensPerDay', 'tokensPerProjectPerHour']
        .some((key) => response?.propertyQuota?.[key]?.remaining === 0);
      return response;
    } catch (error) {
      if (error.code === 'rate_limit') quotaExhausted = true;
      throw error;
    }
  }
  for (const report of Object.keys(analyticsReports.ga4)) {
    const windows = report === 'monthly' ? [calendar.window(previousMonth, month, 'month')] :
      Array.from({ length: days }, (_, index) => calendar.window(today - (index + 1) * DAY_MS, today - index * DAY_MS, 'day'));
    const body = selection(report);
    try {
      const compatibility = await api('checkCompatibility', { ...body, compatibilityFilter: 'COMPATIBLE' });
      if (!checkNames(body.dimensions, compatibility?.dimensionCompatibilities, 'dimensionMetadata') ||
          !checkNames(body.metrics, compatibility?.metricCompatibilities, 'metricMetadata')) {
        throw new CollectionError('incompatible_report');
      }
    } catch (error) {
      for (const window of windows) emit(reportFailure(report, window, error));
      continue;
    }
    for (const window of windows) {
      try { emit(await collectReport(api, report, window, body)); }
      catch (error) { emit(reportFailure(report, window, error)); }
    }
  }
}
