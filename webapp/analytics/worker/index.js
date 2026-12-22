import { runCatalogCollection } from './catalog.js';
import { analyticsReports } from '../../src/lib/analyticsHistoryReports.js';
import { collectGa4 } from './ga4.js';
import { collectClarity } from './clarity.js';
import { collectCloudflare } from './cloudflare.js';
import { CollectionError, DAY_MS, errorClass, errorCode, iso, jsonClient, reportFailure } from './core.js';
import { storageDiagnostic, supabaseStorage } from './storage.js';

const sources = {
  clarity: { cron: 'CLARITY_CRON_UTC', scope: 'CLARITY_PROJECT_ID', secrets: ['CLARITY_EXPORT_API_TOKEN'],
    collect: collectClarity },
  cloudflare: { cron: 'CLOUDFLARE_CRON_UTC', scope: 'CLOUDFLARE_ZONE_ID', secrets: ['CLOUDFLARE_ANALYTICS_API_TOKEN'],
    collect: collectCloudflare },
  ga4: { cron: 'GA4_CRON_UTC', scope: 'GA4_PROPERTY_ID', secrets: ['GOOGLE_SERVICE_ACCOUNT_EMAIL', 'GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY'],
    collect: collectGa4 },
};

function outcomesStatus(outcomes) {
  if (outcomes.every(({ state }) => state === 'not_configured')) return 'not_configured';
  if (outcomes.every(({ state }) => state === 'failed')) return 'failed';
  if (outcomes.every(({ state }) => state === 'ok' || state === 'no_data')) return 'success';
  return 'partial';
}

export async function runCollection(source, scheduledTime, env, {
  fetcher = fetch, now = Date.now, id, storage, trace = () => {},
} = {}) {
  let stage = 'source';
  const emit = (entry) => trace({ stage, ...entry });
  const tracedFetcher = async (url, options) => {
    const target = url.includes('/auth/v1/token') ? 'supabase_auth' :
      url.includes('/rest/v1/rpc/') ? 'supabase_rpc' : url.includes('api.cloudflare.com') ? 'cloudflare_analytics' : 'provider';
    emit({ request: target, requestStarted: true });
    try {
      const response = await fetcher(url, options);
      emit({ request: target, httpStatus: Number.isInteger(response?.status) ? response.status : null });
      return response;
    } catch (error) {
      emit({ request: target, requestError: errorCode(error), errorClass: errorClass(error) });
      throw error;
    }
  };
  try {
  const provider = Object.hasOwn(sources, source) && sources[source];
  if (!provider || !Number.isFinite(scheduledTime)) throw new CollectionError('configuration');
  stage = 'scope';
  const scope = env[provider.scope];
  if (typeof scope !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(scope)) throw new CollectionError('configuration');
  const referenceTime = now();
  const scheduledTimeCoherent = scheduledTime >= referenceTime - DAY_MS && scheduledTime <= referenceTime + 300_000;
  const runId = id ?? crypto.randomUUID();
  emit({ sourceRecognized: true, scopeValid: true, idGenerated: typeof runId === 'string' && runId.length > 0,
    scheduledTimeCoherent, isoConvertible: Number.isFinite(Date.parse(iso(scheduledTime))) });
  if (!scheduledTimeCoherent) throw new CollectionError('configuration');
  stage = 'storage_initialization';
  const activeStorage = storage ?? supabaseStorage(env, tracedFetcher, emit);
  emit({ storageInitialized: true, abortSignalTimeoutAvailable: typeof AbortSignal?.timeout === 'function' });
  stage = 'claim';
  if (!await activeStorage.claim({ id: runId, source, scope, slot: iso(scheduledTime) })) {
    emit({ result: 'skipped' });
    return 'skipped';
  }

  const outcomes = [];
  const reportNames = Object.keys(analyticsReports[source]);
  if (!provider.secrets.every((name) => env[name])) {
    outcomes.push(...reportNames.map((report) => ({ report, state: 'not_configured' })));
  } else {
    try {
      stage = 'provider_collection';
      const hosts = (env.ANALYTICS_PUBLIC_HOSTS ?? '').split(',').map((entry) => entry.trim().toLowerCase())
        .filter((host) => /^[a-z0-9.-]+$/.test(host));
      await provider.collect({ env, request: jsonClient(tracedFetcher, { maxRequests: 36 }), hosts, scheduledTime, now,
        reserveClarity: () => activeStorage.reserveClarity(runId), emit: (result) => outcomes.push(result) });
      if (outcomes.length === 0) throw new CollectionError('invalid_response');
    } catch (error) {
      emit({ providerFailure: errorCode(error) });
      const remaining = reportNames.filter((report) => !outcomes.some((item) => item.report === report));
      outcomes.push(...remaining.map((report) => reportFailure(report, null, error)));
    }
  }
  const status = outcomesStatus(outcomes);
  stage = 'finish';
  await activeStorage.finish(runId, status, outcomes);
  if (source === 'cloudflare' && env.ANALYTICS_RETENTION_DAYS) {
    const days = Number(env.ANALYTICS_RETENTION_DAYS);
    if (!Number.isInteger(days) || days < 30 || days > 1095) throw new CollectionError('configuration');
    stage = 'prune';
    await activeStorage.prune(days);
  }
  emit({ result: status });
  return status;
  } catch (error) {
    emit({ exception: errorCode(error), errorClass: errorClass(error) });
    throw error;
  }
}

