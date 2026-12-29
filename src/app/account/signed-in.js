import { account, accountPanel } from './state.js';
import { errorBlock, reportAuthError } from './errors.js';
import { displayNameOf, emailOf, initials, memberSinceText } from './user.js';
import { exportMyData, showAccountError, showExportState } from './export.js';
import { deleteAccount, isGoogleAccount, reauthenticate, signedInRecently } from './delete.js';
import { esc, focusOn } from './shell.js';
import { accountFigures, ensureAccountSummary } from './summary.js';
import { drawInvite, inviteSlot } from '../sharing/invite.js';
import { drawSharing, sharingSlot, showSharing } from '../sharing/panel.js';
import { sharing } from '../sharing/store.js';

export function renderSignedIn(){
  if(!accountPanel) return;
  const name = displayNameOf(account.currentUser);
  const email = emailOf(account.currentUser);
  const showEmailSecondary = account.currentUser.displayName && account.currentUser.displayName !== email;
  const since = memberSinceText();
  const viaGoogle = isGoogleAccount(account.currentUser);

  let deleteSection;
  if(account.needsReauth){
    deleteSection = `
    <div class="danger-zone">
      ${errorBlock(account.deleteError)}
      <p class="danger-copy">For security, please confirm it's you before this account gets deleted.</p>
      ${viaGoogle ? `
      <div class="auth-actions">
        <button class="btn btn-danger" id="reauthConfirmBtn" ${account.deleteBusy ? 'disabled' : ''}>${account.deleteBusy ? 'Please wait…' : 'Confirm with Google & delete'}</button>
        <button class="btn btn-ghost" id="cancelDeleteBtn" ${account.deleteBusy ? 'disabled' : ''}>Cancel</button>
      </div>` : `
      <form id="reauthForm">
        <div class="form-group">
          <label for="reauthPassword">Password</label>
          <input type="password" id="reauthPassword" autocomplete="current-password" required>
        </div>
        <div class="auth-actions">
          <button type="submit" class="btn btn-danger" id="reauthConfirmBtn" ${account.deleteBusy ? 'disabled' : ''}>${account.deleteBusy ? 'Please wait…' : 'Confirm & delete'}</button>
          <button type="button" class="btn btn-ghost" id="cancelDeleteBtn" ${account.deleteBusy ? 'disabled' : ''}>Cancel</button>
        </div>
      </form>`}
    </div>`;
  } else if(account.confirmingDelete){
    deleteSection = `
    <div class="danger-zone">
      ${errorBlock(account.deleteError)}
      <p class="danger-copy">This permanently deletes your account and any saved data, including your session history and calibration baseline. This can't be undone.</p>
      <div class="auth-actions">
        <button class="btn btn-danger" id="confirmDeleteBtn" ${account.deleteBusy ? 'disabled' : ''}>${account.deleteBusy ? 'Deleting…' : 'Yes, delete my account'}</button>
        <button class="btn btn-ghost" id="cancelDeleteBtn" ${account.deleteBusy ? 'disabled' : ''}>Cancel</button>
      </div>
    </div>`;
  } else {
    deleteSection = `<button class="btn-text-danger" id="deleteAccountBtn">Delete account</button>`;
  }

  ensureAccountSummary();
  const figures = accountFigures();
  const stat = (key, label) => `
        <div class="account-stat">
          <span class="account-stat-label">${label}</span>
          <span class="account-stat-value" data-figure="${key}">${figures[key]}</span>
        </div>`;

  accountPanel.innerHTML = `
    ${inviteSlot()}
    <div class="auth-card account-card">
      <div class="auth-signed-in-row">
        <div class="auth-avatar">${esc(initials(name))}</div>
        <div class="account-identity">
          <div class="account-name">${esc(name)}</div>
          <div class="account-email">${showEmailSecondary ? esc(email) : 'Signed in'}</div>
        </div>
      </div>
      ${since ? `<div class="member-since">Member since ${since}</div>` : ''}
      <div class="account-stats" id="accountSummary">
        ${stat('sessions', 'Sessions')}
        ${stat('baseline', 'Baseline')}
        ${stat('last', 'Last session')}
      </div>
      <div id="accountMessage">${errorBlock(account.accountError)}</div>
      <div class="auth-actions">
        <button class="btn btn-primary" id="logoutBtn">Log out</button>
        <button class="btn btn-ghost" id="exportDataBtn"></button>
      </div>
      <div class="danger-zone-wrap">${deleteSection}</div>
    </div>
    ${sharingSlot()}`;
  showExportState();
  drawInvite();
  drawSharing();
  if(sharing.state === 'idle' && document.body.classList.contains('on-account')) showSharing();
  document.getElementById('logoutBtn').addEventListener('click', logOut);
  document.getElementById('exportDataBtn').addEventListener('click', exportMyData);

  if(account.needsReauth){
    document.getElementById('cancelDeleteBtn').addEventListener('click', cancelDelete);
    if(viaGoogle){
      document.getElementById('reauthConfirmBtn')
        .addEventListener('click', () => deleteAccount(user => reauthenticate(user)));
    } else {
      document.getElementById('reauthForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const password = document.getElementById('reauthPassword').value;
        deleteAccount(user => reauthenticate(user, password));
      });
    }
  } else if(account.confirmingDelete){
    document.getElementById('confirmDeleteBtn').addEventListener('click', () => deleteAccount(signedInRecently));
    document.getElementById('cancelDeleteBtn').addEventListener('click', cancelDelete);
  } else {
    document.getElementById('deleteAccountBtn').addEventListener('click', () => {
      account.confirmingDelete = true;
      renderSignedIn();
      focusOn('cancelDeleteBtn');
    });
  }
}

function cancelDelete(){
  account.needsReauth = false;
  account.confirmingDelete = false;
  account.deleteError = '';
  renderSignedIn();
  focusOn('deleteAccountBtn');
}

export async function logOut(e){
  const btn = e.currentTarget;
  btn.disabled = true;
  showAccountError('');
  // onAuthStateChanged redraws on success.
  try{ await account.auth.signOut(); }
  catch(err){
    showAccountError(reportAuthError('signOut', err));
    btn.disabled = false;
  }
}
