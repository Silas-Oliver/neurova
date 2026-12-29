import { useState } from 'react';
import { loadDesk, withdrawLicense } from '../data.js';
import { fire, say } from '../firebase.js';
import { dayAndTime } from '../format.js';
import { Button, Problem, Sure, Title } from '../parts/basics.jsx';

const STATUS = { approved: 'Verified', waiting: 'Being checked', declined: "Couldn’t be verified" };

export default function Account({ user, license, setLicense }) {
  const [busy, setBusy] = useState('');
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');
  const [said, setSaid] = useState('');
  const run = async (what, work) => {
    setBusy(what); setError(''); setSaid('');
    try { await work(); } catch (e) { setError(say(e)); }
    setBusy('');
  };
  const download = () => run('notes', async () => {
    const { notes } = await loadDesk(user.uid, { name: license?.name || '' });
    if (!notes.length) { setSaid('You have no notes yet.'); return; }
    const text = notes.map(n => `${n.patientName}\n${dayAndTime(n.atMs)}${n.editedMs ? `, edited ${dayAndTime(n.editedMs)}` : ''}\n\n${n.text}\n`).join('\n----------------\n\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    link.download = 'neurova-notes.txt';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  });
  return (
    <main className="narrow">
      <Title tab="Account">Account</Title>
      <dl className="entries">
        <div><dt>Name</dt><dd>{license?.name || user.displayName}</dd></div>
        <div><dt>Email</dt><dd>{user.email}</dd></div>
        {license && <>
          <div><dt>Clinic</dt><dd>{license.clinic}</dd></div>
          <div><dt>License</dt><dd>{license.license}, {license.state}</dd></div>
          <div><dt>Status</dt><dd>{STATUS[license.status] || STATUS.declined}</dd></div>
        </>}
      </dl>
      <Problem>{error}</Problem>
      {said && <p className="said" role="status">{said}</p>}
      <div className="row">
        <Button busy={busy === 'out'} busyText="Signing out…" onClick={() => run('out', () => fire.auth.signOut())}>Sign out</Button>
        <Button quiet busy={busy === 'notes'} busyText="Preparing…" onClick={download}>Download my notes</Button>
      </div>
      <p className="hint">You are signed out after 15 minutes without activity, and when you close the browser.</p>
      <h2>Leaving</h2>
      {license?.status === 'approved' && (asking
        ? <Sure question="Withdraw your license?" detail="Your patients stop appearing here until another one is checked." yes="Withdraw license" busyText="Withdrawing…" busy={busy === 'withdraw'}
          onYes={() => run('withdraw', async () => { await withdrawLicense(user.uid); setAsking(false); setLicense(null); })} onNo={() => setAsking(false)} />
        : <p><button type="button" className="text-button" onClick={() => setAsking(true)}>Withdraw my license</button></p>)}
      <p>To delete your account and your notes, sign in on the <a href="https://neurovatech.me/#account">Account page of neurovatech.me</a> and choose Delete account.</p>
    </main>
  );
}
