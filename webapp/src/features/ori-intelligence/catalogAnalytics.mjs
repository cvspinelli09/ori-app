/**
 * ORI Intelligence — DIG-05/C10
 * Catalog-scoped analytics adapter.
 * Read-only Supabase RPC consumption.
 * No provider calls, fixed dates or mock data.
 */

const PROPERTY = '567368701';
const SCOPE = 'catalog_host_path_filtered';
const TZ = 'America/Sao_Paulo';
const DAY = 86400000;

export const CATALOG_PERIODS = {
  '7d': 7,
  '15d': 15,
  '30d': 30,
  '90d': 90,
  '6m': 180,
  '12m': 365
};

export const CATALOG_REPORTS = [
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
];

const count = n =>
  Number.isSafeInteger(n) && n >= 0;

const numeric = n =>
  Number.isFinite(n) && n >= 0;

const dateMs = date =>
  Date.parse(`${date}T00:00:00Z`);

const iso = ms =>
  new Date(ms).toISOString().slice(0, 10);

function validDate(date) {
  return (
    typeof date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(dateMs(date)) &&
    iso(dateMs(date)) === date
  );
}

function validWindow(from, to, days) {
  return (
    validDate(from) &&
    validDate(to) &&
    (dateMs(to) - dateMs(from)) / DAY + 1 === days
  );
}

export async function discoverCatalogWindows(client) {
  const { data, error } = await client.rpc(
    'analytics_catalog_windows'
  );

  if (
    error ||
    data?.propertyId !== PROPERTY ||
    data?.scope !== SCOPE ||
    data?.timeZone !== TZ ||
    !Array.isArray(data.windows)
  ) {
    throw Error('catalog_windows');
  }

  const windows = {};
  const allowed = Object.values(CATALOG_PERIODS);

  for (const w of data.windows) {
    if (
      !allowed.includes(w.periodDays) ||
      windows[w.periodDays] ||
      !validWindow(
        w.windowFrom,
        w.windowTo,
        w.periodDays
      ) ||
      !validWindow(
        w.previousFrom,
        w.previousTo,
        w.periodDays
      ) ||
      dateMs(w.previousTo) + DAY !==
        dateMs(w.windowFrom) ||
      !Number.isFinite(Date.parse(w.extractedAt))
    ) {
      throw Error('catalog_window_invalid');
    }

    windows[w.periodDays] = w;
  }

  return windows;
}

export async function readCatalogReport(
  client,
  report,
  days,
  from,
  to
) {
  if (
    !CATALOG_REPORTS.includes(report) ||
    !Object.values(CATALOG_PERIODS).includes(days) ||
    !validWindow(from, to, days)
  ) {
    throw Error('catalog_parameters');
  }

  const { data, error } = await client.rpc(
    'analytics_catalog_read',
    {
      p_report: report,
      p_period_days: days,
      p_window_from: from,
      p_window_to: to
    }
  );

  if (error) {
    throw Error('catalog_read');
  }

  if (data?.state === 'unavailable') {
    return null;
  }

  const c = data?.coverage;

  if (
    data?.propertyId !== PROPERTY ||
    data?.scope !== SCOPE ||
    data?.report !== report ||
    data?.periodDays !== days ||
    data?.windowFrom !== from ||
    data?.windowTo !== to ||
    data?.complete !== true ||
    !['ok', 'no_data'].includes(data?.state) ||
    !Array.isArray(data?.rows) ||
    c?.timeZone !== TZ ||
    c?.timeZoneVerified !== true ||
    c?.sampled !== false ||
    c?.thresholded !== false ||
    c?.otherRow !== false ||
    c?.schemaRestricted !== false ||
    c?.stableRowCount !== true ||
    c?.duplicateRows !== 0 ||
    c?.invalidRows !== 0 ||
    c?.reportedRows !== data.rows.length ||
    c?.receivedRows !== data.rows.length ||
    (
      data.state === 'ok'
        ? data.rows.length === 0
        : data.rows.length !== 0
    )
  ) {
    throw Error('catalog_snapshot_invalid');
  }

  return data;
}

export function reportRows(snapshot) {
  return snapshot?.state === 'ok' &&
    Array.isArray(snapshot.rows)
      ? snapshot.rows
      : [];
}

