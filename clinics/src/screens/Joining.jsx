import { useRef, useState } from 'react';
import { agree, sendLicense, withdrawLicense } from '../data.js';
import { fire, inTime, say } from '../firebase.js';
import { Button, Field, Problem, Title } from '../parts/basics.jsx';

/** The terms, once, before anything is saved. */
export function Agree({ user, onDone }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const yes = async e => {
    e.preventDefault();
    setBusy(true); setError('');
    try { await agree(user); onDone(); } catch (e2) { setError(say(e2)); setBusy(false); }
  };
  return (
    <main className="narrow">
      <Title tab="Terms">Before you start</Title>
      <form onSubmit={yes}>
        <label className="check"><input type="checkbox" required /><span>I agree to the <a href="https://neurovatech.me/terms.html" target="_blank" rel="noopener">Terms of Service</a>.</span></label>
        <label className="check"><input type="checkbox" required /><span>I have read the <a href="https://neurovatech.me/privacy.html" target="_blank" rel="noopener">Privacy Policy</a>.</span></label>
        <Problem>{error}</Problem>
        <div className="row">
          <Button type="submit" busy={busy} busyText="Saving…">Agree and continue</Button>
          <Button quiet disabled={busy} onClick={() => fire.auth.signOut()}>Sign out</Button>
        </div>
      </form>
    </main>
  );
}

const FIELDS = [
  ['name', 'Name on your license', 80, 'name'],
  ['clinic', 'Clinic', 120, 'organization'],
  ['state', 'State', 40, 'address-level1'],
  ['license', 'License number', 40, 'off']
];

/** From a new account to a verified license: confirm the email address, send the license, wait. */
export function License({ user, license, setLicense, invited }) {
  const [confirmed, setConfirmed] = useState(user.emailVerified);
  const [again, setAgain] = useState(false);
  if (license && !again) return <Checking {...{ user, license, setLicense, invited }} onAgain={() => setAgain(true)} />;
  if (!confirmed) return <ConfirmEmail user={user} onDone={() => setConfirmed(true)} />;
  return <LicenseForm user={user} old={license} setLicense={l => { setAgain(false); setLicense(l); }} />;
}

function ConfirmEmail({ user, onDone }) {
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const run = async (what, work) => {
    setBusy(what); setError('');
    try { await work(); } catch (e) { setError(say(e)); }
    setBusy('');
  };
  const send = () => run('send', async () => { await inTime(user.sendEmailVerification()); setSent(true); });
  const check = () => run('check', async () => {
    await inTime(user.reload());
    if (!user.emailVerified) throw { code: 'not-confirmed' };
    // The database goes by the sign-in token, which still says otherwise until it is renewed.
    await inTime(user.getIdToken(true));
    onDone();
  });
  return (
    <main className="narrow">
      <Title tab="Confirm your email">Confirm your email</Title>
      <p role="status">{sent ? <>Open the link sent to <b>{user.email}</b>, then come back here.</> : <>Patients see this address before they let you in: <b>{user.email}</b>.</>}</p>
      <Problem>{error}</Problem>
      <div className="row">
        {sent && <Button busy={busy === 'check'} busyText="Checking…" disabled={!!busy} onClick={check}>I’ve opened it</Button>}
        <Button quiet={sent} busy={busy === 'send'} busyText="Sending…" disabled={!!busy} onClick={send}>{sent ? 'Send it again' : 'Send me a link'}</Button>
      </div>
    </main>
  );
}

function LicenseForm({ user, old, setLicense }) {
  const [values, setValues] = useState(() => Object.fromEntries(FIELDS.map(([key]) => [key, old?.[key] || (key === 'name' ? user.displayName || '' : '')])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const noteId = useRef('');
  const send = async e => {
    e.preventDefault();
    const clean = Object.fromEntries(FIELDS.map(([key]) => [key, values[key].trim().replace(/\s+/g, ' ')]));
    if (FIELDS.some(([key]) => !clean[key])) { setError('Fill in every field.'); return; }
    setBusy(true); setError('');
    noteId.current = noteId.current || crypto.randomUUID();
    try {
      // A license that was turned down has to go before another can be sent.
      if (old) await withdrawLicense(user.uid);
      setLicense(await sendLicense(user, clean, noteId.current));
    } catch (e2) { setError(say(e2)); setBusy(false); }
  };
  return (
    <main className="narrow">
      <Title tab="License">Verify your license</Title>
      <p>These are checked against your state’s public license records.</p>
      <form onSubmit={send}>
        {FIELDS.map(([key, label, most, fill]) => (
          <Field key={key} id={'license-' + key} label={label} maxLength={most} autoComplete={fill} value={values[key]} required readOnly={busy}
            onChange={e => { noteId.current = ''; setValues({ ...values, [key]: e.target.value }); }} />
        ))}
        <Problem>{error}</Problem>
        <Button type="submit" busy={busy} busyText="Sending…">Send for checking</Button>
      </form>
    </main>
  );
}

function Checking({ user, license, setLicense, invited, onAgain }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const declined = license.status !== 'waiting';
  const withdraw = async () => {
    setBusy(true); setError('');
    try { await withdrawLicense(user.uid); setLicense(null); } catch (e) { setError(say(e)); setBusy(false); }
  };
  return (
    <main className="narrow">
      <Title tab="License">{declined ? "Your license couldn’t be verified" : 'Your license is being checked'}</Title>
      <p>{declined ? 'Check the details against your license and send them again.'
        : invited ? 'Your patients appear here once it has been, and so does the invite you opened.' : 'Your patients appear here once it has been.'}</p>
      <dl className="entries">
        {FIELDS.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{license[key]}</dd></div>)}
      </dl>
      <Problem>{error}</Problem>
      {declined ? <Button onClick={onAgain}>Correct the details</Button>
        : <Button quiet busy={busy} busyText="Withdrawing…" onClick={withdraw}>Withdraw</Button>}
    </main>
  );
}
