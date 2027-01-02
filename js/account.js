// Who is signed in, and keeping this device and their account the same.
import { firebaseConfig } from '../config.js';
import { S, save, wipe, pack, unpack, hooks } from './store.js';
import { merge } from './sync.js';
import { isApp, native } from './platform.js';

export const acct = { ready: !firebaseConfig, on: !!firebaseConfig, user: null, state: '', at: 0 };
let cloud, tell = () => {}, timer, running, again;

export async function start(onChange) {
  tell = onChange; if (!firebaseConfig) return;
  hooks.onSave = () => { if (!acct.user) return; clearTimeout(timer); timer = setTimeout(sync, 2500); };
  try { cloud = await import('../lib/cloud.js'); } catch { acct.ready = true; acct.state = 'offline'; return tell(); }
  cloud.init(firebaseConfig, async u => {
    acct.ready = true; acct.user = u;
    if (u) { if (S.meta.owner && S.meta.owner !== u.uid) wipe(); S.meta.owner = u.uid; if (!S.set.name && u.name) S.set.name = u.name.split(' ')[0].slice(0, 40); save(true); }
    tell(true); if (u) sync();
  }, isApp);
  addEventListener('online', sync); document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - acct.at > 6e4) sync(); });
}
/** Brings in changes from other devices, then sends ours. Returns true once both copies match. */
export async function sync() {
  const u = acct.user; if (!u || !cloud) return false;
  if (running) { again = true; return running; }
  clearTimeout(timer); acct.state = 'saving'; tell();
  running = (async () => {
    try {
      const main = await cloud.readMain(u.uid), L = pack(), { base, rev } = S.meta;
      // Same stamp as last time: no other device has written, so the flights need not be read again.
      const still = main && rev && main.rev === rev;
      const R = main ? { ...main.items } : {};
      if (still) { for (const k in base) if (k.startsWith('f:')) R[k] = null; } else if (main) for (const [id, j] of Object.entries(await cloud.readFlights(u.uid))) R['f:' + id] = j;
      const m = still ? quick(L, base, R) : merge(L, base, R);
      if (acct.user?.uid !== u.uid) return false;
      if (Object.keys(m.push).length || !main) {
        const next = Date.now().toString(36) + Math.random().toString(36).slice(2, 6), fl = {}, items = {};
        for (const [k, v] of Object.entries(m.push)) if (k.startsWith('f:')) fl[k.slice(2)] = v;
        for (const [k, v] of Object.entries(m.out)) if (!k.startsWith('f:')) items[k] = v;
        await cloud.write(u.uid, { rev: next, items }, fl); S.meta.rev = next;
      } else S.meta.rev = main.rev;
      if (acct.user?.uid !== u.uid) return false;
      const now = pack();                                            // edits made while we waited are kept and sent next time
      const late = merge(now, Object.fromEntries(Object.entries(merge(L, {}, {}).base)), m.out);
      S.meta.base = m.base; unpack(late.out); if (Object.keys(late.push).length) again = true;
      save(true); acct.state = 'saved'; acct.at = Date.now(); return true;
    } catch (e) { console.warn('Sync failed', e?.code || e); acct.state = /permission/.test(e?.code) ? 'denied' : 'offline'; return false; }
  })();
  const ok = await running; running = null; tell(ok);
  if (again) { again = false; if (ok) timer = setTimeout(sync, 1500); }
  return ok;
}
/** When only this device has changed flights, compare against the remembered fingerprints alone. */
function quick(L, base, R) {
  const fl = k => k.startsWith('f:'), pick = (o, t) => Object.fromEntries(Object.entries(o).filter(([k]) => fl(k) === t));
  const a = merge(pick(L, false), pick(base, false), pick(R, false)), b = merge(pick(L, true), {}, {}), push = { ...a.push };
  for (const k of new Set([...Object.keys(b.base), ...Object.keys(pick(base, true))])) if (b.base[k] !== base[k]) push[k] = L[k] ?? null;
  return { out: { ...a.out, ...b.out }, push, base: { ...a.base, ...b.base } };
}
export const token = async () => cloud?.token?.();
export async function signIn(kind = 'google') {
  if (!cloud) throw new Error('Sign-in couldn’t load. Check your connection and reload the page.');
  try { if (isApp) await cloud.signInWith(await native.credential(kind)); else await cloud.signIn(); } catch (e) {
    const c = `${e?.code || ''} ${isApp ? e?.message || '' : ''}`; if (/closed-by-user|cancel|error 1001/i.test(c)) return;
    if (isApp) throw new Error('Sign-in didn’t work. Check your connection and try again.');
    throw new Error(/popup-blocked/.test(c) ? 'Your browser blocked the Google window. Allow pop-ups for this site and try again.' : /unauthorized-domain/.test(c) ? 'This web address isn’t on the approved list in Firebase yet.' : /operation-not-allowed|configuration-not-found/.test(c) ? 'Google sign-in isn’t switched on in Firebase yet.' : 'Google sign-in didn’t work. Try again in a minute.');
  }
}
export async function signOut() { clearTimeout(timer); if (running) await running; clearTimeout(timer); await cloud.leave(); acct.user = null; acct.state = ''; wipe(); }
/** Deletes the stored data and the sign-in itself. They confirm with Google or Apple first. */
export async function eraseAccount() {
  const uid = acct.user.uid;
  if (isApp) { if (await native.confirm(cloud.provider()) !== uid) { await native.forget(); throw new Error('other-account'); } } else await cloud.confirmPopup();
  clearTimeout(timer); if (running) await running; clearTimeout(timer);
  await hooks.onErase(); await cloud.erase(uid); if (isApp) await native.removeUser(); else await cloud.removeUser();
  await cloud.leave().catch(() => {});
  acct.user = null; acct.state = ''; wipe();
}
