import { account } from '../account/state.js';
import { errorBlock, reportAuthError } from '../account/errors.js';
import { esc, focusOn } from '../account/shell.js';
import { drawInvite, inviteLink } from './invite.js';
import { viewResultsOf } from './viewing.js';
import { drawTherapist } from './therapist.js';
import { WEEK_MS, cancelInvite, endShare, letIn, loadSharing, makeInvite, sharing } from './store.js';

// ---------------- the sharing cards on the Account page ----------------

/** Goes under the account card: my viewers, the people I follow, and the therapist's card. */
export const sharingSlot = () => '<div id="sharingSlot"></div>';

export async function showSharing(){
  drawSharing();
  await loadSharing();
  drawSharing();
  drawInvite();   // it may turn out to have been accepted already
}

// Coming back to the page after the other person has done something.
export function startSharing(){
  document.addEventListener('visibilitychange', () => {
    if(!document.hidden && document.getElementById('sharingSlot') && !sharing.busy && !sharing.asking) showSharing();
  });
}

const verified = '<span class="share-badge">Verified therapist</span>';
const day = ms => new Date(ms).toLocaleDateString(undefined, { month: 'long', day: 'numeric' });

// A button that does one thing to one record. The key names both, so the one that is working
// can say so and the focus can find its way back.
const button = (key, id, label, working, kind) => `<button type="button" class="btn ${kind || 'btn-ghost'} btn-small"
  data-do="${key}" data-id="${id}" ${sharing.busy ? 'disabled' : ''}>${sharing.busy === key + ' ' + id ? working : label}</button>`;

const row = (name, line, buttons) => `<li class="share-row">
    <div class="share-who"><div class="share-name">${name}</div><div class="share-line">${line}</div></div>
    <div class="share-do">${buttons}</div>
  </li>`;
const sure = (id, title, text, yes) => `<li class="share-row share-sure">
    <div class="share-who"><div class="share-name" id="shareSure" tabindex="-1">${title}</div><div class="share-line">${text}</div></div>
    <div class="share-do">${button('end', id, yes, 'Removing…', 'btn-danger')}${button('keep', id, 'Cancel', '')}</div>
  </li>`;

function viewerRow(v){
  const name = esc(v.viewerName), label = name + (v.therapist ? ' ' + verified : '');
  if(sharing.asking === v.id) return sure(v.id, `Stop sharing with ${name}?`, `${name} won't be able to open your results after this.`, 'Stop sharing');
  if(v.status === 'waiting') return row(label, esc(v.viewerEmail) + '<br>Wants to see your results',
    button('allow', v.id, 'Allow', 'Allowing…', 'btn-primary') + button('end', v.id, 'Decline', 'Declining…'));
  return row(label, esc(v.viewerEmail), button('ask', v.id, 'Remove', ''));
}
const canSend = () => !!navigator.share && window.matchMedia('(pointer: coarse)').matches;
const inviteRow = i => row('Invite link', `Works once, until ${day(i.atMs + WEEK_MS)}`,
  button('copy', i.id, canSend() ? 'Send link' : 'Copy link', '', 'btn-primary') + button('cancel', i.id, 'Cancel', 'Cancelling…'));

function followingRow(f){
  const name = esc(f.ownerName);
  if(sharing.asking === f.id) return sure(f.id, `Stop following ${name}?`, `You won't be able to open ${name}'s results after this.`, 'Stop following');
  if(f.status === 'waiting') return row(name, `Waiting for ${name} to let you in`, button('end', f.id, 'Cancel', 'Cancelling…'));
  return row(name, 'Shares recovery tests with you', button('view', f.id, 'View results', '', 'btn-primary') + button('ask', f.id, 'Remove', ''));
}

const list = rows => (rows.length ? `<ul class="share-list">${rows.join('')}</ul>` : '');

