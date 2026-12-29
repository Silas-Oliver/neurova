// Tries the database rules against a pretend database, with the same saves the site makes.
// Nothing here touches the real one.
import { readFile } from 'node:fs/promises';
import { after, before, beforeEach, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  Timestamp, addDoc, collection, deleteDoc, deleteField, doc, getDoc, getDocs, limit, orderBy, query,
  runTransaction, serverTimestamp, setDoc, updateDoc, where, writeBatch
} from 'firebase/firestore';

let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-neurova',
    firestore: { rules: await readFile(new URL('./firestore.rules', import.meta.url), 'utf8') }
  });
});
after(() => env?.cleanup());
beforeEach(() => env.clearFirestore());

const person = (uid, more) => env.authenticatedContext(uid, {
  email: `${uid}@example.com`, email_verified: true, firebase: { sign_in_provider: 'password' }, ...more
}).firestore();
const as = uid => person(uid);
const guest = () => env.authenticatedContext('guest', { firebase: { sign_in_provider: 'anonymous' } }).firestore();
const stranger = () => env.unauthenticatedContext().firestore();
// Puts something in place without asking the rules.
const given = (path, data) => env.withSecurityRulesDisabled(c => setDoc(doc(c.firestore(), path), data));
const merge = (db, path, data) => setDoc(doc(db, path), data, { merge: true });

const hand = { takenAtMs: 1798000000000, emgRise: 210.4, emgRest: 88.2, emgNoise: 3.1, clenchesSeen: 5, flexSpan: 0.8, flexStraight: 612, flexBent: 341 };
const board = { fixedResistorOhms: 100000, adcReferenceV: 5 };
const calibration = () => ({ type: 'calibration', baselineOhms: 109000, ...board, at: serverTimestamp() });
const contact = () => ({
  type: 'contact', verdict: 'GOOD', goodCount: 8, poorCount: 1, noneCount: 1, avgResistanceOhms: 121000.5,
  baselineOhms: 109000, baselineSource: 'measured', ...board, at: serverTimestamp()
});
const recovery = () => ({
  type: 'recovery', emgRise: 120.2, emgRest: 80, emgNoise: 2, clenchesSeen: 5, flexSpan: 0.4, flexStraight: 610, flexBent: 450,
  musclePercent: 57.1, movementPercent: 50, healthyEmgRise: 210.4, healthyFlexSpan: 0.8, healthyTakenAtMs: 1798000000000,
  contactVerdict: 'EXCELLENT', avgResistanceOhms: 101000, simulated: false, ...board, at: serverTimestamp()
});
const signUp = () => ({
  email: 'someone@example.com', name: 'Someone', createdAt: serverTimestamp(),
  termsVersion: '1.0', privacyVersion: '2026-11-17', termsAcceptedAt: serverTimestamp()
});

// ---------------- everything the site does still works ----------------

test('signing up, by email, by Google and in two steps', async () => {
  await assertSucceeds(merge(as('a'), 'users/a', signUp()));
  await assertSucceeds(merge(as('b'), 'users/b', { email: 'b@example.com', name: 'B', createdAt: serverTimestamp() }));
  await assertSucceeds(merge(as('b'), 'users/b', { termsVersion: '1.0', privacyVersion: '2026-11-17', termsAcceptedAt: serverTimestamp() }));
  await assertSucceeds(merge(as('b'), 'users/b', { email: 'b@example.com', name: 'B' }));
});

test('saving a baseline and a healthy hand, with an account or as a guest', async () => {
  for (const [db, uid] of [[as('a'), 'a'], [guest(), 'guest']]) {
    await assertSucceeds(merge(db, `users/${uid}`, { calibrationBaseline: 109000, calibrationSavedAt: serverTimestamp() }));
    await assertSucceeds(merge(db, `users/${uid}`, { healthyHand: hand }));
    await assertSucceeds(merge(db, `users/${uid}`, { healthyHand: { ...hand, emgRise: 220 } }));
    await assertSucceeds(merge(db, `users/${uid}`, { healthyHandSimulated: hand }));
  }
});

test('saving and reading back all three kinds of test', async () => {
  const mine = collection(as('a'), 'users/a/sessions');
  for (const session of [calibration(), contact(), recovery()]) await assertSucceeds(addDoc(mine, session));
  await assertSucceeds(addDoc(mine, { ...contact(), verdict: 'NONE', avgResistanceOhms: null, baselineOhms: null, baselineSource: null }));
  await assertSucceeds(getDocs(query(mine, orderBy('at', 'desc'), limit(200))));
});

