import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { events } from '../../src/lib/analytics/contract.js';
import { CollectionError, DAY_MS, errorClass, errorCode, jsonClient, propertyCalendar, utcWindow } from '../../analytics/worker/core.js';
import { collectGa4, serviceAccountToken } from '../../analytics/worker/ga4.js';
import { collectClarity, normalizeClarity } from '../../analytics/worker/clarity.js';
import { collectCloudflare } from '../../analytics/worker/cloudflare.js';
import { runCollection, scheduledCollection } from '../../analytics/worker/index.js';
import { supabaseStorage } from '../../analytics/worker/storage.js';
import { securityIndicators, securityPeriod } from '../../src/lib/analyticsSecurityContract.js';
import { analyticsHistoryStatus, readAnalyticsHistory, readAnalyticsMetric } from '../../src/lib/analyticsHistoryReader.js';

const now = Date.parse('2026-12-04T04:05:00Z');
const scope = 'ori-test';
const hosts = ['ori.test'];
const window = utcWindow(now - DAY_MS, now, 'rolling_24h');
const traffic = (rows) => ({ metricName: 'Traffic', information: rows });

test('calendar maps the exact provider window, including midnight skipped by DST', () => {
  const calendar = propertyCalendar('America/Sao_Paulo');
  const day = Date.parse('2018-11-04');
  const report = calendar.window(day, day + DAY_MS, 'day');
  assert.equal(report.startDate, '2018-11-04');
  assert.equal(report.endDate, '2018-11-04');
  assert.equal(report.from, '2018-11-04T03:00:00.000Z');
  assert.equal(report.to, '2018-11-05T02:00:00.000Z');
  assert.equal(Date.parse(report.to) - Date.parse(report.from), 23 * 3600000);
  const la = propertyCalendar('America/Los_Angeles');
  assert.equal(la.date(now), Date.parse('2026-12-03'));
});

async function keyPair() {
  const generated = await crypto.subtle.generateKey({
    name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, hash: 'SHA-256', publicExponent: Uint8Array.of(1, 0, 1),
  }, true, ['sign', 'verify']);
  const pem = Buffer.from(await crypto.subtle.exportKey('pkcs8', generated.privateKey)).toString('base64');
  return { publicKey: generated.publicKey, env: {
    GOOGLE_SERVICE_ACCOUNT_EMAIL: 'fixture@example.invalid',
    GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: `-----BEGIN PRIVATE KEY-----\n${pem}\n-----END PRIVATE KEY-----`,
  } };
}

test('Google JWT is signed with a temporary fixture key and uses only analytics.readonly', async () => {
  const keys = await keyPair();
  const seen = await serviceAccountToken(keys.env, async (url, options) => {
    assert.equal(url, 'https://oauth2.googleapis.com/token');
    assert.equal(options.body.get('grant_type'), 'urn:ietf:params:oauth:grant-type:jwt-bearer');
    const [header, claims, signature] = options.body.get('assertion').split('.');
    assert.equal(JSON.parse(Buffer.from(header, 'base64url')).alg, 'RS256');
    const data = JSON.parse(Buffer.from(claims, 'base64url'));
    assert.equal(data.scope, 'https://www.googleapis.com/auth/analytics.readonly');
    assert.equal(data.aud, url);
    assert.equal(data.exp - data.iat, 900);
    assert.equal(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', keys.publicKey, Buffer.from(signature, 'base64url'),
      Buffer.from(`${header}.${claims}`)), true);
    return { access_token: 'offline-token' };
  }, now);
  assert.equal(seen, 'offline-token');
  await assert.rejects(serviceAccountToken({ ...keys.env, GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: 'bad-key' },
    () => assert.fail('bad key must not reach OAuth'), now), { code: 'oauth_signing' });
});

