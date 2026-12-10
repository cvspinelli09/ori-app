import test from 'node:test';
import assert from 'node:assert/strict';
import { analyticsConfig } from '../../src/lib/analytics/config.js';
import { projectEvent } from '../../src/lib/analytics/contract.js';
import { catalogMediaIsPublic } from '../../src/lib/analytics/clarity.js';
import { consentChoice, consentKey, createAnalytics } from '../../src/lib/analytics/index.js';

const origin = 'https://ori.test';
const env = {
  PROD: true,
  VITE_ANALYTICS_ENABLED: 'true',
  VITE_ANALYTICS_HOSTNAMES: 'ori.test',
  VITE_GA4_MEASUREMENT_ID: 'G-TEST1234',
  VITE_CLARITY_PROJECT_ID: 'claritytest',
};

function storage() {
  const data = new Map();
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
}

function fixture(url = origin, navigation = 'navigate', stores = {}, referrer = '') {
  const location = new URL(url);
  const committed = [];
  const destinations = [];
  const scripts = [];
  const listeners = new Map();
  location.assign = (target) => destinations.push(['assign', target]);
  location.replace = (target) => destinations.push(['replace', target]);
  location.reload = () => destinations.push(['reload', location.href]);
  const commit = (method) => (_state, _unused, target) => {
    committed.push(method);
    if (target != null) location.href = new URL(target, location.href);
  };
  const browser = {
    location, history: { pushState: commit('push'), replaceState: commit('replace') },
    document: { referrer, createElement: () => ({}), head: { append: (script) => scripts.push(script) } },
    localStorage: stores.localStorage ?? storage(),
    sessionStorage: stores.sessionStorage ?? storage(),
    performance: { getEntriesByType: () => [{ type: navigation }] },
    addEventListener: (name, callback) => {
      const callbacks = listeners.get(name) ?? [];
      callbacks.push(callback);
      listeners.set(name, callbacks);
    },
  };
  return {
    browser, location, scripts, committed, destinations,
    runtime: createAnalytics(browser, env),
    fire: (name, event) => { for (const callback of listeners.get(name) ?? []) callback(event); },
    pages: () => (browser.oriAnalyticsLayer ?? []).filter((entry) => entry[1] === 'page_view'),
  };
}

test('requires explicit production HTTPS hostname authorization and has an inert UI preview', () => {
  assert.equal(analyticsConfig(env, new URL(origin)).ga, env.VITE_GA4_MEASUREMENT_ID);
  for (const url of ['http://ori.test', 'https://preview.ori.test', 'https://localhost', 'https://127.0.0.1']) {
    assert.equal(analyticsConfig(env, new URL(url)).ga, null);
    assert.equal(analyticsConfig(env, new URL(url)).clarity, null);
  }
  const preview = analyticsConfig({ ...env, PROD: false, DEV: true, VITE_ANALYTICS_PREVIEW_UI: 'true' },
    new URL('http://localhost'));
  assert.deepEqual(preview, { ga: null, clarity: null, showControls: true });
});

test('no opt-in means no vendor load; accept, decline, reload and versioning preserve the decision', () => {
  const f = fixture();
  f.runtime.observePage(f.location);
  f.runtime.startClarity(f.location, true);
  assert.equal(f.runtime.getChoice(), null);
  assert.equal(f.runtime.track('contact_clicked', { channel: 'phone' }), false);
  f.runtime.setChoice('declined');
  f.runtime.observePage(f.location);
  f.runtime.startClarity(f.location, true);
  assert.equal(f.scripts.length, 0);
  assert.equal(fixture(origin, 'navigate', f.browser).runtime.getChoice(), 'declined');
  f.runtime.setChoice('accepted');
  f.runtime.observePage(f.location);
  f.runtime.startClarity(f.location, true);
  assert.equal(f.scripts.length, 2);
  assert.equal(f.pages().length, 1);
  assert.notEqual(f.browser.oriAnalyticsLayer.find((entry) => entry[0] === 'config'), undefined);
  assert.equal(f.browser.oriAnalyticsLayer.find((entry) => entry[0] === 'config')[2].send_page_view, false);
  f.runtime.setChoice('declined');
  assert.equal(f.browser['ga-disable-G-TEST1234'], true);
  assert.equal(f.browser.clarity.q.at(-1)[1].analytics_Storage, 'denied');
  assert.deepEqual(f.destinations.at(-1), ['reload', `${origin}/`]);
  assert.equal(f.runtime.track('contact_clicked', { channel: 'phone' }), false);
  assert.equal(consentChoice({ version: 0, choice: 'accepted' }), null);
});

