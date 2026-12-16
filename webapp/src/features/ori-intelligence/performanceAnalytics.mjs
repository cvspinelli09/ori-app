/**
 * ORI Intelligence — DIG-05/C10/G
 * Infrastructure analytics adapter.
 *
 * Read-only persisted snapshots.
 * UTC daily windows.
 * Adaptive sampling estimates.
 * No provider credentials.
 * No external API calls.
 * No mock fallback.
 */

const SOURCE = 'cloudflare';
const SCOPE = 'bdb3741b4292c3f5b4151f055db41874';
const TZ = 'UTC';
const DAY = 86400000;

export const PERFORMANCE_REPORTS = Object.freeze([
  'requests',
  'hourly',
  'status',
  'cache',
  'security',
  'hosts',
  'countries',
  'paths'
]);

const validCount = n =>
  Number.isSafeInteger(n) && n >= 0;

const validTime = t =>
  typeof t === 'string' &&
  Number.isFinite(Date.parse(t));

export function performanceWindow(w) {
  const days = w?.days;

  if (
    !Number.isInteger(days) ||
    days < 1 ||
    days > 365 ||
    !validTime(w?.to)
  ) {
    throw Error('performance_window');
  }

  const end = Math.floor(
    Date.parse(w.to) / DAY
  ) * DAY;

  const start = end - days * DAY;

  return {
    from: new Date(start).toISOString(),
    to: new Date(end).toISOString(),
    previousFrom: new Date(
      start - days * DAY
    ).toISOString(),
    days,
    timeZone: TZ,
    dates: Array.from(
      { length: days },
      (_, i) => new Date(start + i * DAY)
        .toISOString().slice(0, 10)
    )
  };
}

