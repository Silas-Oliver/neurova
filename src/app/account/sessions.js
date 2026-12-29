import { NETWORK_TIMEOUT_MS, account, withTimeout } from './state.js';
import { forgetAccountSummary } from './summary.js';

// ---------------- session history ----------------
//
// Every calibration and contact test is a dated record under the signed-in user, in the
// subcollection the security rule's {document=**} wildcard already covers. Writes are
// fire-and-forget: a session that fails to save must never interrupt a test that has
// already been run on someone's arm.
window.Neurova.logSession = async function(session){
  if(!account.firebaseReady || !account.currentUser || !account.db) return false;
  try{
    await account.db.collection('users').doc(account.currentUser.uid).collection('sessions').add(
      Object.assign({}, session, { at: firebase.firestore.FieldValue.serverTimestamp() })
    );
    forgetAccountSummary();
    return true;
  }catch(e){
    console.error('Logging session failed:', e);
    return false;
  }
};

// Dev only, both of these. The gate is inside each function rather than wrapped around
// the pair: unlocking is async, so a check while the site is starting runs before
// the flag is set, and these would simply not exist on the visit that unlocks dev mode.
const devUnlocked = () => {
  try{ return localStorage.getItem('nv.dev') === '1'; }catch(e){ return false; }
};

// Writes with an explicit time rather than the server clock, so seeded rows can be
// spread across past weeks. Real logging never takes this path.
window.Neurova.seedSession = async function(session, atMs){
  if(!devUnlocked()) return false;
  if(!account.firebaseReady || !account.currentUser || !account.db) return false;
  try{
    await account.db.collection('users').doc(account.currentUser.uid).collection('sessions').add(
      Object.assign({}, session, {
        at: firebase.firestore.Timestamp.fromMillis(Number(atMs) || Date.now())
      })
    );
    return true;
  }catch(e){ console.error('Seeding session failed:', e); return false; }
};

// Removes specific sessions by id, so the dev panel can clear rows it seeded without
// touching anything genuine.
window.Neurova.deleteSessionsByIds = async function(ids){
  if(!devUnlocked()) return 0;
  if(!account.firebaseReady || !account.currentUser || !account.db) return 0;
  if(!Array.isArray(ids) || !ids.length) return 0;
  const col = account.db.collection('users').doc(account.currentUser.uid).collection('sessions');
  let n = 0;
  for(let i = 0; i < ids.length; i += 300){
    const batch = account.db.batch();
    ids.slice(i, i + 300).forEach(id => { batch.delete(col.doc(id)); n++; });
    await batch.commit();
  }
  forgetAccountSummary();
  return n;
};

// Oldest first, for charting. Null when nobody is signed in, an empty list only for an
// account that really has no sessions, and it throws when the read fails: a caller must
// never be left to mistake "could not reach it" for "nothing there".
window.Neurova.loadSessions = async function(max){
  if(!account.firebaseReady || !account.currentUser || !account.db) return null;
  try{
    const snap = await withTimeout(account.db.collection('users').doc(account.currentUser.uid).collection('sessions')
      .orderBy('at', 'desc').limit(max || 200).get(), NETWORK_TIMEOUT_MS * 2);
    // Offline, Firestore answers from its local copy, and an empty copy looks exactly
    // like an empty account.
    if(snap.empty && snap.metadata && snap.metadata.fromCache){
      throw Object.assign(new Error('Offline, with no local copy of the sessions'), { code: 'unavailable' });
    }
    const out = [];
    snap.forEach(doc => {
      // A session the server has not confirmed yet has no time without the estimate.
      const d = doc.data({ serverTimestamps: 'estimate' });
      out.push(Object.assign({ id: doc.id }, d, {
        atMs: (d.at && typeof d.at.toMillis === 'function') ? d.at.toMillis() : null
      }));
    });
    return out.reverse();
  }catch(e){
    console.error('Loading sessions failed:', e);
    throw e;
  }
};
