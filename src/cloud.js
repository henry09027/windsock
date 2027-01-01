// Google sign-in and storage through Firebase. Bundled into lib/cloud.js by `npm run build`.
import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { getFirestore, collection, doc, getDoc, getDocs, writeBatch } from 'firebase/firestore/lite';

let auth, db;
export function init(config, onUser) {
  const app = initializeApp(config); auth = getAuth(app); db = getFirestore(app);
  onAuthStateChanged(auth, u => onUser(u && { uid: u.uid, name: u.displayName || '', email: u.email || '', photo: u.photoURL || '' }));
}
export function signIn() { const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); return signInWithPopup(auth, p); }
export const leave = () => signOut(auth);

const home = uid => doc(db, 'users', uid), shelf = uid => collection(db, 'users', uid, 'flights');
/** The small main record: a revision stamp plus settings. Null for a new account. */
export async function readMain(uid) { const d = await getDoc(home(uid)); return d.exists() ? { rev: d.data().rev || '', items: d.data().items || {} } : null; }
export async function readFlights(uid) { const o = {}; (await getDocs(shelf(uid))).forEach(d => { o[d.id] = d.data().j; }); return o; }
/** Writes changed flights (null deletes), then the main record last so its stamp covers them. */
export async function write(uid, main, flights) {
  const ops = Object.entries(flights);
  for (let i = 0; i < ops.length || i === 0; i += 400) {
    const b = writeBatch(db);
    for (const [id, j] of ops.slice(i, i + 400)) j === null ? b.delete(doc(shelf(uid), id)) : b.set(doc(shelf(uid), id), { j });
    if (i + 400 >= ops.length) b.set(home(uid), main);
    await b.commit();
  }
}
export async function erase(uid) {
  const ids = Object.keys(await readFlights(uid));
  for (let i = 0; i < ids.length; i += 400) { const b = writeBatch(db); ids.slice(i, i + 400).forEach(id => b.delete(doc(shelf(uid), id))); await b.commit(); }
  const b = writeBatch(db); b.delete(home(uid)); await b.commit();
}