function eventCounts(snapshot) {
  if (snapshot?.state !== 'ok') return null;

  const result = new Map();

  for (const row of reportRows(snapshot)) {
    const name = row?.dimensions?.eventName;
    const value = row?.metrics?.eventCount;

    if (
      typeof name !== 'string' ||
      !count(value) ||
      result.has(name)
    ) {
      return null;
    }

    result.set(name, value);
  }

  return result;
}

export function summarizeCatalog(reports) {
  const values = {};
  const status = {
    visitors: 'unavailable',
    sessions: 'unavailable',
    engagement: 'unavailable',
    views: 'unavailable',
    pdfs: 'unavailable'
  };

  const audience = reportRows(
    reports.catalog_audience
  );

  function set(key, value) {
    values[key] = value;
    status[key] = 'measured';
  }

  if (audience.length === 1) {
    const m = audience[0]?.metrics;

    if (count(m?.totalUsers)) {
      set('visitors', m.totalUsers);
    }

    if (count(m?.sessions)) {
      set('sessions', m.sessions);
    }

    if (
      count(m?.sessions) &&
      m.sessions > 0 &&
      count(m?.engagedSessions) &&
      m.engagedSessions <= m.sessions
    ) {
      set(
        'engagement',
        100 * m.engagedSessions / m.sessions
      );
    }
  }

  // DIG-05 — Audience indicators

  if (audience.length === 1) {
    const m = audience[0]?.metrics;

    if (count(m?.newUsers)) {
      set('newUsers', m.newUsers);
    }

    if (count(m?.engagedSessions) &&
        count(m?.sessions) &&
        m.engagedSessions <= m.sessions) {
      set('engagedSessions', m.engagedSessions);
    }

    if (count(m?.sessions) && m.sessions > 0) {

      if (numeric(m?.userEngagementDuration)) {
        set(
          'avgTime',
          m.userEngagementDuration / m.sessions
        );
      }

      if (count(m?.screenPageViews)) {
        set(
          'pagesPerSession',
          m.screenPageViews / m.sessions
        );
      }
    }
  }

  const recurrence = reportRows(
    reports.catalog_recurrence
  );

  const returningRow = recurrence.filter(
    r => String(
      r.dimensions?.newVsReturning ?? ''
    ).toLowerCase() === 'returning'
  );

  if (
    returningRow.length === 1 &&
    count(returningRow[0]?.metrics?.activeUsers)
  ) {
    set(
      'returning',
      returningRow[0].metrics.activeUsers
    );
  }

  for (const key of [
    'newUsers',
    'returning',
    'engagedSessions',
    'avgTime',
    'pagesPerSession'
  ]) {
    if (!Object.hasOwn(status, key)) {
      status[key] = 'unavailable';
    }
  }

  const events = eventCounts(
    reports.catalog_events
  );

  if (events) {
    set('views', events.get('view_item') ?? 0);
    set('pdfs', events.get('pdf_ready') ?? 0);
  }

  return { values, status };
}

function normalizeDate(value) {
  if (
    typeof value === 'string' &&
    /^\d{8}$/.test(value)
  ) {
    return (
      value.slice(0, 4) + '-' +
      value.slice(4, 6) + '-' +
      value.slice(6, 8)
    );
  }

  return value;
}

export function buildCatalogSeries(snapshot, w) {
  const rows = new Map();

  for (const row of reportRows(snapshot)) {
    const date = normalizeDate(
      row?.dimensions?.date
    );

    if (
      !validDate(date) ||
      date < w.windowFrom ||
      date > w.windowTo ||
      rows.has(date)
    ) {
      throw Error('catalog_daily_invalid');
    }

    rows.set(date, row.metrics);
  }

  return Array.from(
    { length: w.periodDays },
    (_, i) => {
      const date = iso(
        dateMs(w.windowFrom) + i * DAY
      );

      const point = {
        date,
        visitors: null,
        sessions: null,
        engagement: null,
        avgTime: null,
        pagesPerSession: null,
        newUsers: null,
        returning: null
      };

      const m = rows.get(date);

      if (!m) return point;

      if (count(m.totalUsers)) {
        point.visitors = m.totalUsers;
      }

      if (count(m.sessions)) {
        point.sessions = m.sessions;
      }

      if (count(m.newUsers)) {
        point.newUsers = m.newUsers;
      }

      if (count(m.sessions) && m.sessions > 0) {
        if (
          count(m.engagedSessions) &&
          m.engagedSessions <= m.sessions
        ) {
          point.engagement =
            100 * m.engagedSessions / m.sessions;
        }

        if (numeric(m.userEngagementDuration)) {
          point.avgTime =
            m.userEngagementDuration / m.sessions;
        }

        if (count(m.screenPageViews)) {
          point.pagesPerSession =
            m.screenPageViews / m.sessions;
        }
      }

      return point;
    }
  );
}

