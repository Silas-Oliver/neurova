import { NETWORK_TIMEOUT_MS, account, accountPanel, rememberHasAccount, withTimeout } from './state.js';
import { renderAccountPanel, renderDataAuthBanner } from './panel.js';
import { reportAuthError } from './errors.js';
import { emailOf, fromProvider, isGuest } from './user.js';
import { recordConsent, requireConsent } from './consent.js';
import { renderGuestUpsells } from './guest.js';
import { updateAuthForm } from './form.js';

// Firebase anonymous auth rather than a local "guest" flag. It issues a real uid, so
// a guest's calibration saves under the same Firestore rules as anyone else's and the
// rest of the site needs no special case. The cost is that the session lives in this
// browser only -- which the guest panel says plainly.
export async function signInAsGuest(){
  startAuthAttempt();
  try{
    await account.auth.signInAnonymously();
    // onAuthStateChanged re-renders on success.
  }catch(err){
    failAuthAttempt('signInAnonymously', err, 'guestSignInBtn');
  }
}

export const GOOGLE_ICON_SVG = `<svg width="18" height="18" viewBox="0 0 18 18">
  <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.259h2.908c1.702-1.567 2.684-3.874 2.684-6.617z"/>
  <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332C2.438 15.983 5.482 18 9 18z"/>
  <path fill="#FBBC05" d="M3.964 10.71c-.18-.54-.282-1.117-.282-1.71s.102-1.17.282-1.71V4.958H.957C.347 6.173 0 7.548 0 9s.348 2.827.957 4.042l3.007-2.332z"/>
  <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0 5.482 0 2.438 2.017.957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z"/>
</svg>`;

// isSigningUp is passed by the caller rather than read from authMode, because the same
// Google button appears on the log-in screen, where consent was given long ago and
// asking again would be noise.
export async function signInWithGoogle(isSigningUp){
  // Asking up front when the screen is offering to create an account keeps the terms
  // in front of someone before Google's popup appears, which is the right order.
  if(isSigningUp){
    const agreed = await requireConsent(document.getElementById('googleSignInBtn'));
    if(!agreed) return;
  }
  const endSetup = beginSetup();
  try{
    const provider = new firebase.auth.GoogleAuthProvider();
    // Linking turns the guest into the new account: same user id, same history.
    const upgrading = isGuest();
    const result = upgrading
      ? await account.currentUser.linkWithPopup(provider)
      : await account.auth.signInWithPopup(provider);
    const user = result.user;

    // The screen's mode is a guess, not a fact. "Log in" is shown to any browser that
    // has held an account before, but the Google button there creates a new account
    // just as readily as the one on the sign-up screen -- a different Google address,
    // or the same person on a shared computer, and Firebase silently registers it.
    // That path collected no consent at all.
    //
    // additionalUserInfo.isNewUser is the fact. When an account really was just
    // created and the terms were not already agreed to, ask now; declining deletes the
    // account again, so none can exist without consent. A returning user never sees
    // this, which is why it is not simply shown on every Google sign-in.
    const isNew = upgrading || !!(result.additionalUserInfo && result.additionalUserInfo.isNewUser);
    if(isNew && !isSigningUp){
      const agreed = await requireConsent(document.getElementById('googleSignInBtn'));
      if(!agreed) return await undoNewAccount(user, endSetup);
    }

    const name = user.displayName || fromProvider(user, 'displayName');
    if(name && !user.displayName){
      try{ await user.updateProfile({ displayName: name }); }
      catch(e){ console.error('Profile name update failed:', e); }
    }
    if(account.db){
      const profile = { email: emailOf(user) };
      if(name) profile.name = name;
      if(isNew) profile.createdAt = firebase.firestore.FieldValue.serverTimestamp();
      account.db.collection('users').doc(user.uid).set(profile, { merge: true })
        .catch(err => console.error('Profile write failed:', err));
    }
    if(isNew) recordConsent(user.uid);
    endSetup();
    if(upgrading) showUpgradedAccount();
  } catch(err){
    endSetup();
    failAuthAttempt('signInWithGoogle', err, 'googleSignInBtn');
  }
}

// The terms were turned down after Google had already made the account.
async function undoNewAccount(user, endSetup){
  let undone = false;
  try{ await withTimeout(user.delete(), NETWORK_TIMEOUT_MS); undone = true; }
  catch(e){
    console.error('Could not undo the new account:', e);
    try{ await account.auth.signOut(); }catch(e2){ console.error('Sign-out failed:', e2); }
  }
  endSetup();
  account.authBusy = false;
  if(undone) account.authNotice = 'No account was created.';
  renderAccountPanel();
  focusAccountPanel();
}

// Puts the form on screen into its busy state without redrawing it, so nothing typed
// is lost and focus stays where it is.
export function startAuthAttempt(){
  account.authError = '';
  account.authNotice = '';
  account.authBusy = true;
  updateAuthForm();
}

// focusId is the field to correct, or the button to press again.
export function failAuthAttempt(where, err, focusId){
  account.authBusy = false;
  account.authError = reportAuthError(where, err);
  if(isGuest()) account.authError += " You're still a guest, and anything you saved is still here.";
  updateAuthForm();
  const el = document.getElementById(focusId);
  if(el) el.focus();
}

// Starts an attempt that may create an account. Returns the function that ends it.
export function beginSetup(){
  startAuthAttempt();
  let end;
  account.settingUp = new Promise(resolve => { end = resolve; });
  return () => { account.settingUp = null; end(); };
}

// Firebase does not announce a guest becoming an account, because the user id has not
// changed, so what onAuthStateChanged would have redrawn is redrawn here.
export function showUpgradedAccount(){
  account.guestUpgrading = false;
  account.authBusy = false;
  account.authDraft = { name: '', email: '' };
  rememberHasAccount();
  renderAccountPanel();
  focusAccountPanel();
  renderDataAuthBanner();
  renderGuestUpsells();
  if(window.Neurova.onAccountChange) window.Neurova.onAccountChange();
}

// Signing in or out, or leaving guest mode, takes away the button that was pressed. The
// focus goes to what the panel has to say, or to its heading, so a keyboard or a screen
// reader carries on from there instead of from the top of the document.
export function focusAccountPanel(){
  if(!document.body.classList.contains('on-account')) return;
  const now = document.activeElement;
  if(now !== document.body && !accountPanel.contains(now)) return;
  const el = ['#accountPanel .auth-note[role]', '#page-account h1', '#accountPanel h2']
    .map(which => document.querySelector(which)).find(e => e && e.offsetParent);
  if(!el) return;
  el.tabIndex = -1;
  el.focus({ preventScroll: true });
}

// Opens the account page on the sign-up form. For a guest that is the upgrade.
export function openSignUp(){
  account.authMode = 'signup';
  account.authError = '';
  account.authNotice = '';
  account.guestUpgrading = isGuest();
  if(document.body.classList.contains('on-account')) renderAccountPanel();
  else window.Neurova.goToPage('account');
}
window.Neurova.openSignUp = openSignUp;