test('GA checks compatibility, pages ordered results, keeps monthly uniques and captures partial metadata', async () => {
  const keys = await keyPair();
  const calls = [];
  const results = [];
  await collectGa4({ env: { ...keys.env, GA4_PROPERTY_ID: '123', GA4_PROPERTY_TIME_ZONE: 'UTC', GA4_REVISION_DAYS: '1' },
    scheduledTime: now, now: () => now, emit: (result) => results.push(result), request: async (url, options) => {
      if (url === 'https://oauth2.googleapis.com/token') return { access_token: 'offline-token' };
      assert.ok(url.startsWith('https://analyticsdata.googleapis.com/v1beta/properties/123:'));
      assert.equal(options.headers.Authorization, 'Bearer offline-token');
      const body = JSON.parse(options.body);
      if (url.endsWith(':checkCompatibility')) {
        const entries = (items, key) => items.map(({ name }) => ({
          [key]: { apiName: name },
          compatibility: name === 'deviceCategory' ? 'INCOMPATIBLE' : 'COMPATIBLE',
        }));
        return { dimensionCompatibilities: entries(body.dimensions, 'dimensionMetadata'),
          metricCompatibilities: entries(body.metrics, 'metricMetadata') };
      }
      calls.push(body);
      assert.equal(body.returnPropertyQuota, true);
      const name = body.dimensions[0]?.name;
      const monthly = body.dateRanges[0].startDate !== body.dateRanges[0].endDate;
      const value = !name && monthly ? '3' : '0';
      const row = (dimensionValue) => ({
        dimensionValues: name ? [{ value: dimensionValue }] : [],
        metricValues: body.metrics.map(({ name: metric }) => ({ value: metric === 'engagementRate' ? '0.5' : value })),
      });
      const entries = name === 'countryId' ? [row(body.offset === '0' ? 'BR' : 'US')] :
        name === 'eventName' ? [row('family_viewed')] :
          name === 'pagePath' ? [row('/catalogo?email=private@example.invalid')] :
            name ? [row('Direct')] : [row()];
      if (name === 'eventName') assert.deepEqual(body.dimensionFilter.filter.inListFilter.values,
        Object.keys(events).filter((name) => name !== 'page_view'));
      return { metricHeaders: body.metrics, dimensionHeaders: body.dimensions, rows: entries,
        rowCount: name === 'countryId' ? 2 : 1, metadata: { timeZone: 'UTC', subjectToThresholding: name === 'countryId' } };
    } });
  const get = (name) => results.find((item) => item.report === name);
  assert.equal(get('daily').rows[0].metrics.activeUsers, 0);
  assert.equal(get('monthly').rows[0].metrics.activeUsers, 3);
  assert.equal(get('monthly').state, 'ok');
  assert.deepEqual(calls.find((body) => body.dateRanges[0].startDate === '2026-11-01').dateRanges,
    [{ startDate: '2026-11-01', endDate: '2026-11-30' }]);
  assert.equal(get('countries').state, 'partial');
  assert.deepEqual(get('countries').rows.map((row) => row.dimensions.countryId), ['BR', 'US']);
  assert.equal(get('devices').state, 'unavailable');
  assert.equal(get('pages').coverage.discardedRows, 1);
  assert.doesNotMatch(JSON.stringify(results), /private@example/);
});

test('Clarity preserves rolling windows, reserves every call and stops on quota refusal', async () => {
  const collected = [];
  let reservations = 0;
  let providerCalls = 0;
  await collectClarity({ env: { CLARITY_EXPORT_API_TOKEN: 'offline-token', CLARITY_WINDOW_DAYS: '2' }, hosts,
    now: () => now + providerCalls * 1000, emit: (result) => collected.push(result),
    reserveClarity: async () => ++reservations < 3,
    request: async (url, options, retries) => {
      providerCalls++;
      assert.equal(options.headers.Authorization, 'Bearer offline-token');
      assert.equal(retries, 0);
      assert.equal(new URL(url).searchParams.get('numOfDays'), '2');
      assert.equal(new URL(url).searchParams.get('dimension1'), providerCalls === 2 ? 'Device' : null);
      return [traffic([{ totalSessionCount: '0', totalBotSessionCount: '0', Device: 'Mobile' }])];
    } });
  assert.equal(providerCalls, 2);
  assert.equal(reservations, 3);
  assert.equal(collected[0].window.kind, 'rolling_48h');
  assert.equal(Date.parse(collected[1].window.to) - Date.parse(collected[0].window.to), 1000);
  assert.equal(collected[0].rows[0].metrics.sessions, 0);
  assert.equal(collected[2].error, 'rate_limit');
  assert.equal(collected[2].window, null);
});

