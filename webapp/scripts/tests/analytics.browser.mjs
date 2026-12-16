import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';
import { createCatalogGeneration, GENERATION_PREFIX } from '../../src/lib/catalogoGeneration.js';

// Serve only the mocked build through browser interception. No URL reaches a remote service.
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.ORI_PLAYWRIGHT_MODULE || 'playwright');
const dist = path.resolve(process.env.ORI_ANALYTICS_DIST || fileURLToPath(new URL('../../dist/', import.meta.url)));
const origin = 'https://ori.test';
const consentKey = 'ori_analytics_consent';
const userId = '20000000-0000-4000-8000-000000000001';
const generation = '20000000-0000-4000-8000-000000000002';
const family = '20000000-0000-4000-8000-000000000003';
const image = '/assets/fixture-image.svg';
const product = { id: '2474', codigo: '101', ativo: true, lancamento: true, marca: 'Teste', linha: 'Leve',
  categoria: 'Fechaduras', descricao: 'Produto de teste', foto_local: image, foto_local_gde: image };
const rows = {
  produtos: [product],
  profiles: [{ id: userId, nome: 'Pessoa de Teste', role: 'cliente', ativo: true }],
  catalogo_categorias: [{ id: 1, nome: 'Fechaduras', ativo: true, ordem: 0, parent_id: null }],
  catalogo_linhas: [{ id: 'line', nome: 'Leve', ativo: true, ordem: 0 }, { id: 'family-line', nome: 'Famílias', ativo: true, ordem: 1 }],
  catalogo_familias: [{ id: family, nome: 'Família Teste', marca: 'Teste', ativo: true, ordem: 0 }],
  catalogo_familias_produtos: [{ familia_id: family, produto_id_text: product.id, produto_id: product.id }],
  catalogo_familias_linhas: [{ familia_id: family, linha_id: 'line' }],
  catalogo_familias_paginas: [{ id: 'page', familia_id: family, titulo: 'Capa da família', ativo: true, ordem: 0, imagem_url: image }],
};
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="210" height="297"><rect width="210" height="297" fill="white"/></svg>';
const tag = /www\.(googletagmanager\.com|clarity\.ms)/;
let browser;

before(async () => { browser = await chromium.launch({ executablePath: process.env.ORI_CHROMIUM_PATH || undefined }); });
after(async () => { await browser?.close(); });

