import { useEffect, useRef, useState } from 'react';
import { acceptInvite, codeIn, readInvite } from '../data.js';
import { say } from '../firebase.js';
import { Button, Problem } from './basics.jsx';

const ENDED = 'This invite has ended. It has already been used, or it is more than a week old. Ask your patient for a new one.';

export default function AddPatient({ user, license, shares, first, onAdded, onClose }) {
  const [text, setText] = useState(first || '');
  const [invite, setInvite] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const box = useRef(null), yes = useRef(null);

  async function run(work) {
    setBusy(true); setError('');
    try { await work(); } catch (e) {
      setError(e.code === 'permission-denied' ? ENDED : say(e));
      if (e.code === 'permission-denied') setInvite(null);
    }
    setBusy(false);
  }
  const open = value => {
    const code = codeIn(value);
    if (!code) { setError('Paste the whole invite link.'); box.current?.focus(); return; }
    run(async () => {
      const found = await readInvite(code);
      if (!found) setError(ENDED);
      else if (found.owner === user.uid) setError('This is your own invite.');
      else if (shares.some(s => s.owner === found.owner)) setError(`${found.ownerName} is already on your list.`);
      else setInvite(found);
    });
  };
  // Opened from a link that already carries the invite.
  useEffect(() => { first ? open(first) : box.current?.focus(); }, []);
  useEffect(() => { yes.current?.querySelector('button').focus(); }, [invite]);

  return (
    <section className="add" aria-labelledby="addTitle">
      <h2 id="addTitle">Add a patient</h2>
      {invite ? (
        <div ref={yes}>
          <p><strong>{invite.ownerName}</strong> invited you to see their recovery. They will see your name and email address, and then let you in.</p>
          <Problem>{error}</Problem>
          <div className="row">
            <Button busy={busy} busyText="Accepting…" onClick={() => run(async () => { onAdded(await acceptInvite(user, license, invite)); })}>Accept</Button>
            <Button quiet disabled={busy} onClick={onClose}>Cancel</Button>
          </div>
        </div>
      ) : (
        <form onSubmit={e => { e.preventDefault(); open(text); }}>
          <div className="field">
            <label htmlFor="invite">Invite link</label>
            <input id="invite" ref={box} value={text} onChange={e => setText(e.target.value)} autoComplete="off" spellCheck="false" aria-describedby="invite-hint" />
            <p className="hint" id="invite-hint">Your patient makes the link on the Account page of neurovatech.me, under Share your recovery.</p>
          </div>
          <Problem>{error}</Problem>
          <div className="row">
            <Button type="submit" busy={busy} busyText="Opening…">Open invite</Button>
            <Button quiet disabled={busy} onClick={onClose}>Cancel</Button>
          </div>
        </form>
      )}
    </section>
  );
}
