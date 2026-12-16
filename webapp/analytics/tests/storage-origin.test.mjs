import test from 'node:test';
import assert from 'node:assert/strict';
import { storageDiagnostic, supabaseStorage } from '../worker/storage.js';

const valid = {
  SUPABASE_URL: 'https://fixture.supabase.co',
  SUPABASE_EXPECTED_ORIGIN: 'https://fixture.supabase.co',
  SUPABASE_COLLECTOR_API_KEY: 'sb_publishable_fixture',
  SUPABASE_COLLECTOR_SUBJECT: '10000000-0000-4000-8000-000000000099',
  SUPABASE_COLLECTOR_EMAIL: 'fixture@example.invalid',
  SUPABASE_COLLECTOR_PASSWORD: 'fixture-only-password',
};

test('T01 T13: matching origins accept host case, trailing slash and HTTPS default port', () => {
  for (const actual of ['https://fixture.supabase.co', 'HTTPS://FIXTURE.SUPABASE.CO/',
    'https://fixture.supabase.co:443/']) {
    const env = { ...valid, SUPABASE_URL: actual, SUPABASE_EXPECTED_ORIGIN: 'HTTPS://FIXTURE.SUPABASE.CO/' };
    const diagnostic = storageDiagnostic(env);
    assert.equal(diagnostic.supabaseOriginValid, true);
    assert.equal(diagnostic.expectedOriginValid, true);
    assert.equal(diagnostic.expectedOriginMatches, true);
    assert.doesNotThrow(() => supabaseStorage(env, () => assert.fail('unexpected fetch')));
  }
});

const invalid = [
  ['T02 missing', 'SUPABASE_EXPECTED_ORIGIN', undefined],
  ['T03 empty', 'SUPABASE_EXPECTED_ORIGIN', ''],
  ['T04 malformed', 'SUPABASE_EXPECTED_ORIGIN', 'not a URL'],
  ['T05 different', 'SUPABASE_EXPECTED_ORIGIN', 'https://other.supabase.co'],
  ...[
    ['T06 HTTP', 'http://fixture.supabase.co'],
    ['T07 incompatible host', 'https://fixture.example.com'],
    ['T08 credentials', 'https://user:password@fixture.supabase.co'],
    ['T09 query', 'https://fixture.supabase.co/?x=1'],
    ['T09 empty query', 'https://fixture.supabase.co/?'],
    ['T09 fragment', 'https://fixture.supabase.co/#fragment'],
    ['T10 path', 'https://fixture.supabase.co/rest'],
    ['T10 normalized path', 'https://fixture.supabase.co/a/..'],
    ['T11 port', 'https://fixture.supabase.co:444'],
    ['T12 deceptive suffix', 'https://fixture.supabase.co.evil.example'],
    ['whitespace', ' https://fixture.supabase.co'],
    ['trailing newline', 'https://fixture.supabase.co\n'],
  ].flatMap(([label, value]) => [
    [label + ' actual', 'SUPABASE_URL', value],
    [label + ' expected', 'SUPABASE_EXPECTED_ORIGIN', value],
  ]),
];

for (const [label, key, value] of invalid) {
  test(`${label}; T14 no fetch; T17 diagnostic agrees; T18 no disclosure`, () => {
    const env = { ...valid, [key]: value };
    let calls = 0;
    const trace = [];
    let error;
    try { supabaseStorage(env, () => { calls++; }, (entry) => trace.push(entry)); }
    catch (caught) { error = caught; }
    assert.equal(error?.code, 'configuration');
    assert.equal(calls, 0);
    const diagnostic = storageDiagnostic(env);
    assert.equal(diagnostic.expectedOriginMatches, false);
    if (label.startsWith('T05')) assert.equal(diagnostic.expectedOriginValid, true);
    else if (key === 'SUPABASE_URL') assert.equal(diagnostic.supabaseOriginValid, false);
    else assert.equal(diagnostic.expectedOriginValid, false);
    const output = JSON.stringify({ message: error.message, diagnostic, trace });
    for (const secret of [valid.SUPABASE_COLLECTOR_API_KEY, valid.SUPABASE_COLLECTOR_EMAIL,
      valid.SUPABASE_COLLECTOR_PASSWORD, 'user:password', valid.SUPABASE_URL]) {
      assert.equal(output.includes(secret), false);
    }
  });
}

test('T15 T18: simulated authentication and traces do not disclose credentials or token', async () => {
  const trace = [];
  const claims = { role: 'ori_analytics_collector', sub: valid.SUPABASE_COLLECTOR_SUBJECT,
    iss: `${valid.SUPABASE_URL}/auth/v1`, aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 600 };
  const token = `e30.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.fixture`;
  const storage = supabaseStorage(valid, async (url) => url.includes('/auth/v1/token')
    ? Response.json({ access_token: token }) : Response.json(true), (entry) => trace.push(entry));
  assert.equal(await storage.claim({ id: 'fixture', source: 'ga4', scope: 'fixture', slot: 'fixture' }), true);
  const output = JSON.stringify(trace);
  for (const secret of [valid.SUPABASE_URL, valid.SUPABASE_COLLECTOR_API_KEY,
    valid.SUPABASE_COLLECTOR_EMAIL, valid.SUPABASE_COLLECTOR_PASSWORD, token]) {
    assert.equal(output.includes(secret), false);
  }
});
