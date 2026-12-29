import { useState } from 'react';
import { fire, inTime, say } from '../firebase.js';
import { Button, Field, Problem, Title } from '../parts/basics.jsx';
import Flowsheet from '../parts/Flowsheet.jsx';

const GOOGLE = (
  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
    <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.259h2.908c1.702-1.567 2.684-3.874 2.684-6.617z" />
    <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332C2.438 15.983 5.482 18 9 18z" />
    <path fill="#FBBC05" d="M3.964 10.71c-.18-.54-.282-1.117-.282-1.71s.102-1.17.282-1.71V4.958H.957C.347 6.173 0 7.548 0 9s.348 2.827.957 4.042l3.007-2.332z" />
    <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0 5.482 0 2.438 2.017.957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z" />
  </svg>
);
// The specimen sheet beside the form. Always a few weeks up to today.
const SPECIMEN = [[31, 44], [28, 41], [33, 46], [36, 49], [35, 55], [41, 54], [44, 60], [43, 63], [49, 66]]
  .map(([musclePercent, movementPercent], i, all) => ({ atMs: Date.now() - (all.length - i) * 3 * 864e5, musclePercent, movementPercent }));

export default function SignIn({ invited }) {
  const [joining, setJoining] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  async function run(what, work) {
    setBusy(what); setError('');
    // Signing in takes this screen away, so there is nothing to tidy up when it works.
    try { await work(); } catch (e) { setError(say(e)); setBusy(''); }
  }
  // No time limit: choosing an account and typing a code can take a while.
  const google = () => run('google', () => fire.auth.signInWithPopup(new window.firebase.auth.GoogleAuthProvider()));
  const submit = e => {
    e.preventDefault();
    run('email', async () => {
      if (!joining) return inTime(fire.auth.signInWithEmailAndPassword(email.trim(), password));
      const made = await inTime(fire.auth.createUserWithEmailAndPassword(email.trim(), password));
      await inTime(made.user.updateProfile({ displayName: name.trim() })).catch(() => {});
    });
  };

  return (
    <main className="front">
      <div>
        <Title>Your patients’ recovery, charted between visits</Title>
        <p className="lead">{invited ? 'Your invite is ready. Sign in to open it.' : 'See the recovery tests your patients take at home, and what has changed since you saw them.'}</p>
        <div className="signin">
          <button type="button" className="button is-google" disabled={!!busy} onClick={google}>{GOOGLE}{busy === 'google' ? 'Opening Google…' : 'Continue with Google'}</button>
          <p className="or"><span>or</span></p>
          <form onSubmit={submit}>
            {joining && <Field label="Name" id="name" value={name} onChange={e => setName(e.target.value)} autoComplete="name" maxLength="80" required />}
            <Field label="Email" id="email" type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" required />
            <Field label="Password" id="password" type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete={joining ? 'new-password' : 'current-password'} minLength="6" required />
            <Problem>{error}</Problem>
            <Button type="submit" busy={busy === 'email'} busyText={joining ? 'Creating…' : 'Signing in…'} disabled={!!busy}>{joining ? 'Create account' : 'Sign in'}</Button>
          </form>
          <p className="switch">
            <button type="button" className="text-button" onClick={() => { setJoining(!joining); setError(''); }}>{joining ? 'I have an account' : 'Create an account'}</button>
            {!joining && <a href="https://neurovatech.me/#forgot-password">Forgot your password?</a>}
          </p>
        </div>
      </div>
      <div className="folder specimen" aria-hidden="true">
        <p className="tab">Sample patient</p>
        <div className="sheet"><Flowsheet tests={SPECIMEN} label="" /></div>
      </div>
    </main>
  );
}