async function testPage(t, { accepted = false, authenticated = false, mobile = false, profile = {}, unsafeMedia = false } = {}) {
  const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 } } : {});
  t.after(() => ctx.close());
  const requests = [];
  const leads = [];
  const oauth = [];
  const authCalls = [];
  const expires = Math.floor(Date.now() / 1000) + 3600;
  const jwt = [Buffer.from('{}').toString('base64url'), Buffer.from(JSON.stringify({ sub: userId, exp: expires })).toString('base64url'), 'fixture'].join('.');
  const session = { access_token: jwt, refresh_token: 'mock', expires_at: expires, expires_in: 3600, token_type: 'bearer',
    user: { id: userId, email: 'private@example.invalid', user_metadata: {} } };
  await ctx.routeWebSocket('**/*', (socket) => socket.close());
  await ctx.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (tag.test(url.hostname)) {
      assert.match(url.pathname + url.search, /G-TEST1234|claritytest/);
      requests.push(url.hostname);
      return route.fulfill({ contentType: 'application/javascript', body: 'window.__mockVendorLoaded = true;' });
    }
    if (url.hostname === 'db.ori.test') {
      const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
        'Access-Control-Allow-Headers': request.headers()['access-control-request-headers'] || '*' };
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      const table = url.pathname.split('/').at(-1);
      if (url.pathname === '/auth/v1/authorize') {
        oauth.push({ provider: url.searchParams.get('provider'), redirectTo: url.searchParams.get('redirect_to') });
        const fragment = new URLSearchParams({
          access_token: session.access_token, refresh_token: session.refresh_token, expires_in: '3600',
          token_type: 'bearer', provider_token: 'fixture-provider-token',
        });
        return route.fulfill({ contentType: 'text/html',
          body: `<!doctype html><script>location.replace(${JSON.stringify(`${origin}/conta#${fragment}`)})</script>` });
      }
      if (url.pathname === '/auth/v1/user') return route.fulfill({ headers, json: session.user });
      if (url.pathname === '/auth/v1/logout') {
        authCalls.push('logout');
        return route.fulfill({ status: 204, headers });
      }
      if (url.pathname === '/auth/v1/otp') return route.fulfill({ headers, json: {} });
      if (url.pathname === '/auth/v1/verify') {
        return request.postDataJSON()?.token === '123456'
          ? route.fulfill({ headers, json: session })
          : route.fulfill({ headers, status: 403, json: { code: 'otp_expired', msg: 'Código de teste inválido' } });
      }
      if (table === 'leads' && request.method() === 'POST') leads.push(request.postDataJSON());
      const from = Number(url.searchParams.get('offset') || 0);
      const limit = Number(url.searchParams.get('limit') || 1000);
      const result = table === 'profiles' ? [{ ...rows.profiles[0], ...profile }] :
        table === 'produtos' && unsafeMedia ? [{ ...product, foto_local: `${image}?signed=fixture` }] : (rows[table] ?? []);
      const data = result.slice(from, from + limit);
      const single = request.headers().accept?.includes('pgrst.object');
      return route.fulfill({ headers, json: single ? data[0] ?? null : data });
    }
    if (url.hostname === 'ipapi.co') return route.fulfill({ json: { region_code: 'SP' } });
    if (!['ori.test', 'preview.ori.test'].includes(url.hostname)) return route.abort();
    if (url.pathname === image) return route.fulfill({ contentType: 'image/svg+xml', body: svg });
    if (request.isNavigationRequest()) return route.fulfill({ path: path.join(dist, 'index.html') });
    const file = path.resolve(dist, '.' + url.pathname);
    if (file.startsWith(dist + path.sep)) {
      try { await access(file); return route.fulfill({ path: file }); } catch { /* local fixture asset unavailable */ }
    }
    return route.abort();
  });
  const contract = createCatalogGeneration({
    id: generation, produtoIds: [product.id], incluirFamilias: true, familiaIds: [family],
  });
  await ctx.addInitScript(({ accepted, authenticated, consentKey, session, contract, generationKey }) => {
    if (!['ori.test', 'preview.ori.test'].includes(location.hostname)) return;
    window.__documentMarker = Math.random();
    window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
      supportsFiber: true,
      inject(renderer) { window.__fixtureReactBundle = renderer.bundleType; return 1; },
      onCommitFiberRoot() {},
      onCommitFiberUnmount() {},
    };
    window.print = () => { window.__printCount = (window.__printCount || 0) + 1; };
    if (sessionStorage.getItem('fixture-initialized')) return;
    sessionStorage.setItem('fixture-initialized', 'true');
    if (accepted) localStorage.setItem(consentKey, JSON.stringify({ version: 1, choice: 'accepted' }));
    if (authenticated) localStorage.setItem('sb-db-auth-token', JSON.stringify(session));
    localStorage.setItem(generationKey, JSON.stringify(contract));
  }, { accepted, authenticated, consentKey, session, contract, generationKey: GENERATION_PREFIX + generation });
  const page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', (error) => t.diagnostic(error.message));
  return { page, requests, leads, oauth, authCalls };
}

const marker = (page) => page.evaluate(() => window.__documentMarker);
const payloads = (page) => page.evaluate(() => (window.oriAnalyticsLayer || [])
  .filter((entry) => entry[0] === 'event').map((entry) => [entry[1], entry[2]]));

