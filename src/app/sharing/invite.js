import { account } from '../account/state.js';
import { renderAccountPanel } from '../account/panel.js';
import { friendlyAuthError, reportAuthError } from '../account/errors.js';
import { esc, focusOn } from '../account/shell.js';
import { CLINICS } from './therapist.js';
import { isGuest } from '../account/user.js';
import { needsEmailStep, emailStep, startEmailStep, wireEmailStep } from './confirm-email.js';
import { acceptInvite, loadSharing, readInvite, sharing } from './store.js';

// ---------------- opening an invite ----------------
//
// The link is /?invite=<code>#account. The code is taken out of the address at once and kept
// for this tab, so it lasts through signing in and a reload.
const INVITE_KEY = 'neurovaInvite';

const opened = {
  code: '',
  invite: null,       // { id, owner, ownerName } once it has been read
  state: '',          // '' | 'reading' | 'ready' | 'gone' | 'failed'
  busy: false,
  error: ''
};

export const inviteLink = code => location.origin + '/?invite=' + code + '#account';

export function startInvite(){
  const code = new URLSearchParams(location.search).get('invite');
  if(code){
    history.replaceState(null, '', location.pathname + '#account');
    try{ sessionStorage.setItem(INVITE_KEY, code); }catch(e){ /* storage unavailable */ }
  }
  try{ opened.code = code || sessionStorage.getItem(INVITE_KEY) || ''; }catch(e){ opened.code = code || ''; }
  if(!/^[0-9a-f]{24,64}$/.test(opened.code)){
    if(opened.code) opened.state = 'gone';
    return;
  }
  read();
}

async function read(){
  if(!account.db){ opened.state = ''; return; }
  opened.state = 'reading';
  try{
    opened.invite = await readInvite(opened.code);
    opened.state = opened.invite ? 'ready' : 'gone';
  }catch(e){
    console.error('Reading the invite failed:', e);
    opened.state = 'failed';
  }
  drawInvite();
}

function putAway(){
  Object.assign(opened, { code: '', invite: null, state: '', busy: false, error: '' });
  try{ sessionStorage.removeItem(INVITE_KEY); }catch(e){ /* storage unavailable */ }
}

// The invite's place on whichever account screen is up. Empty when there is no invite.
export const inviteSlot = () => '<div id="inviteSlot"></div>';

export function drawInvite(){
  const slot = document.getElementById('inviteSlot');
  if(!slot) return;
  const { state, invite } = opened;
  if(!state || state === 'reading'){ slot.innerHTML = ''; return; }
  if(state !== 'ready'){
    const again = state === 'failed';
    slot.innerHTML = card(again ? "This invite couldn't be opened" : 'This invite has ended',
      again ? "Couldn't reach the server — check your connection and try again."
        : 'It has already been used, or it is more than a week old. Ask for a new one.',
      `<button type="button" class="btn btn-ghost" id="inviteCloseBtn">${again ? 'Try again' : 'Close'}</button>`);
    document.getElementById('inviteCloseBtn').addEventListener('click', () => {
      if(again) return read();
      putAway();
      drawInvite();
    });
    return;
  }
  const title = esc(invite.ownerName) + ' invited you to see their recovery.';
  // A therapist accepts on the clinic site, where their patients are.
  const clinic = `<a class="share-clinic" href="${CLINICS}?invite=${invite.id}">I'm their therapist</a>`;
  if(!account.currentUser){ slot.innerHTML = card(title, 'Sign in to accept.', '', '', clinic); return; }
  if(isGuest()){
    slot.innerHTML = card(title, 'Create an account to accept.', '', '', clinic);
    return;
  }
  const close = '<button type="button" class="btn btn-ghost" id="inviteNoBtn"';
  if(invite.owner === account.currentUser.uid){
    slot.innerHTML = card('This is your own invite', 'Send the link to the person you want to share with.', close + '>Close</button>');
  } else if(sharing.following.some(s => s.owner === invite.owner)){
    slot.innerHTML = card(title, 'You have already accepted an invite from ' + esc(invite.ownerName) + '.', close + '>Close</button>');
  } else if(needsEmailStep('invite')){
    slot.innerHTML = card(title, '', emailStep());
    wireEmailStep(drawInvite, accept);
    return;
  } else {
    slot.innerHTML = card(title, esc(invite.ownerName) + ' will see your name and email address, and then let you in.',
      `<button type="button" class="btn btn-primary" id="inviteYesBtn" ${opened.busy ? 'disabled' : ''}>${opened.busy ? 'Accepting…' : 'Accept'}</button>
       ${close} ${opened.busy ? 'disabled' : ''}>No thanks</button>`, opened.error, clinic);
    document.getElementById('inviteYesBtn').addEventListener('click', () => { if(!startEmailStep('invite', drawInvite)) accept(); });
  }
  document.getElementById('inviteNoBtn').addEventListener('click', () => { putAway(); drawInvite(); });
}

function card(title, text, actions, error, link){
  return `<div class="auth-card account-card share-card share-invite" role="region" aria-label="Invite">
      <h2 id="inviteTitle" tabindex="-1">${title}</h2>
      ${text ? `<p class="share-text">${text}</p>` : ''}
      ${error ? `<div class="auth-error" role="alert">${esc(error)}</div>` : ''}
      ${actions ? `<div class="auth-actions">${actions}</div>` : ''}
      ${link || ''}
    </div>`;
}

async function accept(){
  const uid = account.currentUser.uid;
  opened.busy = true;
  opened.error = '';
  drawInvite();
  try{
    await acceptInvite(opened.invite);
    putAway();
    renderAccountPanel();
    focusOn('followingTitle');
  }catch(e){
    opened.busy = false;
    if(!account.currentUser || account.currentUser.uid !== uid) return;
    // Used by somebody else, or run out, since this page read it.
    if(e && e.code === 'permission-denied'){
      await Promise.all([read(), loadSharing()]);
      if(opened.state === 'ready') opened.error = friendlyAuthError('');
      return drawInvite();
    }
    opened.error = reportAuthError('acceptInvite', e);
    drawInvite();
    focusOn('inviteYesBtn');
  }
}
