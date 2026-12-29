import { account, accountPanel } from './state.js';
import { renderAccountPanel } from './panel.js';
import { authErrorBlock, errors, reportAuthError } from './errors.js';
import { authShell, esc, focusOn } from './shell.js';

// ---------------- passwordless email link ----------------
//
// On mobile the sign-in screen asks for an email and nothing else: Firebase mails a
// link, following it signs the person in, and whether that creates the account or
// returns to an existing one is the same action either way. Passwords still exist --
// an account can set one during onboarding and use it through the fallback below --
// but nothing requires one to get in.
// Passwordless email-link sign-in is built and working, but switched off: Firebase's
// no-cost plan allows only five of these a day for the entire project, which is not
// enough to put in front of anyone. Everything it needs is still here — the send, the
// wait screen, the return handler, the different-device confirmation and the onboarding
// steps. Flip this to true to bring it back, which is worth doing if the project ever
// moves to the Blaze plan, where the same limit is 25,000 a day.
export const PASSWORDLESS_SIGNIN_ENABLED = false;

export const EMAIL_FOR_LINK_KEY = 'neurovaEmailForSignIn';
// Shown on the wait screen so the message can be found when it is filtered. Update this
// if the sender is ever changed in the Firebase console.
export const LINK_SENDER_ADDRESS = 'noreply@neurovatech.me';

export const emailLink = {
  // 'credentials' | 'linkSent' | 'confirmEmail'
  authFlow: 'credentials',
  usePasswordFallback: false,
  pendingEmail: '',
  onboardStep: 0
};

// Must match the CSS breakpoint for the stacked layout.
export function isMobileLayout(){
  return window.matchMedia('(max-width: 700px)').matches;
}
// Mobile gets the link flow when it is enabled; desktop keeps the password form either
// way. With the flag off, every layout falls through to the password form.
export function useLinkFlow(){
  return PASSWORDLESS_SIGNIN_ENABLED && isMobileLayout() && !emailLink.usePasswordFallback;
}

// Where the emailed link lands. It must come back to a page that runs this script, and
// handleCodeInApp is what makes Firebase hand the code to us rather than to its own
// hosted handler.
function linkActionSettings(){
  return {
    url: location.origin + location.pathname + '#account',
    handleCodeInApp: true
  };
}

export async function sendSignInLink(email){
  await account.auth.sendSignInLinkToEmail(email, linkActionSettings());
  // Firebase needs the address back when the link is followed, and the link itself does
  // not carry it — so it is stashed here and read on return.
  try{ localStorage.setItem(EMAIL_FOR_LINK_KEY, email); }catch(e){ /* storage unavailable */ }
}

// Runs on load. Returns true when the current URL is a sign-in link we handled, so the
// caller knows not to route the visitor anywhere else first.
// Deliberately not gated on the flag. A link already sitting in someone's inbox should
// still sign them in, and this only does anything when the URL actually carries a code.
export async function completeEmailLinkSignIn(){
  if(!account.auth || !account.auth.isSignInWithEmailLink || !account.auth.isSignInWithEmailLink(location.href)) return false;

  let email = '';
  try{ email = localStorage.getItem(EMAIL_FOR_LINK_KEY) || ''; }catch(e){}

  // Opened on a different device or browser than the one that asked for the link, so
  // there is nothing stored. Ask for the address rather than failing.
  if(!email){
    emailLink.authFlow = 'confirmEmail';
    renderAccountPanel();
    return true;
  }
  await finishLinkSignIn(email);
  return true;
}

async function finishLinkSignIn(email){
  try{
    await account.auth.signInWithEmailLink(email, location.href);
    try{ localStorage.removeItem(EMAIL_FOR_LINK_KEY); }catch(e){}
    // Strip the one-time code out of the address bar so a reload or a shared URL cannot
    // replay it.
    history.replaceState(history.state, '', location.pathname + '#account');
    emailLink.authFlow = 'credentials';
    account.authError = '';
  }catch(err){
    account.authError = reportAuthError('signInWithEmailLink', err);
    // The link itself is still good when only the address was wrong, so let them try it
    // again. An expired or used link sends them back to the form.
    emailLink.authFlow = errors.lastAuthErrorCode === 'auth/invalid-email' ? 'confirmEmail' : 'credentials';
    renderAccountPanel();
  }
}

// "Check your email" — deliberately without the artwork, so the one outstanding action
// is the only thing on screen.
export function renderLinkSent(){
  accountPanel.innerHTML = authShell(`
    <div class="auth-card auth-card-standalone">
      <h3 class="auth-card-title">Check your email to finish signing in</h3>
      <div class="auth-sent-box">
        <p class="auth-sent-label">We sent a link to</p>
        <p class="auth-sent-email">${esc(emailLink.pendingEmail)}</p>
      </div>
      <p class="auth-sent-hint">
        It usually arrives within a minute. If you don't see it, check your spam folder —
        look for <span class="mono">${LINK_SENDER_ADDRESS}</span>.
      </p>
      ${authErrorBlock()}
      <div class="auth-actions">
        <button type="button" class="btn btn-ghost" id="resendLinkBtn" ${account.authBusy ? 'disabled' : ''}>
          ${account.authBusy ? 'Sending…' : 'Resend the link'}
        </button>
      </div>
      <button type="button" class="auth-linkish" id="changeEmailBtn">Change email address</button>
    </div>`, { minimal: true });
  const resend = document.getElementById('resendLinkBtn');
  if(resend) resend.addEventListener('click', async () => {
    account.authBusy = true; account.authError = ''; account.authNotice = ''; renderAccountPanel();
    try{ await sendSignInLink(emailLink.pendingEmail); account.authNotice = 'A new link is on its way.'; }
    catch(err){ account.authError = reportAuthError('resendSignInLink', err); }
    account.authBusy = false; renderAccountPanel();
  });
  document.getElementById('changeEmailBtn').addEventListener('click', () => {
    emailLink.authFlow = 'credentials';
    account.authError = '';
    account.authNotice = '';
    renderAccountPanel();
  });
}

// The link was opened somewhere other than where it was requested, so the address it
// was sent to is not stored here and Firebase needs it back to complete the sign-in.
export function renderConfirmEmail(){
  accountPanel.innerHTML = authShell(`
    <div class="auth-card auth-card-standalone">
      <h3 class="auth-card-title">Confirm your email</h3>
      <p class="auth-sub">You opened the link on a different device. Enter the address you asked for it with.</p>
      ${authErrorBlock()}
      <form id="confirmEmailForm">
        <div class="form-group">
          <label for="confirmEmailInput">Email</label>
          <input type="email" id="confirmEmailInput" autocomplete="email" placeholder="you@example.com" value="${esc(emailLink.pendingEmail)}" required>
        </div>
        <div class="auth-actions">
          <button type="submit" class="btn btn-primary" ${account.authBusy ? 'disabled' : ''}>
            ${account.authBusy ? 'Signing in…' : 'Finish signing in'}
          </button>
        </div>
      </form>
    </div>`, { minimal: true });
  document.getElementById('confirmEmailForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    // Read before re-rendering. Re-rendering replaces the input with a fresh, empty one,
    // so reading afterwards submitted an empty string and Firebase correctly rejected
    // it as not an email — which read as "your address is wrong" when it was fine.
    const email = document.getElementById('confirmEmailInput').value.trim();
    if(!email) return;
    emailLink.pendingEmail = email;
    account.authBusy = true; account.authError = ''; renderAccountPanel();
    await finishLinkSignIn(email);
    account.authBusy = false;
    renderAccountPanel();
    if(account.authError) focusOn('confirmEmailInput');
  });
}
