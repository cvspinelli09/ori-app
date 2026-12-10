export const EVENT_VERSION = 1;
export const CONSENT_VERSION = 1;

const pages = Object.freeze({
  '/': 'ORI | Início',
  '/catalogo': 'ORI | Catálogo',
  '/politica-de-privacidade': 'ORI | Privacidade',
  '/login': 'ORI | Login',
  '/catalogo/pdf': 'ORI | Catálogo PDF',
});

const catalog = ['/catalogo'];
const pdf = ['/catalogo/pdf'];
const home = ['/'];
const publicPages = ['/', '/catalogo', '/politica-de-privacidade'];
const count = (value) => Number.isSafeInteger(value) && value >= 0 ? Math.min(value, 10000) : undefined;
const enumOf = (...values) => (value) => values.includes(value) ? value : undefined;
const countFields = { result_count: count };
const selectionAction = enumOf('create', 'update', 'rename');
const productCodes = (values) => {
  if (!Array.isArray(values)) return undefined;
  const codes = [...new Set(values.filter((value) => typeof value === 'string' &&
    /^[0-9]{1,8}[A-Z]{0,2}$/.test(value)))].slice(0, 20);
  return codes.length ? codes.map((item_id) => ({ item_id })) : undefined;
};

export const events = Object.freeze({
  page_view: { paths: publicPages, fields: {} },
  login: { paths: ['/login'], fields: { method: enumOf('email_otp') } },
  view_item: { paths: catalog, fields: { items: productCodes } },
  view_item_list: { paths: catalog, fields: { ...countFields, visible_count: count, items: productCodes } },
  search: { paths: catalog, fields: { ...countFields, field_count: count } },
  catalog_filter_applied: { paths: catalog, fields: {
    ...countFields, category_count: count, line_count: count, brand_count: count,
  } },
  family_viewed: { paths: catalog, fields: {} },
  selection_saved: { paths: catalog, fields: { selection_action: selectionAction } },
  pdf_requested: { paths: catalog, fields: { product_count: count, family_count: count } },
  pdf_ready: { paths: pdf, fields: { page_count: count } },
  pdf_print_requested: { paths: pdf, fields: {} },
  contact_clicked: { paths: home, fields: { channel: enumOf('phone', 'form') } },
  contact_submitted: { paths: home, fields: { channel: enumOf('form') } },
  lead_registered: { paths: pdf, fields: { origin: enumOf('catalogo_pdf') } },
});

export function canonicalPath(pathname) {
  const path = pathname.replace(/\/+$/, '') || '/';
  return Object.hasOwn(pages, path) ? path : null;
}

export function publicPath(pathname) {
  const path = canonicalPath(pathname);
  return publicPages.includes(path) ? path : null;
}

export function safeReferrer(referrer, origin) {
  try {
    const url = new URL(referrer);
    const path = url.origin === origin && publicPath(url.pathname);
    return path ? `${origin}${path}` : '';
  } catch {
    return '';
  }
}

export function projectEvent(name, input, { pathname, origin, referrer }) {
  const definition = Object.hasOwn(events, name) && events[name];
  const path = canonicalPath(pathname);
  if (!definition || !definition.paths.includes(path)) return null;

  const payload = {
    event_version: EVENT_VERSION,
    page_location: `${origin}${path}`,
    page_title: pages[path],
    page_referrer: safeReferrer(referrer, origin),
  };
  for (const [key, sanitize] of Object.entries(definition.fields)) {
    const value = sanitize(input?.[key]);
    if (value !== undefined) payload[key] = value;
  }
  return payload;
}
