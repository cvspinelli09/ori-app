import { CollectionError, jsonClient } from './core.js';

const collectorRole = 'ori_analytics_collector';

const collectorKey = /^sb_publishable_[\w-]+$/;
const collectorSubject = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/;
const supabaseHost = /^[a-z0-9][a-z0-9-]*\.supabase\.co$/;

// Accept only an HTTPS origin, with optional trailing slash or default port.
// URL canonicalizes host case and :443; all other URL components are rejected
// before parsing so normalization cannot hide paths, credentials or delimiters.
function supabaseOrigin(value) {
  if (typeof value !== 'string' || hasWhitespace(value) ||
      !/^https:\/\/[a-z0-9][a-z0-9-]*\.supabase\.co(?::443)?\/?$/i.test(value)) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.port && supabaseHost.test(url.hostname) ? url.origin : null;
  } catch { return null; }
}

function validatedOrigins(env) {
  const actual = supabaseOrigin(env.SUPABASE_URL);
  const expected = supabaseOrigin(env.SUPABASE_EXPECTED_ORIGIN);
  return { actual, expected, matches: actual !== null && actual === expected };
}

function hasWhitespace(value) {
  return typeof value === 'string' && /\s/.test(value);
}

// This is deliberately boolean-only: it is safe to write to Worker logs during a
// tightly controlled diagnostic run and never returns credential material or size.
export function storageDiagnostic(env) {
  const rawUrl = env.SUPABASE_URL;
  const values = {
    gatewayKey: env.SUPABASE_COLLECTOR_API_KEY,
    subject: env.SUPABASE_COLLECTOR_SUBJECT,
    email: env.SUPABASE_COLLECTOR_EMAIL,
    password: env.SUPABASE_COLLECTOR_PASSWORD,
  };
  let url;
  try { url = new URL(rawUrl); } catch { url = null; }
  const expectedOrigin = env.SUPABASE_EXPECTED_ORIGIN;
  const origins = validatedOrigins(env);
  const result = {
    supabaseUrlPresent: typeof rawUrl === 'string' && rawUrl.length > 0,
    supabaseUrlHasWhitespace: hasWhitespace(rawUrl),
    supabaseUrlStructurallyValid: Boolean(url),
    supabaseUrlHttps: url?.protocol === 'https:',
    supabaseUrlOriginOnly: Boolean(url) && url.href === `${url.origin}/` && !url.port,
    supabaseHostnameValid: Boolean(url) && supabaseHost.test(url.hostname),
    expectedOriginConfigured: typeof expectedOrigin === 'string' && expectedOrigin.length > 0,
    supabaseOriginValid: origins.actual !== null,
    expectedOriginValid: origins.expected !== null,
    expectedOriginMatches: origins.matches,
    publicKeyPresent: typeof values.gatewayKey === 'string' && values.gatewayKey.length > 0,
    publicKeyHasWhitespace: hasWhitespace(values.gatewayKey),
    publicKeyFormatValid: collectorKey.test(values.gatewayKey ?? ''),
    collectorUuidPresent: typeof values.subject === 'string' && values.subject.length > 0,
    collectorUuidHasWhitespace: hasWhitespace(values.subject),
    collectorUuidFormatValid: collectorSubject.test(values.subject ?? ''),
    collectorEmailPresent: typeof values.email === 'string' && values.email.length > 0,
    collectorEmailHasWhitespace: hasWhitespace(values.email),
    collectorPasswordPresent: typeof values.password === 'string' && values.password.length > 0,
    collectorPasswordHasWhitespace: hasWhitespace(values.password),
  };
  return result;
}

function isCollectorToken(token, origin, subject) {
  if (typeof token !== 'string' || token.length > 8192 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return false;
  try {
    const payload = token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/');
    const claims = JSON.parse(atob(payload));
    const now = Math.floor(Date.now() / 1000);
    return claims.role === collectorRole && claims.sub === subject &&
      claims.iss === `${origin}/auth/v1` && claims.aud === 'authenticated' &&
      Number.isSafeInteger(claims.exp) && claims.exp > now && claims.exp <= now + 900;
  } catch { return false; }
}

export function supabaseStorage(env, fetcher, trace = () => {}) {
  const origins = validatedOrigins(env);
  if (!origins.matches) throw new CollectionError('configuration');
  const url = new URL(origins.actual);
  const { SUPABASE_COLLECTOR_API_KEY: gatewayKey, SUPABASE_COLLECTOR_SUBJECT: subject,
    SUPABASE_COLLECTOR_EMAIL: email, SUPABASE_COLLECTOR_PASSWORD: password } = env;
  if (!collectorKey.test(gatewayKey ?? '') ||
      !collectorSubject.test(subject ?? '') ||
      typeof email !== 'string' || !email || typeof password !== 'string' || !password) {
    throw new CollectionError('configuration');
  }
  const headers = { apikey: gatewayKey, 'Content-Type': 'application/json' };
  const request = jsonClient(fetcher, { timeout: 8000, maxRequests: 10 });
  let token;
  async function signIn() {
    trace({ stage: 'supabase_auth_request' });
    const result = await request(`${url.origin}/auth/v1/token?grant_type=password`,
      { method: 'POST', headers, body: JSON.stringify({ email, password }) }, 0);
    const claimsValid = isCollectorToken(result?.access_token, url.origin, subject);
    trace({ stage: 'supabase_auth_claims', claimsValid });
    if (!claimsValid) throw new CollectionError('access_denied');
    return result.access_token;
  }

  async function call(method, body, retries = 1) {
    // Claims are an extra fail-closed check. Supabase verifies the JWT signature.
    token ??= signIn();
    trace({ stage: `supabase_rpc_${method}` });
    return request(`${url.origin}/rest/v1/rpc/analytics_${method}`, {
      method: 'POST', headers: { ...headers, Authorization: `Bearer ${await token}`,
        'Content-Profile': 'ori_analytics_ingest' }, body: JSON.stringify(body),
    }, retries);
  }

  return {
    async claim({ id, source, scope, slot }) {
      return await call('claim', { p_id: id, p_source: source, p_scope: scope, p_slot: slot }) === true;
    },
    async reserveClarity(id) {
      return await call('reserve_clarity', { p_id: id }, 0) === true;
    },
    async finish(id, status, outcomes) {
      if (await call('finish', { p_id: id, p_status: status, p_outcomes: outcomes }) !== true) {
        throw new CollectionError('collector_failure');
      }
    },
    async finishCatalog(period, end, reports) {
      if (await call('catalog_finish', {p_period_days:period,p_window_to:end,p_reports:reports},0) !== true) {
        throw new CollectionError('collector_failure');
      }
    },
    prune(days) { return call('prune', { p_days: days }); },
  };
}
