const MAX_FILE_SIZE = 8 * 1024 * 1024;
const MAX_FORM_SIZE = MAX_FILE_SIZE + 64 * 1024;
const FOLDERS = new Set(['admin', 'produtos', 'familias', 'banners', 'instagram']);

function json(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

function isPublicKey(key) {
  if (typeof key !== 'string') return false;
  if (/^sb_publishable_[\w-]+$/.test(key)) return true;
  if (!/^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(key)) return false;
  try {
    const claims = JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return claims.role === 'anon';
  } catch {
    return false;
  }
}

function httpsBase(value, originOnly) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
      (originOnly && url.pathname !== '/')) throw new Error('invalid_upload_configuration');
  return url.href.replace(/\/+$/, '');
}

async function requireAdmin(request, env) {
  const match = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(
    request.headers.get('Authorization') || ''
  );
  if (!match || match[1].length > 8192) return json({ error: 'Não autenticado.' }, 401);

  const apiKey = env.SUPABASE_UPLOAD_API_KEY;
  if (!isPublicKey(apiKey)) throw new Error('invalid_upload_configuration');

  const base = httpsBase(env.SUPABASE_URL, true);
  const headers = { apikey: apiKey, Authorization: `Bearer ${match[1]}` };
  const signal = AbortSignal.timeout(8000);
  // 'manual' e não 'error': o runtime do Cloudflare rejeita 'error'. Um 3xx não é seguido
  // e cai nas verificações de status abaixo, que falham fechado.
  const user = await fetch(`${base}/auth/v1/user`, { headers, signal, redirect: 'manual' });
  if (user.status === 401 || user.status === 403 || user.status === 400) {
    return json({ error: 'Sessão inválida.' }, 401);
  }
  if (!user.ok) throw new Error('upload_auth_unavailable');
  if (!(await user.json())?.id) return json({ error: 'Sessão inválida.' }, 401);

  const access = await fetch(`${base}/rest/v1/rpc/is_admin`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json', 'Content-Profile': 'public' },
    body: '{}',
    signal,
    redirect: 'manual',
  });
  if (access.status === 401 || access.status === 403) {
    return json({ error: 'Só administradores ativos podem fazer isso.' }, 403);
  }
  if (!access.ok) throw new Error('upload_authorization_unavailable');
  if (await access.json() !== true) {
    return json({ error: 'Só administradores ativos podem fazer isso.' }, 403);
  }
}

async function readForm(request) {
  const type = request.headers.get('Content-Type');
  if (!request.body || !/^multipart\/form-data\s*;/i.test(type || '')) {
    return json({ error: 'Envie um formulário com uma imagem.' }, 400);
  }
  const tooLarge = () => json({ error: 'Arquivo excede o limite de 8 MB.' }, 413);
  if (Number(request.headers.get('Content-Length')) > MAX_FORM_SIZE) return tooLarge();

  const reader = request.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_FORM_SIZE) {
        await reader.cancel();
        return tooLarge();
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return await new Response(bytes, { headers: { 'Content-Type': type } }).formData();
  } catch {
    return json({ error: 'Formulário de upload inválido.' }, 400);
  } finally {
    reader.releaseLock();
  }
}

function reasonableDimensions(width, height) {
  return width > 0 && height > 0 && width * height <= 40_000_000;
}

function jpegDimensionsValid(view) {
  let position = 2;
  let foundFrame = false;
  while (position + 3 < view.byteLength) {
    if (view.getUint8(position++) !== 0xff) return false;
    while (position < view.byteLength && view.getUint8(position) === 0xff) position++;
    if (position + 2 >= view.byteLength) return false;
    const marker = view.getUint8(position++);
    const length = view.getUint16(position);
    if (length < 2 || position + length > view.byteLength) return false;

    if ((marker >= 0xc0 && marker <= 0xcf) && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (length < 8 || !reasonableDimensions(view.getUint16(position + 5), view.getUint16(position + 3))) {
        return false;
      }
      foundFrame = true;
    }
    if (marker === 0xda) return foundFrame && position + length < view.byteLength - 2;
    position += length;
  }
  return false;
}

