import { useCallback, useEffect, useRef, useState } from 'react';
import { fire, say, start } from './firebase.js';
import { loadAccount, loadDesk, loadTests } from './data.js';
import { useRoute } from './route.js';
import { Button, Mark, Problem, Title } from './parts/basics.jsx';
import Idle from './parts/Idle.jsx';
import SignIn from './screens/SignIn.jsx';
import { Agree, License } from './screens/Joining.jsx';
import Patients from './screens/Patients.jsx';
import Patient from './screens/Patient.jsx';
import Account from './screens/Account.jsx';
import Contact from './screens/Contact.jsx';

// An invite opened here (/?invite=<code>) is taken out of the address at once, and kept for
// this tab until the therapist is signed in and verified.
const INVITE = 'clinicsInvite';
function takeInvite() {
  try {
    const code = new URLSearchParams(location.search).get('invite');
    if (code) { sessionStorage.setItem(INVITE, code); history.replaceState(null, '', location.pathname + location.hash); }
    return sessionStorage.getItem(INVITE) || '';
  } catch { return ''; }
}

export default function App() {
  const route = useRoute();
  const [user, setUser] = useState(undefined);        // undefined until Firebase has answered
  const [account, setAccount] = useState(null);       // { agreed, license }
  const [desk, setDesk] = useState(null);             // { shares, notes }
  const [tests, setTests] = useState({});             // by patient: a list, 'loading', 'failed' or 'ended'
  const [error, setError] = useState('');
  const [invite, setInvite] = useState(takeInvite);
  const [busy, setBusy] = useState(false);
  const drafts = useRef(new Map()).current;
  const who = useRef(null);

  const forget = () => { setAccount(null); setDesk(null); setTests({}); setError(''); };
  const connect = useCallback(async () => {
    setError('');
    try {
      await start();
      fire.auth.onAuthStateChanged(next => {
        if (who.current !== (next?.uid ?? null)) { forget(); drafts.clear(); }
        who.current = next?.uid ?? null;
        setUser(next || null);
      });
    } catch (e) { setError(say(e)); }
  }, []);
  useEffect(() => { connect(); }, []);

  // What somebody signed out must not see is asked for only once they are known.
  const load = useCallback(async () => {
    const uid = who.current;
    if (!uid) return;
    setBusy(true); setError('');
    try {
      const found = await loadAccount(uid);
      if (who.current !== uid) return;
      setAccount(found);
      if (found.license?.status !== 'approved') { setDesk(null); return; }
      const next = await loadDesk(uid, found.license);
      if (who.current !== uid) return;
      setDesk(next);
      next.shares.filter(s => s.status === 'allowed').forEach(s => readTests(s.owner));
    } catch (e) { if (who.current === uid) setError(say(e)); } finally { setBusy(false); }
  }, []);
  const readTests = useCallback(async patient => {
    const uid = who.current, put = value => { if (who.current === uid) setTests(all => ({ ...all, [patient]: value })); };
    setTests(all => (Array.isArray(all[patient]) ? all : { ...all, [patient]: 'loading' }));
    try { put(await loadTests(patient)); } catch (e) {
      if (e.code !== 'permission-denied') say(e);
      put(e.code === 'permission-denied' ? 'ended' : 'failed');
    }
  }, []);
  useEffect(() => { if (user) load(); }, [user]);

  // Coming back to the tab picks up a license that has been approved since.
  const waiting = account?.license?.status === 'waiting';
  useEffect(() => {
    if (!waiting) return;
    const back = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [waiting]);
  useEffect(() => {
    const leaving = e => { if (drafts.size) e.preventDefault(); };
    addEventListener('beforeunload', leaving);
    return () => removeEventListener('beforeunload', leaving);
  }, []);

  const inviteDone = () => { try { sessionStorage.removeItem(INVITE); } catch { /* storage unavailable */ } setInvite(''); };
  const setLicense = license => setAccount(a => ({ ...a, license }));
  const setNotes = change => setDesk(d => ({ ...d, notes: change(d.notes) }));
  const setShares = change => setDesk(d => ({ ...d, shares: change(d.shares) }));
  const approved = account?.license?.status === 'approved';

  let screen;
  // Open to anybody, signed in or not. It is put up once it is known who to fill in.
  if (route.place === 'contact' && (error || user === null || account)) screen = <Contact key={user?.uid || ''} user={user} license={account?.license} />;
  else if (error && !desk) screen = <main className="narrow"><Title>This page didn’t load</Title><Problem>{error}</Problem><Button onClick={user ? load : connect}>Try again</Button></main>;
  else if (user === undefined || (user && (!account || (approved && !desk)))) screen = <main className="narrow"><p className="waiting" role="status">Opening your charts…</p></main>;
  else if (!user) screen = <SignIn invited={!!invite} />;
  else if (!account.agreed) screen = <Agree user={user} onDone={() => setAccount(a => ({ ...a, agreed: true }))} />;
  else if (route.place === 'account') screen = <Account user={user} license={account.license} setLicense={setLicense} />;
  else if (!approved) screen = <License key={account.license?.status || 'new'} user={user} license={account.license} setLicense={setLicense} invited={!!invite} />;
  else if (route.id) screen = <Patient key={route.id} {...{ user, desk, tests, drafts, setNotes, setShares, readTests }} license={account.license} id={route.id} />;
  else screen = <Patients {...{ user, desk, tests, setShares, busy, error }} license={account.license} refresh={load} invite={invite} inviteDone={inviteDone} />;

  return (
    <>
      <header className="letterhead">
        <a className="name" href="#/patients"><Mark /><span><b>Neurova</b> for Clinics</span></a>
        {user && account?.agreed && (
          <nav aria-label="Main">
            <a href="#/patients" aria-current={route.place === 'patients' ? 'page' : undefined}>Patients</a>
            <a href="#/account" aria-current={route.place === 'account' ? 'page' : undefined}>Account</a>
          </nav>
        )}
        {user === null && route.place === 'contact' && <nav aria-label="Main"><a href="#/patients">Sign in</a></nav>}
      </header>
      {screen}
      <footer>
        <a href="https://neurovatech.me/privacy.html">Privacy</a><a href="https://neurovatech.me/terms.html">Terms</a><a href="#/contact" aria-current={route.place === 'contact' ? 'page' : undefined}>Contact</a>
      </footer>
      {user && <Idle drafts={drafts} />}
    </>
  );
}
