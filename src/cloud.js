// Google sign-in and storage through Firebase. Bundled into lib/cloud.js by `npm run build`.
import { initializeApp } from 'firebase/app';
import { getAuth, initializeAuth, indexedDBLocalPersistence, GoogleAuthProvider, OAuthProvider, onAuthStateChanged, signInWithPopup, signInWithCredential, reauthenticateWithPopup, deleteUser, signOut } from 'firebase/auth';
import { getFirestore, collection, doc, getDoc, getDocs, writeBatch } from 'firebase/firestore/lite';

let auth, db;
/** In the iOS app the sign-in windows are native, so the browser pop-up code is left out. */
export function init(config, onUser, native) {
  const app = initializeApp(config); auth = native ? initializeAuth(app, { persistence: indexedDBLocalPersistence }) : getAuth(app); db = getFirestore(app);
  onAuthStateChanged(auth, u => onUser(u && { uid: u.uid, name: u.displayName || '', email: u.email || '', photo: u.photoURL || '' }));
}
export function signIn() { const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); return signInWithPopup(auth, p); }
/** Completes a native sign-in with the token that Google or Apple returned. */
export const signInWith = c => signInWithCredential(auth, c.providerId === 'apple.com' ? new OAuthProvider('apple.com').credential({ idToken: c.idToken, rawNonce: c.nonce }) : GoogleAuthProvider.credential(c.idToken, c.accessToken));
/** Proves it is really them before deleting. Firebase requires a recent sign-in. */
export const confirmPopup = () => reauthenticateWithPopup(auth, auth.currentUser.providerData[0]?.providerId === 'apple.com' ? new OAuthProvider('apple.com') : new GoogleAuthProvider());
export const removeUser = () => deleteUser(auth.currentUser);
export const provider = () => auth.currentUser?.providerData[0]?.providerId;
/** A short-lived proof of who is signed in, for the relay. */
export const token = () => auth.currentUser?.getIdToken();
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