function pngValid(view) {
  if (view.getUint32(8) !== 13 || view.getUint32(12) !== 0x49484452 ||
      !reasonableDimensions(view.getUint32(16), view.getUint32(20))) return false;
  let data = false;
  for (let offset = 33; offset + 12 <= view.byteLength;) {
    const size = view.getUint32(offset);
    const kind = view.getUint32(offset + 4);
    const end = offset + size + 12;
    if (end > view.byteLength) return false;
    if (kind === 0x49444154 && size > 0) data = true;
    if (kind === 0x49454e44) return data && size === 0 && end === view.byteLength;
    offset = end;
  }
  return false;
}

function webpValid(bytes, view) {
  const kind = view.getUint32(12);
  const size = view.getUint32(16, true);
  if (size + (size % 2) > bytes.length - 20) return false;

  if (kind === 0x56503820) {
    return size >= 10 && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a &&
      reasonableDimensions(view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff);
  }
  if (kind === 0x5650384c) {
    if (size < 5 || bytes[20] !== 0x2f) return false;
    const header = view.getUint32(21, true);
    return reasonableDimensions(1 + (header & 0x3fff), 1 + ((header >>> 14) & 0x3fff));
  }
  if (kind !== 0x56503858 || size !== 10 || !reasonableDimensions(
    1 + (view.getUint32(23, true) >>> 8), 1 + (view.getUint32(26, true) >>> 8)
  )) return false;

  let offset = 30;
  let image = false;
  while (offset + 8 <= bytes.length) {
    const chunk = view.getUint32(offset);
    const length = view.getUint32(offset + 4, true);
    offset += 8 + length + (length % 2);
    if (length > 0 && [0x56503820, 0x5650384c, 0x414e4d46].includes(chunk)) image = true;
  }
  return image && offset === bytes.length;
}

function imageFormat(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 20) return null;
  if (view.getUint16(0) === 0xffd8 && view.getUint16(bytes.length - 2) === 0xffd9 &&
      jpegDimensionsValid(view)) {
    return ['image/jpeg', 'jpg'];
  }
  if (bytes.length >= 45 && view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a &&
      pngValid(view)) return ['image/png', 'png'];

  if (view.getUint32(0) === 0x52494646 && view.getUint32(8) === 0x57454250 &&
      view.getUint32(4, true) === bytes.length - 8 && webpValid(bytes, view)) {
    return ['image/webp', 'webp'];
  }
  if (view.getUint32(0) === 0x47494638 && [0x3761, 0x3961].includes(view.getUint16(4)) &&
      reasonableDimensions(view.getUint16(6, true), view.getUint16(8, true)) &&
      bytes[bytes.length - 1] === 0x3b) return ['image/gif', 'gif'];
  return null;
}

export async function onRequestPost({ request, env }) {
  try {
    const denied = await requireAdmin(request, env);
    if (denied) return denied;

    const form = await readForm(request);
    if (form instanceof Response) return form;
    const files = form.getAll('file');
    const [file] = files;
    if (files.length !== 1 || typeof file?.arrayBuffer !== 'function' || file.size === 0) {
      return json({ error: 'Envie uma única imagem.' }, 400);
    }
    if (file.size > MAX_FILE_SIZE) {
      return json({ error: 'Arquivo excede o limite de 8 MB.' }, 413);
    }
    const folders = form.getAll('folder');
    const folder = folders[0] ?? 'admin';
    if (folders.length > 1 || !FOLDERS.has(folder)) return json({ error: 'Pasta de upload inválida.' }, 400);

    const bytes = new Uint8Array(await file.arrayBuffer());
    const format = imageFormat(bytes);
    if (!format || (file.type && file.type !== 'application/octet-stream' && file.type !== format[0])) {
      return json({ error: 'Use uma imagem válida em JPEG, PNG, WebP ou GIF.' }, 415);
    }

    const baseUrl = httpsBase(env.R2_PUBLIC_BASE_URL, false);
    const [contentType, extension] = format;
    const key = `${folder}/${Date.now()}-${crypto.randomUUID()}.${extension}`;
    await env.ORI_FOTOS.put(key, bytes, { httpMetadata: { contentType } });
    return json({ url: `${baseUrl}/${key}` });
  } catch {
    console.error('ori_upload_failed');
    return json({ error: 'Falha ao enviar a foto.' }, 503);
  }
}
