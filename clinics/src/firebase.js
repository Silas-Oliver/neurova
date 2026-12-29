// The same accounts and database as neurovatech.me, reached from another address, so people
// sign in here separately.
import '../../public/js/firebase-config.js';

export const TIMEOUT_MS = 12000;
export const fire = { auth: null, db: null };

/** Rejects with a code of its own instead of hanging when the connection stalls. */
export function inTime(work, ms = TIMEOUT_MS) {
  let timer;
  return Promise.race([
    work,
    new Promise((_, no) => { timer = setTimeout(() => no({ code: 'neurova/timeout' }), ms); })
  ]).finally(() => clearTimeout(timer));
}

export async function start() {
  // Firebase's own scripts are deferred and can still be on their way.
  if (!window.firebase && document.readyState !== 'complete') {
    await new Promise(go => { document.addEventListener('DOMContentLoaded', go, { once: true }); });
  }
  if (!window.firebase) throw { code: 'unavailable' };
  if (!window.firebase.apps.length) window.firebase.initializeApp(window.NEUROVA_FIREBASE_CONFIG);
  fire.auth = window.firebase.auth();
  fire.db = window.firebase.firestore();
  fire.db.settings({ experimentalAutoDetectLongPolling: true, useFetchStreams: false });
  // Clinic computers are shared. Results are never kept in the browser, and closing it signs
  // the therapist out.
  await fire.auth.setPersistence('session');
}

export const now = () => window.firebase.firestore.FieldValue.serverTimestamp();

const SAID = {
  'auth/email-already-in-use': 'That email already has an account. Sign in instead.',
  'auth/invalid-email': "That doesn’t look like a valid email address.",
  'auth/weak-password': 'Passwords need at least 6 characters.',
  'auth/user-not-found': 'No account uses that email.',
  'auth/wrong-password': "That password doesn’t match this account.",
  'auth/invalid-credential': "That email and password don’t match an account.",
  'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
  'auth/popup-closed-by-user': 'The Google window was closed before you finished. Try again.',
  'auth/cancelled-popup-request': 'The Google window was closed before you finished. Try again.',
  'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this site and try again.',
  'auth/account-exists-with-different-credential': 'This email signs in another way. Use your password instead.',
  'auth/unauthorized-domain': "Google sign-in isn’t available right now. Use an email and password instead.",
  'permission-denied': "That isn’t open to this account any more. Reload the page and try again.",
  'limit': "You have reached today’s limit. Try again tomorrow.",
  'not-confirmed': "That address isn’t confirmed yet. Open the link in the email first."
};
const NO_CONNECTION = ['auth/network-request-failed', 'unavailable', 'deadline-exceeded', 'neurova/timeout'];

export function say(error) {
  const code = (error && error.code) || '';
  console.error('[clinics]', code, error);
  if (NO_CONNECTION.includes(code)) return "Couldn’t reach the server. Check your connection and try again.";
  return SAID[code] || 'Something went wrong. Try again.';
}
