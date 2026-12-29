import {
  NETWORK_TIMEOUT_MS, account, defaultAuthMode, forgetHasAccount, isStill, withTimeout
} from './state.js';
import { renderAccountPanel } from './panel.js';
import { loadSavedCalibrationForCurrentUser, profile } from './profile.js';
import { errors, reportAuthError } from './errors.js';
import { focusAccountPanel } from './sign-in.js';
import { focusOn } from './shell.js';
import { forgetAccountSummary } from './summary.js';
import { renderSignedIn } from './signed-in.js';
import { deleteSharing } from '../sharing/store.js';

// Firestore does not cascade. Deleting users/{uid} leaves users/{uid}/sessions/* fully
// intact -- the documents simply stop having a reachable parent, which from the owner's
// side is indistinguishable from deletion and from the database's side is not deletion
// at all. Every session therefore has to be removed by hand, before the parent goes.
//
// 300 at a time (the server limit is 500) and looped, because a history built up over
// months of daily tests will not come back in one page.
//
// Read from the server, because the local copy answers with an empty history when there
// is no connection. Transactions rather than batches, because a batch that fails to
// send is kept and sent later, which would delete the data of an account its owner was
// told is still there.
export const FROM_SERVER = { source: 'server' };
export async function deleteSavedData(uid){
  const profile = account.db.collection('users').doc(uid);
  const sessions = profile.collection('sessions');
  for(;;){
    const snap = await withTimeout(sessions.limit(300).get(FROM_SERVER), NETWORK_TIMEOUT_MS);
    if(!snap.empty){
      await withTimeout(account.db.runTransaction(async tx => {
        snap.forEach(doc => tx.delete(doc.ref));
      }), NETWORK_TIMEOUT_MS);
    }
    // A short page means that was the last of them. Checking this rather than looping
    // until empty saves one round trip on the common case of a handful of sessions.
    if(snap.size < 300) break;
  }
  await deleteSharing(uid);
  await withTimeout(account.db.runTransaction(async tx => { tx.delete(profile); }), NETWORK_TIMEOUT_MS);
}

// Firebase refuses to delete an account whose sign-in is more than five minutes old.
// Asked before anything is deleted, with room to spare for the deletion itself. Both
// times are the server's, so a wrong clock on this computer changes nothing.
const RECENT_SIGN_IN_MS = 3 * 60 * 1000;
export async function signedInRecently(user){
  const token = await withTimeout(user.getIdTokenResult(true), NETWORK_TIMEOUT_MS);
  return Date.parse(token.issuedAtTime) - Date.parse(token.authTime) < RECENT_SIGN_IN_MS;
}

// confirmIdentity resolves true once it is certain who is asking, or false when they
// still have to confirm it.
//
// The order matters. Identity comes first, so cancelling or failing it costs nothing.
// The data goes next and the account last, because the security rules allow these
// deletions only while its owner is signed in -- drop the account first and the
// sessions could never be deleted by anyone but an administrator. If any step fails,
// everything after it is left alone.
export async function deleteAccount(confirmIdentity){
  const user = account.currentUser;
  let done = 'nothing';
  account.deleteBusy = true;
  account.deleteError = '';
  renderSignedIn();
  try{
    if(!(await confirmIdentity(user))){
      if(!isStill(user.uid)) return;
      account.deleteBusy = false;
      account.needsReauth = true;
      renderSignedIn();
      focusOn('reauthPassword', 'reauthConfirmBtn');
      return;
    }
    if(!isStill(user.uid)) return;
    account.needsReauth = false;
    done = 'some data';
    await deleteSavedData(user.uid);
    done = 'all data';
    await withTimeout(user.delete(), NETWORK_TIMEOUT_MS);
  }catch(e){
    if(!isStill(user.uid)) return;
    const reason = reportAuthError('deleteAccount', e);
    account.deleteBusy = false;
    if(errors.lastAuthErrorCode === 'auth/requires-recent-login') account.needsReauth = true;
    if(done === 'nothing') account.deleteError = reason;
    else{
      account.deleteError = done === 'some data'
        ? "Your account is still here, but some of your data may already be deleted. Try again to finish."
        : "Your saved data was deleted, but your account is still here. Try again to finish.";
      rereadSavedData();
    }
    renderSignedIn();
    focusOn('reauthPassword', 'reauthConfirmBtn', 'confirmDeleteBtn');
    return;
  }
  // The signed-out form is on screen by now, or about to be.
  forgetHasAccount();
  account.authMode = defaultAuthMode();
  account.authNotice = 'Your account and everything saved in it have been deleted.';
  renderAccountPanel();
  focusAccountPanel();
}

// After a deletion that stopped part way, what the page remembers may no longer exist.
export function rereadSavedData(){
  profile.cachedProfile = null;
  if(window.Neurova.resetCalibration) window.Neurova.resetCalibration(true);
  forgetAccountSummary();
  loadSavedCalibrationForCurrentUser();
}

// No time limit on the popup: choosing an account and typing a password or a code can
// take a while, and Firebase itself reports a window that was closed or blocked.
export async function reauthenticate(user, password){
  if(isGoogleAccount(user)){
    await user.reauthenticateWithPopup(new firebase.auth.GoogleAuthProvider());
    return true;
  }
  const cred = firebase.auth.EmailAuthProvider.credential(user.email, password);
  try{ await withTimeout(user.reauthenticateWithCredential(cred), NETWORK_TIMEOUT_MS); }
  catch(e){
    // Only the password was typed here, so only the password can be what is wrong.
    throw (e && e.code === 'auth/invalid-credential') ? { code: 'auth/wrong-password' } : e;
  }
  return true;
}

export function isGoogleAccount(user){
  return !!(user.providerData[0] && user.providerData[0].providerId === 'google.com');
}