export function drawSharing(){
  const slot = document.getElementById('sharingSlot');
  if(!slot) return;
  const { state, viewers, invites, following, therapist } = sharing;
  const mine = sharing.uid === (account.currentUser && account.currentUser.uid) && state === 'ready';
  const waiting = viewers.filter(v => v.status === 'waiting'), allowed = viewers.filter(v => v.status !== 'waiting');
  const approved = therapist && therapist.status === 'approved';
  slot.innerHTML = `
    ${mine && following.length ? `<section class="auth-card account-card share-card" aria-labelledby="followingTitle">
      <h2 id="followingTitle" tabindex="-1">${approved ? 'Your patients' : 'Shared with you'}</h2>
      ${list(following.map(followingRow))}
    </section>` : ''}
    <section class="auth-card account-card share-card" aria-labelledby="sharingTitle">
      <h2 id="sharingTitle" tabindex="-1">Share your recovery</h2>
      <p class="share-text">Invite family or a therapist to see your results.</p>
      ${mine ? list([...waiting, ...allowed].map(viewerRow).concat(invites.map(inviteRow))) : ''}
      <div id="sharingMessage">${errorBlock(state === 'failed' ? "Couldn't reach the server — check your connection and try again." : sharing.error)}</div>
      <p class="share-said" role="status">${esc(sharing.notice)}</p>
      <div class="auth-actions">
        ${state === 'failed' ? '<button type="button" class="btn btn-ghost" id="sharingRetryBtn">Try again</button>'
          : `<button type="button" class="btn btn-primary" id="inviteBtn" ${mine && !sharing.busy ? '' : 'disabled'}>${sharing.busy === 'invite' ? 'Making a link…' : 'Invite someone'}</button>`}
      </div>
    </section>
    <div id="therapistSlot"></div>`;
  const retry = document.getElementById('sharingRetryBtn');
  if(retry) retry.addEventListener('click', showSharing);
  const invite = document.getElementById('inviteBtn');
  let made = '';
  if(invite) invite.addEventListener('click', () => run('invite', '', async () => { made = await makeInvite(); }, () => {
    sharing.notice = 'Your link is ready. Send it to one person.';
    drawSharing();
    focusRow('copy', made);
  }));
  slot.querySelectorAll('[data-do]').forEach(b => b.addEventListener('click', () => press(b.dataset.do, b.dataset.id)));
  if(mine) drawTherapist();
}

function press(what, id){
  if(what === 'ask' || what === 'keep'){
    sharing.asking = what === 'ask' ? id : '';
    sharing.error = sharing.notice = '';
    drawSharing();
    if(what === 'ask') focusOn('shareSure');
    else focusRow('ask', id);
    return;
  }
  if(what === 'view') return viewResultsOf(sharing.following.find(f => f.id === id));
  if(what === 'copy') return offerLink(id).then(drawSharing).then(() => focusRow('copy', id));
  const work = { allow: letIn, end: endShare, cancel: cancelInvite }[what];
  run(what, id, () => work(id));
}
function focusRow(what, id){
  const el = document.querySelector(`[data-do="${what}"][data-id="${id}"]`);
  if(el) el.focus();
}

async function run(what, id, work, then){
  const uid = account.currentUser.uid;
  sharing.busy = id ? what + ' ' + id : what;
  sharing.error = sharing.notice = '';
  drawSharing();
  let failed = '';
  try{ await work(); }
  catch(e){ failed = reportAuthError(what, e); }
  if(!account.currentUser || account.currentUser.uid !== uid) return;
  sharing.busy = '';
  sharing.error = failed;
  if(!failed) sharing.asking = '';
  drawSharing();
  // The row that was pressed is gone, or says something else now.
  if(failed) id ? focusRow(what, id) : focusOn('inviteBtn');
  else if(then) then();
  else focusOn('sharingTitle');
}

// The phone's own share sheet where there is one, and otherwise the clipboard. A link that
// could not be copied is shown, to be copied by hand.
async function offerLink(code){
  const url = inviteLink(code);
  sharing.error = '';
  try{
    if(canSend()){
      await navigator.share({ url });
      sharing.notice = '';
      return;
    }
    await navigator.clipboard.writeText(url);
    sharing.notice = 'Link copied. Send it to one person.';
  }catch(e){
    // Putting the share sheet away is a choice, and the button brings it back.
    sharing.notice = e && e.name === 'AbortError' ? '' : 'Send this link to one person: ' + url;
  }
}
