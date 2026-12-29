import { fire, inTime, now } from './firebase.js';
import { measureChange } from '../../src/app/data/change.js';
import { PRIVACY_VERSION, TERMS_VERSION } from '../../src/app/account/versions.js';

// Everything the clinic site reads and writes. What each person may see is decided by
// server/firestore/firestore.rules, not here.
const FROM_SERVER = { source: 'server' };
const DAY = 864e5;
const QUIET_DAYS = 14;      // this long without a test puts a patient under "Needs a look"
const shares = () => fire.db.collection('shares');
const therapist = uid => fire.db.collection('therapists').doc(uid);
const millis = at => (at && typeof at.toMillis === 'function' ? at.toMillis() : Date.now());
const record = doc => ({ ...doc.data(), id: doc.id, atMs: millis(doc.data().at) });

// ---------------- the account ----------------

export async function loadAccount(uid) {
  const [profile, license] = await inTime(Promise.all([
    fire.db.collection('users').doc(uid).get(FROM_SERVER), therapist(uid).get(FROM_SERVER)
  ]));
  return {
    agreed: !!(profile.exists && profile.data().termsVersion),
    license: license.exists ? license.data() : null
  };
}
export const agree = user => inTime(fire.db.collection('users').doc(user.uid).set({
  email: user.email, name: user.displayName || '', termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION, termsAcceptedAt: now()
}, { merge: true }));

// The database goes by the sign-in token, which can be behind on whether the email address
// has been confirmed.
async function upToDateToken(user) {
  const token = await inTime(user.getIdTokenResult());
  if (!token.claims?.email_verified) await inTime(user.getIdToken(true));
}

/** An email to us, through server/contact. */
export async function postNote(note) {
  // A page that cannot get through is told so by fetch in words of its own.
  const answer = await inTime(fetch(window.NEUROVA_CONTACT_URL, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(note)
  }).catch(() => { throw { code: 'unavailable' }; }));
  if (!answer.ok) throw { code: answer.status === 429 ? 'limit' : '' };
}

// The note to us first. If the record then fails, sending again repeats the note under the
// same id, which the contact server takes for the one it has. The other way round, a license
// could be waiting that nobody was told about.
export async function sendLicense(user, license, noteId) {
  await postNote({
    id: noteId, name: license.name, email: user.email,
    message: ['Therapist license to check', '', 'Name: ' + license.name, 'Clinic: ' + license.clinic, 'State: ' + license.state,
      'License: ' + license.license, 'Account id: ' + user.uid].join('\n')
  });
  const saved = { ...license, email: user.email, status: 'waiting' };
  await upToDateToken(user);
  await inTime(therapist(user.uid).set({ ...saved, at: now() }));
  return saved;
}
export const withdrawLicense = uid => inTime(therapist(uid).delete());

// ---------------- patients ----------------

export async function loadDesk(uid, license) {
  const [found, notes] = await inTime(Promise.all([
    shares().where('viewer', '==', uid).get(FROM_SERVER), therapist(uid).collection('notes').get(FROM_SERVER)
  ]));
  const mine = found.docs.map(record).sort((a, b) => a.ownerName.localeCompare(b.ownerName));
  // The verified label on each share follows what was decided about the license.
  mine.filter(s => !s.therapist).forEach(s => {
    shares().doc(s.id).update({ therapist: true, viewerName: license.name }).catch(() => {});
  });
  return { shares: mine, notes: notes.docs.map(asNote).sort(newestFirst) };
}

/** A patient's recovery tests, oldest first. The ones made on the site's simulator are no
    measurement of anybody, so they are left out. */
export async function loadTests(patient) {
  const found = await inTime(fire.db.collection('users').doc(patient).collection('sessions')
    .where('type', '==', 'recovery').orderBy('at', 'desc').limit(5000).get(FROM_SERVER), 24000);
  return found.docs.map(record).filter(t => !t.simulated && !t.devSeed).reverse();
}

export const FIGURES = [
  { key: 'musclePercent', name: 'Muscle' },
  { key: 'movementPercent', name: 'Movement' }
];
export const valueOf = (test, key) => (typeof test[key] === 'number' ? test[key] : null);

/** What the list and the chart say about one patient. */
export function readChart(tests) {
  const figures = FIGURES.map(({ key, name }) => {
    const measured = tests.filter(t => valueOf(t, key) !== null);
    return {
      key, name,
      latest: measured.length ? Math.round(valueOf(measured.at(-1), key)) : null,
      change: measureChange(tests.map(t => ({ atMs: t.atMs, value: valueOf(t, key) })))
    };
  });
  const lastMs = tests.length ? tests.at(-1).atMs : null;
  const quietDays = lastMs === null ? null : daysAgo(lastMs);
  const down = figures.filter(f => f.change?.state === 'down');
  return { figures, lastMs, quietDays, down, quiet: quietDays !== null && quietDays >= QUIET_DAYS };
}
export function daysAgo(ms) {
  const midnight = when => new Date(when).setHours(0, 0, 0, 0);
  return Math.max(0, Math.round((midnight(Date.now()) - midnight(ms)) / DAY));
}

export const endShare = id => inTime(shares().doc(id).delete());

// ---------------- invites ----------------

/** The code in whatever was pasted: the whole link, or the code by itself. */
export const codeIn = text => (/(?:invite=|^)([0-9a-f]{24,64})(?:[&#]|$)/.exec(text.trim()) || [])[1] || '';

/** Null when the invite has been used, has run out or never existed. */
export async function readInvite(code) {
  try {
    const found = await inTime(fire.db.collection('invites').doc(code).get(FROM_SERVER));
    return found.exists ? { id: code, ...found.data() } : null;
  } catch (e) {
    if (e.code === 'permission-denied') return null;
    throw e;
  }
}

// The share goes in and the invite goes out in one step, which is what makes a link work once.
export async function acceptInvite(user, license, invite) {
  const id = invite.owner + '_' + user.uid;
  const share = {
    owner: invite.owner, ownerName: invite.ownerName, viewer: user.uid, viewerName: license.name, viewerEmail: user.email,
    therapist: true, invite: invite.id, status: 'waiting'
  };
  await upToDateToken(user);
  const step = fire.db.batch();
  step.set(shares().doc(id), { ...share, at: now() });
  step.delete(fire.db.collection('invites').doc(invite.id));
  await inTime(step.commit());
  return { ...share, id, atMs: Date.now() };
}

// ---------------- private notes ----------------

const newestFirst = (a, b) => b.atMs - a.atMs;
const asNote = doc => ({ ...record(doc), editedMs: doc.data().editedAt ? millis(doc.data().editedAt) : null });
const notesOf = uid => therapist(uid).collection('notes');

export async function addNote(uid, id, patient, text) {
  const note = { patient: patient.uid, patientName: patient.name, text };
  await inTime(notesOf(uid).doc(id).set({ ...note, at: now() }));
  return { ...note, id, atMs: Date.now(), editedMs: null };
}
export const editNote = (uid, id, text) => inTime(notesOf(uid).doc(id).update({ text, editedAt: now() }));
export const deleteNote = (uid, id) => inTime(notesOf(uid).doc(id).delete());