export async function readPerformance(
  client,
  report,
  from,
  to
) {
  if (!PERFORMANCE_REPORTS.includes(report)) {
    throw Error('performance_report');
  }

  const snapshots = [];
  const seen = new Set();

  for (
    let offset = 0;
    offset <= 1095;
    offset += 30
  ) {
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
      throw Error('performance_read');
    }

    for (const s of data.snapshots) {
      if (
        s.source !== SOURCE ||
        s.scope !== SCOPE ||
        s.report !== report ||
        s.time_zone !== TZ ||
        s.window_kind !== 'day' ||
        !validTime(s.window_from) ||
        !validTime(s.window_to)
      ) {
        throw Error('performance_scope');
      }

      const start = Date.parse(s.window_from);
      const end = Date.parse(s.window_to);

      if (
        start < Date.parse(from) ||
        end > Date.parse(to) ||
        start % DAY !== 0 ||
        end - start !== DAY
      ) {
        throw Error('performance_window');
      }

      if (seen.has(start)) {
        throw Error('performance_duplicate');
      }

      seen.add(start);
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

  throw Error('performance_pagination');
}

function validSnapshot(s, allowPartial = false) {
  const c = s?.coverage;

  return (
    s?.source === SOURCE &&
    s?.scope === SCOPE &&
    s?.time_zone === TZ &&
    s?.window_kind === 'day' &&
    PERFORMANCE_REPORTS.includes(s.report) &&
    (
      s.state === 'ok' ||
      (allowPartial && s.state === 'partial')
    ) &&
    validTime(s.window_from) &&
    validTime(s.window_to) &&
    Date.parse(s.window_from) % DAY === 0 &&
    Date.parse(s.window_to) -
      Date.parse(s.window_from) === DAY &&
    Array.isArray(s.rows) &&
    c?.sampling === 'adaptive' &&
    c?.truncated === false &&
    (
      s.report === 'security'
        ? c.dataset === 'firewallEventsAdaptive' &&
          c.observedEventsOnly === true
        : c.dataset === 'httpRequestsAdaptiveGroups' &&
          validCount(c.receivedRows) &&
          validCount(c.discardedRows) &&
          c.receivedRows ===
            s.rows.length + c.discardedRows &&
          (
            s.state === 'partial' ||
            c.discardedRows === 0
          )
    )
  );
}

function sumValues(values) {
  if (
    !values.length ||
    !values.every(validCount)
  ) {
    return null;
  }

  const total = values.reduce(
    (sum, value) => sum + value,
    0
  );

  return validCount(total) ? total : null;
}

function percentage(value, total) {
  return (
    validCount(value) &&
    validCount(total) &&
    total > 0 &&
    value <= total
  )
    ? 100 * value / total
    : null;
}

function parseRequests(s) {
  if (
    !validSnapshot(s) ||
    s.rows.length !== 1
  ) {
    return null;
  }

  const value = s.rows[0]?.metrics?.requests;

  return validCount(value) ? value : null;
}

function parseDistribution(
  s,
  dimension,
  metric = 'requests',
  allowPartial = false
) {
  if (!validSnapshot(s, allowPartial)) {
    return null;
  }

  const result = new Map();

  for (const row of s.rows) {
    const raw = row.dimensions?.[dimension];
    const value = row.metrics?.[metric];

    if (
      raw == null ||
      !String(raw).trim() ||
      !validCount(value)
    ) {
      return null;
    }

    const key = String(raw);

    if (result.has(key)) return null;

    result.set(key, value);
  }

  return result.size ? result : null;
}

function parseStatus(s) {
  const distribution = parseDistribution(
    s,
    'edgeResponseStatus'
  );

  if (!distribution) return null;

  const result = {
    http1xx: 0,
    http2xx: 0,
    http3xx: 0,
    http4xx: 0,
    http5xx: 0,
    total: 0,
    codes: []
  };

  for (const [code, value] of distribution) {
    if (!/^[1-5]\d{2}$/.test(code)) {
      return null;
    }

    const key = `http${code[0]}xx`;

    result[key] += value;
    result.total += value;

    result.codes.push({
      name: code,
      value
    });
  }

  return result;
}

function parseCache(s) {
  const distribution = parseDistribution(
    s,
    'cacheStatus'
  );

  if (!distribution) return null;

  const total = sumValues(
    [...distribution.values()]
  );

  if (total === null) return null;

  return {
    total,
    hits: distribution.get('hit') ?? 0,
    rows: [...distribution].map(
      ([name, value]) => ({ name, value })
    )
  };
}

function parseSecurity(s) {
  const distribution = parseDistribution(
    s,
    'action',
    'returnedEvents'
  );

  if (!distribution) return null;

  const total = sumValues(
    [...distribution.values()]
  );

  if (total === null) return null;

  if (
    !validCount(s.coverage.receivedRows) ||
    total !== s.coverage.receivedRows
  ) {
    return null;
  }

  return {
    total,
    blocks: distribution.get('block') ?? 0,
    rows: [...distribution].map(
      ([name, value]) => ({ name, value })
    )
  };
}

function parseHourly(s) {
  const distribution = parseDistribution(
    s,
    'datetimeHour'
  );

  if (!distribution) return null;

  const start = Date.parse(s.window_from);
  const hours = new Map();

  for (const [key, value] of distribution) {
    const time = Date.parse(key);

    if (
      !Number.isFinite(time) ||
      time < start ||
      time >= start + DAY ||
      time % 3600000 !== 0
    ) {
      return null;
    }

    const hour = new Date(time).getUTCHours();

    if (hours.has(hour)) return null;

    hours.set(hour, value);
  }

  return Array.from(
    { length: 24 },
    (_, hour) => ({
      hour,
      value: hours.get(hour) ?? null
    })
  );
}

function mergeRankings(groups) {
  const result = new Map();

  for (const rows of groups) {
    for (const row of rows ?? []) {
      result.set(
        row.name,
        (result.get(row.name) ?? 0) + row.value
      );
    }
  }

  return [...result]
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) =>
      b.value - a.value ||
      a.name.localeCompare(b.name, 'pt-BR')
    );
}