test('sample tests from the developer panel, dated in the past', async () => {
  await assertSucceeds(addDoc(collection(as('a'), 'users/a/sessions'),
    { type: 'recovery', musclePercent: 40, movementPercent: 50, devSeed: true, at: Timestamp.fromMillis(Date.now() - 6e9) }));
});

test('deleting an account, tests first', async () => {
  await given('users/a', { name: 'A' });
  await given('users/a/sessions/1', { type: 'contact' });
  const db = as('a');
  await assertSucceeds(runTransaction(db, async tx => { tx.delete(doc(db, 'users/a/sessions/1')); }));
  await assertSucceeds(runTransaction(db, async tx => { tx.delete(doc(db, 'users/a')); }));
});

test('an account with older, unknown fields can still save', async () => {
  await given('users/a', { name: 7, somethingOld: 'kept' });
  await assertSucceeds(merge(as('a'), 'users/a', { calibrationBaseline: 109000, calibrationSavedAt: serverTimestamp() }));
  await assertSucceeds(updateDoc(doc(as('a'), 'users/a'), { calibrationBaseline: deleteField() }));
});

test('the same save arriving twice', async () => {
  const session = doc(as('a'), 'users/a/sessions/1');
  await assertSucceeds(setDoc(session, contact()));
  await assertSucceeds(setDoc(session, contact()));
});

// ---------------- nobody reaches anybody else ----------------

test('other people and signed-out visitors cannot read, write or delete an account', async () => {
  await given('users/a', { name: 'A' });
  await given('users/a/sessions/1', { type: 'contact', at: Timestamp.now() });
  for (const db of [as('b'), guest(), stranger()]) {
    await assertFails(getDoc(doc(db, 'users/a')));
    await assertFails(getDocs(collection(db, 'users')));
    await assertFails(getDocs(collection(db, 'users/a/sessions')));
    await assertFails(getDoc(doc(db, 'users/a/sessions/1')));
    await assertFails(merge(db, 'users/a', { name: 'Not A' }));
    await assertFails(addDoc(collection(db, 'users/a/sessions'), contact()));
    await assertFails(deleteDoc(doc(db, 'users/a/sessions/1')));
    await assertFails(deleteDoc(doc(db, 'users/a')));
  }
});

test('places the site does not use are closed, even to the account itself', async () => {
  await assertFails(setDoc(doc(as('a'), 'users/a/files/1'), { any: 'thing' }));
  await assertFails(setDoc(doc(as('a'), 'elsewhere/1'), { any: 'thing' }));
  await assertFails(getDoc(doc(as('a'), 'elsewhere/1')));
});

// ---------------- nothing unsound gets in ----------------

test('an account takes only the fields the site uses, of the right kind', async () => {
  const wrong = [
    { role: 'admin' }, { name: 5 }, { name: 'x'.repeat(501) }, { email: 'x'.repeat(321) }, { createdAt: 'today' },
    { calibrationBaseline: '109000' }, { calibrationBaseline: null }, { termsVersion: 1 },
    { healthyHand: 'strong' }, { healthyHand: { emgRise: 1 } }, { healthyHand: { ...hand, note: 'x' } },
    { healthyHand: { ...hand, flexSpan: '0.8' } }, { healthyHandSimulated: { ...hand, emgNoise: 'low' } }
  ];
  for (const data of wrong) await assertFails(setDoc(doc(as('a'), 'users/a'), data));
  await given('users/a', { name: 'A' });
  for (const data of wrong) await assertFails(merge(as('a'), 'users/a', data));
});

test('a test takes only the fields the site uses, of the right kind', async () => {
  const mine = collection(as('a'), 'users/a/sessions');
  const wrong = [
    { type: 'other' }, { note: 'x'.repeat(5000) }, { verdict: 'x'.repeat(41) }, { goodCount: '8' }, { avgResistanceOhms: 'low' },
    { musclePercent: null }, { simulated: 'no' }, { at: 'today' }, { at: Timestamp.fromMillis(Date.now() + 3 * 864e5) }
  ];
  for (const change of wrong) await assertFails(addDoc(mine, { ...contact(), ...change }));
  await assertFails(addDoc(mine, { type: 'contact' }));
  await assertFails(addDoc(mine, { at: serverTimestamp() }));
});