test('Clarity handles explicit zeros, privacy drop, report gaps, and unpaginated caps', () => {
  const rows = Array.from({ length: 1000 }, (_, index) => ({
    Url: index === 0 ? 'https://ori.test/catalogo' : `https://ori.test/catalogo?secret=${index}`,
    sessionsWithMetricPercentage: 25, subTotal: '2', email: 'private@example.invalid',
  }));
  const result = normalizeClarity([
    traffic([{ Url: 'https://ori.test/catalogo', totalSessionCount: '0', totalBotSessionCount: '0' }]),
    { metricName: 'RageClickCount', information: rows },
    { metricName: 'ScrollDepth', information: [{ Url: 'https://ori.test/catalogo', averageScrollDepth: 74 }] },
  ], 'pages', window, hosts);
  assert.deepEqual(result.rows, [{ dimensions: { URL: '/catalogo' },
    metrics: { sessions: 0, botSessions: 0, rageClicks: 2, averageScrollDepth: 74 } }]);
  assert.equal(result.state, 'partial');
  assert.equal(result.coverage.truncated, true);
  assert.equal(result.coverage.discardedRows, 999);
  assert.equal(result.coverage.missingSections.includes('DeadClickCount'), true);
  assert.equal(normalizeClarity([], 'overview', window, hosts).state, 'no_data');
  assert.doesNotMatch(JSON.stringify(result), /secret|private@example/);
});

test('Cloudflare validates zone capabilities, flags GraphQL 200 errors, bounds sets and reports sampling', async () => {
  const results = [];
  const settings = { httpRequestsAdaptiveGroups: { enabled: true, maxPageSize: 2, maxDuration: 86400,
    notOlderThan: 3 * 86400, availableFields: ['count', 'dimensions_edgeResponseStatus',
      'dimensions_clientRequestPath', 'avg_sampleInterval'] },
  firewallEventsAdaptive: { enabled: true, maxPageSize: 2, maxDuration: 86400, notOlderThan: 86400,
    availableFields: ['action'] } };
  await collectCloudflare({ env: { CLOUDFLARE_ZONE_ID: 'a'.repeat(32), CLOUDFLARE_ANALYTICS_API_TOKEN: 'offline-token',
    CLOUDFLARE_REVISION_DAYS: '1' }, hosts, scheduledTime: now, now: () => now, emit: (result) => results.push(result),
    request: async (_, options) => {
      const { query, variables } = JSON.parse(options.body);
      assert.equal(variables.zone, 'a'.repeat(32));
      const zone = (value) => ({ data: { viewer: { zones: [value] } } });
      if (query.includes('Capabilities')) return zone({ settings });
      assert.doesNotMatch(query, /clientIP|userAgent|referer/i);
      if (query.includes('edgeResponseStatus')) return {
        ...zone({ rows: [{ count: 0 }] }), errors: [{ message: 'untrusted diagnostic' }],
      };
      if (query.includes('clientRequestPath')) return zone({ rows: [
        { count: 9, avg: { sampleInterval: 10 }, dimensions: { clientRequestPath: '/catalogo' } },
        { count: 8, dimensions: { clientRequestPath: '/conta/private' } },
      ] });
      return zone({ rows: [{ count: 0 }] });
    } });
  const get = (name) => results.find((item) => item.report === name);
  assert.equal(get('requests').rows[0].metrics.requests, 0);
  assert.equal(get('paths').coverage.truncated, true);
  assert.equal(get('paths').coverage.sampleIntervalMax, 10);
  assert.equal(get('status').state, 'failed');
  assert.equal(get('hosts').state, 'unavailable');
  assert.equal(get('security').error, 'outside_retention');
  assert.doesNotMatch(JSON.stringify(results), /private|diagnostic/);
});

