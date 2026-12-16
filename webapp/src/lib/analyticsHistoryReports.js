const users = ['activeUsers', 'totalUsers', 'newUsers'];
const traffic = [...users, 'sessions', 'engagedSessions', 'engagementRate', 'screenPageViews', 'userEngagementDuration'];
const friction = ['deadClicks', 'rageClicks', 'quickbacks', 'scriptErrors'];
const clarityMetrics = ['sessions', 'botSessions', 'averageScrollDepth', ...friction];

export const analyticsReports = Object.freeze({
  ga4: {
    daily: { dimensions: [], metrics: traffic },
    monthly: { dimensions: [], metrics: traffic },
    countries: { dimensions: ['countryId'], metrics: ['sessions', 'activeUsers'] },
    devices: { dimensions: ['deviceCategory'], metrics: ['sessions', 'activeUsers'] },
    channels: { dimensions: ['sessionDefaultChannelGroup'], metrics: ['sessions', 'engagedSessions'] },
    pages: { dimensions: ['pagePath'], metrics: ['screenPageViews'] },
    catalog_events: { dimensions: ['eventName'], metrics: ['eventCount'] },
  },
  clarity: {
    overview: { dimensions: [], metrics: clarityMetrics },
    devices: { dimensions: ['Device'], metrics: clarityMetrics },
    pages: { dimensions: ['URL'], metrics: clarityMetrics },
  },
  cloudflare: {
    requests: { dimensions: [], metrics: ['requests'] },
    hourly: { dimensions: ['datetimeHour'], metrics: ['requests'] },
    hosts: { dimensions: ['clientRequestHTTPHost'], metrics: ['requests'] },
    paths: { dimensions: ['clientRequestPath'], metrics: ['requests'] },
    countries: { dimensions: ['clientCountryName'], metrics: ['requests'] },
    status: { dimensions: ['edgeResponseStatus'], metrics: ['requests'] },
    cache: { dimensions: ['cacheStatus'], metrics: ['requests'] },
    security: { dimensions: ['action'], metrics: ['returnedEvents'] },
  },
});

export function reportDefinition(source, report) {
  if (!Object.hasOwn(analyticsReports, source)) return undefined;
  const reports = analyticsReports[source];
  return Object.hasOwn(reports, report) ? reports[report] : undefined;
}

export function metricDefinition(source, metric) {
  if (!Object.hasOwn(analyticsReports, source) ||
      !Object.values(analyticsReports[source]).some((report) => report.metrics.includes(metric))) return undefined;
  const unit = {
    activeUsers: 'users', totalUsers: 'users', newUsers: 'users', sessions: 'sessions',
    engagedSessions: 'sessions', engagementRate: 'ratio', screenPageViews: 'views',
    userEngagementDuration: 'seconds', averageScrollDepth: 'percent', botSessions: 'sessions',
    requests: 'requests', returnedEvents: 'returned_events',
  }[metric] ?? 'events';
  const aggregation = source === 'clarity' || ['returnedEvents', ...users, 'engagementRate'].includes(metric)
    ? 'provider_window' : 'disjoint_windows_only';
  return { unit, aggregation };
}