test('SPA deduplication counts return transitions, ignores query/hash changes and counts a new document on reload', () => {
  const f = fixture(`${origin}/catalogo?email=private@example.com`);
  f.runtime.setChoice('accepted');
  f.runtime.observePage(f.location);
  f.runtime.observePage(f.location);
  f.location.search = '?query=another';
  f.runtime.observePage(f.location);
  f.location.hash = '#details';
  f.runtime.observePage(f.location);
  assert.equal(f.pages().length, 1);
  f.browser.sessionStorage.setItem('ori_analytics_last_page', JSON.stringify('/catalogo'));
  const reloaded = fixture(f.location.href, 'reload', f.browser);
  reloaded.runtime.observePage(reloaded.location);
  reloaded.runtime.observePage(reloaded.location);
  assert.deepEqual(reloaded.pages().map((entry) => entry[2].page_location), [`${origin}/catalogo`]);
  for (const path of ['/admin', '/vendedor', '/conta', '/login', '/catalogo/pdf']) {
    f.location.pathname = path;
    f.runtime.observePage(f.location);
  }
  assert.equal(f.pages().length, 1);
  f.location.pathname = '/';
  f.runtime.observePage(f.location);
  f.location.pathname = '/catalogo';
  f.runtime.observePage(f.location);
  assert.deepEqual(f.pages().map((entry) => entry[2].page_location),
    [`${origin}/catalogo`, `${origin}/`, `${origin}/catalogo`]);
});

test('a BFCache restoration counts once and respects consent changes from another document', () => {
  const f = fixture(`${origin}/catalogo`);
  f.runtime.setChoice('accepted');
  f.runtime.observePage(f.location);
  f.fire('pageshow', { persisted: false });
  assert.equal(f.pages().length, 1);
  f.fire('pagehide', { persisted: true });
  f.fire('pageshow', { persisted: true });
  f.runtime.observePage(f.location);
  f.fire('pageshow', { persisted: true });
  assert.equal(f.pages().length, 2);
  f.fire('pagehide', { persisted: true });
  f.browser.localStorage.setItem(consentKey, JSON.stringify({ version: 1, choice: 'declined' }));
  f.fire('pageshow', { persisted: true });
  assert.equal(f.pages().length, 2);
  assert.equal(f.runtime.getChoice(), 'declined');
  assert.equal(f.browser['ga-disable-G-TEST1234'], true);
});

test('projects only approved event keys and strips PII, external referrers and document state', () => {
  const payload = projectEvent('view_item', {
    items: ['101', '101', '84364722000100', 'private@example.com', 'abc-123', '104A'],
    email: 'private@example.com', phone: '5511999999999', uid: 'd89d70a8-7c5c-4f64-b7bb-9d78fb30e045',
    page_title: 'private', page_location: 'https://untrusted.invalid',
  }, { origin, pathname: '/catalogo/', referrer: `${origin}/?access_token=secret#private` });
  assert.deepEqual(payload, {
    event_version: 1, page_location: `${origin}/catalogo`, page_title: 'ORI | Catálogo',
    page_referrer: `${origin}/`, items: [{ item_id: '101' }, { item_id: '104A' }],
  });
  assert.equal(projectEvent('toString', {}, { origin, pathname: '/' }), null);
  assert.equal(projectEvent('page_view', {}, { origin, pathname: '/admin' }), null);
  assert.equal(projectEvent('pdf_ready', { page_count: 'private' }, {
    origin, pathname: '/catalogo/pdf', referrer: 'https://private.invalid/',
  }).page_referrer, '');
});

test('generation deduplication is local and the key never leaves the browser', () => {
  const f = fixture(`${origin}/catalogo/pdf?generation=private`);
  f.runtime.setChoice('accepted');
  for (const name of ['pdf_ready', 'lead_registered']) {
    assert.equal(f.runtime.track(name, { page_count: 3, origin: 'catalogo_pdf' }, { key: 'private' }), true);
    assert.equal(f.runtime.track(name, {}, { key: 'private' }), false);
  }
  assert.equal(JSON.stringify(f.browser.oriAnalyticsLayer).includes('private'), false);
  assert.equal(fixture(f.location.href, 'reload', f.browser).runtime.track('pdf_ready', {}, { key: 'private' }), false);
});

