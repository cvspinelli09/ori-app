// ORI Intelligence — DIG-05/C10
// Read-only adapter. No provider secrets or mock fallback.

import { METRICS } from './config.mjs';

import {
  CATALOG_PERIODS,
  loadCatalogAnalytics,
  reportRows
} from './catalogAnalytics.mjs';

import {
  loadPerformanceAnalytics
} from './performanceAnalytics.mjs';

const DAY = 86400000;

const dayFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

const civil = t => dayFmt.format(new Date(t));
const midnight = d => Date.parse(d + 'T00:00:00-03:00');
const iso = t => new Date(t).toISOString();

const validCount = n =>
  Number.isSafeInteger(n) && n >= 0;

export function windowFor(period, now = Date.now()) {
  const days = CATALOG_PERIODS[period];

  if (!days) return null;

  const end = midnight(civil(now));
  const start = end - days * DAY;

  return {
    from: iso(start),
    to: iso(end),
    previousFrom: iso(start - days * DAY),
    days,
    dates: Array.from(
      { length: days },
      (_, i) => civil(start + i * DAY)
    )
  };
}

function windowFromCatalog(w) {
  const start = midnight(w.windowFrom);
  const end = midnight(w.windowTo) + DAY;
  const previous = midnight(w.previousFrom);

  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    !Number.isFinite(previous) ||
    end - start !== w.periodDays * DAY ||
    start - previous !== w.periodDays * DAY
  ) {
    throw Error('catalog_window');
  }

  return {
    from: iso(start),
    to: iso(end),
    previousFrom: iso(previous),
    days: w.periodDays,
    dates: Array.from(
      { length: w.periodDays },
      (_, i) => civil(start + i * DAY)
    )
  };
}

export const emptyData = (status = 'pending') => ({
  current: {},
  previous: {},
  series: [],
  supported: false,
  territory: [],
  cities: {},
  ranking: {},
  representatives: [],
  sparks: {},
  status: Object.fromEntries(
    METRICS.map(([k]) => [
      k,
      ['active', 'reps', 'catalogs', 'repCatalogs']
        .includes(k)
        ? status
        : 'pending'
    ])
  ),
  repStatus: status
});

export function delta(key, value, previous) {
  if (
    !Number.isFinite(value) ||
    !Number.isFinite(previous)
  ) return null;

  if (key === 'engagement') {
    return {
      value: value - previous,
      unit: 'p.p.'
    };
  }

  if (previous === 0) return null;

  return {
    value: (value - previous) / previous * 100,
    unit: '%'
  };
}

export async function verifyAdmin(client) {
  const s = await client.auth.getSession();

  if (s.error || !s.data?.session) {
    throw Error('session');
  }

  const u = await client.auth.getUser();

  if (
    u.error ||
    !u.data?.user?.id ||
    u.data.user.id !== s.data.session.user.id
  ) {
    throw Error('session');
  }

  const p = await client
    .from('profiles')
    .select('id,role,ativo')
    .eq('id', u.data.user.id)
    .maybeSingle();

  if (
    p.error ||
    p.data?.id !== u.data.user.id ||
    p.data.role !== 'admin' ||
    p.data.ativo !== true
  ) {
    throw Error('access');
  }

  return u.data.user.id;
}

// Exact-count bounded pagination.
// No partial results promoted to measured.

async function rows(client, table, columns, filter) {
  const all = [];
  const seen = new Set();

  let expected = null;

  for (let start = 0; start < 10000; start += 200) {
    const q = filter(
      client.from(table).select(
        columns,
        { count: 'exact' }
      )
    ).order('id').range(start, start + 199);

    const r = await q;

    if (
      r.error ||
      !Array.isArray(r.data) ||
      !Number.isInteger(r.count) ||
      r.count < 0 ||
      r.count > 10000
    ) {
      throw Error('coverage');
    }

    if (expected === null) expected = r.count;

    if (
      r.count !== expected ||
      r.data.length !== Math.min(
        200,
        expected - start
      )
    ) {
      throw Error('coverage');
    }

    for (const row of r.data) {
      if (row.id == null || seen.has(row.id)) {
        throw Error('coverage');
      }

      seen.add(row.id);
      all.push(row);
    }

    if (all.length === expected) return all;
  }

  throw Error('coverage');
}