test('Cloudflare security persists only action counts of the returned events', async () => {
  const results = [];
  await collectCloudflare({ env: { CLOUDFLARE_ZONE_ID: 'a'.repeat(32), CLOUDFLARE_ANALYTICS_API_TOKEN: 'offline-token',
    CLOUDFLARE_REVISION_DAYS: '1' }, hosts, scheduledTime: now, now: () => now, emit: (result) => results.push(result),
    request: async (_, options) => {
      const { query } = JSON.parse(options.body);
      const zone = (value) => ({ data: { viewer: { zones: [value] } } });
      if (query.includes('Capabilities')) return zone({ settings: {
        firewallEventsAdaptive: { enabled: true, maxPageSize: 3, maxDuration: 86400, notOlderThan: 259200,
          availableFields: ['action'] },
      } });
      assert.match(query, /rows: firewallEventsAdaptive/);
      assert.doesNotMatch(query, /clientIP|userAgent/);
      return zone({ rows: [
        { action: 'block', clientIP: '198.51.100.1' },
        { action: 'block' },
        { action: 'sensitive vendor field' },
      ] });
    } });
  const result = results.find((item) => item.report === 'security');
  assert.deepEqual(result.rows, [
    { dimensions: { action: 'block' }, metrics: { returnedEvents: 2 } },
    { dimensions: { action: 'other' }, metrics: { returnedEvents: 1 } },
  ]);
  assert.equal(result.coverage.observedEventsOnly, true);
  assert.equal(result.state, 'partial');
  assert.doesNotMatch(JSON.stringify(result), /198\.51|sensitive/);
});

test('HTTP retries transient errors with bounded backoff and never returns provider error bodies', async () => {
  const retries = [];
  let calls = 0;
  const request = jsonClient(async (_, options) => {
    assert.equal(options.redirect, 'error');
    assert.equal(options.signal instanceof AbortSignal, true);
    if (calls++ === 0) return new Response('private credential marker', { status: 503 });
    return Response.json({ ok: true });
  }, { sleep: async (delay) => retries.push(delay) });
  assert.deepEqual(await request('https://offline.invalid'), { ok: true });
  assert.deepEqual(retries, [300]);
  let denied = 0;
  await assert.rejects(jsonClient(async () => {
    denied++;
    return new Response('private credential marker', { status: 403 });
  })('https://offline.invalid'), { message: 'access_denied', retryable: false });
  assert.equal(denied, 1);
  await assert.rejects(jsonClient(async () => new Response('', { status: 429, headers: { 'Retry-After': '600' } }))(
    'https://offline.invalid'), { code: 'rate_limit' });
  assert.equal(errorCode(new Error('private')), 'collector_failure');
  assert.equal(errorCode(new CollectionError('private')), 'collector_failure');
});

test('worker retries are fenced by scope and slot and disabled scheduling cannot touch providers', async () => {
  const claims = new Set();
  const finished = [];
  const env = { CLARITY_PROJECT_ID: scope, CLARITY_CRON_UTC: '5 4 * * *' };
  const storage = {
    async claim(run) {
      const key = `${run.source}/${run.scope}/${run.slot}`;
      if (claims.has(key)) return false;
      claims.add(key);
      return true;
    },
    async finish(...args) { finished.push(args); },
  };
  const dependencies = { now: () => now, storage, fetcher: () => assert.fail('external call') };
  assert.equal(await scheduledCollection({ cron: env.CLARITY_CRON_UTC, scheduledTime: now }, env, dependencies), 'disabled');
  const enabled = { ...env, ANALYTICS_COLLECTION_ENABLED: 'true' };
  const controller = { cron: env.CLARITY_CRON_UTC, scheduledTime: now };
  assert.deepEqual(await Promise.all([
    scheduledCollection(controller, enabled, { ...dependencies, id: 'a' }),
    scheduledCollection(controller, enabled, { ...dependencies, id: 'b' }),
  ]), ['not_configured', 'skipped']);
  assert.equal(await runCollection('clarity', now, enabled, { ...dependencies, id: 'c' }), 'skipped');
  assert.equal(finished.length, 1);
  assert.equal(finished[0][2].every((item) => item.state === 'not_configured'), true);
  await runCollection('clarity', now + 60_000, { ...enabled, CLARITY_EXPORT_API_TOKEN: 'offline-token' }, {
    ...dependencies, id: 'd', storage: { ...storage, reserveClarity: async () => true,
      finish: async (_, state, outcomes) => {
        assert.equal(state, 'failed');
        assert.equal(outcomes.every((row) => !row.rows && row.error === 'access_denied'), true);
      } },
    fetcher: async () => new Response('credential marker', { status: 403 }),
  });
});

