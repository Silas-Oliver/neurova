import { account, isStill } from './state.js';
import { profile } from './profile.js';
import { errorBlock } from './errors.js';
import { emailOf, isGuest, memberSinceText } from './user.js';
import { loadSharing, sharing, therapistNotes } from '../sharing/store.js';

function buildExportBlob(sessions, notes){
  const exportObj = {
    email: emailOf(account.currentUser) || null,
    name: account.currentUser.displayName || (profile.cachedProfile && profile.cachedProfile.name) || null,
    memberSince: memberSinceText() || null,
    calibrationBaselineOhms: (profile.cachedProfile && typeof profile.cachedProfile.calibrationBaseline === 'number') ? profile.cachedProfile.calibrationBaseline : null,
    healthyHand: (profile.cachedProfile && profile.cachedProfile.healthyHand) || null,
    termsVersion: (profile.cachedProfile && profile.cachedProfile.termsVersion) || null,
    privacyVersion: (profile.cachedProfile && profile.cachedProfile.privacyVersion) || null,
    canSeeMyResults: sharing.viewers.map(v => ({ name: v.viewerName, email: v.viewerEmail, verifiedTherapist: v.therapist, status: v.status })),
    sharedWithMe: sharing.following.map(f => ({ name: f.ownerName, status: f.status })),
    therapistLicense: sharing.therapist ? { name: sharing.therapist.name, clinic: sharing.therapist.clinic, state: sharing.therapist.state, license: sharing.therapist.license, status: sharing.therapist.status } : null,
    therapistNotes: notes.map(n => ({ patient: n.patientName, text: n.text, writtenAt: n.at.toDate().toISOString(), editedAt: n.editedAt ? n.editedAt.toDate().toISOString() : null })),
    // The session history is the part of the account anyone would actually want back.
    sessions: sessions.map(ses => {
      const out = Object.assign({}, ses);
      // A Firestore Timestamp does not survive JSON.stringify as anything useful,
      // and atMs is already the same instant in a portable form.
      delete out.at;
      if(typeof out.atMs === 'number') out.takenAt = new Date(out.atMs).toISOString();
      return out;
    }),
    sessionCount: sessions.length,
    exportedAt: new Date().toISOString()
  };
  return new Blob([JSON.stringify(exportObj, null, 2)], { type: 'application/json' });
}

async function triggerDownload(blob, filename){
  // An anchor with a download attribute is the desktop answer and does nothing visible
  // on iOS, where WebKit ignores it for blob URLs -- which is why Export my data
  // appeared dead on a phone. The share sheet is the platform's own way to save a file,
  // so try that first where it exists, and fall back to the anchor everywhere else.
  if(navigator.canShare && navigator.share && window.File){
    try{
      const file = new File([blob], filename, { type: blob.type });
      if(navigator.canShare({ files: [file] })){
        await navigator.share({ files: [file], title: filename });
        return;
      }
    }catch(err){
      // Dismissing the sheet is a decision, not a failure -- don't then download behind
      // their back. Anything else falls through to the anchor.
      if(err && err.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Revoking immediately can cancel the download on some browsers before it has read
  // the blob, so give it a moment.
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// The button and the message are looked up each time, because the panel can be redrawn
// while an export is running.
export function showExportState(){
  const btn = document.getElementById('exportDataBtn');
  if(!btn) return;
  // aria-disabled rather than disabled, which would drop the keyboard focus.
  btn.setAttribute('aria-disabled', String(account.exportBusy));
  btn.textContent = account.exportBusy ? 'Preparing export…' : 'Export my data';
}
export function showAccountError(text){
  account.accountError = text;
  const slot = document.getElementById('accountMessage');
  if(slot) slot.innerHTML = errorBlock(text);
}

// Either everything is in the file or there is no file: one with the history missing
// would look like a complete copy.
export async function exportMyData(){
  if(account.exportBusy) return;
  const uid = account.currentUser.uid;
  account.exportBusy = true;
  showAccountError('');
  showExportState();
  try{
    // From the server and not the local copy, so an export made offline fails here
    // instead of quietly holding only what this browser had kept.
    const snap = await account.db.collection('users').doc(uid).get({ source: 'server' });
    const sessions = await window.Neurova.loadSessions(5000);
    let notes = [];
    if(!isGuest()){
      if(!await loadSharing()) throw new Error('Sharing could not be read');
      notes = (await therapistNotes(uid).get({ source: 'server' })).docs.map(doc => doc.data());
    }
    if(!isStill(uid)) return;
    if(!Array.isArray(sessions)) throw new Error('Session history could not be read');
    profile.cachedProfile = snap.exists ? snap.data() : {};
    await triggerDownload(buildExportBlob(sessions, notes), 'neurova-account-data.json');
  }catch(e){
    console.error('Export failed:', e);
    if(isStill(uid)) showAccountError('Export failed — please check your connection and try again.');
  }finally{
    if(isStill(uid)){ account.exportBusy = false; showExportState(); }
  }
}