test('mobile consent, equal actions, keyboard preferences, refusal, opt-in and revocation', async (t) => {
  const { page, requests } = await testPage(t, { mobile: true });
  await page.goto(origin);
  if (process.env.ORI_EXPECT_STRICT_RENDERER === 'true') {
    assert.equal(await page.evaluate(() => window.__fixtureReactBundle), 1);
  }
  const accept = page.getByRole('button', { name: 'Aceitar cookies analíticos', exact: true });
  const decline = page.getByRole('button', { name: 'Recusar cookies analíticos', exact: true });
  assert.equal(await accept.evaluate((el) => getComputedStyle(el).backgroundColor),
    await decline.evaluate((el) => getComputedStyle(el).backgroundColor));
  assert.equal(requests.length, 0);
  await page.getByRole('button', { name: 'Gerenciar preferências' }).click();
  await page.getByRole('dialog', { name: 'Preferências de privacidade' }).waitFor();
  assert.equal(await page.locator('.ori-privacy-banner').isVisible(), false);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Gerenciar preferências');
  await decline.click();
  assert.equal(requests.length, 0);
  await page.reload();
  assert.equal(await accept.count(), 0);
  await page.goto(`${origin}/politica-de-privacidade`);
  await page.getByRole('button', { name: 'Preferências de privacidade' }).click();
  assert.equal(await page.locator('.ori-privacy-launcher').count(), 0);
  await accept.click();
await page.goto(origin);
await page.waitForFunction(() => Boolean(window.clarity && window.oriAnalyticsLayer));
  assert.equal((await payloads(page)).filter(([name]) => name === 'page_view').length, 1);
  await page.goto(`${origin}/politica-de-privacidade`);
  await page.getByRole('button', { name: 'Preferências de privacidade' }).click();
  assert.equal(await page.locator('.ori-privacy-launcher').count(), 0);
  await decline.click();
await page.waitForFunction(() => {
  const consent = JSON.parse(
    localStorage.getItem('ori_analytics_consent') || '{}'
  );
  return consent.choice === 'declined';
});
await page.goto(origin);
  assert.deepEqual(await payloads(page), []);
  assert.equal(await page.evaluate(() => typeof window.clarity), 'undefined');
  await page.reload();
  assert.equal(await accept.count(), 0);
  assert.deepEqual(await payloads(page), []);
});

for (const mobile of [false, true]) {
  test(`preferences dialog is centered, keyboard-operable and brand-consistent on ${mobile ? 'mobile' : 'desktop'}`, async (t) => {
    const { page, requests } = await testPage(t, { mobile });
    await page.goto(origin);
    await page.evaluate(() => {
      document.documentElement.style.scrollBehavior = 'auto';
      window.scrollTo(0, 300);
    });
    const manage = page.getByRole('button', { name: 'Gerenciar preferências' });
    await manage.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Preferências de privacidade' });
    assert.equal(await dialog.isVisible(), true);
    assert.equal(await page.locator('.ori-privacy-banner').isVisible(), false);
    const { x, y, width, height } = await dialog.boundingBox();
    const viewport = page.viewportSize();
    assert.ok(Math.abs(x + width / 2 - viewport.width / 2) <= 1);
    assert.ok(Math.abs(y + height / 2 - viewport.height / 2) <= 1);
    const accept = dialog.getByRole('button', { name: 'Aceitar cookies analíticos' });
    const decline = dialog.getByRole('button', { name: 'Recusar cookies analíticos' });
    const style = (locator) => locator.evaluate((el) => {
      const { backgroundColor, color, fontWeight, minHeight } = getComputedStyle(el);
      return { backgroundColor, color, fontWeight, minHeight };
    });
    assert.deepEqual(await style(accept), await style(decline));
    await page.keyboard.press('Tab');
    assert.equal(await accept.evaluate((el) => el === document.activeElement), true);
    await page.keyboard.press('Tab');
    assert.equal(await decline.evaluate((el) => el === document.activeElement), true);
    await page.keyboard.press('Escape');
    assert.equal(await manage.evaluate((el) => el === document.activeElement), true);
    assert.equal(requests.length, 0);
  });
}

test('Clarity home to admin is a document navigation and the protected route still rejects a guest', async (t) => {
  const { page, requests } = await testPage(t, { accepted: true });
  await page.goto(origin);
  await page.waitForFunction(() => Boolean(window.clarity));
  const before = await marker(page);
  const navigation = page.waitForRequest((request) => request.isNavigationRequest() &&
    new URL(request.url()).pathname === '/admin');
  await page.evaluate(() => history.pushState({}, '', '/admin'));
  await navigation;
  await page.waitForURL('**/login');
  assert.notEqual(await marker(page), before);
  assert.equal(await page.evaluate(() => typeof window.clarity), 'undefined');
  assert.equal(requests.filter((hostname) => hostname.includes('clarity')).length, 1);
  assert.deepEqual(await payloads(page), []);
});