test('admin reader delegates authorization and distinguishes zero, missing, partial and retained observations', async () => {
  const input = { source: 'ga4', scope, report: 'daily', from: '2026-12-01T00:00:00Z', to: '2026-12-04T00:00:00Z' };
  const forbidden = await readAnalyticsHistory({ rpc: async () => ({
    error: { code: '42501', message: 'private debug information' },
  }) }, input);
  assert.equal(forbidden.status, 'access_denied');
  assert.doesNotMatch(JSON.stringify(forbidden), /private/);
  const data = { source: 'ga4', scope, report: 'daily', latest_attempt: { state: 'ok' }, snapshots: [{
    state: 'ok', rows: [{ dimensions: {}, metrics: { activeUsers: 0 } }],
    window_from: input.from, window_to: input.to, window_kind: 'day', time_zone: 'UTC',
    updated_at: input.to, coverage: { sampled: false },
  }] };
  const history = await readAnalyticsHistory({ rpc: async (method, payload) => {
    assert.equal(method, 'analytics_read');
    assert.equal(payload.p_scope, scope);
    return { data };
  } }, input);
  assert.equal(readAnalyticsMetric(history, 'activeUsers').status, 'measured_zero');
  assert.equal(readAnalyticsMetric(history, 'activeUsers').aggregation, 'provider_window');
  assert.equal(readAnalyticsMetric(history, 'sessions').status, 'unavailable');
  const errored = readAnalyticsMetric({ ...history, status: 'integration_error' }, 'activeUsers');
  assert.equal(errored.status, 'integration_error');
  assert.equal(errored.observations[0].value, 0);
  for (const state of ['not_configured', 'no_data', 'partial', 'unavailable', 'failed']) {
    assert.equal(analyticsHistoryStatus({ latest_attempt: { state }, snapshots: [] }),
      state === 'failed' ? 'integration_error' : state);
  }
  assert.equal(analyticsHistoryStatus({ late: true, snapshots: [] }), 'late');
});

const machineConfig = {
  SUPABASE_URL: 'https://fixture.supabase.co',
  SUPABASE_EXPECTED_ORIGIN: 'https://fixture.supabase.co',
  SUPABASE_COLLECTOR_API_KEY: 'sb_publishable_fixture',
  SUPABASE_COLLECTOR_SUBJECT: '10000000-0000-4000-8000-000000000099',
  SUPABASE_COLLECTOR_EMAIL: 'fixture@example.invalid',
  SUPABASE_COLLECTOR_PASSWORD: 'fixture-only',
};
const machineJwt = (changes = {}) => 'e30.' + Buffer.from(JSON.stringify({
  iss: machineConfig.SUPABASE_URL + '/auth/v1', aud: 'authenticated',
  role: 'ori_analytics_collector', sub: machineConfig.SUPABASE_COLLECTOR_SUBJECT,
  exp: Math.floor(Date.now() / 1000) + 600, ...changes,
})).toString('base64url') + '.fixture';

test('collector obtains one short-lived scoped JWT from Supabase Auth and uses a dedicated API schema', async () => {
  const routes = [];
  const jwt = machineJwt();
  const storage = supabaseStorage(machineConfig, async (url, options) => {
    routes.push(new URL(url).pathname);
    assert.equal(options.headers.apikey, machineConfig.SUPABASE_COLLECTOR_API_KEY);
    if (url.endsWith('/auth/v1/token?grant_type=password')) {
      assert.equal(options.headers.Authorization, undefined);
      assert.deepEqual(JSON.parse(options.body), { email: machineConfig.SUPABASE_COLLECTOR_EMAIL,
        password: machineConfig.SUPABASE_COLLECTOR_PASSWORD });
      return Response.json({ access_token: jwt, refresh_token: 'unused-fixture' });
    }
    assert.match(url, /^https:\/\/fixture\.supabase\.co\/rest\/v1\/rpc\/analytics_/);
    assert.equal(options.headers['Content-Profile'], 'ori_analytics_ingest');
    assert.equal(options.headers.Authorization, `Bearer ${jwt}`);
    return Response.json(true);
  });
  const id = '10000000-0000-4000-8000-000000000001';
  assert.equal(await storage.claim({ id, source: 'clarity', scope, slot: window.to }), true);
  assert.equal(await storage.reserveClarity(id), true);
  await storage.finish(id, 'success', [{ report: 'overview', state: 'no_data' }]);
  assert.equal(routes.filter((route) => route === '/auth/v1/token').length, 1);
  assert.equal(routes.length, 4);
});

