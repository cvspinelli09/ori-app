import test from 'node:test';
import assert from 'node:assert/strict';
import { scheduledCollection } from '../worker/index.js';
import { storageDiagnostic } from '../worker/storage.js';

const valid = {
  ANALYTICS_COLLECTION_ENABLED: 'true', ANALYTICS_DIAGNOSTIC_MODE: 'true',
  SUPABASE_URL: 'https://fixture.supabase.co', SUPABASE_EXPECTED_ORIGIN: 'https://fixture.supabase.co',
  SUPABASE_COLLECTOR_API_KEY: 'sb_publishable_fixture',
  SUPABASE_COLLECTOR_SUBJECT: '10000000-0000-4000-8000-000000000099',
  SUPABASE_COLLECTOR_EMAIL: 'fixture@example.invalid', SUPABASE_COLLECTOR_PASSWORD: 'fixture-only-password',
  CLARITY_CRON_UTC: '5 4 * * *', CLOUDFLARE_CRON_UTC: '35 5 * * *', GA4_CRON_UTC: '20 8 * * *',
};

test('diagnostic preflight is boolean-only and makes no network request', async () => {
  const result = await scheduledCollection({ cron: '17 3 * * *', scheduledTime: Date.now() }, valid);
  assert.equal(result.event, 'ori_analytics_diagnostic');
  assert.equal(result.matchingCronCount, 0);
  assert.equal(result.scheduledTimeFinite, true);
  assert.equal(result.storageInitialization, 'ok');
  const serialized = JSON.stringify(result);
  for (const value of [valid.SUPABASE_COLLECTOR_API_KEY, valid.SUPABASE_COLLECTOR_SUBJECT,
    valid.SUPABASE_COLLECTOR_EMAIL, valid.SUPABASE_COLLECTOR_PASSWORD]) {
    assert.doesNotMatch(serialized, new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
});

test('diagnostic identifies each missing or malformed binding without exposing it', () => {
  const cases = [
    ['SUPABASE_URL', undefined, 'supabaseUrlPresent', false],
    ['SUPABASE_COLLECTOR_API_KEY', 'sb_secret_fixture', 'publicKeyFormatValid', false],
    ['SUPABASE_COLLECTOR_SUBJECT', 'not-a-uuid', 'collectorUuidFormatValid', false],
    ['SUPABASE_COLLECTOR_EMAIL', '', 'collectorEmailPresent', false],
    ['SUPABASE_COLLECTOR_PASSWORD', ' ', 'collectorPasswordHasWhitespace', true],
  ];
  for (const [name, value, indicator, expected] of cases) {
    const result = storageDiagnostic({ ...valid, [name]: value });
    assert.equal(result[indicator], expected);
    assert.equal(JSON.stringify(result).includes('fixture-only-password'), false);
    assert.equal(JSON.stringify(result).includes('sb_secret_fixture'), false);
  }
  assert.equal(storageDiagnostic({ ...valid, SUPABASE_COLLECTOR_PASSWORD: ' ' }).collectorPasswordHasWhitespace, true);
});
