import { analyticsConfig } from './config.js';
import { CONSENT_VERSION, projectEvent, publicPath } from './contract.js';
import { createGa4 } from './ga4.js';
import { createClarity } from './clarity.js';

export const consentKey = 'ori_analytics_consent';
const eventKey = 'ori_analytics_sent_events';

function load(browser, storage, key) {
  try { return JSON.parse(browser[storage].getItem(key)); } catch { return null; }
}

function save(browser, storage, key, value) {
  try {
    browser[storage].setItem(key, JSON.stringify(value));
    return true;
  } catch { return false; }
}

export function consentChoice(value) {
  return value?.version === CONSENT_VERSION && ['accepted', 'declined'].includes(value.choice)
    ? value.choice : null;
}

export function createAnalytics(browser, env) {
  const config = analyticsConfig(env, browser.location);
  const ga = config.ga && createGa4(browser, config.ga);
  const clarity = config.clarity && createClarity(browser, config.clarity);
  const subscribers = new Set();
  const consentFallback = `${consentKey}_fallback`;
  const readConsent = () => consentChoice(load(browser, 'sessionStorage', consentFallback)) ??
    consentChoice(load(browser, 'localStorage', consentKey));
  let choice = readConsent();
  let observedPath;
  let previousPage = null;
  let awaitingRestore = false;
  let recent = load(browser, 'sessionStorage', eventKey);
  recent = new Set(Array.isArray(recent) ? recent : []);

  function change(choiceAfter) {
    if (choiceAfter === choice) return;
    choice = choiceAfter;
    if (choice !== 'accepted') {
      ga?.suspend();
      clarity?.revoke();
    }
    subscribers.forEach((callback) => callback());
    if (choice !== 'accepted' && (ga?.started || clarity?.started)) browser.location.reload();
  }

  browser.addEventListener('storage', (event) => {
    if (event.key === consentKey || event.key === null) change(readConsent());
  });
  browser.addEventListener('pagehide', (event) => {
    awaitingRestore = event.persisted;
  });
  browser.addEventListener('pageshow', (event) => {
    if (!event.persisted || !awaitingRestore) return;
    awaitingRestore = false;
    change(readConsent());
    if (choice === 'accepted') {
      observedPath = undefined;
      previousPage = null;
      observePage(new URL(browser.location.href));
    }
  });

  function track(name, input = {}, options = {}) {
    if (choice !== 'accepted' || !ga) return false;
    const { pathname, origin } = browser.location;
    if (options.path && options.path !== pathname) return false;
    const payload = projectEvent(name, input, {
      pathname, origin, referrer: options.referrer ?? browser.document.referrer,
    });
    if (!payload) return false;
    const key = options.key && `${name}:${options.key}`;
    if (key && recent.has(key)) return false;
    try { ga.send(name, payload); } catch { return false; }
    if (key) {
      recent.add(key);
      while (recent.size > 128) recent.delete(recent.values().next().value);
      save(browser, 'sessionStorage', eventKey, [...recent]);
    }
    return true;
  }

  function observePage(url) {
    clarity?.observe(url);
    const path = publicPath(url.pathname);
    if (path !== observedPath) {
      observedPath = path;
      if (!path) {
        ga?.suspend();
        previousPage = null;
      }
    }
    if (!path || choice !== 'accepted' || !ga || previousPage === path) return;
    const from = previousPage;
    if (track('page_view', {}, {
      path: url.pathname,
      referrer: from ? `${url.origin}${from}` : browser.document.referrer,
    })) {
      previousPage = path;
    }
  }

  return {
    track,
    observePage,
    showControls: config.showControls,
    startClarity(url, guest) { if (choice === 'accepted' && guest) clarity?.start(url); },
    startCatalogClarity(products, pages) {
      if (choice !== 'accepted') return;
      const url = new URL(browser.location.href);
      if (url.pathname === '/catalogo') clarity?.start(url, { products, pages });
    },
    needsClarityBoundary(url, authenticated) {
      return Boolean(clarity?.started && (clarity.requiresDocument(url) || authenticated));
    },
    getChoice: () => choice,
    subscribe(callback) { subscribers.add(callback); return () => subscribers.delete(callback); },
    setChoice(next) {
      const record = { version: CONSENT_VERSION, choice: next, decidedAt: new Date().toISOString() };
      if (!consentChoice(record)) return;
      const stored = save(browser, 'localStorage', consentKey, record);
      save(browser, 'sessionStorage', consentFallback, stored ? null : record);
      change(next);
    },
  };
}

export const analytics = typeof window === 'undefined' ? null : createAnalytics(window, import.meta.env);
