
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  summarizeGa4,
  readGa4,
  buildGa4Series
} from './analytics.mjs';

const DAY = 86400000;
const from = '2026-12-09T03:00:00.000Z';
const to = '2026-12-16T03:00:00.000Z';

function snapshot(report, day, rows, overrides = {}) {
  const start = Date.parse(from) + day * DAY;

  return {
    source: 'ga4',
    scope: '567368701',
    report,
    window_kind: 'day',
    window_from: new Date(start).toISOString(),
    window_to: new Date(start + DAY).toISOString(),
    time_zone: 'America/Sao_Paulo',
    state: 'ok',
    coverage: {
      provider: 'ga4',
      timeZone: 'America/Sao_Paulo',
      sampled: false,
      thresholded: false,
      truncated: false,
      otherRow: false,
      invalidMetric: false,
      schemaRestricted: false,
      discardedRows: 0,
      receivedRows: rows.length,
      reportedRows: rows.length
    },
    rows,
    ...overrides
  };
}

const daily = Array.from({ length: 7 }, (_, i) =>
  snapshot('daily', i, [{
    dimensions: {},
    metrics: {
      sessions: 10 + i * 10,
      engagedSessions: 5,
      totalUsers: 8
    }
  }])
);

const events = Array.from({ length: 7 }, (_, i) =>
  snapshot('catalog_events', i, [
    {
      dimensions: { eventName: 'view_item' },
      metrics: { eventCount: 20 }
    },
    {
      dimensions: { eventName: 'pdf_ready' },
      metrics: { eventCount: 2 }
    }
  ])
);

test('01 - complete daily sessions', () => {
  const r = summarizeGa4(daily, events, from, to);
  assert.equal(r.values.sessions, 280);
  assert.equal(r.status.sessions, 'measured');
  assert.equal(r.coverage.daily.observed, 7);
});

test('02 - weighted engagement', () => {
  const r = summarizeGa4(daily, events, from, to);
  assert.equal(r.values.engagement, 12.5);
});

test('03 - unique users are never summed', () => {
  const r = summarizeGa4(daily, events, from, to);
  assert.equal(r.values.visitors, undefined);
  assert.equal(r.status.visitors, 'unavailable');
});

test('04 - exact window unique users', () => {
  const exact = snapshot('daily', 0, [{
    dimensions: {},
    metrics: { totalUsers: 31 }
  }], {
    window_kind: 'range',
    window_to: to
  });

  const r = summarizeGa4(
    [...daily, exact], events, from, to
  );

  assert.equal(r.values.visitors, 31);
});

test('05 - complete product and PDF events', () => {
  const r = summarizeGa4(daily, events, from, to);
  assert.equal(r.values.views, 140);
  assert.equal(r.values.pdfs, 14);
});


test('06 - missing day returns partial observed values', () => {
  const r = summarizeGa4(
    daily.slice(0, 6), events, from, to
  );

  assert.equal(r.values.sessions, 210);
  assert.equal(r.status.sessions, 'partial');
  assert.equal(r.status.engagement, 'partial');
  assert.equal(r.coverage.daily.observed, 6);
  assert.equal(r.coverage.daily.complete, false);
  assert.equal(r.values.views, 140);
});

test('07 - incomplete event coverage returns partial values', () => {
  const r = summarizeGa4(
    daily, events.slice(0, 5), from, to
  );

  assert.equal(r.values.views, 100);
  assert.equal(r.values.pdfs, 10);
  assert.equal(r.status.views, 'partial');
  assert.equal(r.status.pdfs, 'partial');
  assert.equal(r.coverage.catalog_events.observed, 5);
  assert.equal(r.coverage.catalog_events.complete, false);
});

test('08 - sampled snapshot excluded from observed values', () => {
  const bad = daily.map((s, i) =>
    i === 0
      ? { ...s, coverage: { ...s.coverage, sampled: true } }
      : s
  );

  const r = summarizeGa4(bad, events, from, to);

  assert.equal(r.values.sessions, 270);
  assert.equal(r.status.sessions, 'partial');
  assert.equal(r.coverage.daily.observed, 6);
});

test('09 - duplicate day excluded from observed values', () => {
  const r = summarizeGa4(
    [...daily, daily[0]], events, from, to
  );

  assert.equal(r.values.sessions, 270);
  assert.equal(r.status.sessions, 'partial');
  assert.equal(r.coverage.daily.observed, 6);
});


test('10 - zero sessions does not define engagement', () => {
  const zero = daily.map(s => ({
    ...s,
    rows: [{
      dimensions: {},
      metrics: {
        sessions: 0,
        engagedSessions: 0
      }
    }]
  }));

  const r = summarizeGa4(zero, events, from, to);

  assert.equal(r.values.sessions, 0);
  assert.equal(r.values.engagement, undefined);
});

