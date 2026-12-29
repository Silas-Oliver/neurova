import { FROM_SERVER } from '../account/delete.js';
import { NETWORK_TIMEOUT_MS, account, isStill, withTimeout } from '../account/state.js';

// ---------------- who can see whose results ----------------
//
// Three small collections, all guarded by server/firestore/firestore.rules:
//   invites     a link the owner has made and nobody has used
//   shares      one viewer of one owner: 'waiting' until the owner lets them in
//   therapists  a license sent in for us to check
export const sharing = {
  uid: null,          // whose lists these are
  state: 'idle',      // 'idle' | 'loading' | 'ready' | 'failed'
  invites: [],        // links nobody has used yet
  viewers: [],        // people who can see, or want to see, my results
  following: [],      // people whose results I can see, or have asked to
  therapist: null,    // my own license record
  busy: '',           // the button that is working, by its key
  asking: '',         // the row that is asking to be sure
  error: '',
  notice: ''
};

export const WEEK_MS = 7 * 864e5;
const inTime = work => withTimeout(work, NETWORK_TIMEOUT_MS);
const shares = () => account.db.collection('shares');
const invites = () => account.db.collection('invites');
const records = snap => snap.docs.map(doc => Object.assign({ id: doc.id }, doc.data(), { atMs: millis(doc.data().at) }));
const millis = at => (at && typeof at.toMillis === 'function' ? at.toMillis() : Date.now());
const byName = field => (a, b) => a[field].localeCompare(b[field]);
const now = () => firebase.firestore.FieldValue.serverTimestamp();

export function forgetSharing(){
  Object.assign(sharing, {
    uid: null, state: 'idle', invites: [], viewers: [], following: [], therapist: null,
    busy: '', asking: '', error: '', notice: ''
  });
}

// Read afresh from the server, so somebody who was let in or removed on another device is
// shown as they stand now. True once it has been.
let loadCount = 0;
export async function loadSharing(){
  const uid = account.currentUser.uid, load = ++loadCount;
  if(sharing.uid !== uid) forgetSharing();
  sharing.uid = uid;
  if(sharing.state !== 'ready') sharing.state = 'loading';
  let found;
  try{
    found = await inTime(Promise.all([
      invites().where('owner', '==', uid).get(FROM_SERVER),
      shares().where('owner', '==', uid).get(FROM_SERVER),
      shares().where('viewer', '==', uid).get(FROM_SERVER),
      account.db.collection('therapists').doc(uid).get(FROM_SERVER)
    ]));
  }catch(e){
    console.error('Loading sharing failed:', e);
    if(load === loadCount && isStill(uid) && sharing.state !== 'ready') sharing.state = 'failed';
    return false;
  }
  if(load !== loadCount || !isStill(uid)) return false;
  const made = records(found[0]);
  sharing.invites = made.filter(i => Date.now() - i.atMs < WEEK_MS).sort((a, b) => a.atMs - b.atMs);
  sharing.viewers = records(found[1]).sort(byName('viewerName'));
  sharing.following = records(found[2]).sort(byName('ownerName'));
  sharing.therapist = found[3].exists ? found[3].data() : null;
  sharing.state = 'ready';
  // Neither of these is worth a word if it fails: the next visit does it again.
  made.filter(i => !sharing.invites.includes(i)).forEach(i => invites().doc(i.id).delete().catch(() => {}));
  correctLabels();
  return true;
}

// The verified label on my shares follows what we decided about my license.
function correctLabels(){
  const approved = !!sharing.therapist && sharing.therapist.status === 'approved';
  sharing.following.filter(s => s.therapist !== approved).forEach(s => {
    const change = approved ? { therapist: true, viewerName: sharing.therapist.name } : { therapist: false };
    shares().doc(s.id).update(change).then(() => Object.assign(s, change), () => {});
  });
}

// ---------------- the owner ----------------