test('a saved result cannot be rewritten', async () => {
  const session = doc(as('a'), 'users/a/sessions/1');
  await assertSucceeds(setDoc(session, recovery()));
  await assertFails(updateDoc(session, { musclePercent: 100 }));
  await assertFails(updateDoc(session, { at: Timestamp.fromMillis(0) }));
  await assertFails(setDoc(session, { ...recovery(), musclePercent: 100 }));
});

// ---------------- sharing results ----------------

const CODE = 'c'.repeat(32), DAY = 864e5;
const invite = (more) => ({ owner: 'a', ownerName: 'A', at: serverTimestamp(), ...more });
const share = (viewer, more) => ({
  owner: 'a', ownerName: 'A', viewer, viewerName: viewer.toUpperCase(), viewerEmail: `${viewer}@example.com`,
  therapist: false, invite: CODE, status: 'waiting', at: serverTimestamp(), ...more
});
// What the site does when someone accepts: the share in, the invite gone, in one step.
const accept = (db, viewer, more) => {
  const batch = writeBatch(db);
  batch.set(doc(db, `shares/a_${viewer}`), share(viewer, more));
  batch.delete(doc(db, `invites/${CODE}`));
  return batch.commit();
};
const freshInvite = () => given(`invites/${CODE}`, invite({ at: Timestamp.now() }));
const letIn = viewer => given(`shares/a_${viewer}`, share(viewer, { status: 'allowed', at: Timestamp.now() }));
const recoveryTests = db => query(collection(db, 'users/a/sessions'), where('type', '==', 'recovery'), orderBy('at', 'desc'), limit(5000));

test('sharing from start to finish', async () => {
  await given('users/a/sessions/1', { ...recovery(), at: Timestamp.now() });
  await given('users/a/sessions/2', { ...contact(), at: Timestamp.now() });
  await assertSucceeds(setDoc(doc(as('a'), `invites/${CODE}`), invite()));
  for (const db of [stranger(), guest(), as('b')]) await assertSucceeds(getDoc(doc(db, `invites/${CODE}`)));
  await assertSucceeds(getDocs(query(collection(as('a'), 'invites'), where('owner', '==', 'a'))));

  await assertSucceeds(accept(as('b'), 'b'));
  await assertFails(getDocs(recoveryTests(as('b'))));
  await assertSucceeds(getDocs(query(collection(as('b'), 'shares'), where('viewer', '==', 'b'))));
  await assertSucceeds(getDocs(query(collection(as('a'), 'shares'), where('owner', '==', 'a'))));

  await assertSucceeds(updateDoc(doc(as('a'), 'shares/a_b'), { status: 'allowed' }));
  await assertSucceeds(getDocs(recoveryTests(as('b'))));
  await assertSucceeds(deleteDoc(doc(as('a'), 'shares/a_b')));
  await assertFails(getDocs(recoveryTests(as('b'))));
});

test('someone let in sees the recovery tests and nothing else, and changes nothing', async () => {
  await given('users/a', { name: 'A' });
  await given('users/a/sessions/1', { ...recovery(), at: Timestamp.now() });
  await given('users/a/sessions/2', { ...contact(), at: Timestamp.now() });
  await given('users/c/sessions/1', { ...recovery(), at: Timestamp.now() });
  await letIn('b');
  const db = as('b');
  await assertSucceeds(getDoc(doc(db, 'users/a/sessions/1')));
  await assertFails(getDoc(doc(db, 'users/a/sessions/2')));
  await assertFails(getDocs(collection(db, 'users/a/sessions')));
  await assertFails(getDoc(doc(db, 'users/a')));
  await assertFails(getDoc(doc(db, 'users/c/sessions/1')));
  await assertFails(addDoc(collection(db, 'users/a/sessions'), recovery()));
  await assertFails(updateDoc(doc(db, 'users/a/sessions/1'), { at: serverTimestamp() }));
  await assertFails(deleteDoc(doc(db, 'users/a/sessions/1')));
  // Letting someone in does not let the owner see theirs, or a third person see anything.
  await given('users/b/sessions/1', { ...recovery(), at: Timestamp.now() });
  await assertFails(getDoc(doc(as('a'), 'users/b/sessions/1')));
  for (const other of [as('c'), guest(), stranger()]) await assertFails(getDoc(doc(other, 'users/a/sessions/1')));
});

