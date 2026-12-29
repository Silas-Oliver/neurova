import { account, accountPanel } from './state.js';
import { renderAccountPanel, renderDataAuthBanner } from './panel.js';
import { authErrorBlock, errorBlock, reportAuthError } from './errors.js';
import { emailOf } from './user.js';
import { PASSWORDLESS_SIGNIN_ENABLED, emailLink } from './email-link.js';
import { flushPendingConsent } from './consent.js';
import { authShell, esc, focusOn } from './shell.js';
import { renderGuestUpsells } from './guest.js';
import { logOut } from './signed-in.js';

// ---------------- onboarding ----------------
//
// Only for accounts arriving without a name, which in practice means the email-link
// route. The password step is offered only while that route is switched on: the link is
// then enough to sign in, and a password only exists so the fallback on the sign-in
// screen has something to accept. With it off, the name is the one thing to ask for.
const ONBOARD_STEPS = 3;

function onboardDots(){
  if(!PASSWORDLESS_SIGNIN_ENABLED) return '';
  let d = '';
  for(let i = 0; i < ONBOARD_STEPS; i++){
    d += `<span class="onboard-dot${i === emailLink.onboardStep ? ' is-current' : ''}"></span>`;
  }
  return `<div class="onboard-dots">${d}</div>`;
}

function onboardFooter(){
  return `<p class="onboard-foot">Signed in as ${esc(emailOf(account.currentUser))}</p>
    <button type="button" class="auth-linkish" id="onboardLogoutBtn">Log out</button>
    <div id="accountMessage">${errorBlock(account.accountError)}</div>`;
}

export function renderOnboarding(){
  if(!PASSWORDLESS_SIGNIN_ENABLED) emailLink.onboardStep = 2;
  drawOnboardingStep();
  document.getElementById('onboardLogoutBtn').addEventListener('click', logOut);
}

function drawOnboardingStep(){
  if(emailLink.onboardStep === 0){
    accountPanel.innerHTML = authShell(`
      ${onboardDots()}
      <h2 class="auth-headline">Let's set up your account</h2>
      <p class="auth-tagline">Two quick things, then you're in.</p>
      <div class="auth-card auth-card-standalone">
        <div class="auth-actions">
          <button type="button" class="btn btn-primary" id="onboardNext">Get started</button>
        </div>
      </div>
      ${onboardFooter()}`, { minimal: true });
    document.getElementById('onboardNext').addEventListener('click', () => {
      emailLink.onboardStep = 1; renderAccountPanel();
    });
    return;
  }

  if(emailLink.onboardStep === 1){
    accountPanel.innerHTML = authShell(`
      ${onboardDots()}
      <h2 class="auth-headline">Set a password</h2>
      <p class="auth-tagline">Optional — you can always sign in by email link instead.</p>
      ${authErrorBlock()}
      <div class="auth-card auth-card-standalone">
        <form id="onboardPasswordForm">
          <div class="form-group">
            <label for="onboardPassword">Password</label>
            <input type="password" id="onboardPassword" autocomplete="new-password" placeholder="Password (6+ characters)" minlength="6">
          </div>
          <div class="auth-actions">
            <button type="submit" class="btn btn-primary" ${account.authBusy ? 'disabled' : ''}>
              ${account.authBusy ? 'Saving…' : 'Set password'}
            </button>
          </div>
        </form>
        <button type="button" class="auth-linkish" id="onboardSkip">Skip for now</button>
      </div>
      ${onboardFooter()}`, { minimal: true });
    document.getElementById('onboardSkip').addEventListener('click', () => {
      account.authError = ''; emailLink.onboardStep = 2; renderAccountPanel();
    });
    document.getElementById('onboardPasswordForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const pw = document.getElementById('onboardPassword').value;
      if(!pw){ emailLink.onboardStep = 2; renderAccountPanel(); return; }
      account.authBusy = true; account.authError = ''; renderAccountPanel();
      try{
        await account.currentUser.updatePassword(pw);
        emailLink.onboardStep = 2;
      }catch(err){
        account.authError = reportAuthError('updatePassword', err);
      }
      account.authBusy = false;
      renderAccountPanel();
    });
    return;
  }

  accountPanel.innerHTML = authShell(`
    ${onboardDots()}
    <h2 class="auth-headline">What's your name?</h2>
    <p class="auth-tagline">Used to label your own sessions — nothing else.</p>
    ${authErrorBlock()}
    <div class="auth-card auth-card-standalone">
      <form id="onboardNameForm">
        <div class="form-group">
          <label for="onboardName">Name</label>
          <input type="text" id="onboardName" autocomplete="name" placeholder="Enter your full name" value="${esc(account.authDraft.name)}" required>
        </div>
        <div class="auth-actions">
          <button type="submit" class="btn btn-primary" ${account.authBusy ? 'disabled' : ''}>
            ${account.authBusy ? 'Finishing…' : 'Continue'}
          </button>
        </div>
      </form>
    </div>
    ${onboardFooter()}`, { minimal: true });
  document.getElementById('onboardNameForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('onboardName').value.trim();
    if(!name) return;
    account.authDraft.name = name;
    account.authBusy = true; account.authError = ''; renderAccountPanel();
    try{
      await account.currentUser.updateProfile({ displayName: name });
      if(account.db){
        account.db.collection('users').doc(account.currentUser.uid).set({
          email: emailOf(account.currentUser), name: name,
          createdAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true }).catch(err => console.error('Profile write failed:', err));
      }
      flushPendingConsent(account.currentUser);
      account.currentUser = account.auth.currentUser;
      emailLink.onboardStep = 0;
      account.authBusy = false;
      renderAccountPanel();
      renderDataAuthBanner();
      renderGuestUpsells();
      // Onboarding done — hand them the site.
      if(window.Neurova.goToPage) window.Neurova.goToPage('home');
      return;
    }catch(err){
      account.authError = reportAuthError('updateProfile', err);
    }
    account.authBusy = false;
    renderAccountPanel();
    focusOn('onboardName');
  });
}