test('SPA navigation, back/forward, reload, launch badge and redacted catalog interaction', async (t) => {
  const { page, requests } = await testPage(t, { accepted: true });
  await page.goto(`${origin}/catalogo?private=private@example.invalid`);
  await page.locator('.catalogo2-launch-badge').waitFor();
  const before = await marker(page);
  await page.locator('.catalogo2-card').first().click();
  await page.locator('.catalogo2-detail-close').click();
  await page.locator('.catalogo2-search input').fill('private@example.invalid');
  await page.waitForFunction(() => window.oriAnalyticsLayer?.some((entry) => entry[1] === 'search'));
  const recorded = await payloads(page);
  assert.ok(recorded.some(([name]) => name === 'view_item'));
  assert.equal(recorded.filter(([name]) => name === 'page_view').length, 1);
  assert.doesNotMatch(JSON.stringify(recorded), /private@example|private=/);
  await page.locator('.catalogo2-logo').click();
  await page.waitForURL(`${origin}/`);
  await page.locator('.home2-header').waitFor();
  await page.waitForFunction(() => window.oriAnalyticsLayer?.filter((entry) => entry[1] === 'page_view').length >= 2);
  assert.equal(await marker(page), before);
  await page.goBack();
  await page.waitForURL('**/catalogo?*');
  await page.waitForFunction(() => window.oriAnalyticsLayer?.filter((entry) => entry[1] === 'page_view').length >= 3);
  await page.goForward();
  await page.waitForURL(`${origin}/`);
  await page.waitForFunction(() => window.oriAnalyticsLayer?.filter((entry) => entry[1] === 'page_view').length >= 4);
  assert.deepEqual((await payloads(page)).filter(([name]) => name === 'page_view').map(([, event]) => event.page_location),
    [`${origin}/catalogo`, `${origin}/`, `${origin}/catalogo`, `${origin}/`]);
  assert.equal(requests.filter((hostname) => hostname.includes('clarity')).length, 0);
  for (let i = 0; i < 2; i++) {
    const priorDocument = await marker(page);
    await page.reload();
    assert.notEqual(await marker(page), priorDocument);
    await page.waitForFunction(() => Boolean(window.oriAnalyticsLayer));
    assert.deepEqual((await payloads(page)).filter(([name]) => name === 'page_view').map(([, event]) => event.page_location),
      [`${origin}/`]);
  }
});

test('authenticated mixed PDF keeps families, prints and records the mocked lead without leaking IDs', { timeout: 45000 }, async (t) => {
  const { page, leads, requests } = await testPage(t, { accepted: true, authenticated: true });
  await page.goto(`${origin}/catalogo/pdf?generation=${generation}`);
  const print = page.getByRole('button', { name: 'Imprimir / Salvar PDF' });
  await page.locator('.pdf-images-ready').waitFor();
  await page.waitForFunction(() => window.oriAnalyticsLayer?.some((entry) => entry[1] === 'lead_registered'));
  assert.ok(await page.locator('.pdf-page').count() >= 3);
  assert.equal(await page.locator('.pdf-family-page').count(), 1);
  await print.click();
  assert.equal(leads.length, 1);
  assert.equal(await page.evaluate(() => window.__printCount), 1);
  const recorded = await payloads(page);
  assert.deepEqual(recorded.map(([name]) => name).sort(), ['lead_registered', 'pdf_print_requested', 'pdf_ready']);
  assert.doesNotMatch(JSON.stringify(recorded), new RegExp(`${userId}|${generation}|private@example|generate_lead|pdf_downloaded`));
  assert.equal(requests.filter((hostname) => hostname.includes('clarity')).length, 0);
});

test('unapproved preview hostname sends no requests even with an accepted record', async (t) => {
  const { page, requests } = await testPage(t, { accepted: true });
  await page.goto('https://preview.ori.test/');
  await page.locator('.home2-header').waitFor();
  assert.equal(requests.length, 0);
  assert.deepEqual(await payloads(page), []);
});

