// Smoke test for the VIP RSVP worker. It writes (then deletes) test rows, so run it against
// `npx wrangler dev` only:  ADMIN_PASSWORD=<value in .dev.vars> node worker/smoke.mjs [http://127.0.0.1:8787]
import assert from 'node:assert/strict';

const base = `${process.argv[2] || 'http://127.0.0.1:8787'}/cm6000dt`;
assert(!base.includes('wcmbrand.app'), 'Refusing to write test rows to production');
const auth = { authorization: `Basic ${btoa(`admin:${process.env.ADMIN_PASSWORD}`)}` };
const post = (body) =>
  fetch(`${base}/api/rsvp`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const guest = { name: 'Smoke Test', company: 'Cty Test', title: 'Giám đốc', phone: '0900 000 001', attending: 'yes' };

assert.equal((await post({ ...guest, phone: '12345' })).status, 400, 'bad phone rejected');
assert.equal((await post({ ...guest, attending: 'maybe' })).status, 400, 'missing yes/no rejected');
assert.equal((await post({ ...guest, company: '   ' })).status, 400, 'blank field rejected');
assert.equal((await post(guest)).status, 200, 'valid RSVP accepted');
assert.equal((await post({ ...guest, phone: '+84 900-000-001', attending: 'no' })).status, 200, 'same guest re-submits');
assert.equal((await post({ ...guest, phone: '0900000002', website: 'x' })).status, 200, 'honeypot answers ok');

assert.equal((await fetch(`${base}/admin`)).status, 401, 'admin needs password');
assert.equal((await fetch(`${base}/admin/list.json`, { headers: { authorization: `Basic ${btoa('admin:wrong')}` } })).status, 401);
const rows = (await (await fetch(`${base}/admin/list.json`, { headers: auth })).json()).filter((r) => ['0900000001', '0900000002'].includes(r.phone));
assert.equal(rows.length, 1, 'one row per phone, honeypot not stored');
assert.equal(rows[0].phone, '0900000001', '+84 normalised to 0');
assert.equal(rows[0].attending, 0, 'latest answer wins');
assert.equal((await fetch(`${base}/admin/rsvp/${rows[0].id}`, { method: 'DELETE', headers: auth })).status, 200);
assert.equal((await fetch(`${base}/admin`, { headers: auth })).status, 200, 'admin page loads');
// Burst from one IP gets cut off (form cap 10/min). Re-running within a minute fails early: wait 60 s.
const codes = [];
for (let i = 0; i < 12; i++) codes.push((await post({})).status);
assert(codes.includes(429), `form rate limit kicks in: ${codes}`);
const res = await fetch(`${base}/admin`);
assert.equal(res.headers.get('x-frame-options'), 'DENY', 'admin cannot be framed');
console.log('smoke OK');
