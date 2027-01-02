// Runs the real Worker locally against a stand-in provider and a throwaway signing key.
import assert from 'node:assert/strict'; import http from 'node:http'; import { spawn } from 'node:child_process'; import { mkdtempSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os';
const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...await crypto.subtle.exportKey('jwk', pair.publicKey), kid: 'k1' }, hits = []; let mode = 200;
const srv = http.createServer((q, s) => { if (q.url === '/jwks') return s.end(JSON.stringify({ keys: [jwk] })); hits.push([q.url, q.headers['x-rapidapi-key']]); s.statusCode = mode; s.end(mode === 200 ? JSON.stringify([{ number: 'BA 11', status: 'Expected', secretField: 'raw', departure: { airport: { iata: 'LHR', timeZone: 'x' }, scheduledTime: { utc: '2027-01-02 18:45Z', local: 'l' }, quality: ['Live'] }, arrival: { airport: { iata: 'SIN' }, scheduledTime: { utc: '2027-01-03 08:05Z' } } }]) : ''); }).listen(0); await new Promise(r => srv.once('listening', r));
const at = `http://127.0.0.1:${srv.address().port}`, port = 20000 + Math.floor(Math.random() * 20000), dir = mkdtempSync(tmpdir() + '/relay-');
const vars = { FIREBASE_PROJECT: 'p', UNITS_PER_MONTH: 20, UNITS_PER_PERSON_PER_DAY: 10, RAPIDAPI_KEY: 'SECRET', JWKS_URL: at + '/jwks', UPSTREAM: at, GAP_MS: 0 };
const dev = spawn('npx', ['wrangler', 'dev', '-c', 'server/wrangler.jsonc', '--ip', '127.0.0.1', '--port', port, '--persist-to', dir, ...Object.entries(vars).flatMap(([k, v]) => ['--var', `${k}:${v}`])].map(String), { cwd: new URL('..', import.meta.url), detached: true }); let log = ''; for (const o of [dev.stdout, dev.stderr]) o.on('data', d => log += d);
const base = `http://127.0.0.1:${port}`; for (let n = 0; ; n++) { try { if ((await fetch(base)).ok) break; } catch { /* starting */ } if (n > 80) { console.error(log); process.exit(1); } await new Promise(r => setTimeout(r, 500)); }
const e = o => Buffer.from(JSON.stringify(o)).toString('base64url'), now = Math.floor(Date.now() / 1000);
const token = async (sub, o = {}, key = pair.privateKey) => { const s = `${e({ alg: 'RS256', kid: 'k1' })}.${e({ aud: 'p', iss: 'https://securetoken.google.com/p', sub, iat: now - 5, exp: now + 3600, ...o })}`; return `${s}.${Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(s))).toString('base64url')}`; };
const F = (n, d = '2027-01-02') => `/flights/number/${n}/${d}?withAircraftImage=true&withLocation=true&dateLocalRole=Departure`;
const go = (path, t, h = {}) => fetch(base + path, { headers: { Origin: 'https://henry09027.github.io', ...(t && { Authorization: 'Bearer ' + t }), ...h } });
const A = await token('ann'), B = await token('bob'), C = await token('cat');
try {
  assert.equal((await go(F('BA11'))).status, 401);
  const other = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  for (const t of [await token('x', { exp: now - 1 }), await token('x', { aud: 'other' }), await token('x', { iss: 'https://evil' }), await token('', {}), await token('x', {}, other.privateKey)]) assert.equal((await go(F('BA11'), t)).status, 401);
  for (const p of ['/flights/search/term?q=a', '/flights/number/BA11/2027-01-02', F('BA11') + '&x=1', '/flights/number/../../x']) assert.equal((await go(p, A)).status, 404);
  assert.equal(hits.length, 0);
  let r = await go(F('BA11'), A), b = await r.text(); assert.equal(r.status, 200); assert.equal(r.headers.get('X-Left'), '8'); assert.ok(b.includes('2027-01-02 18:45Z')); assert.ok(!/secretField|quality|timeZone|SECRET/.test(b)); assert.equal(hits[0][1], 'SECRET'); assert.equal(r.headers.get('Access-Control-Allow-Origin'), 'https://henry09027.github.io');
  assert.equal((await go(F('BA11'), A, { Origin: 'https://evil.example' })).headers.get('Access-Control-Allow-Origin'), null);
  r = await go(F('BA11'), B); await r.text(); assert.equal(hits.length, 1); assert.equal(r.headers.get('X-Left'), '10');                         // shared answer, nobody charged
  await Promise.all([1, 2, 3, 4].map(async () => (await go(F('BA12'), A)).text())); assert.equal(hits.length, 2);                               // a rush makes one call
  mode = 503; r = await go(F('BA13'), A); await r.text(); assert.equal(r.status, 503); assert.equal(r.headers.get('X-Left'), '6');               // failures are refunded
  mode = 403; r = await go(F('BA13'), A); assert.equal((await r.json()).why, 'key'); mode = 200;
  const rush = await Promise.all([1, 2, 3, 4, 5].map(async n => { const q = await go(F('BA2' + n), A); await q.text(); return q.status; })); assert.equal(rush.filter(s => s === 200).length, 3);
  r = await go(F('BA30'), A); assert.deepEqual([r.status, (await r.json()).why], [429, 'day']);
  for (let n = 0; n < 5; n++) assert.equal((await go(F('BA4' + n), B)).status, 200);
  r = await go(F('BA50'), C); assert.deepEqual([r.status, (await r.json()).why], [429, 'month']);
  assert.equal(hits.filter(h => !/BA13/.test(h[0])).length, 10);                                                                                // 10 x 2 units = the cap exactly
  // Shared trips
  const send = (t, body, method = 'POST') => fetch(base + '/trips', { method, headers: { Origin: 'https://beenary.app', 'Content-Type': 'application/json', ...(t && { Authorization: 'Bearer ' + t }) }, body: method === 'POST' ? JSON.stringify(body) : undefined });
  const T = (no = 'BA11') => ({ n: 'Ann', f: [{ no, seat: '1A', pnr: 'HIDE', notes: 'HIDE', dep: { iata: 'LHR', sched: Date.now() }, arr: { iata: 'SIN', sched: Date.now() + 5e7 }, source: 'api' }] });
  assert.equal((await send(null, T())).status, 401); for (const x of [{}, { f: [] }, { f: [{ no: '<b>' }] }, { f: [{ ...T().f[0], dep: { iata: 'x' } }] }]) assert.equal((await send(A, x)).status, 400); assert.equal((await send(A, { ...T(), pad: 'x'.repeat(3e4) })).status, 413);
  const one = T(); r = await send(A, one); const { code } = await r.json(); assert.match(code, /^[A-Z2-9]{10}$/); assert.equal((await (await send(A, one)).json()).code, code);
  b = await (await fetch(`${base}/trips/${code}`)).text(); assert.ok(b.includes('BA11') && !/HIDE|1A|ann/.test(b)); assert.equal((await fetch(`${base}/trips/AAAAAAAAAA`)).status, 404);
  for (let n = 0; n < 19; n++) assert.equal((await send(A, T('BA' + (100 + n)))).status, 200); assert.equal((await send(A, T('BA999'))).status, 429);
  const bobs = (await (await send(B, T())).json()).code; await send(A, null, 'DELETE'); assert.equal((await fetch(`${base}/trips/${code}`)).status, 404); assert.equal((await fetch(`${base}/trips/${bobs}`)).status, 200);
  console.log('relay ok');
} finally { try { process.kill(-dev.pid); } catch { /* gone */ } srv.close(); srv.closeAllConnections(); setTimeout(() => { rmSync(dir, { recursive: true, force: true }); process.exit(process.exitCode); }, 500); }