export async function loadCatalogAnalytics(
  client,
  period,
  requestedReports = CATALOG_REPORTS
) {
  const days = CATALOG_PERIODS[period];

  if (!days) {
    throw Error('catalog_period_unsupported');
  }

  const windows = await discoverCatalogWindows(client);
  const w = windows[days];

  if (!w) {
    throw Error('catalog_window_unavailable');
  }

  const reports = [...new Set(requestedReports)];

  if (
    reports.some(
      report => !CATALOG_REPORTS.includes(report)
    )
  ) {
    throw Error('catalog_report_unsupported');
  }

  const current = {};
  const previous = {};
  const errors = [];

  // Controlled concurrency against Supabase only.
  for (let i = 0; i < reports.length; i += 3) {
    const group = reports.slice(i, i + 3);

    await Promise.all(
      group.map(async report => {
        const results = await Promise.allSettled([
          readCatalogReport(
            client,
            report,
            days,
            w.windowFrom,
            w.windowTo
          ),
          readCatalogReport(
            client,
            report,
            days,
            w.previousFrom,
            w.previousTo
          )
        ]);

        for (let j = 0; j < results.length; j++) {
          const target = j === 0
            ? current : previous;

          const result = results[j];

          target[report] =
            result.status === 'fulfilled'
              ? result.value : null;

          if (result.status === 'rejected') {
            errors.push({
              report,
              position: j === 0
                ? 'current' : 'previous'
            });
          }
        }
      })
    );
  }

  const series = buildCatalogSeries(
    current.catalog_daily,
    w
  );

  const currentSummary = summarizeCatalog(current);
  const previousSummary = summarizeCatalog(previous);

  const sparks = {};

  for (const key of [
    'visitors',
    'sessions',
    'engagement'
  ]) {
    sparks[key] = series.map(point => ({
      date: point.date,
      value: point[key]
    }));
  }

  return {
    scope: SCOPE,
    propertyId: PROPERTY,
    timeZone: TZ,
    window: w,
    availableWindows: windows,
    current: currentSummary,
    previous: previousSummary,
    series,
    sparks,
    reports: { current, previous },
    audienceProfile: {
      current: buildAudienceProfile(current),
      previous: buildAudienceProfile(previous)
    },
    errors
  };
}

// DIG-05 — Audience dimension rankings

export function buildAudienceRanking(
  snapshot,
  dimension,
  metric
) {
  return reportRows(snapshot)
    .map(row => ({
      name: row.dimensions?.[dimension],
      code: row.dimensions?.countryId ?? null,
      value: row.metrics?.[metric]
    }))
    .filter(row =>
      typeof row.name === 'string' &&
      row.name.trim() !== '' &&
      numeric(row.value)
    )
    .sort((a, b) =>
      b.value - a.value ||
      a.name.localeCompare(b.name, 'pt-BR')
    );
}

export function buildAudienceProfile(reports) {
  return {
    acquisition: buildAudienceRanking(
      reports.catalog_acquisition,
      'sessionDefaultChannelGroup',
      'sessions'
    ),

    devices: buildAudienceRanking(
      reports.catalog_devices,
      'deviceCategory',
      'sessions'
    ),

    recurrence: buildAudienceRanking(
      reports.catalog_recurrence,
      'newVsReturning',
      'activeUsers'
    ),

    countries: buildAudienceRanking(
      reports.catalog_countries,
      'country',
      'sessions'
    ),

    countriesUsers: buildAudienceRanking(
      reports.catalog_countries,
      'country',
      'activeUsers'
    )
  };
}