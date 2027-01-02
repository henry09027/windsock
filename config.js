// Firebase web configuration. These values identify the project and are safe to publish;
// access to data is controlled by firestore.rules. Set to null to run without accounts.
export const firebaseConfig = {
  apiKey: 'AIzaSyBOeCwiwxKTZ_C9ZNcKF33B4ACznxk9ACY',
  authDomain: 'windsock-abff2.firebaseapp.com',
  projectId: 'windsock-abff2',
  storageBucket: 'windsock-abff2.firebasestorage.app',
  messagingSenderId: '1091614982558',
  appId: '1:1091614982558:web:70c307aa4fea4fa073d68f'
};
// Address of the relay in server/, which gives signed-in people live data without a key of their own.
// Leave empty to require a personal key.
/** Where shared links point. Change this when the site has its own domain. */
export const SITE = 'https://henry09027.github.io/windsock/';
export const sharedApi = 'https://beenary.henry09027.workers.dev';
