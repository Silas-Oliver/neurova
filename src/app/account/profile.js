import { NETWORK_TIMEOUT_MS, account, isStill, withTimeout } from './state.js';
import { showAccountFigures } from './summary.js';

// Answers within the time limit. `onSaved` is called when the save lands, however late.
window.Neurova.saveCalibration = async function(baselineOhms, onSaved){
  if(!account.firebaseReady || !account.currentUser || !account.db) return false;
  const uid = account.currentUser.uid;
  try{
    // With no connection the write waits in a queue and answers only once it is back, so
    // the wait has a limit. The part after it still runs whenever the save does land.
    await withTimeout(account.db.collection('users').doc(uid).set({
      calibrationBaseline: baselineOhms,
      calibrationSavedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true }).then(() => {
      if(!isStill(uid)) return;
      const saved = { calibrationBaseline: baselineOhms, calibrationSavedAt: firebase.firestore.Timestamp.now() };
      profile.cachedProfile = Object.assign({}, profile.cachedProfile, saved);
      showAccountFigures();
      if(window.Neurova.applySavedCalibration) window.Neurova.applySavedCalibration(saved);
      if(onSaved) onSaved();
    }), NETWORK_TIMEOUT_MS);
    return true;
  }catch(e){
    console.error('Saving calibration baseline failed:', e);
    return false;
  }
};

// The healthy hand is measured once and kept with the account. One from the simulated
// glove is kept apart, so it is never what a real hand is compared with.
const healthyKey = simulated => simulated ? 'healthyHandSimulated' : 'healthyHand';

// undefined until the account has been read, null when no healthy hand has been measured.
window.Neurova.getHealthyHand = simulated => profile.cachedProfile ? profile.cachedProfile[healthyKey(simulated)] || null : undefined;

window.Neurova.saveHealthyHand = async function(hand, simulated){
  if(!account.firebaseReady || !account.currentUser || !account.db) return false;
  const change = { [healthyKey(simulated)]: hand };
  profile.cachedProfile = Object.assign({}, profile.cachedProfile, change);
  try{
    await withTimeout(account.db.collection('users').doc(account.currentUser.uid).set(change, { merge: true }), NETWORK_TIMEOUT_MS);
    return true;
  }catch(e){
    console.error('Saving the healthy hand failed:', e);
    return false;
  }
};

// Asks again for what is saved in the account, which another device may have changed since
// it was first read. What is on screen stays there until the answer comes, or if none does.
// The baseline is passed on only when it is a different one, so a value the glove has
// refused is not offered to it on every visit.
window.Neurova.rereadProfile = async function(){
  if(!account.currentUser || !profile.cachedProfile || account.deleteBusy) return;
  const uid = account.currentUser.uid;
  try{
    const snap = await account.db.collection('users').doc(uid).get();
    if(!isStill(uid) || !profile.cachedProfile || !snap.exists) return;
    const before = profile.cachedProfile.calibrationBaseline;
    profile.cachedProfile = snap.data();
    showAccountFigures();
    if(profile.cachedProfile.calibrationBaseline !== before && window.Neurova.applySavedCalibration){
      window.Neurova.applySavedCalibration(profile.cachedProfile);
    }
  }catch(e){ console.warn('Saved baseline not read again:', e); }
};

export async function loadSavedCalibrationForCurrentUser(attempt){
  attempt = attempt || 1;
  if(!account.firebaseReady || !account.currentUser || !account.db) return;
  const uid = account.currentUser.uid;
  try{
    const snap = await account.db.collection('users').doc(uid).get();
    if(!isStill(uid)) return;
    profile.cachedProfile = snap.exists ? snap.data() : {};
    account.calibLoadFailed = false;
    showAccountFigures();
    if(snap.exists && window.Neurova.applySavedCalibration){
      window.Neurova.applySavedCalibration(snap.data());
    }
    if(window.Neurova.onAccountChange) window.Neurova.onAccountChange();
  }catch(e){
    if(!isStill(uid)) return;
    console.error('Loading saved calibration failed (attempt ' + attempt + '):', e);
    // Firestore's SDK can decide internally that it's "offline" and reject new
    // requests immediately without actually retrying the network — so a plain
    // retry can fail the same way even once the connection is fine again.
    // Explicitly cycling the network off/on forces it to actually re-probe
    // the connection instead of waiting on its own internal backoff timer.
    if(attempt < 3){
      try{ await account.db.disableNetwork(); await account.db.enableNetwork(); }catch(e2){ /* best effort */ }
      setTimeout(() => { if(isStill(uid)) loadSavedCalibrationForCurrentUser(attempt + 1); }, attempt * 3000);
    } else {
      account.calibLoadFailed = true;
      showAccountFigures();
      if(window.Neurova.onAccountChange) window.Neurova.onAccountChange();
    }
  }
}
window.Neurova.retryLoadCalibration = () => loadSavedCalibrationForCurrentUser();

export const profile = {
  // Cached copy of this user's Firestore profile doc, kept in sync whenever we read or
  // write it (login restore, calibration save, export). null means not read yet.
  cachedProfile: null
};

