import { useRef, useState } from 'react';
import { postNote } from '../data.js';
import { say } from '../firebase.js';
import { Button, Field, Problem, Title } from '../parts/basics.jsx';

const ROLES = ['Physical therapist', 'Occupational therapist', 'Hand therapist', 'Physician', 'Nurse', 'Clinic manager', 'Other clinic staff'];
const MOST = 1600;        // the server takes 2,000 characters, and the lines put above it need some

/** Goes to the same mailbox as the patients' form, headed so it is plain a clinician wrote it. */
export default function Contact({ user, license }) {
  const [values, setValues] = useState({ name: license?.name || user?.displayName || '', email: user?.email || '', clinic: license?.clinic || '', role: '', message: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const id = useRef(''), done = useRef(null), trap = useRef(null);
  const field = key => ({
    id: 'contact-' + key, value: values[key], disabled: busy, required: true,
    onChange: e => { id.current = ''; setSent(false); setError(''); setValues({ ...values, [key]: e.target.value }); }
  });

  const send = async e => {
    e.preventDefault();
    const clean = Object.fromEntries(Object.entries(values).map(([key, v]) => [key, key === 'message' ? v.trim() : v.trim().replace(/\s+/g, ' ')]));
    if (!clean.name || !clean.clinic) { setError('Fill in every field.'); return; }
    if (clean.message.length < 10) { setError('Add a bit more to your message.'); return; }
    setBusy(true); setError('');
    // The same id when the same message is tried again, so it can only arrive once.
    id.current = id.current || crypto.randomUUID();
    try {
      // Filled only by a script, which is told it worked so that it does not try again.
      if (!trap.current.value) {
        await postNote({
          id: id.current, name: clean.name, email: clean.email,
          message: ['Clinician message', '', 'Role: ' + clean.role, 'Clinic: ' + clean.clinic, '', clean.message].join('\n')
        });
      }
      id.current = '';
      setValues(v => ({ ...v, message: '' }));
      setSent(true);
      setTimeout(() => done.current?.focus());
    } catch (e2) { setError(say(e2)); }
    setBusy(false);
  };

  return (
    <main className="narrow">
      <Title tab="Contact">Contact us as a clinician</Title>
      <p>Ask about patients’ results, license checks or using Neurova in your clinic. Leave out anything that identifies a patient.</p>
      <form onSubmit={send}>
        <Field label="Name" autoComplete="name" maxLength="80" {...field('name')} />
        <Field label="Work email" type="email" autoComplete="email" maxLength="120" pattern="[^\s@]+@[^\s@]+\.[^\s@]+" title="An address like name@example.com" {...field('email')} />
        <div className="field">
          <label htmlFor="contact-role">Role</label>
          <select {...field('role')}>
            <option value="" disabled>Choose your role</option>
            {ROLES.map(r => <option key={r}>{r}</option>)}
          </select>
        </div>
        <Field label="Clinic" autoComplete="organization" maxLength="120" {...field('clinic')} />
        <div className="field">
          <label htmlFor="contact-message">Message</label>
          <textarea rows="7" maxLength={MOST} {...field('message')} />
        </div>
        <div className="unseen" aria-hidden="true"><label htmlFor="website">Website</label><input id="website" ref={trap} tabIndex={-1} autoComplete="off" /></div>
        <Problem>{error}</Problem>
        {sent && <p className="said" role="status" ref={done} tabIndex={-1}>Sent. The reply will go to {values.email}.</p>}
        <Button type="submit" busy={busy} busyText="Sending…">Send message</Button>
      </form>
      <p className="hint after">Not a clinician? <a href="https://neurovatech.me/#contact">Write from neurovatech.me</a></p>
    </main>
  );
}
