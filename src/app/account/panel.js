import { account, accountPanel, dataAuthBanner } from './state.js';
import { loadSavedCalibrationForCurrentUser } from './profile.js';
import { friendlyAuthError } from './errors.js';
import { displayNameOf, isGuest, needsOnboarding } from './user.js';
import { emailLink, renderConfirmEmail, renderLinkSent } from './email-link.js';
import { openSignUp } from './sign-in.js';
import { esc } from './shell.js';
import { renderGuest } from './guest.js';
import { ensureAccountSummary, summary } from './summary.js';
import { renderSignedIn } from './signed-in.js';
import { renderOnboarding } from './onboarding.js';
import { renderLoggedOutForm } from './form.js';
import { viewing } from '../sharing/viewing.js';
import { showSharing } from '../sharing/panel.js';
import { sharing } from '../sharing/store.js';
import { password, renderForgotPassword, renderResetPassword } from './password.js';

// Runs on every page change, so figures that could not be read are asked for again, and
// no message or half-finished question is kept for the next visit.
window.Neurova.refreshAccountPanel = () => {
  if(summary.accountSummary === 'failed') summary.accountSummary = null;
  if(account.calibLoadFailed){ account.calibLoadFailed = false; loadSavedCalibrationForCurrentUser(); }
  if(!document.body.classList.contains('on-account')){
    account.guestUpgrading = false;
    account.authError = '';
    account.authNotice = '';
    account.accountError = '';
    if(account.guestLeave === 'confirm') account.guestLeave = '';
    password.forgotSentTo = '';
    sharing.asking = sharing.error = sharing.notice = '';
    if(!account.deleteBusy){ account.confirmingDelete = false; account.needsReauth = false; account.deleteError = ''; }
  }
  renderAccountPanel();
  if(document.getElementById('accountSummary')){
    ensureAccountSummary(true);
    showSharing();
    window.Neurova.rereadProfile();
  }
};

// Shown when the sign-in scripts did not load, or would not start: offline, or blocked
// by a network or an extension.
function renderUnreachable(){
  accountPanel.innerHTML = `
    <div class="auth-card account-card">
      <h3>Accounts can't be reached</h3>
      <p class="auth-sub">${friendlyAuthError('auth/network-request-failed')}</p>
      <div class="auth-actions">
        <button type="button" class="btn btn-primary" id="accountRetryBtn">Try again</button>
      </div>
    </div>`;
  document.getElementById('accountRetryBtn').addEventListener('click', () => location.reload());
}

export function renderAccountPanel(){
  if(!accountPanel) return;
  // Drives the full-screen treatment. Onboarding counts too — it is still part of
  // getting in, so the site chrome stays out of the way until it is finished.
  // Scoped to the account page. It used to be true on every page while signed out,
  // and .app.auth-fullscreen .ios-tabbar is display:none, so opening the site to
  // signed-out visitors would have left anyone arriving on a phone with no navigation
  // at all.
  const onAccount = document.body.classList.contains('on-account');
  const where = window.Neurova.pageName();
  const takeover = !!account.firebaseReady && onAccount
    && (where !== 'account' || !account.currentUser || account.settingUp || account.guestUpgrading || needsOnboarding());
  document.body.classList.toggle('auth-fullscreen', takeover);
  // The line under the title describes an account, which a guest does not have.
  const lead = document.getElementById('accountLead');
  if(lead) lead.hidden = !account.currentUser || isGuest();
  if(!account.firebaseReady) return renderUnreachable();
  if(where === 'forgot-password') return renderForgotPassword();
  if(where === 'reset-password') return renderResetPassword();
  if(account.settingUp) return;   // the busy form stays until the account is complete
  if(isGuest()) return account.guestUpgrading ? renderLoggedOutForm() : renderGuest();
  if(account.currentUser) return needsOnboarding() ? renderOnboarding() : renderSignedIn();
  if(emailLink.authFlow === 'linkSent') return renderLinkSent();
  if(emailLink.authFlow === 'confirmEmail') return renderConfirmEmail();
  return renderLoggedOutForm();
}

export function renderDataAuthBanner(){
  if(!dataAuthBanner) return;
  if(!account.firebaseReady){ dataAuthBanner.innerHTML = ''; return; }
  if(viewing.uid){
    dataAuthBanner.innerHTML = `<div class="data-auth-banner"><span>Viewing <b style="color:var(--ink);">${esc(viewing.name)}</b></span><button type="button" id="stopViewingBtn">Back to your data</button></div>`;
    return;
  }
  if(isGuest()){
    // Worth its own line rather than "Signed in as Guest": a guest's data does not
    // follow them anywhere, which is the thing they need to know on a page about
    // history.
    dataAuthBanner.innerHTML = `<div class="data-auth-banner"><span>Browsing as a guest — this history lives in this browser only. It won't follow you to another device, and clearing your browser erases it for good.</span><a href="#account" data-nav="account">Create an account</a></div>`;
    const gLink = dataAuthBanner.querySelector('a[data-nav]');
    if(gLink) gLink.addEventListener('click', (e) => {
      e.preventDefault();
      openSignUp();
    });
  } else {
    dataAuthBanner.innerHTML = account.currentUser
      ? `<div class="data-auth-banner"><span>Signed in as <b style="color:var(--ink);">${esc(displayNameOf(account.currentUser))}</b></span></div>` : '';
  }
}
