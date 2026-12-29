import { NETWORK_TIMEOUT_MS, account, accountPanel, rememberHasAccount, withTimeout } from './state.js';
import { errorBlock, errors, friendlyAuthError, reportAuthError } from './errors.js';
import { emailOf, isGuest } from './user.js';
import { LINK_SENDER_ADDRESS, emailLink } from './email-link.js';
import { focusAccountPanel } from './sign-in.js';
import { authShell, esc, focusOn } from './shell.js';

export const password = {
  // ---------------- forgotten password ----------------
  //
  // Two pages with addresses of their own. The first asks for the email and sends the link;
  // the second is where the link lands. Both use the sign-in screen's frame.
  forgotSentTo: ''   // the address the last link went to, once it has gone
};

// What went wrong with a link in the reset email. The shared messages are about signing in.
function resetError(where, err){
  const text = reportAuthError(where, err);
  return ['auth/operation-not-allowed', 'auth/quota-exceeded', 'auth/admin-restricted-operation'].includes(errors.lastAuthErrorCode)
    ? 'Something went wrong. Please try again.' : text;
}

// bare is for a screen with nothing but a button on it, which needs no card.
function resetShell(title, tagline, inner, bare){
  return authShell(`
      <h2 class="auth-headline">${title}</h2>
      <p class="auth-tagline">${tagline}</p>
      ${bare ? inner : `<div class="auth-card auth-card-standalone">${inner}</div>`}`, { extra: 'auth-reset' });
}

function goToLogIn(email){
  if(email) account.authDraft.email = email;
  account.authMode = 'login';
  emailLink.usePasswordFallback = true;
  window.Neurova.goToPage('account');
}

export function renderForgotPassword(){
  // Reached again while it is open, which would empty the field and drop the focus.
  if(accountPanel.querySelector(password.forgotSentTo ? '#forgotSent' : '#forgotForm')) return;
  if(password.forgotSentTo){
    accountPanel.innerHTML = resetShell('Check your email', 'If that email has an account, a link to reset the password is on its way.', `
      <div id="forgotSent">
        <div class="auth-sent-box">
          <p class="auth-sent-email">${esc(password.forgotSentTo)}</p>
        </div>
        <p class="auth-sent-hint">
          It usually arrives within a minute. If you don't see it, check your spam folder —
          look for <span class="mono">${LINK_SENDER_ADDRESS}</span>.
        </p>
        <div id="forgotMessage"></div>
        <div class="auth-actions">
          <button type="button" class="btn btn-ghost" id="forgotAgainBtn">Resend the link</button>
        </div>
        <button type="button" class="auth-linkish" id="forgotChangeBtn">Change email address</button>
        <button type="button" class="auth-linkish" id="forgotBackBtn">Back to log in</button>
      </div>`);
    document.getElementById('forgotAgainBtn').addEventListener('click', async e => {
      const btn = e.currentTarget, message = document.getElementById('forgotMessage');
      btn.disabled = true; btn.textContent = 'Sending…'; message.innerHTML = '';
      const problem = await sendPasswordReset(password.forgotSentTo);
      if(!btn.isConnected) return;
      btn.disabled = false; btn.textContent = 'Resend the link';
      message.innerHTML = problem ? errorBlock(problem) : '<div class="auth-note" role="status">A new link is on its way.</div>';
      btn.focus();
    });
    document.getElementById('forgotChangeBtn').addEventListener('click', () => {
      account.authDraft.email = password.forgotSentTo;
      password.forgotSentTo = '';
      renderForgotPassword();
      focusOn('forgotEmail');
    });
  } else {
    accountPanel.innerHTML = resetShell('Forgot your password?', "Enter your email and we'll send you a link to choose a new one.", `
      <div id="forgotMessage"></div>
      <form id="forgotForm">
        <div class="form-group">
          <label for="forgotEmail">Email</label>
          <input type="email" id="forgotEmail" autocomplete="email" placeholder="you@example.com" value="${esc(account.authDraft.email)}" required>
        </div>
        <div class="auth-actions">
          <button type="submit" class="btn btn-primary" id="forgotSendBtn">Send the link</button>
        </div>
      </form>
      <button type="button" class="auth-linkish" id="forgotBackBtn">Back to log in</button>`);
    const field = document.getElementById('forgotEmail');
    field.addEventListener('input', () => { account.authDraft.email = field.value; });
    document.getElementById('forgotForm').addEventListener('submit', async e => {
      e.preventDefault();
      const email = field.value.trim(), btn = document.getElementById('forgotSendBtn');
      const message = document.getElementById('forgotMessage');
      btn.disabled = true; btn.textContent = 'Sending…'; message.innerHTML = '';
      const problem = await sendPasswordReset(email);
      if(!btn.isConnected) return;   // they went elsewhere meanwhile
      if(problem){
        btn.disabled = false; btn.textContent = 'Send the link';
        message.innerHTML = errorBlock(problem);
        field.focus();
        return;
      }
      password.forgotSentTo = email;
      renderForgotPassword();
      focusAccountPanel();
    });
  }
  document.getElementById('forgotBackBtn').addEventListener('click', () => goToLogIn());
}