const inWindow = (q, field, w) =>
  q.gte(field, w.previousFrom).lt(field, w.to);

export function summarizeLeads(list, w) {
  const counts = new Map(
    w.dates.map(d => [d, 0])
  );

  let previous = 0;

  for (const r of list) {
    const t = Date.parse(r.created_at);

    if (
      !Number.isFinite(t) ||
      t < Date.parse(w.previousFrom) ||
      t >= Date.parse(w.to)
    ) {
      throw Error('coverage');
    }

    if (t < Date.parse(w.from)) {
      previous++;
    } else {
      const key = civil(t);

      if (!counts.has(key)) {
        throw Error('coverage');
      }

      counts.set(key, counts.get(key) + 1);
    }
  }

  const points = [...counts].map(
    ([date, value]) => ({ date, value })
  );

  return {
    value: points.reduce((a, b) => a + b.value, 0),
    previous,
    points
  };
}

// Current enabled cohort and latest selection updates.
// Not a historical event ledger.

export function summarizeReps(
  profiles,
  selections,
  leads,
  w
) {
  const reps = new Map(
    profiles.map(p => [
      p.id,
      {
        id: p.id,
        name: p.nome || 'Representante',
        selections: 0,
        leads: leads === null ? null : 0,
        pdfs: null
      }
    ])
  );

  for (const s of selections) {
    const t = Date.parse(s.updated_at);

    if (
      !Number.isFinite(t) ||
      t < Date.parse(w.from) ||
      t >= Date.parse(w.to)
    ) {
      throw Error('coverage');
    }

    const p = reps.get(s.user_id);

    if (p) p.selections++;
  }

  for (const l of leads ?? []) {
    const t = Date.parse(l.created_at);

    if (
      !Number.isFinite(t) ||
      t < Date.parse(w.previousFrom) ||
      t >= Date.parse(w.to)
    ) {
      throw Error('coverage');
    }

    if (t < Date.parse(w.from)) continue;

    const p = reps.get(l.vendedor_id);

    if (p) p.leads++;
  }

  const all = [...reps.values()];

  const ranking = all
    .filter(p => p.selections > 0 || p.leads > 0)
    .sort((a, b) =>
      b.selections - a.selections ||
      (b.leads ?? 0) - (a.leads ?? 0) ||
      a.name.localeCompare(b.name, 'pt-BR')
    );

  return {
    value: all.filter(p => p.selections > 0).length,
    enabled: all.length,
    ranking
  };
}

// Geographic reference dictionary.
// This is metadata, not hardcoded analytical data.

const UF_NAMES = {
  AC: 'Acre',
  AL: 'Alagoas',
  AP: 'Amapá',
  AM: 'Amazonas',
  BA: 'Bahia',
  CE: 'Ceará',
  DF: 'Distrito Federal',
  ES: 'Espírito Santo',
  GO: 'Goiás',
  MA: 'Maranhão',
  MT: 'Mato Grosso',
  MS: 'Mato Grosso do Sul',
  MG: 'Minas Gerais',
  PA: 'Pará',
  PB: 'Paraíba',
  PR: 'Paraná',
  PE: 'Pernambuco',
  PI: 'Piauí',
  RJ: 'Rio de Janeiro',
  RN: 'Rio Grande do Norte',
  RS: 'Rio Grande do Sul',
  RO: 'Rondônia',
  RR: 'Roraima',
  SC: 'Santa Catarina',
  SP: 'São Paulo',
  SE: 'Sergipe',
  TO: 'Tocantins'
};

const normalize = value =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

const UF_LOOKUP = new Map();

for (const [code, name] of Object.entries(UF_NAMES)) {
  UF_LOOKUP.set(normalize(code), code);
  UF_LOOKUP.set(normalize(name), code);
}

UF_LOOKUP.set('federal district', 'DF');

function ufCode(region) {
  const key = normalize(region)
    .replace(/^state of\s+/, '');

  return UF_LOOKUP.get(key) ?? null;
}

function territoryMetrics(m) {
  return {
    activeUsers: validCount(m?.activeUsers)
      ? m.activeUsers : null,

    // Compatibility with the current territory component.
    visitors: validCount(m?.activeUsers)
      ? m.activeUsers : null,

    sessions: validCount(m?.sessions)
      ? m.sessions : null
  };
}

