import { account } from './state.js';

export function initials(name){
  return (name || '?').trim().charAt(0).toUpperCase();
}

export function displayNameOf(user){
  if(!user) return '';
  // A guest has neither a display name nor an email, and the old fallback chain ran
  // straight off the end into null -- which the Data page printed literally, as
  // "Signed in as null".
  if(user.isAnonymous) return 'Guest';
  return user.displayName || emailOf(user);
}

// A guest who links a Google account can be left with the address and name on the
// provider only, not on the user itself.
export function fromProvider(user, field){
  const p = (user.providerData || []).find(x => x && x[field]);
  return p ? p[field] : '';
}
export function emailOf(user){ return user.email || fromProvider(user, 'email'); }

// Someone arriving by link has no display name yet, which is also what marks them as
// new: a Google account brings one with it and skips onboarding entirely.
export function needsOnboarding(){
  // A guest has no display name and never will, so the displayName test alone would
  // march every visitor into onboarding and ask them to name an account they never
  // created. Anonymous sessions skip it.
  return !!account.currentUser && !account.currentUser.isAnonymous && !account.currentUser.displayName;
}

export function isGuest(){
  return !!account.currentUser && account.currentUser.isAnonymous;
}

export function memberSinceText(){
  const t = account.currentUser && account.currentUser.metadata && account.currentUser.metadata.creationTime;
  if(!t) return '';
  const d = new Date(t);
  if(isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
}