test('nobody lets themselves in', async () => {
  await freshInvite();
  await assertFails(accept(as('b'), 'b', { status: 'allowed' }));
  await assertSucceeds(accept(as('b'), 'b'));
  await assertFails(updateDoc(doc(as('b'), 'shares/a_b'), { status: 'allowed' }));
  await assertFails(updateDoc(doc(as('c'), 'shares/a_b'), { status: 'allowed' }));
  await assertFails(updateDoc(doc(as('a'), 'shares/a_b'), { viewer: 'c' }));
  await assertFails(updateDoc(doc(as('a'), 'shares/a_b'), { status: 'allowed', viewerName: 'Someone else' }));
});

test('an invite works once, for a week, and for nobody without a confirmed email', async () => {
  await assertFails(accept(as('b'), 'b'));
  await freshInvite();
  await assertFails(accept(person('b', { email_verified: false }), 'b'));
  await assertFails(accept(guest(), 'guest'));
  await assertFails(accept(as('a'), 'a'));
  // Not without using the invite up, and not using it up without the share.
  await assertFails(setDoc(doc(as('b'), 'shares/a_b'), share('b')));
  await assertFails(deleteDoc(doc(as('b'), `invites/${CODE}`)));
  await assertSucceeds(accept(as('b'), 'b'));
  await assertFails(accept(as('c'), 'c'));
  await given(`invites/${CODE}`, invite({ at: Timestamp.fromMillis(Date.now() - 8 * DAY) }));
  await assertFails(accept(as('c'), 'c'));
  await assertFails(getDoc(doc(as('c'), `invites/${CODE}`)));
  await assertSucceeds(deleteDoc(doc(as('a'), `invites/${CODE}`)));
});

test('nobody pretends to be somebody else when accepting', async () => {
  await freshInvite();
  const wrong = [
    { viewerEmail: 'c@example.com' }, { viewer: 'c' }, { owner: 'c' }, { ownerName: 'Not A' }, { viewerName: '' },
    { viewerName: 'x'.repeat(101) }, { therapist: true }, { therapist: 'yes' }, { note: 'x' }, { at: Timestamp.fromMillis(0) }, { invite: 'other' }
  ];
  for (const change of wrong) await assertFails(accept(as('b'), 'b', change));
  await assertSucceeds(accept(as('b'), 'b'));
});

test('only an account can invite, in its own name, with a code nobody could guess', async () => {
  await assertFails(setDoc(doc(guest(), `invites/${CODE}`), invite({ owner: 'guest' })));
  await assertFails(setDoc(doc(as('b'), `invites/${CODE}`), invite()));
  await assertFails(setDoc(doc(as('a'), 'invites/short'), invite()));
  await assertFails(setDoc(doc(as('a'), `invites/${CODE}`), invite({ at: Timestamp.fromMillis(Date.now() + 30 * DAY) })));
  await assertFails(setDoc(doc(as('a'), `invites/${CODE}`), invite({ note: 'x' })));
  await freshInvite();
  for (const db of [as('b'), guest(), stranger()]) {
    await assertFails(getDocs(collection(db, 'invites')));
    await assertFails(deleteDoc(doc(db, `invites/${CODE}`)));
  }
  await assertFails(getDocs(collection(as('a'), 'invites')));
});

test('shares are seen and ended by the two people in them, and nobody else', async () => {
  await letIn('b');
  for (const db of [as('c'), guest(), stranger()]) {
    await assertFails(getDoc(doc(db, 'shares/a_b')));
    await assertFails(getDocs(query(collection(db, 'shares'), where('owner', '==', 'a'))));
    await assertFails(getDocs(collection(db, 'shares')));
    await assertFails(deleteDoc(doc(db, 'shares/a_b')));
  }
  await assertSucceeds(deleteDoc(doc(as('b'), 'shares/a_b')));
});

const license = more => ({ name: 'B Therapist', clinic: 'Hand Clinic', state: 'Tennessee', license: 'PT-1234', email: 'b@example.com', status: 'waiting', at: serverTimestamp(), ...more });

test('a therapist applies, and only we approve', async () => {
  const mine = doc(as('b'), 'therapists/b');
  for (const change of [{ status: 'approved' }, { email: 'c@example.com' }, { license: '' }, { clinic: 'x'.repeat(121) }, { note: 'x' }]) await assertFails(setDoc(mine, license(change)));
  await assertFails(setDoc(doc(person('b', { email_verified: false }), 'therapists/b'), license()));
  await assertFails(setDoc(doc(as('c'), 'therapists/b'), license()));
  await assertSucceeds(setDoc(mine, license()));
  await assertFails(updateDoc(mine, { status: 'approved' }));
  await assertSucceeds(getDoc(mine));
  for (const db of [as('c'), guest(), stranger()]) {
    await assertFails(getDoc(doc(db, 'therapists/b')));
    await assertFails(getDocs(collection(db, 'therapists')));
  }
  await assertSucceeds(deleteDoc(mine));
});

