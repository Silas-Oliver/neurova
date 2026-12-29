export const accountPanel = document.getElementById('accountPanel');
export const dataAuthBanner = document.getElementById('dataAuthBanner');

const config = window.NEUROVA_FIREBASE_CONFIG;
const configIsPlaceholder = !config || String(config.apiKey || '').indexOf('PASTE') !== -1;
const firebaseLoaded = typeof window.firebase !== 'undefined';

export const account = {
  firebaseReady: firebaseLoaded && !configIsPlaceholder,

  auth: null,
  db: null,
  currentUser: null,
  authMode: 'login',   // 'login' | 'signup', see defaultAuthMode
  authError: '',
  authNotice: '',
  authBusy: false,

  // What was typed into the sign-in form, so redrawing it does not empty it. Never the
  // password.
  authDraft: { name: '', email: '' },

  // A promise, from the moment someone asks for an account until its name and consent are
  // settled. Firebase announces the new user before either is, so nothing on the page
  // changes until this has finished.
  settingUp: null,
  guestUpgrading: false,   // a guest looking at the sign-up form
  guestLeave: '',   // '' | 'checking' | 'confirm' | 'deleting'
  guestLeaveMode: '',   // which form to show once a guest has left
  accountError: '',   // log out, export or leaving guest mode went wrong
  confirmingDelete: false,
  deleteBusy: false,
  deleteError: '',
  needsReauth: false,
  calibLoadFailed: false,
  exportBusy: false,

  initialAuthResolved: false
};

if(account.firebaseReady){
  try{
    if(!firebase.apps.length) firebase.initializeApp(config);
    account.auth = firebase.auth();
    account.db = firebase.firestore();
    // Firestore's default connection can silently stall for a long time on networks
    // that block its usual streaming connection (school wifi, some proxies/extensions),
    // only recovering once it times out and falls back on its own. This setting skips
    // straight to the reliable fallback instead of waiting through that timeout.
    account.db.settings({ experimentalAutoDetectLongPolling: true, useFetchStreams: false });
    // Once a document has been fetched successfully, keep a local copy so a later
    // flaky moment (or a genuinely offline visit) can still read it from cache
    // instead of failing outright with "client is offline".
    account.db.enablePersistence({ synchronizeTabs: true }).catch(e => {
      console.warn('Firestore offline persistence not enabled:', e.code);
    });
  }catch(e){
    console.error('Firebase failed to initialize:', e);
    account.firebaseReady = !!(account.auth && account.db);
  }
}

// Two different questions, and only one of them Firebase can answer while signed out.
// Whether someone is signed in right now is auth state; whether they have ever had an
// account is not, so it is remembered here. That is what decides whether a signed-out
// visitor should be met with the sign-up form or the log-in form.
const HAS_ACCOUNT_KEY = 'neurovaHasAccount';

export function rememberHasAccount(){
  try{ localStorage.setItem(HAS_ACCOUNT_KEY, '1'); }catch(e){ /* storage unavailable */ }
}
export function hasAccountBefore(){
  try{ return localStorage.getItem(HAS_ACCOUNT_KEY) === '1'; }catch(e){ return false; }
}
export function forgetHasAccount(){
  try{ localStorage.removeItem(HAS_ACCOUNT_KEY); }catch(e){ /* storage unavailable */ }
}
export function defaultAuthMode(){ return hasAccountBefore() ? 'login' : 'signup'; }
account.authMode = defaultAuthMode();
window.Neurova.getUser = () => account.currentUser;
window.Neurova.calibLoadFailed = () => account.calibLoadFailed;

// A reply can arrive after the person has logged out or someone else has logged in, and
// must not be shown to, or saved over, whoever is here by then.
export function isStill(uid){ return !!account.currentUser && account.currentUser.uid === uid; }

// Wraps a promise so it gives up with a clear error instead of hanging forever if the
// connection stalls — without this, a stuck network request leaves "Deleting…" (or any
// other busy state) spinning indefinitely with no feedback at all.
export function withTimeout(promise, ms){
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if(settled) return;
      settled = true;
      reject({ code: 'neurova/timeout' });
    }, ms);
    promise.then(
      (val) => { if(settled) return; settled = true; clearTimeout(timer); resolve(val); },
      (err) => { if(settled) return; settled = true; clearTimeout(timer); reject(err); }
    );
  });
}
export const NETWORK_TIMEOUT_MS = 12000;
