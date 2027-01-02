// Beenary's relay. It holds the flight data key, answers only signed-in Beenary users, and keeps
// spending inside fixed limits. Nothing here is secret: the key is the Worker secret RAPIDAPI_KEY.
import { DurableObject } from 'cloudflare:workers';

const ORIGINS = ['https://beenary.app', 'https://henry09027.github.io', 'capacitor://localhost'];
const M = 6e4, H = 36e5, D = 'T\\d\\d:\\d\\d', DAY = '\\d{4}-\\d\\d-\\d\\d';
/** The only lookups allowed: pattern, units charged by the provider, how long an answer is reused, and its trimmer. */
const ROUTES = [
  { re: new RegExp(`^/flights/number/[A-Z0-9]{3,8}/${DAY}\\?withAircraftImage=true&withLocation=true&dateLocalRole=Departure$`), units: 2, ttl: 5 * M, slim: a => list(a).map(flight) },
  { re: new RegExp(`^/flights/reg/[A-Z0-9-]{2,10}/${DAY}\\?dateLocalRole=Both$`), units: 2, ttl: 20 * M, slim: a => list(a).map(flight) },
  { re: /^\/flights\/[A-Z0-9]{3,8}\/delays$/, units: 6, ttl: 24 * H, slim: r => ({ origins: list(r?.origins).map(o => ({ airportIcao: o.airportIcao, medianDelay: o.medianDelay, numConsideredFlights: o.numConsideredFlights, numFlightsDelayedInBrackets: list(o.numFlightsDelayedInBrackets).map(b => ({ delayedFrom: b.delayedFrom, percentage: b.percentage })) })) }) },
  { re: /^\/airports\/iata\/[A-Z]{3}\/delays$/, units: 6, ttl: 30 * M, slim: delay },
  { re: /^\/airports\/delays$/, units: 6, ttl: 60 * M, slim: a => list(a).map(delay) },
  { re: new RegExp(`^/flights/airports/iata/[A-Z]{3}/${DAY}${D}/${DAY}${D}\\?direction=Both&withLeg=true&withCancelled=true&withCodeshared=false&withCargo=false&withPrivate=false&withLocation=false$`), units: 2, ttl: 15 * M, slim: r => ({ departures: list(r?.departures).map(row), arrivals: list(r?.arrivals).map(row) }) }
];
/* Keep only what the app shows. */
const list = a => Array.isArray(a) ? a : [];
const utc = t => t?.utc ? { utc: t.utc } : undefined;
const stop = m => m && { airport: { iata: m.airport?.iata, icao: m.airport?.icao, name: m.airport?.name }, scheduledTime: utc(m.scheduledTime), revisedTime: utc(m.revisedTime), predictedTime: utc(m.predictedTime), runwayTime: utc(m.runwayTime), terminal: m.terminal, gate: m.gate, checkInDesk: m.checkInDesk, baggageBelt: m.baggageBelt };
function flight(f) { const a = f.aircraft, i = a?.image, l = f.location; return { number: f.number, callSign: f.callSign, status: f.status, codeshareStatus: f.codeshareStatus, departure: stop(f.departure), arrival: stop(f.arrival), airline: { iata: f.airline?.iata }, aircraft: a && { model: a.model, reg: a.reg, modeS: a.modeS, image: i && { url: i.url, webUrl: i.webUrl, author: i.author } }, location: l && { lat: l.lat, lon: l.lon, pressureAltitude: l.pressureAltitude && { feet: l.pressureAltitude.feet }, altitude: l.altitude && { feet: l.altitude.feet }, groundSpeed: l.groundSpeed && { kt: l.groundSpeed.kt }, trueTrack: l.trueTrack && { deg: l.trueTrack.deg }, reportedAtUtc: l.reportedAtUtc } }; }
const row = f => ({ number: f.number, status: f.status, airline: { name: f.airline?.name }, aircraft: { model: f.aircraft?.model }, departure: stop(f.departure), arrival: stop(f.arrival), movement: stop(f.movement) });
const side = s => s && { delayIndex: s.delayIndex, medianDelay: s.medianDelay, numTotal: s.numTotal, numCancelled: s.numCancelled };
function delay(r) { return { airportIcao: r?.airportIcao, departuresDelayInformation: side(r?.departuresDelayInformation), arrivalsDelayInformation: side(r?.arrivalsDelayInformation) }; }

