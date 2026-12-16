const publicAnchors = new Set(['', '#top', '#a-ori', '#categorias', '#destaques', '#contato']);
const publicMediaOrigin = 'https://pub-411da6e726ea4d22a006395f63a1261a.r2.dev';

export function claritySurface(url) {
  if (url.href.includes('?')) return false;
  return (url.pathname === '/' && publicAnchors.has(url.hash)) ||
    (url.pathname === '/catalogo' && !url.href.includes('#'));
}

export function catalogMediaIsPublic(products, pages, origin) {
  function publicImage(value) {
    if (value == null || value === '') return true;
    if (typeof value !== 'string' || /[?#@\\\u0000-\u001f]/.test(value)) return false;
    try {
      const url = new URL(value, `${origin}/catalogo`);
      const pathname = decodeURIComponent(url.pathname);
      if (/[?#@%\\\u0000-\u001f]/.test(pathname) || url.username || url.password) return false;
      return url.origin === publicMediaOrigin ||
        (url.origin === origin && pathname.startsWith('/assets/'));
    } catch {
      return false;
    }
  }

  return products.every((product) => publicImage(product.foto_local) && publicImage(product.foto_local_gde) &&
    (product.galeria == null || (Array.isArray(product.galeria) &&
      product.galeria.every((image) => publicImage(image?.peq) && publicImage(image?.gde))))) &&
    pages.every((page) => publicImage(page.imagem_url));
}

export function createClarity(browser, id) {
  const originalUrl = new URL(browser.location.href);
  let stayedPublic = claritySurface(originalUrl);
  let recordingPath = null;

  function observe(url) {
    if (!claritySurface(url)) stayedPublic = false;
  }

  function allowReferrer() {
    const referrer = browser.document.referrer;
    return !referrer || referrer === `${originalUrl.origin}/` || referrer === `${originalUrl.origin}/catalogo`;
  }

  function requiresDocument(url) {
    return Boolean(recordingPath && (url.pathname !== recordingPath || !claritySurface(url)));
  }

  function isolateDocument() {
    const history = browser.history;
    for (const [method, navigate] of [['pushState', 'assign'], ['replaceState', 'replace']]) {
      const sameDocument = history[method].bind(history);
      history[method] = (state, unused, target) => {
        if (target != null) {
          const url = new URL(target, browser.location.href);
          if (url.origin === originalUrl.origin && requiresDocument(url)) {
            browser.location[navigate](url.href);
            return;
          }
        }
        return sameDocument(state, unused, target);
      };
    }
    const leave = (event) => {
      if (!requiresDocument(new URL(browser.location.href))) return;
      event.stopImmediatePropagation();
      browser.location.reload();
    };
    browser.addEventListener('popstate', leave, true);
    browser.addEventListener('hashchange', leave, true);
  }

  return {
    observe,
    requiresDocument,
    start(url, catalog) {
      if (recordingPath || !stayedPublic || !claritySurface(url) || !allowReferrer()) return;
      if (url.pathname === '/catalogo' && (!catalog ||
        !catalogMediaIsPublic(catalog.products, catalog.pages, url.origin))) return;
      recordingPath = url.pathname;
      isolateDocument();
      browser.clarity = function () {
        (browser.clarity.q ??= []).push(arguments);
      };
      browser.clarity('consentv2', { analytics_Storage: 'granted', ad_Storage: 'denied' });
      const script = browser.document.createElement('script');
      script.async = true;
      script.referrerPolicy = 'no-referrer';
      script.src = `https://www.clarity.ms/tag/${id}`;
      browser.document.head.append(script);
    },
    revoke() {
      if (recordingPath) browser.clarity('consentv2', { analytics_Storage: 'denied', ad_Storage: 'denied' });
    },
    get started() { return Boolean(recordingPath); },
  };
}