function summarizePerformance(sources, from, to) {
  const start = Date.parse(from);
  const end = Date.parse(to);
  const days = (end - start) / DAY;

  const series = [];
  const coverage = {};
  const values = {};
  const status = {};

  const indexes = Object.fromEntries(
    PERFORMANCE_REPORTS.map(report => [
      report,
      new Map(
        (sources[report]?.snapshots ?? []).map(
          s => [Date.parse(s.window_from), s]
        )
      )
    ])
  );

  const daily = [];

  for (let t = start; t < end; t += DAY) {
    const requests = parseRequests(
      indexes.requests.get(t)
    );

    const http = parseStatus(
      indexes.status.get(t)
    );

    const cache = parseCache(
      indexes.cache.get(t)
    );

    const security = parseSecurity(
      indexes.security.get(t)
    );

    const hourly = parseHourly(
      indexes.hourly.get(t)
    );

    const hostsSnapshot = indexes.hosts.get(t);

    const hosts = parseDistribution(
      hostsSnapshot,
      'clientRequestHTTPHost',
      'requests',
      true
    );

    daily.push({
      date: new Date(t)
        .toISOString().slice(0, 10),

      requests,
      http,
      cache,
      security,
      hourly,

      hosts: hosts
        ? [...hosts].map(
            ([name, value]) => ({ name, value })
          )
        : null,

      hostsPartial:
        hostsSnapshot?.state === 'partial'
    });
  }

  function aggregate(key, getter) {
    const observed = daily
      .map(getter)
      .filter(validCount);

    const value = sumValues(observed);

    values[key] = value;

    coverage[key] = {
      expected: days,
      observed: observed.length,
      complete: observed.length === days
    };

    status[key] = value === null
      ? 'unavailable'
      : observed.length === days
        ? 'measured'
        : 'partial';
  }

  aggregate('requests', d => d.requests);

  for (const key of [
    'http2xx',
    'http3xx',
    'http4xx',
    'http5xx'
  ]) {
    aggregate(key, d => d.http?.[key]);
  }

  aggregate('httpTotal', d => d.http?.total);
  aggregate('cacheHits', d => d.cache?.hits);
  aggregate('cacheTotal', d => d.cache?.total);
  aggregate('blocks', d => d.security?.blocks);

  values.errorRate = percentage(
    values.http5xx,
    values.httpTotal
  );

  values.cacheHitRate = percentage(
    values.cacheHits,
    values.cacheTotal
  );

  coverage.errorRate = {
    ...coverage.httpTotal
  };

  coverage.cacheHitRate = {
    ...coverage.cacheTotal
  };

  status.errorRate =
    values.errorRate === null
      ? 'unavailable'
      : status.httpTotal;

  status.cacheHitRate =
    values.cacheHitRate === null
      ? 'unavailable'
      : status.cacheTotal;

  for (const d of daily) {
    series.push({
      date: d.date,
      requests: d.requests,

      http2xx: d.http?.http2xx ?? null,
      http3xx: d.http?.http3xx ?? null,
      http4xx: d.http?.http4xx ?? null,
      http5xx: d.http?.http5xx ?? null,

      errorRate: percentage(
        d.http?.http5xx,
        d.http?.total
      ),

      cacheHitRate: percentage(
        d.cache?.hits,
        d.cache?.total
      ),

      blocks: d.security?.blocks ?? null
    });
  }

  const httpCodes = mergeRankings(
    daily.map(d => d.http?.codes)
  );

  const cacheStatuses = mergeRankings(
    daily.map(d => d.cache?.rows)
  );

  const securityActions = mergeRankings(
    daily.map(d => d.security?.rows)
  );

  const hosts = mergeRankings(
    daily.map(d => d.hosts)
  );

  const hours = Array.from(
    { length: 24 },
    (_, hour) => {
      const observed = daily
        .map(d => d.hourly?.[hour]?.value)
        .filter(validCount);

      return {
        hour,
        value: sumValues(observed),
        observedDays: observed.length
      };
    }
  );

  const observedDates = daily
    .filter(d => validCount(d.requests))
    .map(d => d.date);

  const hostDays = daily.filter(
    d => d.hosts !== null
  );

  return {
    values,
    status,
    coverage,
    series,

    distributions: {
      httpCodes,
      cacheStatuses,
      securityActions,
      hosts,
      hours
    },

    distributionCoverage: {
      hosts: {
        expected: days,
        observed: hostDays.length,
        partial: hostDays.some(
          d => d.hostsPartial
        )
      },

      hourly: {
        expected: days,
        observed: daily.filter(
          d => d.hourly !== null
        ).length
      }
    },

    observedFrom: observedDates[0] ?? null,

    observedTo:
      observedDates[observedDates.length - 1]
        ?? null,

    observedDays: observedDates.length,
    expectedDays: days
  };
}

export async function loadPerformanceAnalytics(
  client,
  w
) {
  const window = performanceWindow(w);

  const sources = {};
  const errors = [];

  // Bounded concurrency against persisted data.
  for (
    let i = 0;
    i < PERFORMANCE_REPORTS.length;
    i += 3
  ) {
    const batch = PERFORMANCE_REPORTS.slice(
      i,
      i + 3
    );

    const results = await Promise.allSettled(
      batch.map(report =>
        readPerformance(
          client,
          report,
          window.previousFrom,
          window.to
        )
      )
    );

    results.forEach((result, j) => {
      const report = batch[j];

      if (result.status === 'fulfilled') {
        sources[report] = result.value;
      } else {
        sources[report] = null;
        errors.push(report);
      }
    });
  }

  return {
    window,

    current: summarizePerformance(
      sources,
      window.from,
      window.to
    ),

    previous: summarizePerformance(
      sources,
      window.previousFrom,
      window.from
    ),

    errors,

    scope: 'zone',

    timeZone: TZ,

    estimatedTraffic: true
  };
}