test('Clarity hard-navigates before a private SPA history write and only starts on reviewed home documents', () => {
  const f = fixture();
  f.runtime.setChoice('accepted');
  f.runtime.startClarity(f.location, true);
  f.runtime.startClarity(f.location, true);
  assert.equal(f.scripts.length, 1);
  f.browser.history.pushState({}, '', '#contato');
  f.browser.history.pushState({}, '', '/admin?private=123');
  f.browser.history.replaceState({}, '', '/conta');
  assert.deepEqual(f.committed, ['push']);
  assert.deepEqual(f.destinations, [
    ['assign', `${origin}/admin?private=123`],
    ['replace', `${origin}/conta`],
  ]);
  assert.equal(f.runtime.needsClarityBoundary(new URL(`${origin}/admin`), false), true);
  assert.equal(f.runtime.needsClarityBoundary(f.location, true), true);
  for (const pathname of ['/admin', '/vendedor', '/conta', '/login', '/catalogo', '/catalogo/pdf', '/?q=private']) {
    const excluded = fixture(`${origin}${pathname}`);
    excluded.runtime.setChoice('accepted');
    excluded.runtime.startClarity(excluded.location, true);
    assert.equal(excluded.scripts.length, 0);
  }
  const fromPrivate = fixture(origin, 'navigate', {}, `${origin}/conta?private=123`);
  fromPrivate.runtime.setChoice('accepted');
  fromPrivate.runtime.startClarity(fromPrivate.location, true);
  assert.equal(fromPrivate.scripts.length, 0);
  f.browser.localStorage.setItem(consentKey, JSON.stringify({ version: 1, choice: 'declined' }));
  f.fire('storage', { key: consentKey });
  assert.equal(f.runtime.getChoice(), 'declined');
  assert.equal(f.destinations.at(-1)[0], 'reload');
});

test('catalog Clarity requires consent, clean location and referrer, and reviewed public media', () => {
  const clean = [{ foto_local: '/assets/Foto%20ORI.png', galeria: [
    { gde: 'https://pub-411da6e726ea4d22a006395f63a1261a.r2.dev/produtos/1.png' },
  ] }];
  const publicPages = [{ imagem_url: '/assets/catalogo/familia.webp' }];
  assert.equal(catalogMediaIsPublic(clean, publicPages, origin), true);
  for (const value of [
    'https://foreign.invalid/img.png', '/assets/photo.png?sig=secret', '/assets/foto%2540local.png',
    '/assets/foto%40local.png', '/private/family.png', 'data:image/png;base64,fake',
  ]) {
    assert.equal(catalogMediaIsPublic([{ foto_local: value }], publicPages, origin), false);
  }
  assert.equal(catalogMediaIsPublic([{ galeria: {} }], publicPages, origin), false);

  const f = fixture(`${origin}/catalogo`);
  f.runtime.startCatalogClarity(clean, publicPages);
  assert.equal(f.scripts.length, 0);
  f.runtime.setChoice('accepted');
  f.runtime.startClarity(f.location, true);
  f.runtime.startCatalogClarity(clean, [{ imagem_url: '/assets/family.png?token=private' }]);
  assert.equal(f.scripts.length, 0);
  f.runtime.startCatalogClarity(clean, publicPages);
  f.runtime.startCatalogClarity(clean, publicPages);
  assert.equal(f.scripts.length, 1);
  assert.equal(f.runtime.needsClarityBoundary(f.location, true), true);
  for (const target of ['/', '/conta', '/catalogo/pdf?generation=internal', '/admin', '/catalogo?categoria=Leve']) {
    f.browser.history.pushState({}, '', target);
    assert.equal(f.location.href, `${origin}/catalogo`);
    assert.deepEqual(f.destinations.at(-1), ['assign', `${origin}${target}`]);
  }
  let stopped = false;
  f.location.hash = '#private';
  f.fire('hashchange', { stopImmediatePropagation() { stopped = true; } });
  assert.equal(stopped, true);
  assert.deepEqual(f.destinations.at(-1), ['reload', `${origin}/catalogo#private`]);
  for (const candidate of [fixture(`${origin}/catalogo?categoria=Leve`),
    fixture(`${origin}/catalogo#private`), fixture(`${origin}/catalogo`, 'navigate', {}, `${origin}/?private=1`)]) {
    candidate.runtime.setChoice('accepted');
    candidate.runtime.startCatalogClarity(clean, publicPages);
    assert.equal(candidate.scripts.length, 0);
  }
});