export function buildTerritory(reports) {
  const territory = [];
  const cities = {};
  const unmapped = [];
  const seenRegions = new Set();
  const seenCities = new Set();

  for (const row of reportRows(
    reports.catalog_regions
  )) {
    const region = row.dimensions?.region;
    const code = ufCode(region);

    if (!code || seenRegions.has(code)) {
      unmapped.push(region);
      continue;
    }

    seenRegions.add(code);

    territory.push({
      name: code,
      label: UF_NAMES[code],
      ...territoryMetrics(row.metrics)
    });
  }

  for (const row of reportRows(
    reports.catalog_cities
  )) {
    const dim = row.dimensions ?? {};
    const code = ufCode(dim.region);

    if (
      !code ||
      !dim.city ||
      dim.city === '(not set)'
    ) {
      continue;
    }

    const identity = JSON.stringify([
      code,
      dim.cityId,
      dim.city
    ]);

    if (seenCities.has(identity)) continue;

    seenCities.add(identity);

    cities[code] ??= [];

    cities[code].push({
      id: dim.cityId,
      name: dim.city,
      uf: code,
      ...territoryMetrics(row.metrics)
    });
  }

  return { territory, cities, unmapped };
}

export function buildProductRanking(snapshot) {
  const products = [];
  const seen = new Set();

  for (const row of reportRows(snapshot)) {
    const id = row.dimensions?.itemId;
    const m = row.metrics;

    if (
      typeof id !== 'string' ||
      !id.trim() ||
      id === '(not set)' ||
      seen.has(id)
    ) {
      continue;
    }

    if (
      !validCount(m?.itemsViewed) ||
      !validCount(m?.itemsViewedInList)
    ) {
      continue;
    }

    seen.add(id);

    products.push({
      id,
      itemId: id,
      name: id,
      views: m.itemsViewed,
      listViews: m.itemsViewedInList
    });
  }

  return products.sort((a, b) =>
    b.views - a.views ||
    b.listViews - a.listViews ||
    a.id.localeCompare(b.id, 'pt-BR')
  );
}

function splitLabels(value) {
  const list = Array.isArray(value)
    ? value
    : String(value ?? '').split(',');

  return [...new Set(
    list.map(v => String(v).trim()).filter(Boolean)
  )];
}

export function enrichProductRankings(
  products,
  catalog
) {
  const lookup = new Map();

  for (const p of catalog) {
    const code = String(p.codigo ?? '');

    if (!code) continue;

    lookup.set(
      code,
      lookup.has(code) ? null : p
    );
  }

  const brands = new Map();
  const categories = new Map();
  const lines = new Map();

  function accumulate(map, labels, views) {
    for (const label of labels) {
      map.set(
        label,
        (map.get(label) ?? 0) + views
      );
    }
  }

  const enriched = products
    .filter(p => p.views > 0)
    .map(p => {
      const meta = lookup.get(p.itemId);

      const brandLabels = splitLabels(
        meta?.marcas?.length
          ? meta.marcas
          : meta?.marca
      );

      const categoryLabels = meta?.categoria?.trim()
        ? [meta.categoria.trim()]
        : [];

      const lineLabels = splitLabels(meta?.linha);

      accumulate(
        brands,
        brandLabels.length
          ? brandLabels : ['Não identificada'],
        p.views
      );

      accumulate(
        categories,
        categoryLabels.length
          ? categoryLabels : ['Não identificada'],
        p.views
      );

      accumulate(
        lines,
        lineLabels.length
          ? lineLabels : ['Não identificada'],
        p.views
      );

      return {
        ...p,
        name: p.itemId,
        code: p.itemId,
        description: meta?.descricao ?? null,
        image: meta?.foto_local || null,
        imageLarge: meta?.foto_local_gde || null,
        brands: brandLabels,
        categories: categoryLabels,
        lines: lineLabels,
        matched: Boolean(meta)
      };
    });

  const toRanking = map =>
    [...map.entries()]
      .map(([name, views]) => ({
        id: name,
        name,
        views
      }))
      .sort((a, b) =>
        b.views - a.views ||
        a.name.localeCompare(b.name, 'pt-BR')
      );

  return {
    products: enriched,
    brands: toRanking(brands),
    categories: toRanking(categories),
    lines: toRanking(lines)
  };
}

