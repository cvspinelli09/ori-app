const day = 86_400_000;
export const DAY_MS = day;
const errorCodes = new Set([
  'timeout', 'network', 'rate_limit', 'provider_unavailable', 'request_rejected',
  'access_denied', 'invalid_response', 'incompatible_report', 'capability_unavailable',
  'outside_retention', 'configuration', 'budget_exhausted', 'oauth_signing', 'collector_failure',
]);

export class CollectionError extends Error {
  constructor(code, retryable = false) {
    super(code);
    this.code = code;
    this.retryable = retryable;
  }
}

export function errorCode(error) {
  return error instanceof CollectionError && errorCodes.has(error.code) ? error.code : 'collector_failure';
}

const errorClasses = new Set(['TypeError', 'RangeError', 'SyntaxError', 'ReferenceError', 'URIError',
  'EvalError', 'AbortError', 'TimeoutError', 'Error', 'CollectionError']);

// Fixed-allowlist class name only: never the message, stack or any value.
export function errorClass(error) {
  const name = error instanceof CollectionError ? 'CollectionError' : error?.name;
  return typeof name === 'string' && errorClasses.has(name) ? name : 'other';
}

export function reportFailure(report, window, error) {
  const code = errorCode(error);
  return {
    report, window, error: code,
    state: ['incompatible_report', 'capability_unavailable', 'outside_retention'].includes(code) ? 'unavailable' : 'failed',
  };
}

export function jsonClient(fetcher = fetch, { maxRequests = 42, timeout = 8000,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) } = {}) {
  let remaining = maxRequests;
  return async function request(url, options = {}, retries = 1) {
    for (let attempt = 0; ; attempt++) {
      if (remaining-- <= 0) throw new CollectionError('budget_exhausted');
      let response;
      let failure;
      const signal = AbortSignal.timeout(timeout);
      try {
        response = await fetcher(url, { ...options, signal, redirect: 'error' });
      } catch {
        failure = new CollectionError(signal.aborted ? 'timeout' : 'network', true);
      }
      if (response?.ok) {
        try { return await response.json(); }
        catch { throw new CollectionError(signal.aborted ? 'timeout' : 'invalid_response'); }
      }
      if (response) {
        const status = response.status;
        failure = status === 429 ? new CollectionError('rate_limit', true) :
          status >= 500 ? new CollectionError('provider_unavailable', true) :
            new CollectionError(status === 401 || status === 403 ? 'access_denied' : 'request_rejected');
      }
      const retryAfter = response?.headers.get('Retry-After');
      const delay = retryAfter
        ? (/^\d+$/.test(retryAfter) ? Number(retryAfter) * 1000 : Math.max(0, Date.parse(retryAfter) - Date.now()))
        : 300 * 2 ** attempt;
      if (!failure.retryable || attempt >= retries || !Number.isFinite(delay) || delay > 2000) throw failure;
      await sleep(delay);
    }
  };
}

export function jsonPost(value, token) {
  return { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(value) };
}

export function number(value, max = Number.MAX_SAFE_INTEGER) {
  if (typeof value !== 'number' && !(typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value))) return null;
  const result = Number(value);
  return Number.isFinite(result) && result >= 0 && result <= max ? result : null;
}

export function iso(value) {
  return new Date(value).toISOString();
}

export function utcDay(value) {
  return Math.floor(value / day) * day;
}

export function utcWindow(from, to, kind = 'day') {
  return { from: iso(from), to: iso(to), kind, timeZone: 'UTC' };
}

// The provider receives civil dates. Store the actual half-open instants for each date.
export function propertyCalendar(timeZone) {
  let formatter;
  try {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
      second: '2-digit', hourCycle: 'h23',
    });
  } catch { throw new CollectionError('configuration'); }
  const local = (instant) => {
    const parts = Object.fromEntries(formatter.formatToParts(instant).map(({ type, value }) => [type, Number(value)]));
    return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  };
  function boundary(date) {
    // Find the first instant of the civil day, including days whose midnight is skipped by DST.
    let low = date - day;
    let high = date + day;
    while (high - low > 1000) {
      const middle = Math.floor((low + high) / 2000) * 1000;
      if (utcDay(local(middle)) >= date) high = middle;
      else low = middle;
    }
    return high;
  }
  return { date: (instant) => utcDay(local(instant)), window: (from, to, kind) => ({
    from: iso(boundary(from)), to: iso(boundary(to)), kind, timeZone,
    startDate: iso(from).slice(0, 10), endDate: iso(to - day).slice(0, 10),
  }) };
}

const routes = new Set([
  '/', '/catalogo', '/catalogo/pdf', '/politica-de-privacidade', '/login', '/conta',
  '/admin', '/vendedor', '/api/contact', '/api/upload',
]);

export function publicPath(value) {
  return routes.has(value) ? value : null;
}

export function publicUrlPath(value, hosts) {
  if (typeof value !== 'string' || value.length > 256 || /[?#@]/.test(value)) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && hosts.includes(url.host) ? publicPath(url.pathname) : null;
  } catch { return null; }
}

export function normalizedRows(items, project) {
  const rows = new Map();
  const duplicates = new Set();
  let discarded = 0;
  for (const item of items) {
    const row = project(item);
    if (!row || !Object.keys(row.metrics).length) { discarded++; continue; }
    const key = JSON.stringify(row.dimensions);
    if (rows.has(key) || duplicates.has(key)) {
      discarded += rows.delete(key) ? 2 : 1;
      duplicates.add(key);
      continue;
    }
    rows.set(key, row);
  }
  return { rows: [...rows.values()], discarded };
}

export function reportResult(report, window, rows, coverage, partial = false) {
  return { report, window, rows, coverage, state: partial ? 'partial' : rows.length ? 'ok' : 'no_data' };
}
