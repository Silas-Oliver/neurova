import {
  NETWORK_TIMEOUT_MS, account, accountPanel, hasAccountBefore, isStill, withTimeout
} from './state.js';
import { renderAccountPanel } from './panel.js';
import { errorBlock, reportAuthError } from './errors.js';
import { isGuest } from './user.js';
import { focusAccountPanel, openSignUp } from './sign-in.js';
import { exportMyData, showExportState } from './export.js';
import { FROM_SERVER, deleteSavedData, rereadSavedData } from './delete.js';
import { focusOn } from './shell.js';
import { drawInvite, inviteSlot } from '../sharing/invite.js';

async function guestHasSavedData(uid){
  const profile = account.db.collection('users').doc(uid);
  const [doc, sessions] = await withTimeout(Promise.all([
    profile.get(FROM_SERVER), profile.collection('sessions').limit(1).get(FROM_SERVER)
  ]), NETWORK_TIMEOUT_MS);
  return doc.exists || !sessions.empty;
}

// A guest who leaves can never sign in to the same guest session again, so anything
// saved in it is lost to them. They are asked first when there is something to lose.
// mode is the form to show afterwards, when they left in order to log in.
export async function askToLeaveGuest(mode){
  const uid = account.currentUser.uid;
  account.guestUpgrading = false;
  account.guestLeaveMode = mode;
  account.guestLeave = 'checking';
  account.accountError = '';
  renderAccountPanel();
  try{
    const saved = await guestHasSavedData(uid);
    if(!isStill(uid)) return;
    if(!saved) return await leaveGuest(false);
    account.guestLeave = 'confirm';
    renderAccountPanel();
    focusOn('guestStayBtn');
  }catch(e){
    if(!isStill(uid)) return;
    account.guestLeave = '';
    account.accountError = reportAuthError('askToLeaveGuest', e);
    renderAccountPanel();
    focusOn('guestLeaveBtn');
  }
}

// Deletes what was saved instead of leaving it in the database where nobody, the guest
// included, could reach it again.
async function leaveGuest(hasData){
  const user = account.currentUser;
  const mode = account.guestLeaveMode;
  account.guestLeave = hasData ? 'deleting' : 'checking';
  renderAccountPanel();
  try{
    if(hasData) await deleteSavedData(user.uid);
    // An older guest session cannot be deleted without signing in again, which a guest
    // cannot do. It is empty by now, so signing out of it is enough.
    try{ await withTimeout(user.delete(), NETWORK_TIMEOUT_MS); }
    catch(e){ await account.auth.signOut(); }
  }catch(e){
    if(!isStill(user.uid)) return;
    account.guestLeave = '';
    account.accountError = reportAuthError('leaveGuest', e);
    if(hasData){
      account.accountError += ' Some of what you saved may already be deleted.';
      rereadSavedData();
    }
    renderAccountPanel();
    focusOn('guestLeaveBtn');
    return;
  }
  if(mode) account.authMode = mode;
  renderAccountPanel();
  focusAccountPanel();
}

// Deliberately not renderSignedIn with the name swapped out: that panel offers "member
// since" and a summary, neither of which means much for a session that exists only in
// this browser.
export function renderGuest(){
  const busy = account.guestLeave === 'checking' || account.guestLeave === 'deleting';
  const asking = account.guestLeave === 'confirm' || account.guestLeave === 'deleting';
  accountPanel.innerHTML = `
    ${inviteSlot()}
    <div class="auth-card account-card">
      <div class="auth-signed-in-row">
        <div class="auth-avatar">G</div>
        <div>
          <div style="font-weight:600;">Browsing as a guest</div>
          <div style="color:var(--muted); font-size:12.5px;">No account, nothing to sign out of</div>
        </div>
      </div>
      <div class="auth-note">Every page and every test works exactly as it does with an account. What you save — a calibration baseline, for instance — is kept against a temporary guest session that lives in this browser. Clear your site data or open the site on another device and it is gone.</div>
      <div id="accountMessage">${errorBlock(account.accountError)}</div>
      <div class="auth-actions">
        <button class="btn btn-primary" id="guestUpgradeBtn" ${busy ? 'disabled' : ''}>Create a real account</button>
        <button class="btn btn-ghost" id="exportDataBtn"></button>
      </div>
      <div class="danger-zone-wrap">${asking ? `
        <div class="danger-zone">
          <p class="danger-copy">Leaving permanently deletes the sessions and baseline you saved as a guest. This can't be undone. Create an account instead to keep them.</p>
          <div class="auth-actions">
            <button class="btn btn-danger" id="guestLeaveConfirmBtn" ${busy ? 'disabled' : ''}>${busy ? 'Deleting…' : 'Leave and delete'}</button>
            <button class="btn btn-ghost" id="guestStayBtn" ${busy ? 'disabled' : ''}>Cancel</button>
          </div>
        </div>` : `
        <button class="btn-text-danger" id="guestLeaveBtn" ${busy ? 'disabled' : ''}>${busy ? 'Please wait…' : 'Leave guest mode'}</button>`}
      </div>
    </div>`;
  drawInvite();
  showExportState();

  document.getElementById('guestUpgradeBtn').addEventListener('click', () => {
    account.guestLeave = '';
    openSignUp();
    focusOn('googleSignInBtn');
  });
  document.getElementById('exportDataBtn').addEventListener('click', exportMyData);
  const leave = document.getElementById('guestLeaveBtn');
  if(leave) leave.addEventListener('click', () => askToLeaveGuest(''));
  const confirm = document.getElementById('guestLeaveConfirmBtn');
  if(confirm) confirm.addEventListener('click', () => leaveGuest(true));
  const stay = document.getElementById('guestStayBtn');
  if(stay) stay.addEventListener('click', () => {
    account.guestLeave = '';
    renderAccountPanel();
    focusOn('guestLeaveBtn');
  });
}

// ---------------- guest upsell ----------------
//
// Driven from the markup rather than from a list in here: any element carrying
// data-upsell becomes a prompt, with the attribute's value as the sentence. Adding one
// to a new page is then a line of HTML, and the wording for each page lives next to the
// thing it is talking about.
//
// Anyone without a real account: guests and signed-out visitors alike, since both can
// browse the whole site. Someone who already has an account never sees these -- a
// prompt shown to a person who has already done the thing is how a prompt becomes
// wallpaper.
export function renderGuestUpsells(){
  const slots = document.querySelectorAll('[data-upsell]');
  if(!slots.length) return;
  const guest = isGuest();
  // Before sign-in answers, a browser that has never held an account is taken to be signed
  // out, so the prompt is there from the start instead of pushing the page down later.
  const signedOut = !account.currentUser && (window.Neurova.authSettled || !hasAccountBefore());
  const show = account.firebaseReady && (guest || signedOut);
  const lead = guest ? "You're a guest." : "You're not signed in.";
  slots.forEach(slot => {
    if(!show){ slot.innerHTML = ''; return; }
    const msg = slot.getAttribute('data-upsell') || '';
    const soft = slot.hasAttribute('data-upsell-soft') ? ' is-soft' : '';
    slot.innerHTML = `<div class="upsell${soft}"><span><strong>${lead}</strong> ${msg}</span><button type="button">Create an account</button></div>`;
    slot.querySelector('button').addEventListener('click', openSignUp);
  });
}