test('11 - RPC contract and scope', async () => {
  const client = {
    rpc: async (name, args) => {
      assert.equal(name, 'analytics_read');
      assert.equal(args.p_source, 'ga4');
      assert.equal(args.p_scope, '567368701');
      assert.equal(args.p_report, 'daily');
      assert.equal(args.p_from, from);
      assert.equal(args.p_to, to);

      return {
        data: {
          source: 'ga4',
          scope: '567368701',
          report: 'daily',
          snapshots: daily,
          late: false
        },
        error: null
      };
    }
  };

  const r = await readGa4(client, 'daily', from, to);
  assert.equal(r.snapshots.length, 7);
});

test('12 - RPC access error rejected', async () => {
  const client = {
    rpc: async () => ({
      data: null,
      error: { code: '42501' }
    })
  };

  await assert.rejects(
    () => readGa4(client, 'daily', from, to),
    /analytics_read/
  );
});

test('13 - RPC foreign scope rejected', async () => {
  const client = {
    rpc: async () => ({
      data: {
        source: 'ga4',
        scope: 'other',
        report: 'daily',
        snapshots: daily
      },
      error: null
    })
  };

  await assert.rejects(
    () => readGa4(client, 'daily', from, to)
  );
});

test('14 - civil dates preserved', () => {
  const r = summarizeGa4(daily, events, from, to);

  assert.equal(r.sparks.sessions[0].date, '2026-12-09');
  assert.equal(r.sparks.sessions[6].date, '2026-12-15');
});


test('15 - no coverage remains unavailable', () => {
  const r = summarizeGa4([], [], from, to);

  assert.deepEqual(r.values, {});
  assert.equal(r.status.sessions, 'unavailable');
  assert.equal(r.status.views, 'unavailable');
  assert.equal(r.coverage.daily.observed, 0);
});

test('16 - partial engagement uses observed sessions', () => {
  const r = summarizeGa4(
    daily.slice(0, 6), events, from, to
  );

  assert.ok(
    Math.abs(r.values.engagement - 100 * 30 / 210) < 1e-9
  );

  assert.equal(r.status.engagement, 'partial');
  assert.equal(r.values.visitors, undefined);
});

test('17 - missing dates are not fabricated', () => {
  const r = summarizeGa4(
    daily.filter((_, i) => i !== 3),
    events, from, to
  );

  assert.equal(r.sparks.sessions.length, 6);

  assert.equal(
    r.sparks.sessions.some(p => p.date === '2026-12-12'),
    false
  );

  assert.equal(r.status.sessions, 'partial');
});


const seriesWindow = {
  from,
  to,
  dates: Array.from({ length: 7 }, (_, i) =>
    `2026-12-${String(9 + i).padStart(2, '0')}`
  )
};

test('18 - daily series preserves complete calendar', () => {
  const r = buildGa4Series(daily, seriesWindow);

  assert.equal(r.length, 7);
  assert.equal(r[0].date, '2026-12-09');
  assert.equal(r[6].date, '2026-12-15');
  assert.equal(r[0].visitors, 8);
  assert.equal(r[0].sessions, 10);
  assert.equal(r[6].sessions, 70);
});

test('19 - missing day remains a null gap', () => {
  const r = buildGa4Series(
    daily.filter((_, i) => i !== 3),
    seriesWindow
  );

  assert.equal(r.length, 7);
  assert.equal(r[3].date, '2026-12-12');
  assert.equal(r[3].sessions, null);
  assert.equal(r[3].visitors, null);
  assert.equal(r[4].sessions, 50);
});

test('20 - daily derived metrics use correct denominators', () => {
  const s = snapshot('daily', 0, [{
    dimensions: {},
    metrics: {
      sessions: 10,
      engagedSessions: 7,
      totalUsers: 8,
      newUsers: 3,
      userEngagementDuration: 450,
      screenPageViews: 25
    }
  }]);

  const r = buildGa4Series([s], seriesWindow);

  assert.equal(r[0].engagement, 70);
  assert.equal(r[0].avgTime, 45);
  assert.equal(r[0].pagesPerSession, 2.5);
  assert.equal(r[0].newUsers, 3);
  assert.equal(r[0].returning, null);
});

test('21 - zero sessions leave ratios undefined', () => {
  const s = snapshot('daily', 0, [{
    dimensions: {},
    metrics: {
      sessions: 0,
      engagedSessions: 0,
      userEngagementDuration: 0,
      screenPageViews: 0
    }
  }]);

  const r = buildGa4Series([s], seriesWindow);

  assert.equal(r[0].sessions, 0);
  assert.equal(r[0].engagement, null);
  assert.equal(r[0].avgTime, null);
  assert.equal(r[0].pagesPerSession, null);
});

test('22 - invalid daily snapshot remains a gap', () => {
  const bad = {
    ...daily[0],
    coverage: {
      ...daily[0].coverage,
      sampled: true
    }
  };

  const r = buildGa4Series([bad], seriesWindow);

  assert.equal(r[0].sessions, null);
  assert.equal(r[0].visitors, null);
});