async function loadProductMetadata(client, products) {
  const codes = [...new Set(
    products
      .filter(p => p.views > 0)
      .map(p => p.itemId)
  )];

  const catalog = [];

  for (let i = 0; i < codes.length; i += 100) {
    const batch = codes.slice(i, i + 100);

    const result = await rows(
      client,
      'produtos',
      'id,codigo,descricao,marca,marcas,categoria,linha,foto_local,foto_local_gde',
      q => q.in('codigo', batch)
    );

    catalog.push(...result);
  }

  return catalog;
}

function buildEventSpark(snapshot, dates, eventName) {
  const counts = new Map();

  for (const row of reportRows(snapshot)) {
    if (row.dimensions?.eventName !== eventName) {
      continue;
    }

    const raw = row.dimensions?.date;

    if (typeof raw !== 'string') continue;

    const date = /^\d{8}$/.test(raw)
      ? raw.slice(0, 4) + '-' +
        raw.slice(4, 6) + '-' +
        raw.slice(6, 8)
      : raw;

    if (
      !dates.includes(date) ||
      !validCount(row.metrics?.eventCount) ||
      counts.has(date)
    ) {
      return [];
    }

    counts.set(date, row.metrics.eventCount);
  }

  return dates.map(date => ({
    date,
    value: counts.get(date) ?? null
  }));
}

export function buildCommercialSeries(
  w,
  selections,
  clients,
  leads
) {
  const clientIds = clients === null
    ? null
    : new Set(clients.map(p => p.id));

  const buckets = new Map(
    w.dates.map(date => [
      date,
      {
        date,
        activeIds: new Set(),
        selections: 0,
        leads: 0
      }
    ])
  );

  for (const s of selections ?? []) {
    const t = Date.parse(s.updated_at);
    if (!Number.isFinite(t)) continue;

    const bucket = buckets.get(civil(t));
    if (!bucket) continue;

    bucket.selections++;

    if (clientIds?.has(s.user_id)) {
      bucket.activeIds.add(s.user_id);
    }
  }

  for (const l of leads ?? []) {
    const t = Date.parse(l.created_at);
    if (!Number.isFinite(t)) continue;

    const bucket = buckets.get(civil(t));

    if (bucket) bucket.leads++;
  }

  return [...buckets.values()].map(b => ({
    date: b.date,

    activeClients:
      selections !== null && clients !== null
        ? b.activeIds.size
        : null,

    selections:
      selections !== null
        ? b.selections
        : null,

    leads:
      leads !== null
        ? b.leads
        : null
  }));
}