export async function makeInvite(){
  const code = Array.from(crypto.getRandomValues(new Uint8Array(20)), b => b.toString(16).padStart(2, '0')).join('');
  const invite = { owner: account.currentUser.uid, ownerName: account.currentUser.displayName.slice(0, 100) };
  await inTime(invites().doc(code).set(Object.assign({ at: now() }, invite)));
  sharing.invites.push(Object.assign({ id: code, atMs: Date.now() }, invite));
  return code;
}
export async function cancelInvite(id){
  await inTime(invites().doc(id).delete());
  sharing.invites = sharing.invites.filter(i => i.id !== id);
}
export async function letIn(id){
  await inTime(shares().doc(id).update({ status: 'allowed' }));
  sharing.viewers.find(v => v.id === id).status = 'allowed';
}

// Either side can end a share, whether or not it had been allowed.
export async function endShare(id){
  await inTime(shares().doc(id).delete());
  sharing.viewers = sharing.viewers.filter(s => s.id !== id);
  sharing.following = sharing.following.filter(s => s.id !== id);
}

// ---------------- the person invited ----------------

// Null when the link has been used, has run out or never existed: the database does not say
// which.
export async function readInvite(code){
  try{
    const snap = await inTime(invites().doc(code).get(FROM_SERVER));
    return snap.exists ? Object.assign({ id: code }, snap.data()) : null;
  }catch(e){
    if(e && e.code === 'permission-denied') return null;
    throw e;
  }
}

// The database goes by the sign-in token, which can be an hour behind on whether the address
// has been confirmed.
async function upToDateToken(){
  const token = await inTime(account.currentUser.getIdTokenResult());
  if(!token.claims || !token.claims.email_verified) await inTime(account.currentUser.getIdToken(true));
}

// The share goes in and the invite goes out in one step, which is what makes a link work once.
export async function acceptInvite(invite){
  const user = account.currentUser;
  const approved = !!sharing.therapist && sharing.therapist.status === 'approved';
  const share = {
    owner: invite.owner, ownerName: invite.ownerName, viewer: user.uid,
    viewerName: approved ? sharing.therapist.name : user.displayName.slice(0, 100), viewerEmail: user.email,
    therapist: approved, invite: invite.id, status: 'waiting'
  };
  const id = invite.owner + '_' + user.uid;
  await upToDateToken();
  const step = account.db.batch();
  step.set(shares().doc(id), Object.assign({ at: now() }, share));
  step.delete(invites().doc(invite.id));
  await inTime(step.commit());
  sharing.following.push(Object.assign({ id, atMs: Date.now() }, share));
}

// ---------------- a therapist's license ----------------

export async function sendLicense(license){
  const record = Object.assign({ email: account.currentUser.email, status: 'waiting' }, license);
  await upToDateToken();
  await inTime(account.db.collection('therapists').doc(account.currentUser.uid).set(Object.assign({ at: now() }, record)));
  sharing.therapist = record;
}
export async function withdrawLicense(){
  await inTime(account.db.collection('therapists').doc(account.currentUser.uid).delete());
  sharing.therapist = null;
}

// ---------------- leaving ----------------

// Everything above that names this account, for when it is deleted. Not limited to what is on
// screen, which may be out of date.
export async function deleteSharing(uid){
  const found = await inTime(Promise.all([
    invites().where('owner', '==', uid).get(FROM_SERVER),
    shares().where('owner', '==', uid).get(FROM_SERVER),
    shares().where('viewer', '==', uid).get(FROM_SERVER)
  ]));
  const refs = found.flatMap(snap => snap.docs.map(doc => doc.ref));
  refs.push(account.db.collection('therapists').doc(uid));
  for(let i = 0; i < refs.length; i += 300){
    await inTime(account.db.runTransaction(async tx => { refs.slice(i, i + 300).forEach(ref => tx.delete(ref)); }));
  }
}

// The recovery tests of someone who has let this account in, oldest first.
export async function loadSharedSessions(uid){
  const snap = await withTimeout(account.db.collection('users').doc(uid).collection('sessions')
    .where('type', '==', 'recovery').orderBy('at', 'desc').limit(5000).get(FROM_SERVER), NETWORK_TIMEOUT_MS * 2);
  return records(snap).reverse();
}
