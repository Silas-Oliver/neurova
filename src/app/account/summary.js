import { account } from './state.js';
import { profile } from './profile.js';

export const summary = {
  // What the account actually holds. Read when the Account page is on screen and cached,
  // because renderSignedIn runs on every state change -- opening the delete confirmation,
  // cancelling it -- and none of those should re-read the history. null means not read
  // yet; 'failed' means the read did not come back, so the panel can say so rather than
  // show a confident zero.
  accountSummary: null,
  summaryRead: 0,   // numbers each read, so an outdated reply is dropped
  accountSummaryPending: false
};

// The history has changed, so the figures have to be read again.
export function forgetAccountSummary(){
  summary.accountSummary = null;
  summary.accountSummaryPending = false;
  summary.summaryRead++;
  if(document.getElementById('accountSummary')) ensureAccountSummary();
}

// again reads a summary that is already there once more, leaving the old one up meanwhile.
export async function ensureAccountSummary(again){
  if((summary.accountSummary !== null && !again) || summary.accountSummaryPending) return;
  if(!document.body.classList.contains('on-account')) return;
  summary.accountSummaryPending = true;
  const read = ++summary.summaryRead;
  let next = 'failed';
  try{
    const sessions = await window.Neurova.loadSessions(5000);
    if(Array.isArray(sessions)){
      // loadSessions ends on out.reverse(), so the array is oldest-first and the most
      // recent session is the LAST element. Reading [0] would report the first session
      // this account ever logged as the latest one.
      const latest = sessions.length ? sessions[sessions.length - 1] : null;
      next = {
        count: sessions.length,
        lastMs: (latest && typeof latest.atMs === 'number') ? latest.atMs : null
      };
    }
  }catch(e){ console.error('Account summary unavailable:', e); }
  if(read !== summary.summaryRead) return;
  summary.accountSummaryPending = false;
  if(next === 'failed' && summary.accountSummary) return;
  summary.accountSummary = next;
  showAccountFigures();
}

// Three states per figure: still reading, read failed, and a real answer. A failed read
// shows a dash rather than a zero, because "0 sessions" and "we could not ask" are very
// different things to tell someone about their own history.
export function accountFigures(){
  const sum = summary.accountSummary;
  const baseline = profile.cachedProfile && profile.cachedProfile.calibrationBaseline;
  return {
    sessions: sum === null ? '…' : sum === 'failed' ? '—' : String(sum.count),
    last: sum === null ? '…' : sum === 'failed' ? '—'
      : sum.count ? (fmtSessionWhen(sum.lastMs) || '—') : 'None yet',
    baseline: typeof baseline === 'number' ? window.Neurova.formatOhms(baseline)
      : profile.cachedProfile ? 'Not set' : account.calibLoadFailed ? '—' : '…'
  };
}

// Updates the figures in place. Redrawing the whole panel would empty a password being
// typed to confirm a deletion.
export function showAccountFigures(){
  const figures = accountFigures();
  document.querySelectorAll('#accountSummary [data-figure]').forEach(el => {
    el.textContent = figures[el.dataset.figure];
  });
}

function fmtSessionWhen(ms){
  if(typeof ms !== 'number' || !isFinite(ms)) return null;
  // Calendar days, not elapsed hours: yesterday evening is yesterday, even this morning.
  const midnight = t => new Date(t).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(Date.now()) - midnight(ms)) / 86400000);
  if(days <= 0) return 'Today';
  if(days === 1) return 'Yesterday';
  if(days < 30) return days + ' days ago';
  return new Date(ms).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}
