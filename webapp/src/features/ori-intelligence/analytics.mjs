
/**
 * ORI Intelligence — DIG-05/C05
 * Read-only GA4 analytics adapter.
 * No provider credentials, no mock fallback.
 */

const SOURCE = 'ga4';
const SCOPE = '567368701';
const TZ = 'America/Sao_Paulo';
const DAY = 86400000;

const validCount = n =>
  Number.isSafeInteger(n) && n >= 0;

const validTime = t =>
  typeof t === 'string' && Number.isFinite(Date.parse(t));

function validSnapshot(s) {
  const c = s?.coverage;

  return (
    s?.source === SOURCE &&
    s?.scope === SCOPE &&
    s?.state === 'ok' &&
    s?.time_zone === TZ &&
    validTime(s.window_from) &&
    validTime(s.window_to) &&
    Array.isArray(s.rows) &&
    c?.provider === SOURCE &&
    c?.timeZone === TZ &&
    c.sampled === false &&
    c.thresholded === false &&
    c.truncated === false &&
    c.otherRow === false &&
    c.invalidMetric === false &&
    c.schemaRestricted === false &&
    c.discardedRows === 0 &&
    c.receivedRows === s.rows.length &&
    c.reportedRows === s.rows.length
  );
}

export async function readGa4(client, report, from, to) {
  const snapshots = [];
  const seen = new Set();

  for (let offset = 0; offset <= 1095; offset += 30) {
    const { data, error } = await client.rpc(
      'analytics_read',
      {
        p_source: SOURCE,
        p_scope: SCOPE,
        p_report: report,
        p_from: from,
        p_to: to,
        p_limit: 30,
        p_offset: offset
      }
    );

    if (
      error ||
      data?.source !== SOURCE ||
      data?.scope !== SCOPE ||
      data?.report !== report ||
      !Array.isArray(data.snapshots) ||
      data.snapshots.length > 30
    ) {
      throw Error('analytics_read');
    }

    for (const s of data.snapshots) {
      if (
        s.source !== SOURCE ||
        s.scope !== SCOPE ||
        s.report !== report ||
        !validTime(s.window_from) ||
        !validTime(s.window_to) ||
        Date.parse(s.window_from) < Date.parse(from) ||
        Date.parse(s.window_to) > Date.parse(to) ||
        Date.parse(s.window_to) <= Date.parse(s.window_from)
      ) {
        throw Error('analytics_scope');
      }

      const key = [
        Date.parse(s.window_from),
        Date.parse(s.window_to),
        s.window_kind,
        s.time_zone
      ].join('|');

      if (seen.has(key)) {
        throw Error('analytics_duplicate');
      }

      seen.add(key);
      snapshots.push(s);
    }

    if (data.snapshots.length < 30) {
      return {
        snapshots,
        late: data.late === true,
        lastRun: data.last_run ?? null,
        latestAttempt: data.latest_attempt ?? null
      };
    }
  }

  throw Error('analytics_pagination');
}

