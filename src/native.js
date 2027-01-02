// iOS features, bundled into lib/native.js by `npm run build`.
import { FirebaseAuthentication as FA } from '@capacitor-firebase/authentication';
import { LocalNotifications as LN } from '@capacitor/local-notifications';
import { Share } from '@capacitor/share';
import { Filesystem, Directory } from '@capacitor/filesystem';

const open = (kind, o) => kind === 'apple' ? FA.signInWithApple(o) : FA.signInWithGoogle(o);
/** Shows Apple's or Google's own sign-in sheet and returns its token. */
export async function credential(kind) { const { credential: c } = await open(kind, { skipNativeAuth: true }); if (!c?.idToken) throw new Error('no token'); return c; }
/** Signs in again natively, and for Apple withdraws the app's access. Returns the account's id. */
let code;
export async function confirm(provider) { const r = await open(provider === 'apple.com' ? 'apple' : 'google', { skipNativeAuth: false }); code = provider === 'apple.com' ? r.credential?.authorizationCode : null; return r.user?.uid; }
export async function removeUser() { if (code) await FA.revokeAccessToken({ token: code }); code = null; await FA.deleteUser(); }
export const forget = () => FA.signOut();

export async function allow() { return (await LN.requestPermissions()).display === 'granted'; }
let n = 1; export const say = (title, body) => LN.schedule({ notifications: [{ id: 1e6 + (n++ % 1000), title, body }] });
/** Replaces every pending reminder with ones for these flights. iOS keeps at most 64. */
export async function remind(flights) {
  const old = (await LN.getPending()).notifications.filter(x => x.id < 1e6); if (old.length) await LN.cancel({ notifications: old.map(({ id }) => ({ id })) });
  const L = []; let id = 1;
  for (const f of flights) { const t = f.dep.rev ?? f.dep.sched, where = [f.dep.term && `Terminal ${f.dep.term}`, f.dep.gate && `gate ${f.dep.gate}`].filter(Boolean).join(', ');
    for (const [h, title] of [[24, `${f.no} leaves in 24 hours`], [3, `${f.no} leaves in 3 hours`]]) { const at = new Date(t - h * 36e5); if (at > new Date()) L.push({ id: id++, title, body: `${f.dep.iata} to ${f.arr.iata}${h === 3 && where ? `. ${where}` : h === 24 ? '. Check-in is often open by now.' : ''}`, schedule: { at } }); } }
  L.sort((a, b) => a.schedule.at - b.schedule.at); if (L.length) await LN.schedule({ notifications: L.slice(0, 60) });
}
export const shareLink = url => Share.share({ title: 'My flights', url });
export async function shareFile(name, data) {
  const blob = data instanceof Blob ? data : new Blob([data]), b64 = await new Promise((y, e) => { const r = new FileReader(); r.onload = () => y(r.result.split(',')[1]); r.onerror = e; r.readAsDataURL(blob); });
  const { uri } = await Filesystem.writeFile({ path: name, data: b64, directory: Directory.Cache }); try { await Share.share({ files: [uri] }); } catch (x) { if (!/cancel/i.test(x?.message)) throw x; }
}
