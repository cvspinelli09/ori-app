import test from 'node:test';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { onRequestPost } from '../../functions/api/upload.js';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aGx0AAAAASUVORK5CYII=', 'base64');
const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
const webp = Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64');
const session = 'fixture.session.local';

function requestFor({ token = session, bytes = png, type = 'image/png', name = 'test.png', folder = 'produtos',
  headers = {}, duplicate = false } = {}) {
  const body = new FormData();
  body.append('file', new Blob([bytes], { type }), name);
  if (duplicate) body.append('file', new Blob([bytes], { type }), name);
  if (folder) body.append('folder', folder);
  if (token) headers = { ...headers, Authorization: `Bearer ${token}` };
  return new Request('https://ori.test/api/upload', { method: 'POST', body, headers });
}

async function upload(t, request, { admin = true, authStatus = 200, key = 'sb_publishable_fixture', rpcStatus = 200 } = {}) {
  const calls = [];
  const files = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith('/auth/v1/user')) return Response.json({ id: 'fixture-user' }, { status: authStatus });
    if (url.endsWith('/rpc/is_admin')) return Response.json(admin, { status: rpcStatus });
    throw new Error('Unexpected remote call');
  });

  const env = { SUPABASE_URL: 'https://fixture.supabase.co', SUPABASE_UPLOAD_API_KEY: key,
    R2_PUBLIC_BASE_URL: 'https://media.ori.test', ORI_FOTOS: { put(...args) { files.push(args); } } };
  return { result: await onRequestPost({ request, env }), calls, files };
}

test('an anonymous or malformed session cannot reach Supabase or R2', async (t) => {
  for (const token of [null, 'invalid-token']) {
    await t.test(String(token), async (subtest) => {
      const { result, calls, files } = await upload(subtest, requestFor({ token }));
      assert.equal(result.status, 401);
      assert.equal(calls.length, 0);
      assert.equal(files.length, 0);
    });
  }
});

test('an expired session does not reach the authorization RPC or R2', async (t) => {
  const { result, calls, files } = await upload(t, requestFor(), { authStatus: 401 });
  assert.equal(result.status, 401);
  assert.equal(calls.length, 1);
  assert.equal(files.length, 0);
});

for (const role of ['cliente', 'vendedor', 'admin inativo']) {
  test(`${role} is denied by the authoritative admin predicate`, async (t) => {
    const { result, calls, files } = await upload(t, requestFor(), { admin: false });
    assert.equal(result.status, 403);
    assert.equal(calls.length, 2);
    assert.equal(files.length, 0);
  });
}

test('RPC outage and service keys fail closed', async (t) => {
  t.mock.method(console, 'error', () => {});
  await t.test('authorization outage', async (subtest) => {
    const { result, files } = await upload(subtest, requestFor(), { rpcStatus: 503 });
    assert.equal(result.status, 503);
    assert.equal(files.length, 0);
  });
  for (const key of ['sb_secret_fixture', `eyJhbGciOiJIUzI1NiJ9.${Buffer.from('{"role":"service_role"}').toString('base64url')}.signature`]) {
    await t.test('refuses privilege key', async (subtest) => {
      const { result, calls, files } = await upload(subtest, requestFor(), { key });
      assert.equal(result.status, 503);
      assert.equal(calls.length, 0);
      assert.equal(files.length, 0);
    });
  }
});

test('a redirect from authentication or authorization fails closed', async (t) => {
  t.mock.method(console, 'error', () => {});
  for (const [label, options, expectedCalls] of [
    ['authentication', { authStatus: 302 }, 1],
    ['authorization', { rpcStatus: 302 }, 2],
  ]) {
    await t.test(label, async (subtest) => {
      const { result, calls, files } = await upload(subtest, requestFor(), options);
      assert.equal(result.status, 503);
      assert.equal(calls.length, expectedCalls);
      assert.equal(files.length, 0);
    });
  }
});

test('active admin can upload in every reviewed folder with canonical metadata', async (t) => {
  const jpeg = await readFile(new URL('../../public/assets/instagram/post6.jpg', import.meta.url));
  const examples = [
    ['produtos', jpeg, 'image/jpeg', '.jpg'],
    ['produtos', png, 'image/png', '.png'],
    ['familias', gif, 'image/gif', '.gif'],
    ['banners', webp, 'image/webp', '.webp'],
    ['instagram', png, 'application/octet-stream', '.png'],
    [null, png, 'image/png', '.png'],
  ];
  for (const [folder, bytes, type, ext] of examples) {
    await t.test(folder || 'default', async (subtest) => {
      const { result, calls, files } = await upload(subtest, requestFor({ folder, bytes, type, name: 'local-name.txt' }));
      assert.equal(result.status, 200);
      const [key, persisted, { httpMetadata }] = files[0];
      assert.ok(key.startsWith(`${folder || 'admin'}/`));
      assert.ok(key.endsWith(ext));
      assert.equal(httpMetadata.contentType, ext === '.jpg' ? 'image/jpeg' : `image/${ext.slice(1)}`);
      assert.deepEqual(Buffer.from(persisted), bytes);
      assert.equal((await result.json()).url, `https://media.ori.test/${key}`);
      assert.equal(result.headers.get('Cache-Control'), 'no-store');
      for (const { options } of calls) {
        assert.equal(options.headers.apikey, 'sb_publishable_fixture');
        assert.equal(options.headers.Authorization, `Bearer ${session}`);
        assert.equal(options.redirect, 'manual');
      }
      assert.equal(calls[1].options.body, '{}');
    });
  }
});

test('rejects non-image bytes, forged MIME, truncated image, multiple files and unknown folders', async (t) => {
  const cases = [
    ['SVG', { bytes: '<svg xmlns="http://www.w3.org/2000/svg"/>', type: 'image/svg+xml' }, 415],
    ['forged MIME', { bytes: gif, type: 'image/png' }, 415],
    ['truncated PNG', { bytes: png.subarray(0, -12) }, 415],
    ['duplicate file', { duplicate: true }, 400],
    ['unknown folder', { folder: '../outside' }, 400],
    ['oversize file with valid multipart', { bytes: Buffer.alloc(8 * 1024 * 1024 + 1) }, 413],
  ];
  for (const [label, data, status] of cases) {
    await t.test(label, async (subtest) => {
      const { result, files } = await upload(subtest, requestFor(data));
      assert.equal(result.status, status);
      assert.equal(files.length, 0);
    });
  }
});


test('stops reading a streamed oversized upload even without Content-Length', async (t) => {
  let cancelled = false;
  const body = new ReadableStream({
    pull(controller) { controller.enqueue(new Uint8Array(1024 * 1024)); },
    cancel() { cancelled = true; },
  });
  const request = new Request('https://ori.test/api/upload', { method: 'POST', body, duplex: 'half',
    headers: { Authorization: `Bearer ${session}`, 'Content-Type': 'multipart/form-data; boundary=fixture' } });
  const { result, files } = await upload(t, request);
  assert.equal(result.status, 413);
  assert.equal(cancelled, true);
  assert.equal(files.length, 0);
});