// Resolves to what went wrong, or to nothing. An address without an account counts as sent,
// so this form cannot be used to find out who has one.
//
// Our own sender (server/reset-email) goes first, once its address is in firebase-config.js.
// If it cannot be reached or cannot send, Firebase's plainer email does the job.
async function sendPasswordReset(email){
  const sender = window.NEUROVA_RESET_URL;
  if(sender) try{
    const res = await withTimeout(fetch(sender, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    }), NETWORK_TIMEOUT_MS);
    if(res.ok) return '';
    if(res.status === 429) return friendlyAuthError('auth/too-many-requests');
    console.error('[neurova auth] reset sender answered ' + res.status);
  }catch(err){ console.error('[neurova auth] reset sender', err); }
  try{
    await withTimeout(account.auth.sendPasswordResetEmail(email), NETWORK_TIMEOUT_MS);
  }catch(err){
    if(!err || err.code !== 'auth/user-not-found') return resetError('sendPasswordResetEmail', err);
  }
  return '';
}

// null until the link has been checked; then { email }, { problem } when the check could
// not be made, or { spent } when the link is used, expired or missing; { done } at the end.
let reset = null;

const LINK_IS_SPENT = ['auth/invalid-action-code', 'auth/expired-action-code', 'auth/user-not-found', 'auth/user-disabled'];

async function checkResetLink(){
  const code = window.Neurova.resetCode();
  let found;
  if(!code) found = { spent: true };
  else try{
    found = { email: await withTimeout(account.auth.verifyPasswordResetCode(code), NETWORK_TIMEOUT_MS) };
  }catch(err){
    const problem = resetError('verifyPasswordResetCode', err);
    found = LINK_IS_SPENT.includes(errors.lastAuthErrorCode) ? { spent: true } : { problem };
  }
  if(found.spent) window.Neurova.forgetResetCode();
  reset = found;
  if(window.Neurova.pageName() === 'reset-password') drawReset();
}

export function renderResetPassword(){
  if(accountPanel.querySelector('#resetScreen')) return;   // already open, or being checked
  if(!reset){
    accountPanel.innerHTML = resetShell('Choose a new password', 'Checking your link…', '<p class="auth-sub" id="resetScreen" role="status">One moment.</p>', true);
    checkResetLink();
    return;
  }
  drawReset();
}

