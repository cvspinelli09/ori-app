import { analyticsReports } from '../../src/lib/analyticsHistoryReports.js';
import { CollectionError, DAY_MS, number, publicUrlPath, reportFailure, reportResult, utcWindow } from './core.js';

const endpoint = 'https://www.clarity.ms/export-data/api/v1/project-live-insights';
const devices = new Set(['desktop', 'mobile', 'tablet', 'other']);
const sections = {
  Traffic: { totalSessionCount: 'sessions', totalBotSessionCount: 'botSessions' },
  ScrollDepth: { averageScrollDepth: 'averageScrollDepth' },
  DeadClickCount: { subTotal: 'deadClicks' },
  RageClickCount: { subTotal: 'rageClicks' },
  QuickbackClick: { subTotal: 'quickbacks' },
  ScriptErrorCount: { subTotal: 'scriptErrors' },
};

export function normalizeClarity(response, report, window, hosts) {
  if (!Array.isArray(response)) throw new CollectionError('invalid_response');
  const dimensions = analyticsReports.clarity[report].dimensions;
  const result = new Map();
  const seenSections = new Set();
  let receivedRows = 0;
  let discardedRows = 0;
  let invalidFields = 0;
  let truncated = false;
  for (const section of response) {
    const name = typeof section?.metricName === 'string' ? section.metricName.replaceAll(' ', '') : '';
    if (!Object.hasOwn(sections, name)) continue;
    if (!Array.isArray(section.information) || seenSections.has(name)) throw new CollectionError('invalid_response');
    seenSections.add(name);
    receivedRows += section.information.length;
    truncated ||= section.information.length >= 1000;
    const seen = new Set();
    for (const entry of section.information.slice(0, 1000)) {
      const raw = dimensions[0] === 'URL' ? (entry?.Url ?? entry?.URL) :
        dimensions[0] === 'Device' && typeof entry?.Device === 'string' ? entry.Device.toLowerCase() : null;
      const key = dimensions[0] === 'URL' ? publicUrlPath(raw, hosts) :
        dimensions[0] === 'Device' ? (raw === 'pc' ? 'desktop' : devices.has(raw) ? raw : null) : '';
      if (key === null) { discardedRows++; continue; }
      if (seen.has(key)) throw new CollectionError('invalid_response');
      seen.add(key);
      const row = result.get(key) ?? { dimensions: dimensions.length ? { [dimensions[0]]: key } : {}, metrics: {} };
      for (const [field, metric] of Object.entries(sections[name])) {
        const value = number(entry?.[field], name === 'ScrollDepth' ? 100 : undefined);
        if (value !== null) row.metrics[metric] = value;
        else invalidFields++;
      }
      if (Object.keys(row.metrics).length) result.set(key, row);
    }
  }
  const rows = [...result.values()];
  const missingSections = Object.keys(sections).filter((name) => !seenSections.has(name));
  return reportResult(report, window, rows, {
    provider: 'clarity', receivedRows, discardedRows, invalidFields, truncated, missingSections,
    windowBasis: 'request_start', mayOverlap: true, fieldContract: 'requires_project_validation',
  }, discardedRows > 0 || invalidFields > 0 || truncated || (response.length > 0 && missingSections.length > 0));
}

export async function collectClarity({ env, request, now, reserveClarity, emit, hosts }) {
  const days = Number(env.CLARITY_WINDOW_DAYS ?? 1);
  if (![1, 2, 3].includes(days)) throw new CollectionError('configuration');
  let blocked;
  for (const [report, spec] of Object.entries(analyticsReports.clarity)) {
    let window = null;
    try {
      if (blocked) throw blocked;
      if (!await reserveClarity()) throw new CollectionError('rate_limit');
      const time = now();
      window = utcWindow(time - days * DAY_MS, time, `rolling_${days * 24}h`);
      const url = new URL(endpoint);
      url.searchParams.set('numOfDays', String(days));
      spec.dimensions.forEach((dimension, index) => url.searchParams.set(`dimension${index + 1}`, dimension));
      const response = await request(url.href, { headers: { Authorization: `Bearer ${env.CLARITY_EXPORT_API_TOKEN}` } }, 0);
      emit(normalizeClarity(response, report, window, hosts));
    } catch (error) {
      emit(reportFailure(report, window, error));
      if (error.code === 'rate_limit' || error.code === 'access_denied') blocked = error;
    }
  }
}
