import { NETWORK_TIMEOUT_MS, account, withTimeout } from '../account/state.js';
import { reportAuthError } from '../account/errors.js';
import { esc, focusOn } from '../account/shell.js';
import { emailOf } from '../account/user.js';

// ---------------- is that really your address ----------------
//
// A password account can be made with any address, and the person sharing decides by name and
// address who to let in. So the address has to be confirmed once, by a link sent to it. A
// Google account comes confirmed.
const step = { on: '', sent: false, busy: false, error: '' };

export const needsEmailStep = where => step.on === where && !account.currentUser.emailVerified;

/** Puts the step up if it is needed. False when the address is confirmed already. */
export function startEmailStep(where, draw){
  if(account.currentUser.emailVerified && account.currentUser.email) return false;
  Object.assign(step, { on: where, sent: false, busy: false, error: '' });
  draw();
  focusOn('confirmSendBtn');
  return true;
}

export function emailStep(){
  const email = esc(emailOf(account.currentUser));
  const off = step.busy ? 'disabled' : '';
  return `<p class="share-text" role="status">${step.sent
      ? `Open the link sent to <b>${email}</b>, then come back here.`
      : `First, confirm that <b>${email}</b> is yours.`}</p>
    ${step.error ? `<div class="auth-error" role="alert">${esc(step.error)}</div>` : ''}
    <button type="button" class="btn btn-primary" id="confirmDoneBtn" ${step.sent ? '' : 'hidden'} ${off}>${step.busy ? 'Checking…' : "I've opened it"}</button>
    <button type="button" class="btn ${step.sent ? 'btn-ghost' : 'btn-primary'}" id="confirmSendBtn" ${off}>${step.sent ? 'Send it again' : step.busy ? 'Sending…' : 'Send me a link'}</button>`;
}

export function wireEmailStep(draw, then){
  const run = async (where, work, focus) => {
    step.busy = true;
    step.error = '';
    draw();
    try{ await work(); }
    catch(e){ step.error = e.message === 'not yet' ? "That address isn't confirmed yet. Open the link in the email first." : reportAuthError(where, e); }
    step.busy = false;
    if(!account.currentUser) return;
    if(step.on){ draw(); focusOn(focus); }
  };
  document.getElementById('confirmSendBtn').addEventListener('click', () => run('confirmEmail', async () => {
    const user = account.currentUser;
    // A guest who became a Google account can have an address the account itself is missing.
    await withTimeout(user.email ? user.sendEmailVerification() : user.verifyBeforeUpdateEmail(emailOf(user)), NETWORK_TIMEOUT_MS);
    step.sent = true;
  }, 'confirmDoneBtn'));
  document.getElementById('confirmDoneBtn').addEventListener('click', () => run('checkEmail', async () => {
    const user = account.currentUser;
    await withTimeout(user.reload(), NETWORK_TIMEOUT_MS);
    if(!user.emailVerified) throw new Error('not yet');
    // The database goes by the sign-in token, which still says otherwise until it is renewed.
    await withTimeout(user.getIdToken(true), NETWORK_TIMEOUT_MS);
    step.on = '';
    then();
  }, 'confirmDoneBtn'));
}
export function forgetEmailStep(){ step.on = ''; }