function diagnosticSource(controller, env) {
  const cron = controller?.cron;
  const matchingSources = Object.keys(sources).filter((name) => env[sources[name].cron] === cron);
  const sourceMatches = Object.fromEntries(Object.keys(sources).map((name) => [name, env[sources[name].cron] === cron]));
  const diagnostic = {
    event: 'ori_analytics_diagnostic',
    collectionEnabled: env.ANALYTICS_COLLECTION_ENABLED === 'true',
    cronReceived: typeof cron === 'string' && cron.length > 0,
    cronMatches: sourceMatches,
    matchingCronCount: matchingSources.length,
    scheduledTimeFinite: Number.isFinite(controller?.scheduledTime),
    storage: storageDiagnostic(env),
    stage: 'preflight_complete',
  };
  try {
    supabaseStorage(env, () => { throw new Error('diagnostic mode must not fetch'); });
    diagnostic.storageInitialization = 'ok';
  } catch (error) {
    diagnostic.storageInitialization = errorCode(error);
    diagnostic.stage = 'storage_initialization';
  }
  return diagnostic;
}

export async function scheduledCollection(controller, env, dependencies) {
  if (env.ANALYTICS_DIAGNOSTIC_MODE === 'true') return diagnosticSource(controller, env);
  if (env.ANALYTICS_COLLECTION_ENABLED !== 'true') return 'disabled';
  // Separate opt-in path. Legacy routing and storage stay untouched.
  const catalogGroups = ['short','long'].filter(group =>
    env['CATALOG_'+group.toUpperCase()+'_CRON_UTC'] &&
    env['CATALOG_'+group.toUpperCase()+'_CRON_UTC'] === controller.cron);
  if (catalogGroups.length) {
    if (catalogGroups.length !== 1 || Object.values(sources).some(source => env[source.cron] === controller.cron)) {
      throw new CollectionError('configuration');
    }
    const catalogGroup = catalogGroups[0];
    if (env.CATALOG_COLLECTION_ENABLED !== 'true') return 'disabled';
    const trace = dependencies?.trace ?? (entry => console.log(JSON.stringify({event:'ori_catalog_collection',...entry})));
    return runCatalogCollection(catalogGroup, controller.scheduledTime, env, {...dependencies,trace});
  }

  const trace = dependencies?.trace ?? (env.ANALYTICS_OPERATIONAL_TRACE === 'true'
    ? (entry) => console.log(JSON.stringify({ event: 'ori_analytics_operation', ...entry })) : undefined);
  const source = Object.keys(sources).filter((name) => env[sources[name].cron] &&
    env[sources[name].cron] === controller.cron);
  trace?.({ stage: 'cron_resolution', cronReceived: typeof controller?.cron === 'string', matchingCronCount: source.length,
    cloudflareMatched: source.includes('cloudflare') });
  if (source.length !== 1) throw new CollectionError('configuration');
  return runCollection(source[0], controller.scheduledTime, env, { ...dependencies, trace });
}

export default {
  scheduled(controller, env, ctx) {
    ctx.waitUntil(scheduledCollection(controller, env).then((result) => {
      if (result?.event === 'ori_analytics_diagnostic') console.log(JSON.stringify(result));
    }).catch((error) => {
      throw new Error(errorCode(error));
    }));
  },
};