test('OTP request and rejected code stay operational without emitting login; successful verification emits once', async (t) => {
  const { page } = await testPage(t, { accepted: true });
  await page.goto(`${origin}/login`);
  await page.locator('#login-email').fill('private@example.invalid');
  await page.getByRole('button', { name: 'Receber código de acesso' }).click();
  const code = page.locator('#login-token');
  await code.fill('111111');
  const confirm = page.getByRole('button', { name: 'Confirmar código' });
  await confirm.click();
  await page.getByText('Código de teste inválido', { exact: true }).waitFor();
  assert.deepEqual(await payloads(page), []);
  await code.fill('123456');
  await confirm.click();
  await page.waitForURL(`${origin}/`);
  const login = (await payloads(page)).filter(([name]) => name === 'login');
  assert.equal(login.length, 1);
  assert.equal(login[0][1].method, 'email_otp');
  assert.doesNotMatch(JSON.stringify(login), /private@example|123456|111111/);
});

test('Google OAuth initiates and restores the simulated callback session without a login event', async (t) => {
  const { page, oauth, requests } = await testPage(t, { accepted: true });
  await page.goto(`${origin}/login`);
  await page.getByRole('button', { name: 'Continuar com Google' }).click();
  await page.getByRole('heading', { name: 'Minha conta' }).waitFor();
  assert.deepEqual(oauth, [{ provider: 'google', redirectTo: `${origin}/conta` }]);
  assert.equal(new URL(page.url()).hash, '');
  assert.deepEqual(await payloads(page), []);
  assert.equal(requests.length, 0);
});

test('authenticated session survives refresh and logout immediately restores protected-route denial', async (t) => {
  const { page, authCalls } = await testPage(t, { authenticated: true });
  await page.goto(`${origin}/conta`);
  await page.getByRole('heading', { name: 'Minha conta' }).waitFor();
  await page.reload();
  await page.getByRole('heading', { name: 'Minha conta' }).waitFor();
  await page.goto(origin);
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await page.locator('.home2-topbar-session').getByRole('link', { name: 'Entrar', exact: true }).waitFor();
  assert.deepEqual(authCalls, ['logout']);
  await page.goto(`${origin}/conta`);
  await page.waitForURL('**/login');
});

test('protected routes enforce customer, representative, active-admin and inactive-admin permissions', async (t) => {
  const customer = await testPage(t, { authenticated: true });
  await customer.page.goto(`${origin}/admin`);
  await customer.page.waitForURL(`${origin}/`);
  const representative = await testPage(t, { authenticated: true, profile: { role: 'vendedor' } });
  await representative.page.goto(`${origin}/vendedor`);
  await representative.page.getByRole('heading', { name: 'Painel do Vendedor' }).waitFor();
  await representative.page.goto(`${origin}/admin`);
  await representative.page.waitForURL(`${origin}/`);
  const admin = await testPage(t, { authenticated: true, profile: { role: 'admin' } });
  await admin.page.goto(`${origin}/admin`);
  await admin.page.locator('.admin2-sidebar').waitFor();
  const inactive = await testPage(t, { authenticated: true, profile: { role: 'admin', ativo: false } });
  await inactive.page.goto(`${origin}/admin`);
  await inactive.page.waitForURL(`${origin}/`);
});