export async function loadOri(
  client,
  period,
  now = Date.now()
) {
  if (!windowFor(period, now)) {
    return emptyData('unsupported');
  }

  const uid = await verifyAdmin(client);
  const d = emptyData('unavailable');

  let ga4 = null;

  try {
    ga4 = await loadCatalogAnalytics(client, period);

    console.info('[ORI Analytics]', {
      window: ga4.window,
      errors: ga4.errors,
      current: ga4.current
    });

  } catch (error) {
    console.error('[ORI Analytics] Falha:', error);
  }

  // Operational and analytical indicators must use
  // the same dates whenever displayed together.

  if (!ga4) {
    for (const key of [
      'visitors',
      'sessions',
      'engagement',
      'views'
    ]) {
      d.status[key] = 'unavailable';
    }

      }

  const w = ga4
    ? windowFromCatalog(ga4.window)
    : windowFor(period, now);

    d.window = w;

  if (ga4) {

  d.audience = {
    current: ga4.current.values,
    previous: ga4.previous.values,
    profile: ga4.audienceProfile,
    window: ga4.window
  };

  d.analytics = {
    scope: ga4.scope,
    propertyId: ga4.propertyId,
    timeZone: ga4.timeZone,
    window: ga4.window,
    availableWindows: ga4.availableWindows,
    reports: ga4.reports,
    errors: ga4.errors,
    metricCoverage: {}
  };

  d.series = ga4.series;

  d.supported = d.series.some(point =>
    Object.entries(point).some(
      ([key, value]) =>
        key !== 'date' && Number.isFinite(value)
    )
  );

  for (const key of [
    'visitors',
    'sessions',
    'engagement',
    'views',
    'pdfs'
  ]) {
    d.status[key] = ga4.current.status[key];

    if (Number.isFinite(ga4.current.values[key])) {
      d.current[key] = ga4.current.values[key];
    }

    if (
      ga4.current.status[key] === 'measured' &&
      ga4.previous.status[key] === 'measured' &&
      Number.isFinite(ga4.previous.values[key])
    ) {
      d.previous[key] = ga4.previous.values[key];
    }

    if (ga4.sparks[key]) {
      d.sparks[key] = ga4.sparks[key];
    }
  }

  const reports = ga4.reports.current;

  d.sparks.views = buildEventSpark(
    reports.catalog_events_daily,
    w.dates,
    'view_item'
  );

  d.sparks.pdfs = buildEventSpark(
    reports.catalog_events_daily,
    w.dates,
    'pdf_ready'
  );

  const geo = buildTerritory(reports);

  d.territory = geo.territory;
  d.cities = geo.cities;
  d.analytics.unmappedRegions = geo.unmapped;

  const rankedProducts = buildProductRanking(
    reports.catalog_products
    );

    d.ranking.products = rankedProducts;

    try {
    const catalog = await loadProductMetadata(
        client,
        rankedProducts
    );

    d.ranking = enrichProductRankings(
        rankedProducts,
        catalog
    );

    d.productMetadataStatus = 'measured';

    } catch (error) {
    d.productMetadataStatus = 'unavailable';

    console.error(
        '[ORI] Metadados dos produtos:',
        error
    );
   }

  }

  const [
    leadResult,
    selectionResult,
    clientResult,
    repResult
  ] = await Promise.allSettled([
    rows(
      client,
      'leads',
      'id,vendedor_id,origem,created_at',
      q => inWindow(q, 'created_at', w)
    ),

    rows(
      client,
      'catalogo_selecoes',
      'id,user_id,updated_at',
      q => q.gte('updated_at', w.from)
        .lt('updated_at', w.to)
    ),

    rows(
      client,
      'profiles',
      'id',
      q => q.eq('role', 'cliente')
    ),

    rows(
      client,
      'profiles',
      'id,nome',
      q => q.eq('role', 'vendedor')
        .neq('ativo', false)
    )
  ]);

  if (await verifyAdmin(client) !== uid) {
    throw Error('session');
  }

  const ok = r => r.status === 'fulfilled';

  let leads = null;

  if (ok(leadResult)) {
    try {
      const all = summarizeLeads(
        leadResult.value, w
      );

      const catalogs = leadResult.value.filter(
        r => r.origem === 'catalogo_pdf'
      );

      const total = summarizeLeads(catalogs, w);

      const attributed = summarizeLeads(
        catalogs.filter(r => r.vendedor_id != null),
        w
      );

      leads = catalogs;

      d.current.leads = all.value;
      d.previous.leads = all.previous;
      d.sparks.leads = all.points;
      d.status.leads = 'measured';

      for (const [key, m] of [
        ['catalogs', total],
        ['repCatalogs', attributed]
      ]) {
        d.current[key] = m.value;
        d.previous[key] = m.previous;
        d.sparks[key] = m.points;
        d.status[key] = 'measured';
      }
    } catch {
      // Unavailable data is not converted into zero.
    }
  }

  if (ok(selectionResult) && ok(clientResult)) {
    const ids = new Set(
      clientResult.value.map(p => p.id)
    );

    d.current.active = new Set(
      selectionResult.value
        .filter(s => ids.has(s.user_id))
        .map(s => s.user_id)
    ).size;

    d.status.active = 'measured';
  }

  if (ok(selectionResult) && ok(repResult)) {
    try {
      const r = summarizeReps(
        repResult.value,
        selectionResult.value,
        leads,
        w
      );

      d.current.reps = r.value;
      d.repEnabled = r.enabled;
      d.representatives = r.ranking;
      d.repStatus = 'measured';
      d.status.reps = 'measured';
    } catch {
      // Leave unavailable.
    }
  }

  if (await verifyAdmin(client) !== uid) {
    throw Error('session');
  }

    d.commercialSeries = buildCommercialSeries(
    w,
    ok(selectionResult)
      ? selectionResult.value
      : null,
    ok(clientResult)
      ? clientResult.value
      : null,
    ok(leadResult)
      ? leadResult.value
      : null
  );

  // C10/E — Inteligência Comercial

  const commercialSelections = ok(selectionResult)
    ? selectionResult.value
    : null;

  const commercialClients = ok(clientResult)
    ? clientResult.value
    : null;

  const commercialCatalogs = ok(leadResult)
    ? leadResult.value.filter(
        r => r.origem === 'catalogo_pdf'
      )
    : null;

  const commercialRepCatalogs = commercialCatalogs === null
    ? null
    : commercialCatalogs.filter(
        r => r.vendedor_id != null
      );

  const catalogSeries = buildCommercialSeries(
    w,
    commercialSelections,
    commercialClients,
    commercialCatalogs
  );

  const repCatalogSeries = buildCommercialSeries(
    w,
    null,
    null,
    commercialRepCatalogs
  );

  const clientIds = commercialClients === null
    ? null
    : new Set(commercialClients.map(p => p.id));

  const clientActivity =
    commercialSelections !== null && clientIds !== null
      ? new Map()
      : null;

  if (clientActivity !== null) {
    for (const s of commercialSelections) {
      if (!clientIds.has(s.user_id)) continue;

      clientActivity.set(
        s.user_id,
        (clientActivity.get(s.user_id) ?? 0) + 1
      );
    }
  }

  d.commercial = {
    selections: commercialSelections === null
      ? null
      : commercialSelections.length,

    registeredClients: clientIds === null
      ? null
      : clientIds.size,

    enabledRepresentatives: d.repEnabled ?? null,

    clientSelections: clientActivity === null
      ? null
      : [...clientActivity.values()]
          .reduce((sum, n) => sum + n, 0),

    clientsWithOneSelection: clientActivity === null
      ? null
      : [...clientActivity.values()]
          .filter(n => n === 1).length,

    clientsWithMultipleSelections: clientActivity === null
      ? null
      : [...clientActivity.values()]
          .filter(n => n > 1).length,

    catalogsWithoutRepresentative:
      d.status.catalogs === 'measured' &&
      d.status.repCatalogs === 'measured' &&
      Number.isFinite(d.current.catalogs) &&
      Number.isFinite(d.current.repCatalogs) &&
      d.current.repCatalogs <= d.current.catalogs
        ? d.current.catalogs - d.current.repCatalogs
        : null,

    series: catalogSeries.map((row, i) => ({
      date: row.date,
      activeClients: row.activeClients,
      selections: row.selections,
      catalogs: row.leads,
      repCatalogs: repCatalogSeries[i]?.leads ?? null
    }))
  };

    // C10/G — Inteligência de Desempenho
  d.performance = null;

  try {
    d.performance = await loadPerformanceAnalytics(
      client,
      w
    );

    console.info('[ORI Performance]', {
      window: d.performance.window,
      current: d.performance.current.values,
      coverage: d.performance.current.coverage,
      distributions:
        d.performance.current.distributions,
      observedDays:
        d.performance.current.observedDays,
      errors: d.performance.errors
    });

  } catch (error) {
    console.error(
      '[ORI Performance] Falha:',
      error
    );
  }

  if (await verifyAdmin(client) !== uid) {
    throw Error('session');
  }

  return d;
}

export const analyticsPending = Object.freeze({
  visitors: 'catalog_audience',
  sessions: 'catalog_audience',
  engagement: 'catalog_audience',
  views: 'catalog_events',
  pdfs: 'catalog_events',
  territory: 'catalog_regions'
});

export function sparkPath(
  points,
  width = 80,
  height = 28
) {
  if (!Array.isArray(points)) return null;

  const valid = points.filter(
    p => Number.isFinite(p.value)
  );

  if (valid.length < 2) return null;

  const min = Math.min(...valid.map(p => p.value));
  const max = Math.max(...valid.map(p => p.value));

  return valid.map((p, i) => {
    const x = 2 + (width - 4) *
      i / (valid.length - 1);

    const y = max === min
      ? height / 2
      : 2 + (height - 4) *
        (max - p.value) / (max - min);

    return (i ? 'L' : 'M') +
      x.toFixed(2) + ' ' + y.toFixed(2);
  }).join(' ');
}