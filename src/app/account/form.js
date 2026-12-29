import { account, accountPanel, hasAccountBefore } from './state.js';
import { renderAccountPanel } from './panel.js';
import { authErrorBlock, reportAuthError } from './errors.js';
import { isGuest } from './user.js';
import {
  PASSWORDLESS_SIGNIN_ENABLED, emailLink, isMobileLayout, sendSignInLink, useLinkFlow
} from './email-link.js';
import {
  GOOGLE_ICON_SVG, beginSetup, failAuthAttempt, showUpgradedAccount, signInAsGuest,
  signInWithGoogle, startAuthAttempt
} from './sign-in.js';
import { rememberPendingConsent, requireConsent } from './consent.js';
import { PRIVACY_VERSION, TERMS_VERSION } from './versions.js';
import { authShell, esc, focusOn } from './shell.js';
import { askToLeaveGuest } from './guest.js';
import { password } from './password.js';
import { drawInvite, inviteSlot } from '../sharing/invite.js';

export function renderLoggedOutForm(){
  if(!accountPanel) return;

  // Mobile asks for an email and nothing else. Sign-up and sign-in are the same action
  // here — the link either returns you to an account or creates one — so there is no
  // mode to toggle between.
  if(useLinkFlow()){
    accountPanel.innerHTML = authShell(`
      <h2 class="auth-headline">Recovery you can see, not just feel</h2>
      ${inviteSlot()}
      <div class="auth-card">
        ${authErrorBlock()}
        <button type="button" class="btn-google" id="googleSignInBtn" ${account.authBusy ? 'disabled' : ''}>
          ${GOOGLE_ICON_SVG}<span>Continue with Google</span>
        </button>
        <div class="auth-divider">or</div>
        <form id="linkForm">
          <div class="form-group">
            <label for="linkEmail">Email</label>
            <input type="email" id="linkEmail" autocomplete="email" placeholder="Personal or work email" required>
          </div>
          <div class="auth-actions">
            <button type="submit" class="btn btn-primary" ${account.authBusy ? 'disabled' : ''}>
              ${account.authBusy ? 'Sending…' : 'Continue with email'}
            </button>
          </div>
        </form>
        <button type="button" class="auth-linkish" id="usePasswordBtn">Use a password instead</button>
        <button type="button" class="auth-linkish" id="guestSignInBtn" ${account.authBusy ? 'disabled' : ''}>Continue as a guest</button>
      </div>`);
    drawInvite();
    document.getElementById('guestSignInBtn').addEventListener('click', signInAsGuest);
    // The link screen cannot tell a new account from a returning one -- the same email
    // does both jobs. A browser that has never held an account is treated as a sign-up,
    // which is the same signal that picks the opening form for a signed-out visitor.
    // Passing the handler directly would hand the click Event in as isSigningUp, and an
    // Event is truthy, so every log-in would raise the dialog too.
    const linkIsSignup = !hasAccountBefore();
    document.getElementById('googleSignInBtn')
      .addEventListener('click', () => signInWithGoogle(linkIsSignup));
    document.getElementById('usePasswordBtn').addEventListener('click', () => {
      emailLink.usePasswordFallback = true;
      account.authError = '';
      // The link screen makes no distinction between signing up and signing in, so
      // arriving here from it carries no signal about which was meant. Default to the
      // one that can do both jobs — a new account, with the toggle to log in instead —
      // rather than to the form that cannot create one.
      account.authMode = hasAccountBefore() ? 'login' : 'signup';
      renderAccountPanel();
    });
    document.getElementById('linkForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('linkEmail').value.trim();
      // Consent before the link is sent, not after it is followed. The link can land in
      // a different browser from the one it was requested in, and a dialog raised there
      // would be asking someone to agree to terms in the middle of an email click.
      if(linkIsSignup){
        const agreed = await requireConsent(e.target.querySelector('button[type="submit"]'));
        if(!agreed) return;
        rememberPendingConsent(email);
      }
      account.authBusy = true; account.authError = ''; renderAccountPanel();
      try{
        await sendSignInLink(email);
        emailLink.pendingEmail = email;
        emailLink.authFlow = 'linkSent';
      }catch(err){
        account.authError = reportAuthError('auth', err);
      }
      account.authBusy = false;
      renderAccountPanel();
    });
    return;
  }

  const isSignup = account.authMode === 'signup';
  // Same shell as every other signed-out screen, so the frame cannot drift between
  // them — which is exactly how the brand mark ended up in two slightly different
  // versions.
  accountPanel.innerHTML = authShell(`
      <h2 class="auth-headline">Recovery you can see, not just feel</h2>
      <p class="auth-tagline">A personal record of nerve recovery, session by session</p>
    ${inviteSlot()}
    <div class="auth-card">
      <p class="auth-sub">${isSignup ? 'All you need is a name, an email and a password.' : 'Log in to the account you set up earlier.'}</p>
      <div id="authMessage"></div>
      <button type="button" class="btn-google" id="googleSignInBtn">
        ${GOOGLE_ICON_SVG}<span>Continue with Google</span>
      </button>
      <div class="auth-divider">or</div>
      <form id="authForm">
        ${isSignup ? `
        <div class="form-group">
          <label for="authName">Name</label>
          <input type="text" id="authName" autocomplete="name" placeholder="Your name" value="${esc(account.authDraft.name)}" required>
        </div>` : ''}
        <div class="form-group">
          <label for="authEmail">Email</label>
          <input type="email" id="authEmail" autocomplete="email" placeholder="Personal or work email" value="${esc(account.authDraft.email)}" required>
        </div>
        <div class="form-group">
          <label for="authPassword">Password</label>
          <input type="password" id="authPassword" autocomplete="${isSignup ? 'new-password' : 'current-password'}" placeholder="${isSignup ? 'Password (6+ characters)' : 'Password'}" required minlength="6">
        </div>
        <div class="auth-actions">
          <button type="submit" class="btn btn-primary" id="authSubmitBtn"></button>
        </div>
      </form>
      ${isSignup ? '' : '<button type="button" class="auth-linkish" id="authForgotBtn">Forgot your password?</button>'}
      <div class="auth-toggle">
        ${isSignup
          ? `Already have an account? <button type="button" id="authToggle">Log in</button>`
          : `Don't have an account yet? <button type="button" id="authToggle">Create one</button>`}
      </div>
      ${(PASSWORDLESS_SIGNIN_ENABLED && isMobileLayout()) ? `
      <button type="button" class="auth-linkish" id="useLinkBtn">Use an email link instead</button>` : ''}
      <button type="button" class="auth-linkish" id="guestSignInBtn">Continue as a guest</button>
      ${isGuest() ? '' : `<p class="auth-guest-terms">Continuing as a guest means you agree to the <a href="terms.html" target="_blank" rel="noopener">Terms</a> and <a href="privacy.html" target="_blank" rel="noopener">Privacy Policy</a>.</p>`}
    </div>`);
  updateAuthForm();
  drawInvite();

  // A guest looking at this form is one already, so for them it only goes back.
  document.getElementById('guestSignInBtn').addEventListener('click', () => {
    if(!isGuest()) return signInAsGuest();
    account.guestUpgrading = false;
    account.authError = '';
    renderAccountPanel();
    focusOn('guestUpgradeBtn');
  });

  document.getElementById('authEmail').addEventListener('input', keepAuthDraft);
  const nameField = document.getElementById('authName');
  if(nameField) nameField.addEventListener('input', keepAuthDraft);

  const forgot = document.getElementById('authForgotBtn');
  if(forgot) forgot.addEventListener('click', () => { password.forgotSentTo = ''; window.Neurova.goToPage('forgot-password'); });

  // Without this the password form is a dead end: the button that got you here only
  // exists on the link screen, so there was no way back to the passwordless flow.
  const backToLink = document.getElementById('useLinkBtn');
  if(backToLink) backToLink.addEventListener('click', () => {
    emailLink.usePasswordFallback = false; account.authError = ''; renderAccountPanel();
  });

  document.getElementById('authToggle').addEventListener('click', () => {
    // Logging in to another account ends the guest session, so that is settled first.
    if(isGuest()) return askToLeaveGuest('login');
    account.authMode = isSignup ? 'login' : 'signup';
    account.authError = '';
    account.authNotice = '';
    renderLoggedOutForm();
    focusOn('authToggle');
  });

  document.getElementById('googleSignInBtn')
    .addEventListener('click', () => signInWithGoogle(isSignup));

  document.getElementById('authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = isSignup ? document.getElementById('authName').value.trim() : '';
    const email = document.getElementById('authEmail').value.trim();
    const password = document.getElementById('authPassword').value;

    // Raised here rather than on the button, so the browser's own required-field and
    // email-format validation has already run. Being asked to accept terms and only
    // then told the password is too short would be the wrong order.
    if(isSignup){
      const agreed = await requireConsent(document.getElementById('authSubmitBtn'));
      if(!agreed) return;
    }

    let endSetup = null;
    if(isSignup) endSetup = beginSetup();
    else startAuthAttempt();
    try{
      if(isSignup){
        // Linking turns the guest into the new account: same user id, same history.
        const upgrading = isGuest();
        const cred = upgrading
          ? await account.currentUser.linkWithCredential(firebase.auth.EmailAuthProvider.credential(email, password))
          : await account.auth.createUserWithEmailAndPassword(email, password);
        try{ await cred.user.updateProfile({ displayName: name }); } catch(e){ console.error('Profile name update failed:', e); }
        if(account.db){
          account.db.collection('users').doc(cred.user.uid).set({
            email: cred.user.email,
            name: name,
            createdAt: firebase.firestore.FieldValue.serverTimestamp(),
            termsVersion: TERMS_VERSION,
            privacyVersion: PRIVACY_VERSION,
            termsAcceptedAt: firebase.firestore.FieldValue.serverTimestamp()
          }, { merge: true }).catch(err => console.error('Profile write failed:', err));
        }
        endSetup();
        if(upgrading) showUpgradedAccount();
      } else {
        await account.auth.signInWithEmailAndPassword(email, password);
        // onAuthStateChanged re-renders on success.
      }
    } catch(err){
      if(endSetup) endSetup();
      const aboutEmail = ['auth/email-already-in-use', 'auth/invalid-email', 'auth/user-not-found', 'auth/user-disabled'];
      failAuthAttempt(isSignup ? 'createAccount' : 'signInWithEmailAndPassword', err,
        aboutEmail.includes(err && err.code) ? 'authEmail' : 'authPassword');
    }
  });
}

function keepAuthDraft(){
  const nameField = document.getElementById('authName');
  if(nameField) account.authDraft.name = nameField.value;
  account.authDraft.email = document.getElementById('authEmail').value;
}

// Shows the busy state and any message on the form that is already there. Drawing the
// form again would empty it and drop focus.
export function updateAuthForm(){
  if(!document.getElementById('authForm')) return renderAccountPanel();
  document.getElementById('authMessage').innerHTML = authErrorBlock();
  ['googleSignInBtn', 'authSubmitBtn', 'authForgotBtn', 'authToggle', 'guestSignInBtn'].forEach(id => {
    const btn = document.getElementById(id);
    if(btn) btn.disabled = account.authBusy;
  });
  document.getElementById('authSubmitBtn').textContent =
    account.authBusy ? 'Please wait…' : (account.authMode === 'signup' ? 'Create account' : 'Log in');
}