test('collector rejects broad keys, wrong roles or identities, and long-lived or expired tokens', async () => {
  for (const apiKey of ['sb_secret_fixture','legacy-fixture','']) {
    assert.throws(() => supabaseStorage({ ...machineConfig, SUPABASE_COLLECTOR_API_KEY: apiKey },
      () => assert.fail('unexpected fetch')), { code: 'configuration' });
  }
  for (const changes of [{ role: 'service_role' }, { role: 'authenticated' }, { sub: 'other' },
    { iss: 'https://wrong.supabase.co/auth/v1' }, { aud: 'other' }, { exp: Math.floor(Date.now() / 1000) + 1800 },
    { exp: 1 }]) {
    const storage = supabaseStorage(machineConfig, async (url) => {
      assert.match(url, /\/auth\/v1\/token/);
      return Response.json({ access_token: machineJwt(changes) });
    });
    await assert.rejects(storage.claim({ id: 'fixture', source: 'ga4', scope, slot: window.to }), { code: 'access_denied' });
  }
});

test('security periods use closed civil days and the contract keeps actor class separate from policy action', () => {
  const today = '2026-03-01';
  assert.equal(securityPeriod('last_7', today).from, '2026-02-22');
  assert.equal(securityPeriod('last_30', today).from, '2026-01-30');
  assert.equal(securityPeriod('last_90', today).from, '2025-12-01');
  assert.equal(securityPeriod('month_to_date', today).status, 'no_complete_days');
  assert.equal(securityPeriod('month_to_date', '2026-03-15').from, today);
  assert.deepEqual(securityPeriod('last_complete_month', today),
    { from: '2026-02-01', toExclusive: today, status: 'ready' });
  assert.throws(() => securityPeriod('custom', today, { from: '2026-02-31', toExclusive: today }));
  assert.throws(() => securityPeriod('custom', today, { from: '2026-02-01', toExclusive: '2026-03-02' }));
  assert.equal(securityIndicators.edge_policy_events.trafficClass, 'unclassified');
  assert.equal(securityIndicators.clarity_detected_bot_sessions.securitySignal, 'unassessed');
});

test('migration declares private RLS, unique active claims, quality fencing and admin-only read', async () => {
  const sql = await readFile(new URL('../../analytics/migrations/0014_analytics_history.sql', import.meta.url), 'utf8');
  assert.match(sql, /unique index analytics_single_active_run/);
  assert.match(sql, /pg_advisory_xact_lock/);
  assert.match(sql, /lease_until <= clock_timestamp\(\)/);
  assert.match(sql, />= 10 then return false/);
  assert.match(sql, /excluded\.quality >= prior\.quality/);
  assert.match(sql, /auth\.uid\(\) is null or not coalesce\(public\.is_admin\(\), false\)/);
  assert.equal((sql.match(/enable row level security/g) ?? []).length, 4);
  assert.match(sql, /revoke execute on function public\.analytics_read[\s\S]*from public, anon, authenticated, service_role, ori_analytics_collector/);
  assert.doesNotMatch(sql, /grant execute on function public\.analytics_read/);
});