test('the verified label follows the approval', async () => {
  const mine = doc(as('b'), 'shares/a_b');
  await given('therapists/b', license({ at: Timestamp.now() }));
  await freshInvite();
  await assertFails(accept(as('b'), 'b', { therapist: true, viewerName: 'B Therapist' }));
  await assertSucceeds(accept(as('b'), 'b'));
  await assertFails(updateDoc(mine, { therapist: true, viewerName: 'B Therapist' }));

  await given('therapists/b', license({ status: 'approved', at: Timestamp.now() }));
  await assertFails(updateDoc(mine, { therapist: true, viewerName: 'Someone else' }));
  await assertSucceeds(updateDoc(mine, { therapist: true, viewerName: 'B Therapist' }));

  await given('therapists/b', license({ status: 'waiting', at: Timestamp.now() }));
  await assertSucceeds(updateDoc(mine, { therapist: false }));
});

test("a therapist's notes are theirs alone", async () => {
  const note = more => ({ patient: 'a', patientName: 'A', text: 'Grip is steadier.', at: serverTimestamp(), ...more });
  const mine = doc(as('b'), 'therapists/b/notes/1');
  await given('therapists/b', license({ status: 'approved', at: Timestamp.now() }));
  await assertFails(setDoc(mine, note()));                     // nobody has let them in
  await given('shares/a_b', share('b', { at: Timestamp.now() }));
  await assertFails(setDoc(mine, note()));                     // still waiting
  await letIn('b');
  for (const change of [{ text: '' }, { text: 'x'.repeat(5001) }, { patient: 'c' }, { patientName: 'Not A' }, { extra: 1 }, { at: Timestamp.fromMillis(0) }, { editedAt: serverTimestamp() }]) await assertFails(setDoc(mine, note(change)));
  await assertSucceeds(setDoc(mine, note()));
  await assertSucceeds(setDoc(mine, note()));                  // the same save sent twice
  await assertSucceeds(getDocs(collection(as('b'), 'therapists/b/notes')));
  await assertSucceeds(updateDoc(mine, { text: 'Grip is steady.', editedAt: serverTimestamp() }));
  await assertFails(updateDoc(mine, { text: 'No date.', editedAt: Timestamp.fromMillis(0) }));
  await assertFails(updateDoc(mine, { patientName: 'C' }));

  // The patient, another approved therapist they also let in, and everyone else.
  await given('therapists/c', license({ email: 'c@example.com', status: 'approved', at: Timestamp.now() }));
  await letIn('c');
  for (const db of [as('a'), as('c'), guest(), stranger()]) {
    await assertFails(getDoc(doc(db, 'therapists/b/notes/1')));
    await assertFails(getDocs(collection(db, 'therapists/b/notes')));
    await assertFails(setDoc(doc(db, 'therapists/b/notes/2'), note()));
    await assertFails(updateDoc(doc(db, 'therapists/b/notes/1'), { text: 'x', editedAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(db, 'therapists/b/notes/1')));
  }

  // Once the patient stops sharing, the notes can be read and deleted, and none can be added.
  await assertSucceeds(deleteDoc(doc(as('a'), 'shares/a_b')));
  await assertSucceeds(getDoc(mine));
  await assertFails(setDoc(doc(as('b'), 'therapists/b/notes/3'), note()));
  // Without a verified license there is no writing, only reading and deleting.
  await given('therapists/b', license({ at: Timestamp.now() }));
  await assertFails(updateDoc(mine, { text: 'x', editedAt: serverTimestamp() }));
  await assertSucceeds(deleteDoc(mine));
});

test('old contact messages are closed to everyone', async () => {
  const note = { name: 'A', email: 'a@example.com', message: 'Hello there, a question.', at: serverTimestamp() };
  await given('messages/1', note);
  for (const db of [stranger(), as('a')]) {
    await assertFails(addDoc(collection(db, 'messages'), note));
    await assertFails(getDoc(doc(db, 'messages/1')));
    await assertFails(getDocs(collection(db, 'messages')));
    await assertFails(updateDoc(doc(db, 'messages/1'), { message: 'Something else entirely.' }));
    await assertFails(deleteDoc(doc(db, 'messages/1')));
  }
});