function drawReset(){
  const lead = (title, tagline, button, id) => {
    accountPanel.innerHTML = resetShell(title, tagline, `
      <div class="auth-actions" id="resetScreen"><button type="button" class="btn btn-primary" id="${id}">${button}</button></div>
      ${reset.done ? '' : '<button type="button" class="auth-linkish" id="resetBackBtn">Back to log in</button>'}`, true);
    const back = document.getElementById('resetBackBtn');
    if(back) back.addEventListener('click', () => goToLogIn());
    return document.getElementById(id);
  };
  if(reset.spent){
    lead('That link has expired', 'Each link works once, and only for a short time.', 'Send a new link', 'resetNewLinkBtn')
      .addEventListener('click', () => { reset = null; password.forgotSentTo = ''; window.Neurova.goToPage('forgot-password'); });
  } else if(reset.problem){
    lead('Choose a new password', esc(reset.problem), 'Try again', 'resetRetryBtn')
      .addEventListener('click', () => { reset = null; accountPanel.innerHTML = ''; renderResetPassword(); });
  } else if(reset.done){
    const signedIn = !!account.currentUser, email = reset.done;
    lead('Password changed', 'Use the new one from now on.', signedIn ? 'Go to your account' : 'Log in', 'resetDoneBtn')
      .addEventListener('click', () => {
        reset = null;
        if(signedIn) window.Neurova.goToPage('account'); else goToLogIn(email);
      });
  } else {
    // The address is in the form, out of sight, so a password manager files the new password
    // under the right account.
    accountPanel.innerHTML = resetShell('Choose a new password', `For <b>${esc(reset.email)}</b>`, `
      <div id="resetMessage"></div>
      <form id="resetScreen">
        <input type="email" class="visually-hidden" autocomplete="username" value="${esc(reset.email)}" tabindex="-1" aria-hidden="true" readonly>
        <div class="form-group">
          <label for="resetPassword">New password</label>
          <div class="field-with-button">
            <input type="password" id="resetPassword" autocomplete="new-password" placeholder="6+ characters" required minlength="6">
            <button type="button" id="resetShowBtn" aria-pressed="false" aria-label="Show password">Show</button>
          </div>
        </div>
        <div class="auth-actions">
          <button type="submit" class="btn btn-primary" id="resetSaveBtn">Save new password</button>
        </div>
      </form>`);
    const field = document.getElementById('resetPassword'), show = document.getElementById('resetShowBtn');
    show.addEventListener('click', () => {
      const visible = field.type === 'password';
      field.type = visible ? 'text' : 'password';
      show.textContent = visible ? 'Hide' : 'Show';
      show.setAttribute('aria-pressed', String(visible));
    });
    document.getElementById('resetScreen').addEventListener('submit', saveNewPassword);
  }
  focusAccountPanel();
}

async function saveNewPassword(e){
  e.preventDefault();
  const field = document.getElementById('resetPassword'), btn = document.getElementById('resetSaveBtn');
  const message = document.getElementById('resetMessage');
  const email = reset.email, password = field.value;
  btn.disabled = true; btn.textContent = 'Saving…'; message.innerHTML = '';
  try{
    await withTimeout(account.auth.confirmPasswordReset(window.Neurova.resetCode(), password), NETWORK_TIMEOUT_MS);
  }catch(err){
    const problem = resetError('confirmPasswordReset', err);
    if(LINK_IS_SPENT.includes(errors.lastAuthErrorCode)){
      window.Neurova.forgetResetCode();
      reset = { spent: true };
      if(window.Neurova.pageName() === 'reset-password') drawReset();
      return;
    }
    if(!btn.isConnected) return;
    btn.disabled = false; btn.textContent = 'Save new password';
    message.innerHTML = errorBlock(problem);
    field.focus();
    return;
  }
  window.Neurova.forgetResetCode();
  rememberHasAccount();
  // A new password ends every sign-in to the account. If one of them is this browser, it is
  // renewed here, so the visitor is not signed out for having changed it.
  if(account.currentUser && !isGuest() && emailOf(account.currentUser) === email){
    await account.auth.signInWithEmailAndPassword(email, password).catch(err => reportAuthError('signInAfterReset', err));
  }
  reset = { done: email };
  if(window.Neurova.pageName() === 'reset-password') drawReset();
}
