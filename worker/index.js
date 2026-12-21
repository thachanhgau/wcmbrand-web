// wcmbrand.app Worker. Static files in ./dist are served before this runs;
// this only handles the VIP RSVP API and the password-protected admin list.
import adminHtml from './admin.html';

const BASE = '/cm6000dt';

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

const clean = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

// "0912 345 678", "+84 912345678", "84912345678" -> "0912345678"; foreign numbers stay "+<digits>"
export const normalizePhone = (raw) => {
  let p = String(raw ?? '').replace(/[\s.\-()]/g, '');
  if (/^\+84\d{9,10}$/.test(p)) p = '0' + p.slice(3);
  else if (/^84\d{9}$/.test(p)) p = '0' + p.slice(2);
  return /^0\d{9,10}$/.test(p) || /^\+\d{8,15}$/.test(p) ? p : null;
};

async function submit(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Dữ liệu không hợp lệ.' }, 400);
  }
  if (body.website) return json({ ok: true }); // honeypot: bots fill the hidden field

  const name = clean(body.name, 120);
  const company = clean(body.company, 160);
  const title = clean(body.title, 120);
  const phone = normalizePhone(body.phone);
  const attending = body.attending === 'yes' ? 1 : body.attending === 'no' ? 0 : null;

  if (!name || !company || !title || attending === null) {
    return json({ error: 'Kính mong Anh/Chị điền đầy đủ thông tin và chọn phản hồi tham dự.' }, 400);
  }
  if (!phone) return json({ error: 'Số điện thoại chưa đúng định dạng.' }, 400);

  await env.DB.prepare(
    `INSERT INTO rsvp_cotmoc6000 (phone, name, company, title, attending) VALUES (?1, ?2, ?3, ?4, ?5)
     ON CONFLICT(phone) DO UPDATE SET name = excluded.name, company = excluded.company,
       title = excluded.title, attending = excluded.attending, updated_at = datetime('now')`
  ).bind(phone, name, company, title, attending).run();

  return json({ ok: true });
}

// HTTP Basic auth against the ADMIN_PASSWORD secret (any username). Fails closed if unset.
async function authorized(request, env) {
  const header = request.headers.get('authorization') || '';
  if (!env.ADMIN_PASSWORD || !header.startsWith('Basic ')) return false;
  let decoded;
  try {
    decoded = new TextDecoder().decode(Uint8Array.from(atob(header.slice(6)), (c) => c.charCodeAt(0)));
  } catch {
    return false;
  }
  const password = decoded.slice(decoded.indexOf(':') + 1);
  const enc = new TextEncoder();
  const [a, b] = await Promise.all(
    [password, env.ADMIN_PASSWORD].map((s) => crypto.subtle.digest('SHA-256', enc.encode(s)))
  );
  return crypto.subtle.timingSafeEqual(a, b);
}

async function admin(request, env, path) {
  if (!(await authorized(request, env))) {
    return new Response('Cần đăng nhập để xem danh sách.', {
      status: 401,
      headers: { 'www-authenticate': 'Basic realm="WinMart 6000 VIP", charset="UTF-8"', 'cache-control': 'no-store' },
    });
  }
  if (path === `${BASE}/admin/list.json`) {
    const { results } = await env.DB.prepare(
      'SELECT id, name, company, title, phone, attending, created_at, updated_at FROM rsvp_cotmoc6000 ORDER BY updated_at DESC'
    ).all();
    return json(results);
  }
  const del = path.match(new RegExp(`^${BASE}/admin/rsvp/(\\d+)$`));
  if (del && request.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM rsvp_cotmoc6000 WHERE id = ?1').bind(Number(del[1])).run();
    return json({ ok: true });
  }
  return new Response(adminHtml, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' },
  });
}

// Over the cap -> true. Keyed by client IP; a burst from one office NAT shares the cap.
const tooFast = async (limiter, request) =>
  !(await limiter.limit({ key: request.headers.get('cf-connecting-ip') || 'local' })).success;

async function route(request, env, url) {
  const path = url.pathname;
  const isApi = path === `${BASE}/api/rsvp`;
  const isAdmin = path === `${BASE}/admin` || path.startsWith(`${BASE}/admin/`);
  if (!isApi && !isAdmin) {
    return new Response('Không tìm thấy trang.', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }
  // Plain HTTP never reaches the password prompt or the form API (browsers already force HTTPS on .app)
  // cf.tlsVersion is '' only on a real plaintext connection (wrangler dev reports TLS, so local tests never redirect)
  if (request.cf && request.cf.tlsVersion === '') {
    url.protocol = 'https:';
    return Response.redirect(url.toString(), 308);
  }
  if (isApi) {
    if (request.method !== 'POST') return json({ error: 'Không hỗ trợ.' }, 405);
    if (await tooFast(env.FORM_LIMIT, request)) {
      return json({ error: 'Anh/Chị gửi quá nhanh, vui lòng thử lại sau ít phút.' }, 429);
    }
    return submit(request, env);
  }
  // Checked before the password, so guessing is capped too (30 requests/min/IP)
  if (await tooFast(env.ADMIN_LIMIT, request)) {
    return new Response('Quá nhiều lần thử, vui lòng đợi 1 phút.', {
      status: 429,
      headers: { 'content-type': 'text/plain; charset=utf-8', 'retry-after': '60' },
    });
  }
  return admin(request, env, path);
}

export default {
  async fetch(request, env) {
    const r = await route(request, env, new URL(request.url));
    const res = new Response(r.body, r); // copy: redirect responses have immutable headers
    res.headers.set('x-content-type-options', 'nosniff');
    res.headers.set('x-frame-options', 'DENY');
    res.headers.set('referrer-policy', 'same-origin');
    return res;
  },
};