test('GATE 6.06/L: one generated run UUID is used by claim, reserveClarity and finish without an injected id', async () => {
  const seen = [];
  const storage = {
    claim: async ({ id }) => { seen.push(['claim', id]); return true; },
    reserveClarity: async (id) => { seen.push(['reserve', id]); return true; },
    finish: async (id) => { seen.push(['finish', id]); },
  };
  const env = { CLARITY_PROJECT_ID: scope, CLARITY_CRON_UTC: '5 4 * * *', ANALYTICS_COLLECTION_ENABLED: 'true',
    CLARITY_EXPORT_API_TOKEN: 'offline-token' };
  await scheduledCollection({ cron: env.CLARITY_CRON_UTC, scheduledTime: now }, env, {
    now: () => now, storage, fetcher: async () => new Response('', { status: 403 }) });
  const finish = seen.find(([name]) => name === 'finish');
  assert.ok(finish && typeof finish[1] === 'string');
  assert.match(finish[1], /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(seen.every(([, id]) => id === finish[1]), true);
  assert.deepEqual(seen.map(([name]) => name).filter((name) => name !== 'reserve'), ['claim', 'finish']);
});

test('GATE 6.06/L: finish RPC body carries p_id equal to the claimed id (full Supabase path, no injected id)', async () => {
  const bodies = {};
  const jwt = machineJwt();
  const env = { ...machineConfig, CLOUDFLARE_ZONE_ID: 'a'.repeat(32), CLOUDFLARE_CRON_UTC: '35 5 * * *', CLOUDFLARE_ANALYTICS_API_TOKEN: 'offline-token',
    ANALYTICS_COLLECTION_ENABLED: 'true' };
  const status = await scheduledCollection({ cron: env.CLOUDFLARE_CRON_UTC, scheduledTime: now }, env, {
    now: () => now,
    fetcher: async (url, options) => {
      assert.equal(options.redirect, 'error');
      if (url.includes('/auth/v1/token')) return Response.json({ access_token: jwt });
      if (url.includes('/rest/v1/rpc/')) {
        bodies[url.split('/').pop()] = JSON.parse(options.body);
        return Response.json(true);
      }
      return new Response('', { status: 403 });
    } });
  assert.equal(status, 'failed');
  assert.match(bodies.analytics_claim.p_id, /^[0-9a-f-]{36}$/);
  assert.equal(bodies.analytics_finish.p_id, bodies.analytics_claim.p_id);
});

test('GATE 6.06/L: redirect rejection is preserved and the fetch options are not weakened', async () => {
  let options;
  await jsonClient(async (_, init) => { options = init; return Response.json({}); })('https://offline.invalid');
  assert.equal(options.redirect, 'error');
  await assert.rejects(jsonClient(async () => new Response('', { status: 302, headers: { Location: 'https://x.invalid' } }))(
    'https://offline.invalid'), { code: 'request_rejected' });
  await assert.rejects(jsonClient(async () => { throw new TypeError('redirect value rejected'); })(
    'https://offline.invalid', {}, 0), { code: 'network' });
});

test('GATE 6.06/L: exception class is allowlisted and never carries message or stack', async () => {
  assert.equal(errorClass(new TypeError('secret-message')), 'TypeError');
  assert.equal(errorClass(new CollectionError('configuration')), 'CollectionError');
  class Custom extends Error { constructor() { super('secret-message'); this.name = 'sk_live_secret'; } }
  assert.equal(errorClass(new Custom()), 'other');
  assert.equal(errorClass('text'), 'other');
  assert.equal(errorClass(null), 'other');
  const traces = [];
  const env = { ...machineConfig, CLARITY_PROJECT_ID: scope, CLARITY_CRON_UTC: '5 4 * * *', ANALYTICS_COLLECTION_ENABLED: 'true' };
  await assert.rejects(scheduledCollection({ cron: env.CLARITY_CRON_UTC, scheduledTime: now }, env, {
    now: () => now, trace: (entry) => traces.push(entry),
    fetcher: async () => { throw new TypeError('secret-message'); } }));
  const text = JSON.stringify(traces);
  assert.match(text, /"errorClass":"TypeError"/);
  assert.doesNotMatch(text, /secret-message|stack|at /);
});

test('GATE 6.06/L: every collector wrangler config enables fetch_redirect_error and keeps the pinned date', async () => {
  const { readdir } = await import('node:fs/promises');
  const directory = new URL('../../analytics/', import.meta.url);

  const names = await readdir(directory);

  const configs = names
    .filter(name => /^wrangler(?:\..+)?\.toml$/.test(name))
    .sort();

  assert.ok(
    configs.includes('wrangler.toml'),
    'Permanent collector configuration is required'
  );

  for (const name of configs) {
    const toml = await readFile(new URL(name, directory), 'utf8');

    assert.match(toml, /^compatibility_date = "2026-11-01"/m, name);
    assert.match(toml, /^compatibility_flags = \["fetch_redirect_error"\]/m, name);
  }
});