/** Rebuilds a shared trip from known fields only, so seats, notes and booking references can never be stored. */
function trip(d) {
  const s = (v, n) => typeof v === 'string' ? v.slice(0, n) : undefined, n = v => Number.isFinite(v) ? v : undefined, side = m => ({ iata: /^[A-Z]{3}$/.test(m?.iata) ? m.iata : undefined, sched: n(m?.sched), rev: n(m?.rev), run: n(m?.run), term: s(m?.term, 8), gate: s(m?.gate, 8), desk: s(m?.desk, 20), belt: s(m?.belt, 8) });
  const f = list(d?.f).slice(0, 25).map(x => ({ no: /^[A-Z0-9]{3,8}$/.test(x?.no) ? x.no : undefined, cs: s(x?.cs, 10), dep: side(x?.dep), arr: side(x?.arr), status: s(x?.status, 20), source: x?.source === 'api' ? 'api' : 'manual', updated: n(x?.updated) })), far = Date.now() + 400 * 24 * H;
  return f.length && f.every(x => x.no && x.dep.iata && x.arr.iata && x.dep.sched && x.arr.sched && x.arr.sched < far) ? { n: s(d.n, 40) || 'Friend', f } : null;
}

/* ---------- who is asking ---------- */
const b64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)), json = s => JSON.parse(new TextDecoder().decode(b64(s)));
let keys = { until: 0, map: new Map() };
async function signer(kid, env) {
  if (Date.now() > keys.until || (!keys.map.has(kid) && Date.now() > keys.until - 50 * M)) {
    const r = await fetch(env.JWKS_URL || 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'); if (!r.ok) throw new Error('keys');
    const map = new Map(); for (const k of (await r.json()).keys) map.set(k.kid, await crypto.subtle.importKey('jwk', k, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']));
    keys = { until: Date.now() + 60 * M, map };
  }
  return keys.map.get(kid);
}
/** Checks a Firebase sign-in token the way Firebase documents it. Returns the person's id, or null. */
async function person(req, env) {
  const t = /^Bearer ([\w-]+)\.([\w-]+)\.([\w-]+)$/.exec(req.headers.get('Authorization') || ''); if (!t) return null;
  let h, p; try { h = json(t[1]); p = json(t[2]); } catch { return null; }
  const now = Date.now() / 1000, id = env.FIREBASE_PROJECT;
  if (h.alg !== 'RS256' || p.aud !== id || p.iss !== `https://securetoken.google.com/${id}` || !(p.exp > now) || !(p.iat <= now + 60) || typeof p.sub !== 'string' || !p.sub) return null;
  const k = await signer(h.kid, env); if (!k) return null;
  return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', k, b64(t[3]), new TextEncoder().encode(`${t[1]}.${t[2]}`)) ? p.sub : null;
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin'), head = { Vary: 'Origin', 'Cache-Control': 'no-store' };
    if (ORIGINS.includes(origin)) Object.assign(head, { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, DELETE', 'Access-Control-Expose-Headers': 'X-Left', 'Access-Control-Max-Age': '86400' });
    const no = (status, why) => Response.json({ why }, { status, headers: head });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: head });
    const u = new URL(req.url), path = u.pathname + u.search, desk = () => env.DESK.get(env.DESK.idFromName('desk'));
    // Shared trips: anyone with the code can read one, only signed-in people can make one.
    const code = /^\/trips\/([A-HJ-NP-Z2-9]{10})$/.exec(path)?.[1];
    if (code && req.method === 'GET') { const j = await desk().readTrip(code); return j ? new Response(j, { headers: { ...head, 'Content-Type': 'application/json' } }) : no(404, 'gone'); }
    if (path === '/trips' && (req.method === 'POST' || req.method === 'DELETE')) {
      let uid; try { uid = await person(req, env); } catch { return no(503, 'busy'); } if (!uid) return no(401, 'signin');
      if (req.method === 'DELETE') { await desk().dropTrips(uid); return no(200, 'ok'); }
      if (+req.headers.get('Content-Length') > 2e4) return no(413, 'big');
      const text = await req.text(); if (text.length > 2e4) return no(413, 'big');
      let t; try { t = trip(JSON.parse(text)); } catch { t = null; } if (!t) return no(400, 'bad');
      const made = await desk().saveTrip(uid, JSON.stringify(t), Math.max(...t.f.map(f => f.arr.sched)) + 60 * 24 * H);
      return made ? Response.json({ code: made }, { headers: head }) : no(429, 'day');
    }
    if (req.method !== 'GET') return no(405, 'method');
    if (path === '/') return no(200, 'ok');
    const i = ROUTES.findIndex(r => r.re.test(path)); if (i < 0) return no(404, 'route');
    let uid; try { uid = await person(req, env); } catch { return no(503, 'busy'); } if (!uid) return no(401, 'signin');
    const r = await env.DESK.get(env.DESK.idFromName('desk')).look(uid, path, i);
    return new Response(r.status === 200 ? r.body : r.status === 204 ? null : JSON.stringify({ why: r.why }), { status: r.status, headers: { ...head, 'Content-Type': 'application/json', 'X-Left': String(r.left) } });
  }
};

/** One desk for everyone: counts units, shares answers, and spaces out calls to the provider. */
export class Desk extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql; this.going = new Map(); this.line = Promise.resolve();
    this.sql.exec('CREATE TABLE IF NOT EXISTS answers (path TEXT PRIMARY KEY, status INTEGER, body TEXT, at INTEGER); CREATE TABLE IF NOT EXISTS spent (k TEXT PRIMARY KEY, n INTEGER, at INTEGER); CREATE TABLE IF NOT EXISTS trips (code TEXT PRIMARY KEY, uid TEXT, body TEXT, until INTEGER)');
  }
  spent(k) { return this.sql.exec('SELECT n FROM spent WHERE k=?', k).toArray()[0]?.n || 0; }
  add(k, n) { this.sql.exec('INSERT INTO spent VALUES (?,MAX(0,?),?) ON CONFLICT(k) DO UPDATE SET n=MAX(0,n+?), at=excluded.at', k, n, Date.now(), n); }
  /** The same trip shared twice keeps its code. Twenty new ones a day each. */
  saveTrip(uid, body, until) {
    const now = Date.now(), day = `t:${new Date(now).toISOString().slice(0, 10)}:${uid}`; if (until < now) until = now + 7 * 24 * H;
    this.sql.exec('DELETE FROM trips WHERE until<?', now); this.sql.exec("DELETE FROM spent WHERE k LIKE 't:%' AND at<?", now - 48 * H);
    const old = this.sql.exec('SELECT code FROM trips WHERE uid=? AND body=?', uid, body).toArray()[0]; if (old) return old.code;
    if (this.spent(day) >= 20) return null; this.add(day, 1);
    const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', code = [...crypto.getRandomValues(new Uint8Array(10))].map(b => A[b % 32]).join('');
    this.sql.exec('INSERT INTO trips VALUES (?,?,?,?)', code, uid, body, until); return code;
  }
  readTrip(code) { return this.sql.exec('SELECT body FROM trips WHERE code=? AND until>?', code, Date.now()).toArray()[0]?.body || null; }
  dropTrips(uid) { this.sql.exec('DELETE FROM trips WHERE uid=?', uid); this.sql.exec("DELETE FROM spent WHERE k LIKE '%:' || ?", uid); }
  async look(uid, path, i) {
    const { units, ttl } = ROUTES[i], iso = new Date().toISOString(), day = `d:${iso.slice(0, 10)}:${uid}`, month = `m:${iso.slice(0, 7)}`, perDay = +this.env.UNITS_PER_PERSON_PER_DAY, perMonth = +this.env.UNITS_PER_MONTH;
    const left = () => Math.max(0, Math.min(perDay - this.spent(day), perMonth - this.spent(month)));
    const c = this.sql.exec('SELECT status, body, at FROM answers WHERE path=?', path).toArray()[0];
    if (c && Date.now() - c.at < ttl) return { status: c.status, body: c.body, left: left() };
    if (this.going.has(path)) return { ...await this.going.get(path), left: left() };      // someone just asked the same thing
    if (this.spent(month) + units > perMonth) return { status: 429, why: 'month', left: 0 };
    if (this.spent(day) + units > perDay) return { status: 429, why: 'day', left: left() };
    this.add(day, units); this.add(month, units);                                         // reserve first, so a rush can't overspend
    const job = this.line.then(() => this.ask(path, i)); this.line = job.then(() => new Promise(z => setTimeout(z, +(this.env.GAP_MS ?? 1100))), () => {}); this.going.set(path, job);
    const r = await job.catch(() => ({ status: 503, why: 'busy', free: true })); this.going.delete(path);
    if (r.free) { this.add(day, -units); this.add(month, -units); }
    return { status: r.status, body: r.body, why: r.why, left: left() };
  }
  async ask(path, i) {
    const r = await fetch((this.env.UPSTREAM || 'https://aerodatabox.p.rapidapi.com') + path, { headers: { 'X-RapidAPI-Key': this.env.RAPIDAPI_KEY || '', 'X-RapidAPI-Host': 'aerodatabox.p.rapidapi.com' }, signal: AbortSignal.timeout(15000) });
    if (r.status === 401 || r.status === 403) { console.error('Provider refused the key', r.status); return { status: 503, why: 'key', free: true }; }
    if (r.status === 429) return { status: 503, why: 'plan', free: true };
    if (r.status === 400) return { status: 400, why: 'bad' };
    if (r.status >= 500) return { status: 503, why: 'busy', free: true };
    const none = r.status === 204 || r.status === 404, body = none ? '' : JSON.stringify(ROUTES[i].slim(await r.json())), status = none ? 204 : 200, now = Date.now();
    this.sql.exec('INSERT OR REPLACE INTO answers VALUES (?,?,?,?)', path, status, body, now);
    this.sql.exec('DELETE FROM answers WHERE at<?', now - 24 * H); this.sql.exec("DELETE FROM spent WHERE k LIKE 'd:%' AND at<?", now - 48 * H);
    return { status, body };
  }
}
