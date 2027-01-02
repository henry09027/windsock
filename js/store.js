// The copy kept on this device. account.js mirrors it to the signed-in person's account.
import { clean, same } from './model.js';
import { stable } from './sync.js';
const K = 'windsock.v1';
export const blank = () => ({ flights: [], people: [], stars: [], set: { key: '', provider: 'rapid', unit: 'km', temp: 'C', h12: false, theme: 'auto', alerts: false, quiet: false, name: '' }, use: { m: '', n: 0 }, meta: { owner: '', rev: '', base: {} } });
export let S = blank(); export let saved = true;
export const hooks = { onSave() {}, async onErase() {} };
const keep = (x, raw) => x && Object.assign(x, { inbound: raw.inbound || undefined, stats: raw.stats || undefined, loc: raw.loc || undefined, arch: raw.arch || undefined });
const flightList = a => (Array.isArray(a) ? a : []).map(f => keep(clean(f), f)).filter(Boolean);
const peopleList = a => (Array.isArray(a) ? a : []).map(p => ({ name: String(p?.name || 'Friend').slice(0, 40), flights: flightList(p?.flights) }));
const starList = a => (Array.isArray(a) ? a : []).filter(x => /^[A-Z]{3}$/.test(x));
const settings = o => { const s = blank().set; for (const k in s) if (typeof o?.[k] === typeof s[k]) s[k] = o[k]; if (!['rapid', 'market'].includes(s.provider)) s.provider = 'rapid'; return s; };
const merge = d => !d || typeof d !== 'object' ? blank() : { flights: flightList(d.flights), people: peopleList(d.people), stars: starList(d.stars), set: settings(d.set), use: { m: String(d.use?.m || ''), n: +d.use?.n || 0 }, meta: { owner: String(d.meta?.owner || ''), rev: String(d.meta?.rev || ''), base: d.meta?.base && typeof d.meta.base === 'object' ? d.meta.base : {} } };
export function load() { try { S = merge(JSON.parse(localStorage.getItem(K) || 'null')); } catch { S = blank(); } }
export function save(quiet) { try { localStorage.setItem(K, JSON.stringify(S)); saved = true; } catch { saved = false; } if (!quiet) hooks.onSave(); }
export function restore(d) { const { set: { key }, meta } = S; S = merge(d); S.set.key ||= key; S.meta = meta; save(); }
export function wipe() { S = blank(); save(true); }
/** Backup without the data key or account details, so the file is safe to pass around. */
export const backup = () => JSON.stringify({ ...S, set: { ...S.set, key: '' }, meta: undefined }, null, 1);

/* ---------- account copy ---------- */
const DEVICE = ['alerts'];                                            // notification permission belongs to each device
const slim = f => { const { loc, ...r } = keep(clean(f), f); return r; };  // positions go stale in minutes
/** Everything worth keeping, as item name -> JSON text. Samples stay on the device. */
export function pack() {
  const o = { stars: stable(S.stars), people: stable(S.people.map(p => ({ name: p.name, flights: p.flights.map(slim) }))) };
  for (const k in S.set) if (!DEVICE.includes(k)) o['s:' + k] = stable(S.set[k]);
  for (const f of S.flights) if (f.source !== 'sample') o['f:' + f.id] = stable(slim(f));
  return o;
}
export function unpack(o) {
  const val = j => { try { return JSON.parse(j); } catch { return undefined; } }, old = new Map(S.flights.map(f => [f.id, f])), L = [];
  for (const [k, j] of Object.entries(o)) if (k.startsWith('f:')) {
    const [f] = flightList([{ ...val(j), id: k.slice(2) }]); if (!f || L.some(x => same(x, f))) continue;
    const was = old.get(f.id); L.push(was ? Object.assign(was, f, { loc: was.loc }) : f);
  }
  S.flights = [...L, ...S.flights.filter(f => f.source === 'sample')];
  S.people = peopleList(val(o.people)); S.stars = starList(val(o.stars));
  const s = {}; for (const k in S.set) s[k] = DEVICE.includes(k) ? S.set[k] : val(o['s:' + k]) ?? S.set[k]; S.set = settings(s);
}