test('consented guest Home and Catalog get separate recording documents; protected destinations never inherit them', async (t) => {
  const { page, requests } = await testPage(t, { accepted: true });
  await page.goto(origin);
  await page.waitForFunction(() => Boolean(window.clarity));
  const home = await marker(page);
  await page.locator('.home2-btn-primary').click();
  await page.waitForURL(`${origin}/catalogo`);
  await page.waitForFunction(() => Boolean(window.clarity));
  assert.notEqual(await marker(page), home);
  assert.equal(await page.locator('.catalogo2-search').getAttribute('data-clarity-mask'), 'true');
  await page.locator('.catalogo2-card').first().click();
  assert.equal(await page.locator('.catalogo2-detail-overlay img').first().getAttribute('data-clarity-mask'), 'true');
  await page.locator('.catalogo2-detail-close').click();
  const search = page.locator('.catalogo2-search input');
  await search.fill('private@example.invalid');
  await page.waitForFunction(() => window.oriAnalyticsLayer?.some((entry) => entry[1] === 'search'));
  assert.doesNotMatch(JSON.stringify(await payloads(page)), /private@example/);
  await search.clear();
  await page.getByRole('button', { name: /Todas as categorias/ }).click();
  await page.getByRole('checkbox', { name: 'Fechaduras', exact: true }).check();
  await search.click();
  await page.getByRole('button', { name: /Todas as linhas/ }).click();
  await page.getByRole('checkbox', { name: 'Famílias', exact: true }).check();
  await search.click();
  await page.getByRole('button', { name: /Abrir páginas da Família/ }).click();
  const familyViewer = page.locator('.catalogo2-family-viewer');
  assert.equal(await familyViewer.isVisible(), true);
  assert.equal(await familyViewer.locator('img').getAttribute('data-clarity-mask'), 'true');
  await familyViewer.getByRole('button', { name: 'Fechar visualização da Família' }).click();
  assert.equal(await page.evaluate(() => typeof window.clarity), 'function');
  for (const target of ['/conta', '/catalogo/pdf?generation=private', '/admin']) {
    const catalogDocument = await marker(page);
    const request = page.waitForRequest((item) => item.isNavigationRequest() && item.url() === `${origin}${target}`);
    await page.evaluate((url) => history.pushState({}, '', url), target);
    await request;
    await page.waitForURL('**/login');
    assert.notEqual(await marker(page), catalogDocument);
    assert.equal(await page.evaluate(() => typeof window.clarity), 'undefined');
    assert.deepEqual(await payloads(page), []);
    if (target !== '/admin') {
      await page.goto(`${origin}/catalogo`);
      await page.waitForFunction(() => Boolean(window.clarity));
    }
  }
  assert.equal(requests.filter((hostname) => hostname.includes('clarity')).length, 4);
});

test('session changes and catalog login handoff preserve access and leave the recorder behind', async (t) => {
  const { page, requests } = await testPage(t, { accepted: true });
  await page.goto(`${origin}/catalogo`);
  await page.waitForFunction(() => Boolean(window.clarity));
  const guestCatalog = await marker(page);
  await page.locator('.catalogo2-login-btn').click();
  await page.waitForURL('**/login?origem=catalogo');
  assert.notEqual(await marker(page), guestCatalog);
  assert.equal(await page.evaluate(() => typeof window.clarity), 'undefined');
  await page.locator('#login-email').fill('private@example.invalid');
  await page.getByRole('button', { name: 'Receber código de acesso' }).click();
  await page.locator('#login-token').fill('123456');
  await page.getByRole('button', { name: 'Confirmar código' }).click();
  await page.waitForURL(`${origin}/catalogo`);
  await page.locator('.catalogo2-launch-badge').waitFor();
  assert.equal(await page.evaluate(() => typeof window.clarity), 'undefined');
  await page.goto(`${origin}/conta`);
  await page.getByRole('heading', { name: 'Minha conta' }).waitFor();
  assert.equal(await page.evaluate(() => typeof window.clarity), 'undefined');
  await page.goto(`${origin}/catalogo/pdf?generation=${generation}`);
  await page.locator('.pdf-images-ready').waitFor();
  assert.equal(await page.evaluate(() => typeof window.clarity), 'undefined');
  await page.goto(`${origin}/admin`);
  await page.waitForURL(`${origin}/`);
  assert.equal(await page.evaluate(() => typeof window.clarity), 'undefined');
  assert.equal(requests.filter((hostname) => hostname.includes('clarity')).length, 1);
});

test('a catalog document with an unreviewed media URL keeps its product visible without Clarity', async (t) => {
  const { page, requests } = await testPage(t, { accepted: true, unsafeMedia: true });
  await page.goto(`${origin}/catalogo`);
  await page.locator('.catalogo2-card img').waitFor();
  assert.equal(await page.locator('.catalogo2-card img').getAttribute('src'), `${image}?signed=fixture`);
  assert.equal(await page.evaluate(() => typeof window.clarity), 'undefined');
  assert.equal(requests.filter((hostname) => hostname.includes('clarity')).length, 0);
});
