// Smoke test for the VIP RSVP worker. It writes (then deletes) test rows, so run it against
// `npx wrangler dev` only:  ADMIN_PASSWORD=<value in .dev.vars> node worker/smoke.mjs [http://127.0.0.1:8787]
import assert from 'node:assert/strict';

const base = `${process.argv[2] || 'http://127.0.0.1:8787'}/cm6000dt`;
assert(!base.includes('wcmbrand.app'), 'Refusing to write test rows to production');
const auth = { authorization: `Basic ${btoa(`admin:${process.env.ADMIN_PASSWORD}`)}` };
const post = (body) =>
  fetch(`${base}/api/rsvp`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const guest = { name: 'Smoke Test', company: 'Cty Test', title: 'Giám đốc', phone: '0900 000 001', attending: 'yes' };

const left = async (body) => {
  const res = await post(body);
  assert.equal(res.status, 200, JSON.stringify(body));
  return (await res.json()).updatesLeft;
};
// 9 form requests before the burst below (the cap is 10/min/IP; 415 is rejected before it counts)
const raw = (body, type) => fetch(`${base}/api/rsvp`, { method: 'POST', headers: { 'content-type': type }, body });
assert.equal((await raw(JSON.stringify(guest), 'text/plain')).status, 415, 'non-JSON content type rejected');
assert.equal((await raw('null', 'application/json')).status, 400, 'JSON null rejected, no crash');
assert.equal((await post({ ...guest, phone: '12345' })).status, 400, 'bad phone rejected');
assert.equal((await post({ ...guest, attending: 'maybe' })).status, 400, 'missing yes/no rejected');
assert.equal((await post({ ...guest, company: ' \u202e\u200b ' })).status, 400, 'blank / invisible-only field rejected');
assert.equal(await left(guest), 2, 'first RSVP: 2 changes left');
assert.equal(await left({ ...guest, phone: '+84 900-000-001', attending: 'no' }), 1, 'same guest (+84 form) changes once');
assert.equal(await left({ ...guest, attending: 'yes' }), 0, 'second change is the last');
assert.equal((await post({ ...guest, attending: 'no' })).status, 409, 'third change refused');
assert.equal((await post({ ...guest, phone: '0900000002', website: 'x' })).status, 200, 'honeypot answers ok');

assert.equal((await fetch(`${base}/admin`)).status, 401, 'admin needs password');
assert.equal((await fetch(`${base}/admin/list.json`, { headers: { authorization: `Basic ${btoa('admin:wrong')}` } })).status, 401);
const rows = (await (await fetch(`${base}/admin/list.json`, { headers: auth })).json()).filter((r) => ['0900000001', '0900000002'].includes(r.phone));
assert.equal(rows.length, 1, 'one row per phone, honeypot not stored');
assert.equal(rows[0].phone, '0900000001', '+84 normalised to 0');
assert.equal(rows[0].attending, 1, 'last accepted answer kept, refused one ignored');
assert.equal(rows[0].update_count, 2);
assert.equal((await fetch(`${base}/admin/rsvp/${rows[0].id}`, { method: 'DELETE', headers: auth })).status, 200);
assert.equal((await fetch(`${base}/admin`, { headers: auth })).status, 200, 'admin page loads');
// Burst from one IP gets cut off (form cap 10/min). Re-running within a minute fails early: wait 60 s.
const codes = [];
for (let i = 0; i < 12; i++) codes.push((await post({})).status);
assert(codes.includes(429), `form rate limit kicks in: ${codes}`);
const res = await fetch(`${base}/admin`);
assert.equal(res.headers.get('x-frame-options'), 'DENY', 'admin cannot be framed');
assert.match(res.headers.get('content-security-policy') || '', /default-src 'none'/, 'admin has a CSP');
const page = await fetch(`${base}/xacnhanthamdu/`);
assert.match(page.headers.get('content-security-policy') || '', /frame-ancestors 'none'/, 'static pages have a CSP (_headers)');
console.log('smoke OK');
