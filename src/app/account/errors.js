import { account } from './state.js';
import { EMAIL_FOR_LINK_KEY } from './email-link.js';
import { esc } from './shell.js';

export function friendlyAuthError(code){
  const map = {
    'auth/email-already-in-use': "That email already has an account — try logging in instead.",
    'auth/invalid-email': "That doesn't look like a valid email address.",
    'auth/weak-password': "Passwords need to be at least 6 characters.",
    'auth/user-not-found': "No account found with that email.",
    'auth/wrong-password': "That password doesn't match this account.",
    'auth/invalid-credential': "That email and password combination doesn't match an account.",
    'auth/too-many-requests': "Too many attempts — wait a bit before trying again.",
    'auth/network-request-failed': "Couldn't reach the server — check your connection and try again.",
    'auth/popup-closed-by-user': "The Google sign-in window was closed before finishing — try again.",
    'auth/popup-blocked': "Your browser blocked the sign-in popup — allow popups for this site and try again.",
    'auth/cancelled-popup-request': "That sign-in attempt was cancelled — try again.",
    'auth/account-exists-with-different-credential': "This email is already used with a different sign-in method — try logging in with a password instead.",
    'auth/credential-already-in-use': "That Google account is already used here — try logging in instead.",
    'auth/user-mismatch': "That's a different account. Choose the one you're signed in with.",
    'auth/unauthorized-domain': "Google sign-in isn't available right now. Use an email and password instead.",
    // The email-link flow has its own failure modes, and every one of them was landing
    // on the generic fallback — which said nothing about what to actually fix.
    'auth/operation-not-allowed': "That way of signing in isn't available right now. Try another one.",
    'auth/unauthorized-continue-uri': "The sign-in link couldn't be sent. Use Google or a password instead.",
    'auth/invalid-continue-uri': "The sign-in link couldn't be sent. Use Google or a password instead.",
    'auth/missing-continue-uri': "The sign-in link couldn't be sent. Use Google or a password instead.",
    'auth/invalid-action-code': "That sign-in link has already been used, or it expired. Ask for a new one.",
    'auth/expired-action-code': "That sign-in link expired. Ask for a new one.",
    'auth/user-disabled': "That account has been disabled.",
    // What Firebase returns when the Anonymous provider is switched off.
    'auth/admin-restricted-operation': "Guest access isn't available right now. Create an account or log in instead.",
    // Firebase's no-cost plan allows 5 email-link sign-ins per day across the whole
    // project. Nothing is broken when this happens and waiting is the only cure, so the
    // message points at the two routes that have no such limit.
    'auth/quota-exceeded': "No more sign-in links can be sent today. Use Google or a password instead.",
    'auth/requires-recent-login': "Please sign in again before making that change.",
    // Firestore's own codes for a connection that is not there.
    'unavailable': "Couldn't reach the server — check your connection and try again.",
    'deadline-exceeded': "Couldn't reach the server — check your connection and try again.",
    'neurova/timeout': "That's taking much longer than it should — check your connection and try again."
  };
  return map[code] || "Something went wrong. Please try again.";
}

export const errors = {
  // The console gets the exact code, which is the part that says which cause it was. The
  // page gets the readable message.
  lastAuthErrorCode: ''
};

export function reportAuthError(where, err){
  errors.lastAuthErrorCode = (err && err.code) || '';
  console.error('[neurova auth] ' + where, {
    code: errors.lastAuthErrorCode,
    message: err && err.message,
    href: location.href,
    storedEmail: (function(){ try{ return localStorage.getItem(EMAIL_FOR_LINK_KEY); }catch(e){ return '(unavailable)'; } })()
  });
  return friendlyAuthError(errors.lastAuthErrorCode);
}

// role="alert" is what has a screen reader read it out as it appears.
export function errorBlock(text){
  return text ? `<div class="auth-error" role="alert">${esc(text)}</div>` : '';
}
export function authErrorBlock(){
  if(!account.authError && account.authNotice) return `<div class="auth-note" role="status">${esc(account.authNotice)}</div>`;
  return errorBlock(account.authError);
}