export function summarizeGa4(
  daily,
  events,
  from,
  to
) {
  const start = Date.parse(from);
  const end = Date.parse(to);
  const days = (end - start) / DAY;

  if (!Number.isInteger(days) || days < 1) {
    throw Error('analytics_window');
  }

  const values = {};
  const sparks = {};

  const status = {
    visitors: 'unavailable',
    sessions: 'unavailable',
    engagement: 'unavailable',
    views: 'unavailable',
    pdfs: 'unavailable'
  };

  const coverage = {};

  function collect(list, report, parse) {
    const points = [];
    let observed = 0;

    for (let t = start; t < end; t += DAY) {
      const matches = list.filter(s =>
        s.report === report &&
        s.window_kind === 'day' &&
        Date.parse(s.window_from) === t &&
        Date.parse(s.window_to) === t + DAY
      );

      if (
        matches.length !== 1 ||
        !validSnapshot(matches[0])
      ) {
        continue;
      }

      const value = parse(matches[0]);

      if (value === null) continue;

      observed++;

      points.push({
        date: new Date(t - 3 * 3600000)
          .toISOString().slice(0, 10),
        ...value
      });
    }

    coverage[report] = {
      expected: days,
      observed,
      complete: observed === days
    };

    return observed > 0 ? points : null;
  }

  const audience = collect(
    daily,
    'daily',
    s => {
      if (s.rows.length !== 1) return null;

      const m = s.rows[0]?.metrics;

      if (
        !validCount(m?.sessions) ||
        !validCount(m?.engagedSessions) ||
        m.engagedSessions > m.sessions
      ) {
        return null;
      }

      return {
        sessions: m.sessions,
        engagedSessions: m.engagedSessions
      };
    }
  );

  if (audience) {
    const sessions = audience.reduce(
      (a, p) => a + p.sessions, 0
    );

    const engaged = audience.reduce(
      (a, p) => a + p.engagedSessions, 0
    );

    values.sessions = sessions;
    status.sessions = coverage.daily.complete
  ? 'measured'
  : 'partial';

    sparks.sessions = audience.map(p => ({
      date: p.date,
      value: p.sessions
    }));

    if (sessions > 0) {
      values.engagement = 100 * engaged / sessions;
      status.engagement = coverage.daily.complete
  ? 'measured'
  : 'partial';

      sparks.engagement = audience.map(p => ({
        date: p.date,
        value: p.sessions > 0
          ? 100 * p.engagedSessions / p.sessions
          : null
      }));
    }
  }

  // Unique users must never be summed across days.
  const exact = daily.filter(s =>
    s.report === 'daily' &&
    validSnapshot(s) &&
    Date.parse(s.window_from) === start &&
    Date.parse(s.window_to) === end &&
    s.rows.length === 1 &&
    validCount(s.rows[0]?.metrics?.totalUsers)
  );

  if (exact.length === 1) {
    values.visitors = exact[0].rows[0].metrics.totalUsers;
    status.visitors = 'measured';
  }

  const activity = collect(
    events,
    'catalog_events',
    s => {
      const counts = new Map();

      for (const row of s.rows) {
        const name = row?.dimensions?.eventName;
        const count = row?.metrics?.eventCount;

        if (
          typeof name !== 'string' ||
          !validCount(count) ||
          counts.has(name)
        ) {
          return null;
        }

        counts.set(name, count);
      }

      return {
        views: counts.get('view_item') ?? 0,
        pdfs: counts.get('pdf_ready') ?? 0
      };
    }
  );

  if (activity) {
    for (const key of ['views', 'pdfs']) {
      values[key] = activity.reduce(
        (a, p) => a + p[key], 0
      );

      status[key] = coverage.catalog_events.complete
  ? 'measured'
  : 'partial';

      sparks[key] = activity.map(p => ({
        date: p.date,
        value: p[key]
      }));
    }
  }

  return { values, sparks, status, coverage };
}

export async function loadGa4(client, w) {
  const [daily, events] = await Promise.allSettled([
    readGa4(client, 'daily', w.previousFrom, w.to),
    readGa4(client, 'catalog_events', w.previousFrom, w.to)
  ]);

  const d = daily.status === 'fulfilled'
    ? daily.value.snapshots : [];

  const e = events.status === 'fulfilled'
    ? events.value.snapshots : [];

  return {
    current: summarizeGa4(d, e, w.from, w.to),
    previous: summarizeGa4(d, e, w.previousFrom, w.from),
    sources: {
      daily: daily.status === 'fulfilled'
        ? daily.value : null,
      events: events.status === 'fulfilled'
        ? events.value : null
    }
  };
}


/**
 * Daily GA4 time series.
 * Missing observations remain null.
 * Scope: GA4 property-wide.
 */
export function buildGa4Series(snapshots, w) {
  const start = Date.parse(w.from);

  return w.dates.map((date, i) => {
    const t = start + i * DAY;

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

    const matches = snapshots.filter(s =>
      s.report === 'daily' &&
      s.window_kind === 'day' &&
      Date.parse(s.window_from) === t &&
      Date.parse(s.window_to) === t + DAY
    );

    if (
      matches.length !== 1 ||
      !validSnapshot(matches[0]) ||
      matches[0].rows.length !== 1
    ) {
      return point;
    }

    const m = matches[0].rows[0]?.metrics;

    if (!m) return point;

    if (validCount(m.totalUsers)) {
      point.visitors = m.totalUsers;
    }

    if (validCount(m.sessions)) {
      point.sessions = m.sessions;
    }

    if (validCount(m.newUsers)) {
      point.newUsers = m.newUsers;
    }

    if (
      validCount(m.sessions) &&
      m.sessions > 0
    ) {
      if (
        validCount(m.engagedSessions) &&
        m.engagedSessions <= m.sessions
      ) {
        point.engagement =
          100 * m.engagedSessions / m.sessions;
      }

      if (
        Number.isFinite(m.userEngagementDuration) &&
        m.userEngagementDuration >= 0
      ) {
        point.avgTime =
          m.userEngagementDuration / m.sessions;
      }

      if (validCount(m.screenPageViews)) {
        point.pagesPerSession =
          m.screenPageViews / m.sessions;
      }
    }

    return point;
  });
}
