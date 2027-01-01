// Three-way merge between this device (L), the account (R) and the last state both agreed on (B).
// Each side is a map of item name -> JSON text. Flights are "f:<id>", settings "s:<name>", plus "stars" and "people".
export const hash = s => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909); return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36); };
/** JSON with sorted keys, so equal records always give equal text. */
export const stable = v => JSON.stringify(v, (_, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a < b ? -1 : 1)) : x);
const empty = j => j === undefined || j === '""' || j === '[]' || j === 'null';
function clash(k, l, r, known) {
  if (l === undefined) return r; if (r === undefined) return l;       // one side deleted, the other edited: keep the edit
  if (k.startsWith('f:')) return (JSON.parse(l).updated || 0) >= (JSON.parse(r).updated || 0) ? l : r;
  if (k === 'stars') return stable([...new Set([...JSON.parse(r), ...JSON.parse(l)])]);
  if (k === 'people') { const a = JSON.parse(r); for (const p of JSON.parse(l)) if (!a.some(q => q.name === p.name)) a.push(p); return stable(a); }
  return !known && !empty(r) ? r : empty(l) ? r : l;                  // first sign-in on a device: the account's settings win
}
export function merge(L, B, R) {
  const out = {}, push = {};
  for (const k of new Set([...Object.keys(L), ...Object.keys(B), ...Object.keys(R)])) {
    const l = L[k], r = R[k], b = B[k], hl = l === undefined ? undefined : hash(l), hr = r === undefined ? undefined : hash(r);
    const v = hl === hr ? l : hl === b ? r : hr === b ? l : clash(k, l, r, b !== undefined);
    if (v !== undefined) out[k] = v;
    if (v !== r) push[k] = v === undefined ? null : v;
  }
  return { out, push, base: Object.fromEntries(Object.entries(out).map(([k, v]) => [k, hash(v)])) };
}
